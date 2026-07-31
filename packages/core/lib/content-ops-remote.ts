import type { EntryMetadata } from './posts.ts';
import {
  assertValidSlug,
  assertValidHtml,
  assertValidMetadata,
  assertValidImageFilename,
  sniffImageFormat,
  stripImageMetadata,
  ContentValidationError,
  MAX_IMAGE_BYTES,
  PostNotFoundError,
  PostExistsError,
  PostLockedError,
} from './content-validation.ts';
import type { AuthorIdentity } from './content-ops.ts';
import { backfillAltText } from './alt-text-backfill.ts';
// describeImage is imported directly here (no resolveOverridableModule): a
// Worker has no filesystem to check for a consumer override at request time
// once Wrangler bundles it — the same documented constraint as the Preview
// Worker. The local path (content-ops.ts) does get the override seam. Both
// describe-image.ts and alt-text-backfill.ts are pure (fetch/btoa/regex,
// no node builtins), so they bundle cleanly into the Worker.
import { describeImage, mimeTypeForImageFormat } from './describe-image.ts';
import { applySchemaDefaults, COLLECTION_SCHEMAS } from './schema-registry.ts';
import { resolveTokens, mergeTokenUpdate, assertValidTokenUpdate, type TokenSet, type PartialTokenSet } from './tokens.ts';
import { resolveNav, mergeNavUpdate, assertValidNavUpdate, type NavSet, type PartialNavSet } from './nav.ts';
import { resolveSite, mergeSiteUpdate, assertValidSiteUpdate, type SiteConfig, type PartialSiteConfig } from './site.ts';
import {
  resolvePermissions,
  mergePermissionsUpdate,
  assertValidPermissionsUpdate,
  type PermissionsConfig,
  type PartialPermissionsConfig,
} from './permissions.ts';
import {
  resolveCollections,
  mergeCollectionsUpdate,
  assertValidCollectionsUpdate,
  type CollectionsSet,
  type PartialCollectionsSet,
} from './collections.ts';
import {
  resolveTaxonomies,
  mergeTaxonomiesUpdate,
  assertValidTaxonomiesUpdate,
  assertValidTaxonomyValues,
  type TaxonomiesSet,
  type PartialTaxonomiesSet,
  type Taxonomy,
} from './taxonomies.ts';

/**
 * Duplicated, not imported, from content-ops.ts: that module imports
 * `node:fs`/`node:child_process` (git CLI shelling) for its other exports,
 * and a *value* import (unlike a type-only one) pulls the whole module —
 * and those Node builtins with it — into any bundle that reaches this
 * file, including the Worker-hosted remote MCP server (spec item 17) this
 * module exists for. One stable one-line string template is worth
 * duplicating to keep that Worker's bundle free of git-CLI code it could
 * never run anyway — confirmed via a real `wrangler dev` build failure
 * before this fix, not assumed.
 */
function draftBranchName(collection: string, slug: string): string {
  return `draft/${collection}/${slug}`;
}

/**
 * Resolves which branch a write should actually land on when the caller
 * doesn't say explicitly: the slug's own draft branch if one exists,
 * `main` otherwise. Real bug found and fixed here (2026-07-22), not
 * designed this way from the start: createPost/editPost/deletePost all
 * defaulted their `branch` parameter to the literal string `'main'`, and
 * the MCP tool layer (workers/mcp-remote/tools.ts) never exposed a branch
 * parameter to override it — so calling create_branch first did nothing
 * for where content actually landed. create_entry would silently commit
 * straight to main (it never checked the lock), and a subsequent
 * update_entry would then correctly refuse, seeing that same now-orphaned
 * draft branch as an active lock on a slug whose content wasn't even on
 * it. Found live, via a real connected session hitting exactly this
 * sequence. Auto-resolving here — rather than adding a `branch` parameter
 * to every MCP tool for the calling model to remember and pass — is what
 * makes create_branch/create_entry/update_entry/publish_content/discard_draft
 * actually compose the way their own tool descriptions already implied
 * they did, with no change to the tool surface itself.
 */
async function resolveWriteBranch(config: GitHubApiConfig, collection: string, slug: string): Promise<string> {
  const draft = draftBranchName(collection, slug);
  return (await branchExists(config, draft)) ? draft : 'main';
}

/**
 * The GitHub-API-backed twin of content-ops.ts, for the eventual
 * Worker-hosted remote MCP server (spec Phase 4, §10 item 17) — Workers
 * have no filesystem and no git CLI to shell out to. Validated against a
 * real disposable repo before this was written (scripts/spike-github-api.ts,
 * see carapace-spec.md §12): the Contents + Merges API give real
 * compare-and-swap semantics and a clean, unambiguous conflict signal, so
 * this module needs no external lock — see the retry-on-conflict note on
 * putFileWithRetry below.
 *
 * NOT wired into mcp-server/ or anything live. lib/content-ops.ts (local
 * git CLI) is untouched by this file's existence and remains the solo-mode
 * implementation forever.
 *
 * Deliberately different from content-ops.ts in one real way: there is no
 * "currently checked out branch" in a stateless HTTP API. Every function
 * here takes an explicit `branch` (defaulting to 'main') instead of relying
 * on ambient state — see assertSlugEditable below for how the draft-lock
 * check adapts to that.
 */

export class MergeConflictError extends Error {}

export interface GitHubApiConfig {
  owner: string;
  repo: string;
  token: string;
  /**
   * Optional — passed through to revalidate() by publish(). Real bug
   * found live (2026-07-22): revalidate() read `process.env` directly,
   * copied verbatim from content-ops.ts's Node implementation without
   * adapting it for the Worker context, where `process` doesn't exist at
   * all — every real publish() call threw "process is not defined" at
   * the revalidate step (caught, so publish itself still succeeded, but
   * the site never actually rebuilt). Same class of bug as site/config.ts
   * and site/edit-link.ts's own `process` guards, just missed here.
   */
  deployHookUrl?: string;
  /**
   * All three optional, all required together for deployStatus() —
   * mirrors content-ops.ts's own deployStatus() env-var trio
   * (CLOUDFLARE_API_TOKEN/ACCOUNT_ID/PAGES_PROJECT), just threaded through
   * config instead of read from `process.env`, since Workers have no
   * process global (see this interface's own deployHookUrl comment for
   * the exact bug class this avoids repeating).
   */
  cloudflareApiToken?: string;
  cloudflareAccountId?: string;
  cloudflarePagesProject?: string;
  /** Optional — see preview()'s own comment for why a missing value omits `url` rather than guessing one. */
  previewWorkerUrl?: string;
}

const API = 'https://api.github.com';

/** Exported for lib/content-ops-remote-images.ts. */
export function repoPath(config: GitHubApiConfig, path: string): string {
  return `/repos/${config.owner}/${config.repo}${path}`;
}

/** Exported for lib/content-ops-remote-images.ts. */
export async function gh(config: GitHubApiConfig, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      // GitHub's REST API hard-requires this; Workers' fetch doesn't
      // supply a default one the way Node's does, so every call through
      // this helper — every MCP tool that touches GitHub — silently
      // worked in every prior Node-based test/spike and would have
      // 403'd on first real use from the deployed Worker. Found live via
      // the same class of bug already hit in lib/github-app-auth.ts and
      // workers/preview/content.ts; fixed here proactively before it
      // could bite the same way a third time.
      'User-Agent': 'carapace-mcp-remote',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
}

// Uint8Array + btoa/atob rather than Buffer — this file is imported
// unmodified by the Worker-hosted remote MCP server (spec item 17), and
// Buffer isn't a global there without nodejs_compat. These two functions
// are on every single call this module makes (getFile/putFile use them
// for every read/write), so this isn't a narrow edge case: an undetected
// Buffer reference here would have thrown at runtime on literally every
// tool call, the moment the Worker actually served a request — a real
// gap wrangler dev's bundler warnings didn't surface on their own (it
// only flags unresolved `import` specifiers, not undefined globals used
// directly), caught by tracing through what getFile/putFile actually do,
// not by the tooling.
/**
 * Exported for lib/content-ops-remote-images.ts's binary-safe sibling and
 * for addImageFromUrl below — the same bytes-to-base64 loop b64encode
 * already did internally for UTF-8 text, factored out so raw fetched
 * image bytes (never valid UTF-8 in general) can go through it directly
 * instead of via a lossy text encode/decode round-trip.
 */
export function b64encodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Exported for content-ops-remote.test.ts — real regression coverage for the Buffer -> Web-API rewrite, not just typecheck. */
export function b64encode(s: string): string {
  return b64encodeBytes(new TextEncoder().encode(s));
}

/**
 * Binary-safe counterpart to b64decode below (which text-decodes as
 * UTF-8 — correct for GitHub Contents API responses, wrong for arbitrary
 * binary payloads like an image). Used by addImageFromData, same
 * "factor out the bytes-level primitive" reasoning as b64encodeBytes.
 */
export function b64decodeBytes(s: string): Uint8Array {
  const binary = atob(s);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Exported for content-ops-remote.test.ts. */
export function b64decode(s: string): string {
  return new TextDecoder().decode(b64decodeBytes(s));
}

/** Exported for lib/content-ops-remote-images.ts (addImage lives there, not here — see that file for why). */
export function entryHtmlPath(collection: string, slug: string): string {
  return `${collection}/${slug}/index.html`;
}

function entryJsonPath(collection: string, slug: string): string {
  return `${collection}/${slug}/index.json`;
}

/** Exported for lib/content-ops-remote-images.ts. */
export async function ghJson(res: Response): Promise<Record<string, unknown>> {
  // Response.json()'s return type varies by which lib provides the ambient
  // Response type (Promise<any> under Node's, Promise<unknown> under
  // @cloudflare/workers-types) — this file is typechecked under both
  // (workers/mcp-remote/tsconfig.json imports it too), so the cast is
  // needed under the stricter of the two, harmless under the other.
  return res.json().catch(() => ({})) as Promise<Record<string, unknown>>;
}

export interface FileContent {
  content: string;
  sha: string;
}

/** Exported for lib/content-ops-remote-images.ts. */
export async function getFile(config: GitHubApiConfig, path: string, ref: string): Promise<FileContent | null> {
  const res = await gh(config, repoPath(config, `/contents/${path}?ref=${encodeURIComponent(ref)}`));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub API error fetching ${path}: HTTP ${res.status} ${JSON.stringify(await ghJson(res))}`);
  const body = (await res.json()) as { content: string; sha: string };
  return { content: b64decode(body.content), sha: body.sha };
}

/** Exported for lib/content-ops-remote-images.ts. */
export function authorParams(author?: AuthorIdentity): Record<string, unknown> {
  if (!author) return {};
  const identity = { name: author.name, email: author.email };
  return { author: identity, committer: identity };
}

/**
 * Single-attempt file write via the Contents API. Throws on any non-ok
 * response, including a 409 (stale sha) — callers that want retry-on-
 * conflict use putFileWithRetry instead; callers where a 409 has a more
 * specific meaning (e.g. createPost: "already exists") catch it directly.
 */
async function putFile(
  config: GitHubApiConfig,
  path: string,
  content: string,
  sha: string | undefined,
  branch: string,
  message: string,
  author?: AuthorIdentity,
): Promise<{ sha: string }> {
  const body = {
    message,
    content: b64encode(content),
    branch,
    ...(sha ? { sha } : {}),
    ...authorParams(author),
  };
  const res = await gh(config, repoPath(config, `/contents/${path}`), { method: 'PUT', body: JSON.stringify(body) });
  if (!res.ok) {
    throw new Error(`PUT ${path} failed: HTTP ${res.status} ${JSON.stringify(await ghJson(res))}`);
  }
  const resBody = (await res.json()) as { content: { sha: string } };
  return { sha: resBody.content.sha };
}

/**
 * Retry-on-conflict write: re-fetches the current file (or null, if it
 * doesn't exist), lets computeContent decide what to write against that
 * current state, and retries on a 409 up to maxAttempts times. This is the
 * entire concurrency story for this module — validated directly (spike
 * step 4) that a stale sha is genuinely rejected with a clean 409, not
 * silently overwritten, so retrying against freshly-fetched state is safe.
 */
async function putFileWithRetry(
  config: GitHubApiConfig,
  path: string,
  branch: string,
  message: string,
  computeContent: (current: FileContent | null) => string,
  author?: AuthorIdentity,
  maxAttempts = 3,
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const current = await getFile(config, path, branch);
    const content = computeContent(current);
    const res = await gh(config, repoPath(config, `/contents/${path}`), {
      method: 'PUT',
      body: JSON.stringify({
        message,
        content: b64encode(content),
        branch,
        ...(current ? { sha: current.sha } : {}),
        ...authorParams(author),
      }),
    });
    if (res.ok) return;
    if (res.status === 409 && attempt < maxAttempts) continue;
    throw new Error(`PUT ${path} failed: HTTP ${res.status} ${JSON.stringify(await ghJson(res))}`);
  }
}

async function deleteFile(
  config: GitHubApiConfig,
  path: string,
  sha: string,
  branch: string,
  message: string,
  author?: AuthorIdentity,
): Promise<void> {
  const res = await gh(config, repoPath(config, `/contents/${path}`), {
    method: 'DELETE',
    body: JSON.stringify({ message, sha, branch, ...authorParams(author) }),
  });
  if (!res.ok) throw new Error(`DELETE ${path} failed: HTTP ${res.status} ${JSON.stringify(await ghJson(res))}`);
}

async function branchExists(config: GitHubApiConfig, branch: string): Promise<boolean> {
  const res = await gh(config, repoPath(config, `/git/ref/heads/${branch}`));
  return res.ok;
}

async function branchInfo(config: GitHubApiConfig, branch: string): Promise<{ author: string; date: string } | null> {
  const res = await gh(config, repoPath(config, `/commits/${branch}?per_page=1`));
  if (!res.ok) return null;
  const body = (await res.json()) as { commit: { author: { name: string; email: string; date: string } } };
  return { author: `${body.commit.author.name} <${body.commit.author.email}>`, date: body.commit.author.date };
}

/**
 * Finds the commit right before the most recent one that touched `path` on
 * `branch` — i.e. the state of the file just before whatever changed it
 * last. GitHub's commits endpoint keeps full history for a path even after
 * the file is deleted (the delete commit itself still shows up as the
 * newest entry), which is exactly what restorePost needs; rollbackContent
 * reuses the same helper for the same reason, just with "last edit"
 * instead of "delete" as the newest entry. Returns null if there's no
 * earlier commit — the file's only ever had one, or never existed on this
 * branch at all.
 */
async function previousCommitForPath(config: GitHubApiConfig, path: string, branch: string): Promise<string | null> {
  const res = await gh(
    config,
    repoPath(config, `/commits?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(branch)}&per_page=2`),
  );
  if (!res.ok) throw new Error(`Could not read commit history for ${path}: HTTP ${res.status}`);
  const commits = (await res.json()) as { sha: string }[];
  return commits.length > 1 ? commits[1].sha : null;
}

/**
 * No implicit "current branch" — editing 'main' while a draft branch
 * exists is blocked; editing the draft branch itself is always allowed.
 * Same rule as content-ops.ts::assertSlugEditable, decided from an
 * explicit `branch` parameter instead of ambient checked-out state.
 */
/** Exported for lib/content-ops-remote-images.ts. */
export async function assertSlugEditable(config: GitHubApiConfig, collection: string, slug: string, branch: string): Promise<void> {
  const draft = draftBranchName(collection, slug);
  if (branch === draft) return;
  const exists = await branchExists(config, draft);
  if (!exists) return;
  const info = await branchInfo(config, draft);
  throw new PostLockedError(
    `Post "${slug}" has an active draft on ${draft}${info ? ` (last touched by ${info.author} at ${info.date})` : ''}. Edit that branch instead, or abandonDraft("${slug}") to release it.`,
  );
}

/**
 * Spec §10 item 18 — the real signal role-gated tool exposure derives
 * from: not a stored user database, GitHub's own repo-collaborator
 * reality (same "source of truth as the content itself" instinct as
 * everything else this project checks live rather than caches). Returns
 * null (not an error) for a 404 — GitHub returns that for a real
 * non-collaborator, a normal, expected case here, not a failure.
 */
export async function getCollaboratorPermission(config: GitHubApiConfig, username: string): Promise<string | null> {
  const res = await gh(config, repoPath(config, `/collaborators/${encodeURIComponent(username)}/permission`));
  if (!res.ok) return null;
  const body = (await res.json()) as { permission: string };
  return body.permission;
}

export async function readPost(
  config: GitHubApiConfig,
  slug: string,
  collection = 'blog',
  branch = 'main',
): Promise<{ html: string; metadata: EntryMetadata }> {
  assertValidSlug(slug);
  const html = await getFile(config, entryHtmlPath(collection, slug), branch);
  const json = await getFile(config, entryJsonPath(collection, slug), branch);
  if (!html || !json) throw new PostNotFoundError(`No post with slug "${slug}"`);
  return { html: html.content, metadata: JSON.parse(json.content) as EntryMetadata };
}

/**
 * Lists a collection by listing its directory then fetching each entry's
 * metadata individually (N+1 API calls) — the Contents API has no bulk
 * read. Acceptable at this product's target scale (dozens to low hundreds
 * of posts, well inside GitHub's rate limits); not optimized further until
 * that's a measured problem, same "don't build the depth speculatively"
 * instinct used throughout this spec.
 */
export async function listPosts(
  config: GitHubApiConfig,
  collection = 'blog',
  branch = 'main',
): Promise<{ slug: string; metadata: EntryMetadata }[]> {
  const res = await gh(config, repoPath(config, `/contents/${collection}?ref=${encodeURIComponent(branch)}`));
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`GitHub API error listing "${collection}": HTTP ${res.status}`);
  const entries = (await res.json()) as { name: string; type: string }[];
  const slugs = entries.filter((e) => e.type === 'dir').map((e) => e.name);

  const posts = await Promise.all(
    slugs.map(async (slug) => {
      const json = await getFile(config, entryJsonPath(collection, slug), branch);
      return json ? { slug, metadata: JSON.parse(json.content) as EntryMetadata } : null;
    }),
  );
  return posts.filter((p): p is { slug: string; metadata: EntryMetadata } => p !== null);
}

/**
 * Lists every `draft/<collection>/*` branch's slug — the remote twin of
 * content-ops.ts's own listDraftBranchSlugs (`git for-each-ref` there,
 * the Branches API here). Paginates because the Branches API caps a
 * single page at 100; acceptable N-calls-of-100 at this product's target
 * scale, same posture as listPosts's own N+1 comment above.
 */
async function listDraftBranchSlugs(config: GitHubApiConfig, collection: string): Promise<string[]> {
  const prefix = `draft/${collection}/`;
  const slugs: string[] = [];
  for (let page = 1; ; page++) {
    const res = await gh(config, repoPath(config, `/branches?per_page=100&page=${page}`));
    if (!res.ok) throw new Error(`GitHub API error listing branches: HTTP ${res.status}`);
    const branches = (await res.json()) as { name: string }[];
    for (const b of branches) {
      if (b.name.startsWith(prefix)) slugs.push(b.name.slice(prefix.length));
    }
    if (branches.length < 100) break;
  }
  return slugs;
}

export interface SearchResult {
  collection: string;
  slug: string;
  title: string;
  status: 'published' | 'draft';
  /** A short excerpt around the first match, for context without a separate read_entry round-trip. */
  snippet: string;
}

const SNIPPET_RADIUS = 60;

function buildSnippet(haystack: string, query: string): string {
  const idx = haystack.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return haystack.slice(0, SNIPPET_RADIUS * 2).trim();
  const start = Math.max(0, idx - SNIPPET_RADIUS);
  const end = Math.min(haystack.length, idx + query.length + SNIPPET_RADIUS);
  return `${start > 0 ? '…' : ''}${haystack.slice(start, end).trim()}${end < haystack.length ? '…' : ''}`;
}

/**
 * The remote twin of content-ops.ts's own searchEntries — see that
 * function's own comment for the real need this closes (hunting stale
 * terminology/leftover references, distinct from Pagefind's
 * published-only, non-MCP-accessible index). Same "grep, not ranked
 * search" posture: plain case-insensitive substring match against
 * title + raw HTML.
 *
 * Includes draft-only entries (branch exists, never merged to main) via
 * listDraftBranchSlugs, same as list_entries already does — not a new
 * scope decision, matching what this connector's other list-shaped tools
 * already commit to.
 */
export async function searchEntries(
  config: GitHubApiConfig,
  query: string,
  collection?: string,
): Promise<SearchResult[]> {
  const collections = collection ? [collection] : Object.keys(COLLECTION_SCHEMAS);
  const q = query.toLowerCase();
  const results: SearchResult[] = [];

  for (const c of collections) {
    const mainPosts = await listPosts(config, c, 'main');
    const mainSlugs = mainPosts.map((p) => p.slug);
    const draftOnlySlugs = (await listDraftBranchSlugs(config, c)).filter((slug) => !mainSlugs.includes(slug));
    const candidates: { slug: string; branch: string; status: 'published' | 'draft' }[] = [
      ...mainSlugs.map((slug) => ({ slug, branch: 'main', status: 'published' as const })),
      ...draftOnlySlugs.map((slug) => ({ slug, branch: draftBranchName(c, slug), status: 'draft' as const })),
    ];

    const matches = await Promise.all(
      candidates.map(async ({ slug, branch, status }) => {
        const { html, metadata } = await readPost(config, slug, c, branch);
        const haystack = `${metadata.title}\n${html}`;
        if (!haystack.toLowerCase().includes(q)) return null;
        return { collection: c, slug, title: metadata.title, status, snippet: buildSnippet(haystack, query) };
      }),
    );
    results.push(...matches.filter((m): m is SearchResult => m !== null));
  }
  return results;
}

export interface ImageSearchResult {
  collection: string;
  slug: string;
  filename: string;
  description: string;
  altText: string;
  status: 'published' | 'draft';
}

/**
 * The remote twin of content-ops.ts::collectImages — every described image
 * across every entry in every collection, drafts included, following the
 * exact same iterate-collections/include-draft-only-branches shape as this
 * module's searchEntries (listPosts for main metadata, readPost for
 * draft-only slugs). Same N+1-fetch cost profile searchEntries already
 * accepts at this product's scale.
 */
async function collectImages(config: GitHubApiConfig, collection?: string): Promise<ImageSearchResult[]> {
  const collections = collection ? [collection] : Object.keys(COLLECTION_SCHEMAS);
  const results: ImageSearchResult[] = [];

  for (const c of collections) {
    const mainPosts = await listPosts(config, c, 'main');
    const mainSlugs = mainPosts.map((p) => p.slug);
    const draftOnlySlugs = (await listDraftBranchSlugs(config, c)).filter((slug) => !mainSlugs.includes(slug));
    const draftEntries = await Promise.all(
      draftOnlySlugs.map(async (slug) => ({
        slug,
        metadata: (await readPost(config, slug, c, draftBranchName(c, slug))).metadata,
      })),
    );
    const entries: { slug: string; metadata: EntryMetadata; status: 'published' | 'draft' }[] = [
      ...mainPosts.map((p) => ({ slug: p.slug, metadata: p.metadata, status: 'published' as const })),
      ...draftEntries.map((e) => ({ slug: e.slug, metadata: e.metadata, status: 'draft' as const })),
    ];

    for (const { slug, metadata, status } of entries) {
      for (const [filename, desc] of Object.entries(metadata.images ?? {})) {
        results.push({ collection: c, slug, filename, description: desc.description, altText: desc.altText, status });
      }
    }
  }
  return results;
}

/** Every described image across every entry — the unfiltered list_images. */
export async function listImages(config: GitHubApiConfig, collection?: string): Promise<ImageSearchResult[]> {
  return collectImages(config, collection);
}

/**
 * Grep-shaped substring search over every entry's image descriptions
 * (filename + description + altText), case-insensitive — the remote twin of
 * content-ops.ts::searchImages, same "grep, not fuzzy ranking" posture as
 * searchEntries.
 */
export async function searchImages(
  config: GitHubApiConfig,
  query: string,
  collection?: string,
): Promise<ImageSearchResult[]> {
  const q = query.toLowerCase();
  const all = await collectImages(config, collection);
  return all.filter((img) => `${img.filename}\n${img.description}\n${img.altText}`.toLowerCase().includes(q));
}

export async function createPost(
  config: GitHubApiConfig,
  slug: string,
  html: string,
  metadata: EntryMetadata,
  author?: AuthorIdentity,
  collection = 'blog',
  branch?: string,
): Promise<void> {
  assertValidSlug(slug);
  // Backfill auto-alt-text before validation, same as the local createPost —
  // a filled alt satisfies assertValidHtml's missing-alt gate. See
  // lib/alt-text-backfill.ts; regex-based specifically so it runs in this
  // Worker path, where jsdom can't.
  const finalHtml = backfillAltText(html, metadata.images);
  assertValidHtml(finalHtml);
  assertValidMetadata(metadata);
  assertValidTaxonomyValues(metadata.taxonomyValues, collection, (await readTaxonomies(config)).taxonomies);
  const withDefaults = applySchemaDefaults(collection, metadata);
  branch ??= await resolveWriteBranch(config, collection, slug);

  const htmlPath = entryHtmlPath(collection, slug);
  const jsonPath = entryJsonPath(collection, slug);

  const existing = await getFile(config, htmlPath, branch);
  if (existing) throw new PostExistsError(`Post "${slug}" already exists`);

  try {
    await putFile(config, htmlPath, finalHtml, undefined, branch, `create post: ${slug}`, author);
  } catch (e) {
    // A 409 here means someone else created the same slug between our
    // check above and this write — a genuine (if rare) race, not a bug.
    throw new PostExistsError(`Post "${slug}" already exists (race detected on create): ${e instanceof Error ? e.message : e}`);
  }
  await putFile(
    config,
    jsonPath,
    JSON.stringify(withDefaults, null, 2) + '\n',
    undefined,
    branch,
    `create post: ${slug}`,
    author,
  );
}

export async function editPost(
  config: GitHubApiConfig,
  slug: string,
  updates: { html?: string; metadata?: Partial<EntryMetadata> },
  author?: AuthorIdentity,
  collection = 'blog',
  branch?: string,
): Promise<void> {
  branch ??= await resolveWriteBranch(config, collection, slug);
  await assertSlugEditable(config, collection, slug, branch);

  const htmlPath = entryHtmlPath(collection, slug);
  const jsonPath = entryJsonPath(collection, slug);

  // Fetched once here, outside putFileWithRetry's own (synchronous)
  // merge callback below — can't await inside that closure.
  const { taxonomies } = await readTaxonomies(config);

  if (updates.html !== undefined) {
    // Backfill auto-alt-text before validation, same as the local editPost.
    // The effective images map is the current stored one (whatever addImage/
    // commitImageBytes wrote into index.json) merged with anything this edit
    // provides — fetched here since the html write happens before the json
    // read-modify-write below.
    const currentJson = await getFile(config, jsonPath, branch);
    const currentImages = currentJson ? (JSON.parse(currentJson.content) as EntryMetadata).images : undefined;
    const images = { ...(currentImages ?? {}), ...(updates.metadata?.images ?? {}) };
    const finalHtml = backfillAltText(updates.html, images);
    assertValidHtml(finalHtml);
    await putFileWithRetry(
      config,
      htmlPath,
      branch,
      `edit post: ${slug}`,
      (current) => {
        if (!current) throw new PostNotFoundError(`No post with slug "${slug}"`);
        return finalHtml;
      },
      author,
    );
  }

  await putFileWithRetry(
    config,
    jsonPath,
    branch,
    `edit post: ${slug}`,
    (current) => {
      if (!current) throw new PostNotFoundError(`No post with slug "${slug}"`);
      const currentMetadata = JSON.parse(current.content) as EntryMetadata;
      // Only merge in fields actually provided — same reasoning as
      // content-ops.ts::editPost: an omitted field shouldn't clobber the
      // existing value with an incidental `undefined`.
      const provided = Object.fromEntries(
        Object.entries(updates.metadata ?? {}).filter(([, v]) => v !== undefined),
      );
      const merged = { ...currentMetadata, ...provided };
      assertValidMetadata(merged);
      assertValidTaxonomyValues(merged.taxonomyValues, collection, taxonomies);
      return JSON.stringify(merged, null, 2) + '\n';
    },
    author,
  );
}

export async function deletePost(
  config: GitHubApiConfig,
  slug: string,
  author?: AuthorIdentity,
  collection = 'blog',
  branch?: string,
): Promise<void> {
  assertValidSlug(slug);
  branch ??= await resolveWriteBranch(config, collection, slug);
  await assertSlugEditable(config, collection, slug, branch);

  const htmlPath = entryHtmlPath(collection, slug);
  const jsonPath = entryJsonPath(collection, slug);
  const htmlFile = await getFile(config, htmlPath, branch);
  if (!htmlFile) throw new PostNotFoundError(`No post with slug "${slug}"`);
  const jsonFile = await getFile(config, jsonPath, branch);

  // Unlike content-ops.ts's `git rm -r <dir>` (one commit, whole directory,
  // atomic), the Contents API has no recursive delete — each file is its
  // own commit. List the entry directory and delete everything in it
  // individually; a real, honest behavioral difference from the local
  // implementation, not silently glossed over.
  const dirRes = await gh(config, repoPath(config, `/contents/${collection}/${slug}?ref=${encodeURIComponent(branch)}`));
  const dirEntries = dirRes.ok ? ((await dirRes.json()) as { name: string; path: string; sha: string; type: string }[]) : [];

  await deleteFile(config, htmlPath, htmlFile.sha, branch, `delete post: ${slug}`, author);
  if (jsonFile) await deleteFile(config, jsonPath, jsonFile.sha, branch, `delete post: ${slug}`, author);
  for (const entry of dirEntries) {
    if (entry.type !== 'file' || entry.name === 'index.html' || entry.name === 'index.json') continue;
    await deleteFile(config, entry.path, entry.sha, branch, `delete post: ${slug}`, author);
  }
}

const TOKENS_PATH = 'tokens/tokens.json';

/**
 * Design tokens as data (spec §10 item 12, Style tier) — the GitHub-API
 * twin of content-ops.ts's own readTokens/writeTokens, same fixed
 * pseudo-slug design (`collection: 'tokens', slug: 'tokens'`) reusing
 * createDraftBranch/publish/submitForReview/abandonDraft entirely
 * unmodified, since none of them touch file content directly — only
 * branch/PR mechanics, already generic over any collection+slug pair.
 * See content-ops.ts's own comment for the fuller design rationale
 * (fixed registry, delta-only storage, defaults fallback).
 */
export async function readTokens(config: GitHubApiConfig, branch = 'main'): Promise<TokenSet> {
  const file = await getFile(config, TOKENS_PATH, branch);
  return resolveTokens(file ? (JSON.parse(file.content) as PartialTokenSet) : null);
}

export async function writeTokens(
  config: GitHubApiConfig,
  update: PartialTokenSet,
  author?: AuthorIdentity,
  branch?: string,
): Promise<void> {
  branch ??= await resolveWriteBranch(config, 'tokens', 'tokens');
  await assertSlugEditable(config, 'tokens', 'tokens', branch);
  assertValidTokenUpdate(update);

  await putFileWithRetry(
    config,
    TOKENS_PATH,
    branch,
    'edit tokens',
    (current) => {
      const stored = current ? (JSON.parse(current.content) as PartialTokenSet) : null;
      const merged = mergeTokenUpdate(stored, update);
      return JSON.stringify(merged, null, 2) + '\n';
    },
    author,
  );
}

const NAV_PATH = 'nav/nav.json';

/**
 * Site nav as data — the GitHub-API twin of content-ops.ts's own
 * readNav/writeNav, same fixed pseudo-slug design (`collection: 'nav',
 * slug: 'nav'`) reusing createDraftBranch/publish/submitForReview/
 * abandonDraft entirely unmodified. See lib/nav.ts's own module docstring
 * for the fuller design rationale (free-form list, not a fixed registry;
 * items/cta replace wholesale, not element-by-element).
 */
export async function readNav(config: GitHubApiConfig, branch = 'main'): Promise<NavSet> {
  const file = await getFile(config, NAV_PATH, branch);
  return resolveNav(file ? (JSON.parse(file.content) as PartialNavSet) : null);
}

export async function writeNav(
  config: GitHubApiConfig,
  update: PartialNavSet,
  author?: AuthorIdentity,
  branch?: string,
): Promise<void> {
  branch ??= await resolveWriteBranch(config, 'nav', 'nav');
  await assertSlugEditable(config, 'nav', 'nav', branch);
  assertValidNavUpdate(update);

  await putFileWithRetry(
    config,
    NAV_PATH,
    branch,
    'edit nav',
    (current) => {
      const stored = current ? (JSON.parse(current.content) as PartialNavSet) : null;
      const merged = mergeNavUpdate(stored, update);
      return JSON.stringify(merged, null, 2) + '\n';
    },
    author,
  );
}

const SITE_PATH = 'site/site.json';

/**
 * Global site identity as data — the GitHub-API twin of content-ops.ts's
 * own readSite/writeSite, same fixed pseudo-slug design (`collection:
 * 'site', slug: 'site'`). See lib/site.ts's own module docstring for the
 * fuller design rationale (every field optional, real env-var fallback at
 * the site/build.ts call site).
 */
export async function readSite(config: GitHubApiConfig, branch = 'main'): Promise<SiteConfig> {
  const file = await getFile(config, SITE_PATH, branch);
  return resolveSite(file ? (JSON.parse(file.content) as PartialSiteConfig) : null);
}

export async function writeSite(
  config: GitHubApiConfig,
  update: PartialSiteConfig,
  author?: AuthorIdentity,
  branch?: string,
): Promise<void> {
  branch ??= await resolveWriteBranch(config, 'site', 'site');
  await assertSlugEditable(config, 'site', 'site', branch);
  assertValidSiteUpdate(update);

  await putFileWithRetry(
    config,
    SITE_PATH,
    branch,
    'edit site',
    (current) => {
      const stored = current ? (JSON.parse(current.content) as PartialSiteConfig) : null;
      const merged = mergeSiteUpdate(stored, update);
      return JSON.stringify(merged, null, 2) + '\n';
    },
    author,
  );
}

const PERMISSIONS_PATH = 'permissions/permissions.json';

/**
 * Configurable role-based access control as data — the GitHub-API twin of
 * content-ops.ts's own readPermissions/writePermissions, same fixed
 * pseudo-slug design (`collection: 'permissions', slug: 'permissions'`).
 * See lib/permissions.ts's own module docstring for the fuller design
 * rationale.
 */
export async function readPermissions(config: GitHubApiConfig, branch = 'main'): Promise<PermissionsConfig> {
  const file = await getFile(config, PERMISSIONS_PATH, branch);
  return resolvePermissions(file ? (JSON.parse(file.content) as PartialPermissionsConfig) : null);
}

export async function writePermissions(
  config: GitHubApiConfig,
  update: PartialPermissionsConfig,
  author?: AuthorIdentity,
  branch?: string,
): Promise<void> {
  branch ??= await resolveWriteBranch(config, 'permissions', 'permissions');
  await assertSlugEditable(config, 'permissions', 'permissions', branch);
  assertValidPermissionsUpdate(update);

  await putFileWithRetry(
    config,
    PERMISSIONS_PATH,
    branch,
    'edit permissions',
    (current) => {
      const stored = current ? (JSON.parse(current.content) as PartialPermissionsConfig) : null;
      const merged = mergePermissionsUpdate(stored, update);
      return JSON.stringify(merged, null, 2) + '\n';
    },
    author,
  );
}

const TAXONOMIES_PATH = 'taxonomies/taxonomies.json';

/** The two existing hardcoded relation mechanisms a taxonomy name would otherwise silently shadow — the remote twin of content-ops.ts's own reservedTaxonomyNames. */
function reservedTaxonomyNames(): string[] {
  return ['tags', 'category'];
}

/**
 * User-registrable taxonomies as data — the GitHub-API twin of
 * content-ops.ts's own readTaxonomies/writeTaxonomies, same fixed
 * pseudo-slug design (`collection: 'taxonomies', slug: 'taxonomies'`).
 * See lib/taxonomies.ts's own module docstring for the fuller design
 * rationale.
 */
export async function readTaxonomies(config: GitHubApiConfig, branch = 'main'): Promise<TaxonomiesSet> {
  const file = await getFile(config, TAXONOMIES_PATH, branch);
  return resolveTaxonomies(file ? (JSON.parse(file.content) as PartialTaxonomiesSet) : null);
}

export async function writeTaxonomies(
  config: GitHubApiConfig,
  update: PartialTaxonomiesSet,
  author?: AuthorIdentity,
  branch?: string,
): Promise<void> {
  branch ??= await resolveWriteBranch(config, 'taxonomies', 'taxonomies');
  await assertSlugEditable(config, 'taxonomies', 'taxonomies', branch);
  assertValidTaxonomiesUpdate(update, reservedTaxonomyNames());

  await putFileWithRetry(
    config,
    TAXONOMIES_PATH,
    branch,
    'edit taxonomies',
    (current) => {
      const stored = current ? (JSON.parse(current.content) as PartialTaxonomiesSet) : null;
      const merged = mergeTaxonomiesUpdate(stored, update);
      return JSON.stringify(merged, null, 2) + '\n';
    },
    author,
  );
}

/**
 * The real discoverability surface for taxonomies — the GitHub-API twin
 * of content-ops.ts's own describeTaxonomies. Reuses listPosts (already
 * fetches every entry's metadata per collection) rather than a second
 * fetch mechanism — same cost profile searchEntries already accepts for
 * a full-collection scan.
 */
export async function describeTaxonomies(config: GitHubApiConfig): Promise<{ taxonomies: (Taxonomy & { valuesInUse: string[] })[] }> {
  const { taxonomies } = await readTaxonomies(config);
  const described = await Promise.all(
    taxonomies.map(async (t) => {
      const perCollection = await Promise.all(t.collections.map((c) => listPosts(config, c)));
      const values = new Set<string>();
      for (const posts of perCollection) {
        for (const { metadata } of posts) {
          const v = metadata.taxonomyValues?.[t.name];
          if (v === undefined) continue;
          for (const one of Array.isArray(v) ? v : [v]) values.add(one);
        }
      }
      return { ...t, valuesInUse: [...values].sort() };
    }),
  );
  return { taxonomies: described };
}

const COLLECTIONS_PATH = 'collections/collections.json';

/** Every name already spoken for — the remote twin of content-ops.ts's own reservedCollectionNames. */
function reservedCollectionNames(): string[] {
  return [...Object.keys(COLLECTION_SCHEMAS), 'tokens', 'nav', 'collections', 'site', 'permissions', 'taxonomies'];
}

/**
 * User-registrable collections as data — the GitHub-API twin of
 * content-ops.ts's own readCollections/writeCollections, same fixed
 * pseudo-slug design (`collection: 'collections', slug: 'collections'`)
 * reusing createDraftBranch/publish/submitForReview/abandonDraft entirely
 * unmodified. See lib/collections.ts's own module docstring for the
 * fuller design rationale.
 */
export async function readCollections(config: GitHubApiConfig, branch = 'main'): Promise<CollectionsSet> {
  const file = await getFile(config, COLLECTIONS_PATH, branch);
  return resolveCollections(file ? (JSON.parse(file.content) as PartialCollectionsSet) : null);
}

export async function writeCollections(
  config: GitHubApiConfig,
  update: PartialCollectionsSet,
  author?: AuthorIdentity,
  branch?: string,
): Promise<void> {
  branch ??= await resolveWriteBranch(config, 'collections', 'collections');
  await assertSlugEditable(config, 'collections', 'collections', branch);
  assertValidCollectionsUpdate(update, reservedCollectionNames());

  await putFileWithRetry(
    config,
    COLLECTIONS_PATH,
    branch,
    'edit collections',
    (current) => {
      const stored = current ? (JSON.parse(current.content) as PartialCollectionsSet) : null;
      const merged = mergeCollectionsUpdate(stored, update);
      return JSON.stringify(merged, null, 2) + '\n';
    },
    author,
  );
}

/**
 * The Worker-compatible twin of lib/content-ops-remote-images.ts::addImage
 * — that one needs `sharp` (native addon, can't run in a Worker) to
 * decode/re-encode/strip-metadata; this one can't do any of that, so it
 * doesn't try to. Design direction from spec item 15's 2026-07-22
 * brainstorm: fetch the bytes server-side and commit them into the post's
 * directory exactly as if uploaded — the *existing* Node-side build
 * pipeline (site/images.ts, unchanged) already independently re-derives
 * width/height and generates resized avif/webp/jpeg variants from
 * whatever raw bytes it finds at build time, regardless of how they got
 * there, so nothing about the served, optimized output depends on
 * anything happening here.
 *
 * EXIF/GPS metadata stripping (2026-07-26, real gap found live via field
 * feedback): commitImageBytes below runs stripImageMetadata
 * (content-validation.ts) — a pure-JS, no-sharp, format-specific strip —
 * on the exact bytes about to be committed, closing what used to be a
 * real, honestly-documented gap versus the sharp-backed local upload
 * path (processImageUpload's re-encode strips this as a side effect of
 * decoding). Same size cap (`MAX_IMAGE_BYTES`) and filename validation
 * the local path uses, plus magic-byte format sniffing
 * (`sniffImageFormat`, content-validation.ts) catching the same "claims
 * .png, is actually a JPEG" class of mistake processImageUpload's real
 * decode would also catch.
 */
/**
 * Shared by addImageFromUrl and addImageFromData below — everything past
 * "here are the raw bytes and the target filename" is identical
 * regardless of how those bytes arrived. Same size cap, same magic-byte
 * sniff-and-match, same Contents API commit.
 */
async function commitImageBytes(
  config: GitHubApiConfig,
  slug: string,
  filename: string,
  buffer: Uint8Array,
  sourceDescription: string,
  author?: AuthorIdentity,
  collection = 'blog',
  branch = 'main',
): Promise<{ filename: string; bytes: number }> {
  assertValidSlug(slug);
  assertValidImageFilename(filename);
  const existing = await getFile(config, entryHtmlPath(collection, slug), branch);
  if (!existing) throw new PostNotFoundError(`No post with slug "${slug}" to attach an image to`);
  await assertSlugEditable(config, collection, slug, branch);

  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new ContentValidationError(`${sourceDescription} is ${buffer.byteLength} bytes, over the ${MAX_IMAGE_BYTES}-byte limit`);
  }

  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  const expectedFormat = ext === 'png' ? 'png' : ext === 'webp' ? 'webp' : 'jpeg';
  const sniffed = sniffImageFormat(buffer);
  if (!sniffed) throw new ContentValidationError(`${sourceDescription} doesn't look like a PNG, JPEG, or WEBP image`);
  if (sniffed !== expectedFormat) {
    throw new ContentValidationError(`"${filename}" claims to be ${expectedFormat} but ${sourceDescription.toLowerCase()} looks like ${sniffed}`);
  }

  // Closes a real gap this function's own module docstring named as
  // open, worthwhile follow-up: without a sharp re-encode available in a
  // Worker, a URL/base64-sourced photo previously committed with its
  // EXIF/GPS metadata permanently intact in git history. stripImageMetadata
  // is a pure-JS/no-sharp format-specific strip (content-validation.ts),
  // run on the exact bytes about to be committed — same "committed source
  // shouldn't carry it at all" bar the local upload path already meets,
  // not just relying on the separate build-time sharp pipeline (which
  // strips metadata from the *served* responsive variants regardless, but
  // never touches the raw source file sitting in git history).
  const scrubbed = stripImageMetadata(buffer, sniffed);

  const imagePath = `${collection}/${slug}/${filename}`;
  const current = await getFile(config, imagePath, branch);
  const putRes = await gh(config, repoPath(config, `/contents/${imagePath}`), {
    method: 'PUT',
    body: JSON.stringify({
      message: `${current ? 'update' : 'add'} image: ${imagePath}`,
      content: b64encodeBytes(scrubbed),
      branch,
      ...(current ? { sha: current.sha } : {}),
      ...authorParams(author),
    }),
  });
  if (!putRes.ok) {
    throw new Error(`PUT ${imagePath} failed: HTTP ${putRes.status} ${JSON.stringify(await ghJson(putRes))}`);
  }

  // After the image commit succeeds, generate a description + alt text and
  // merge it into index.json (if a key is configured). The Worker twin of
  // content-ops.ts::maybeDescribeAndStore — same "never fail the upload"
  // rule: any error here (missing key, network, bad key, rate limit,
  // malformed response) is swallowed, the image is already committed.
  await maybeDescribeAndStoreRemote(config, collection, slug, filename, scrubbed, sniffed, author, branch);

  return { filename, bytes: scrubbed.byteLength };
}

/**
 * Best-effort description enrichment for a just-committed image, remote
 * side. Merges into index.json via putFileWithRetry — the same retry-safe
 * read-modify-write shape editPost uses for its own metadata merge, so a
 * concurrent write to the same index.json can't clobber the description (or
 * vice versa). Fully swallowed on any failure; the image upload has already
 * succeeded by the time this runs. No local override seam here (see
 * describe-image.ts's comment on the Worker constraint) — describeImage is
 * imported directly.
 */
async function maybeDescribeAndStoreRemote(
  config: GitHubApiConfig,
  collection: string,
  slug: string,
  filename: string,
  bytes: Uint8Array,
  format: 'png' | 'jpeg' | 'webp',
  author: AuthorIdentity | undefined,
  branch: string,
): Promise<void> {
  try {
    const apiKey = (await readSite(config, branch)).imageDescriptionApiKey;
    if (!apiKey) return;
    const result = await describeImage(bytes, mimeTypeForImageFormat(format), apiKey);
    if (!result) return;
    await putFileWithRetry(
      config,
      entryJsonPath(collection, slug),
      branch,
      `describe image: ${collection}/${slug}/${filename}`,
      (current) => {
        // No index.json means the entry vanished under us mid-upload — bail
        // by throwing; the outer catch swallows it and the image still
        // committed fine.
        if (!current) throw new PostNotFoundError(`No index.json for "${slug}"`);
        const metadata = JSON.parse(current.content) as EntryMetadata;
        metadata.images = { ...(metadata.images ?? {}), [filename]: result };
        return JSON.stringify(metadata, null, 2) + '\n';
      },
      author,
    );
  } catch {
    // Never fail the upload — enrichment is a nice-to-have, not a gate.
  }
}

export async function addImageFromUrl(
  config: GitHubApiConfig,
  slug: string,
  imageUrl: string,
  filename: string,
  author?: AuthorIdentity,
  collection = 'blog',
  branch = 'main',
): Promise<{ filename: string; bytes: number }> {
  let res: Response;
  try {
    // Same real reason every other fetch() in this module sets this
    // explicitly: some hosts reject requests with no User-Agent at all,
    // and Workers' fetch (unlike Node's) supplies no default.
    res = await fetch(imageUrl, { headers: { 'User-Agent': 'carapace-mcp-remote' } });
  } catch (e) {
    throw new ContentValidationError(`Could not fetch "${imageUrl}": ${e instanceof Error ? e.message : e}`);
  }
  if (!res.ok) throw new ContentValidationError(`Fetching "${imageUrl}" returned HTTP ${res.status}`);

  const contentLength = res.headers.get('content-length');
  if (contentLength && Number(contentLength) > MAX_IMAGE_BYTES) {
    throw new ContentValidationError(`Image at "${imageUrl}" is ${contentLength} bytes, over the ${MAX_IMAGE_BYTES}-byte limit`);
  }
  const buffer = new Uint8Array(await res.arrayBuffer());
  return commitImageBytes(config, slug, filename, buffer, `Image at "${imageUrl}"`, author, collection, branch);
}

// Deliberately much smaller than MAX_IMAGE_BYTES (10MB) — this path's
// bytes travel as a base64 string inside an MCP tool call argument, which
// counts against the conversation's own context/token budget in a way a
// URL fetch or a direct-to-R2 browser upload never does. Started at 4MB
// (a conservative guess — Anthropic's exact tool-call size ceilings
// aren't published precisely enough to target exactly), lowered to 1MB
// the same day after real usage: a live test found a ~1MB base64 payload
// (from a ~750KB photo) already impractically slow to produce, because
// the model has to generate that entire string as literal output text to
// make the call at all — a genuinely different, much more expensive
// operation than "reference a URL," not just a bigger version of it. The
// cap sits at the edge of what real testing showed was already too slow,
// not comfortably above it. Anything at or near this size should go
// through addImageFromUrl or the workers/image-upload paste page instead,
// both of which have no such ceiling at all.
const MAX_INLINE_BASE64_IMAGE_BYTES = 1 * 1024 * 1024;

export async function addImageFromData(
  config: GitHubApiConfig,
  slug: string,
  base64Data: string,
  filename: string,
  author?: AuthorIdentity,
  collection = 'blog',
  branch = 'main',
): Promise<{ filename: string; bytes: number }> {
  // A full data: URI (data:image/png;base64,AAAA...) is accepted as a
  // convenience — a base64-encoding shell command's output is sometimes
  // wrapped this way — but only the payload after the comma is decoded.
  const commaIndex = base64Data.indexOf(',');
  const payload = base64Data.startsWith('data:') && commaIndex !== -1 ? base64Data.slice(commaIndex + 1) : base64Data;

  let buffer: Uint8Array;
  try {
    buffer = b64decodeBytes(payload);
  } catch (e) {
    throw new ContentValidationError(`Could not decode base64 image data: ${e instanceof Error ? e.message : e}`);
  }
  if (buffer.byteLength > MAX_INLINE_BASE64_IMAGE_BYTES) {
    throw new ContentValidationError(
      `Image data is ${buffer.byteLength} bytes, over the ${MAX_INLINE_BASE64_IMAGE_BYTES}-byte limit for inline uploads. ` +
        `Use add_image_url instead (fetch it from a URL, or use the image-upload paste page) — that path has no size ceiling.`,
    );
  }
  return commitImageBytes(config, slug, filename, buffer, 'Provided image data', author, collection, branch);
}

export async function createDraftBranch(config: GitHubApiConfig, slug: string, collection = 'blog'): Promise<string> {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (await branchExists(config, branch)) {
    const info = await branchInfo(config, branch);
    throw new PostLockedError(
      `Post "${slug}" is already checked out on ${branch}${info ? ` (last touched by ${info.author} at ${info.date})` : ''}. Use that branch, or abandonDraft("${slug}") to release it.`,
    );
  }
  const mainRef = await gh(config, repoPath(config, '/git/ref/heads/main'));
  if (!mainRef.ok) throw new Error(`Could not read main ref: HTTP ${mainRef.status}`);
  const mainBody = (await mainRef.json()) as { object: { sha: string } };
  const res = await gh(config, repoPath(config, '/git/refs'), {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: mainBody.object.sha }),
  });
  if (!res.ok) throw new Error(`Could not create branch ${branch}: HTTP ${res.status} ${JSON.stringify(await ghJson(res))}`);
  return branch;
}

export async function abandonDraft(config: GitHubApiConfig, slug: string, collection = 'blog'): Promise<void> {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!(await branchExists(config, branch))) throw new PostNotFoundError(`No draft branch for "${slug}"`);
  const res = await gh(config, repoPath(config, `/git/refs/heads/${branch}`), { method: 'DELETE' });
  if (!res.ok) throw new Error(`Could not delete branch ${branch}: HTTP ${res.status}`);
}

/**
 * Takes the hook URL explicitly rather than reading `process.env` (unlike
 * content-ops.ts's Node-only twin) — `process` doesn't exist in the
 * Workers runtime this function actually runs in, confirmed live via a
 * real publish() call throwing "process is not defined" before this fix.
 * Same "not configured" error shape as the local version either way.
 */
export async function revalidate(hookUrl: string | undefined): Promise<void> {
  if (!hookUrl) throw new Error('CLOUDFLARE_DEPLOY_HOOK_URL is not configured');
  const res = await fetch(hookUrl, { method: 'POST' });
  if (!res.ok) throw new Error(`Deploy hook responded with ${res.status} ${res.statusText}`);
}

export interface DeployStatus {
  status: string; // Cloudflare's own stage status: success/failure/canceled/building/deploying/queued/idle
  url: string;
  createdOn: string;
  modifiedOn: string;
}

/**
 * The Worker-safe twin of content-ops.ts's deployStatus() — same
 * Cloudflare API call, same response shape, just reading its three
 * required values from `config` instead of `process.env` (Workers have
 * no `process`; see GitHubApiConfig's own comment on these fields).
 */
export async function deployStatus(config: GitHubApiConfig): Promise<DeployStatus> {
  const { cloudflareApiToken: token, cloudflareAccountId: accountId, cloudflarePagesProject: project } = config;
  if (!token || !accountId || !project) {
    throw new Error(
      'CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_PAGES_PROJECT are all required for deploy_status',
    );
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${project}/deployments?per_page=1`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) {
    throw new Error(`Cloudflare API error: HTTP ${res.status} ${await res.text()}`);
  }

  const body = (await res.json()) as {
    result: Array<{
      url: string;
      created_on: string;
      modified_on: string;
      latest_stage?: { status: string };
    }>;
  };
  const deployment = body.result[0];
  if (!deployment) throw new Error(`No deployments found for Pages project "${project}"`);

  return {
    status: deployment.latest_stage?.status ?? 'unknown',
    url: deployment.url,
    createdOn: deployment.created_on,
    modifiedOn: deployment.modified_on,
  };
}

/**
 * Finds the slug's already-open PR if `submitForReview` already opened one
 * (idempotent — publishing after a review doesn't open a duplicate), else
 * opens a fresh one. One shared primitive behind both `publish` and
 * `submitForReview` below, so "submit for review, then later publish" and
 * "just publish" both end up going through the exact same PR either way.
 */
async function findOrCreatePullRequest(
  config: GitHubApiConfig,
  branch: string,
  slug: string,
): Promise<{ number: number; htmlUrl: string }> {
  const listRes = await gh(config, repoPath(config, `/pulls?head=${config.owner}:${branch}&state=open`));
  if (listRes.ok) {
    const prs = (await listRes.json()) as { number: number; html_url: string }[];
    if (prs.length > 0) return { number: prs[0].number, htmlUrl: prs[0].html_url };
  }
  const createRes = await gh(config, repoPath(config, '/pulls'), {
    method: 'POST',
    body: JSON.stringify({ title: `Publish: ${slug}`, head: branch, base: 'main' }),
  });
  if (!createRes.ok) {
    throw new Error(`Failed to open PR for "${branch}": HTTP ${createRes.status} ${JSON.stringify(await ghJson(createRes))}`);
  }
  const pr = (await createRes.json()) as { number: number; html_url: string };
  return { number: pr.number, htmlUrl: pr.html_url };
}

/**
 * PUT /pulls/{number}/merge — verified directly against a real conflict
 * (2026-07-22, not assumed): a genuine content conflict comes back as a
 * clean `405 "Pull Request has merge conflicts"`, the PR-API's equivalent
 * of the direct Merges API's `409` this project already trusted. Same
 * MergeConflictError either way, so callers never need to know which
 * underlying endpoint actually ran.
 */
async function mergePullRequest(config: GitHubApiConfig, prNumber: number, slug: string): Promise<void> {
  const res = await gh(config, repoPath(config, `/pulls/${prNumber}/merge`), { method: 'PUT', body: JSON.stringify({}) });
  if (res.status === 405) {
    const body = await ghJson(res);
    throw new MergeConflictError(
      `Publishing "${slug}" conflicts with changes already on main: ${JSON.stringify(body)}. Resolve manually (fetch both versions, reconcile, recommit to the draft branch) and retry.`,
    );
  }
  if (!res.ok) {
    throw new Error(`Merge failed: HTTP ${res.status} ${JSON.stringify(await ghJson(res))}`);
  }
}

/**
 * Opens (or reuses) a PR and merges it immediately — PR + merge is the
 * only mechanism now, not an alternate mode (real design decision,
 * 2026-07-22: git-native PR/merge primitives always, but still one call
 * that results in live content by default, so nothing about the calling
 * experience changes). This is deliberately scoped to *this* file only —
 * content-ops.ts (the local git-CLI implementation) keeps its own
 * `direct`/`pr` mode choice, because unlike this GitHub-API-backed module
 * (which always needs network access to GitHub regardless), the local
 * server's direct mode has no such dependency at all and is what keeps
 * fully-offline solo use working — collapsing that down to PR-only there
 * would remove a real capability, not just rename one.
 */
export async function publish(
  config: GitHubApiConfig,
  slug: string,
  collection = 'blog',
  revalidateNow = true,
): Promise<{ revalidated: boolean; revalidateSkipped?: boolean; revalidateError?: string; prUrl: string }> {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!(await branchExists(config, branch))) throw new PostNotFoundError(`No draft branch for "${slug}" to publish`);

  const { number, htmlUrl } = await findOrCreatePullRequest(config, branch, slug);
  await mergePullRequest(config, number, slug);

  const deleteRes = await gh(config, repoPath(config, `/git/refs/heads/${branch}`), { method: 'DELETE' });
  if (!deleteRes.ok) {
    // The publish itself already succeeded — a failed branch cleanup is
    // real but secondary, same "don't make the whole call look failed"
    // stance as a failed revalidate below.
    console.warn(`publish("${slug}"): merged successfully but failed to delete branch ${branch}: HTTP ${deleteRes.status}`);
  }

  // See content-ops.ts's own publish() comment — same batch-publish
  // pattern, same reason.
  if (!revalidateNow) {
    return { revalidated: false, revalidateSkipped: true, prUrl: htmlUrl };
  }

  try {
    await revalidate(config.deployHookUrl);
    return { revalidated: true, prUrl: htmlUrl };
  } catch (e) {
    return { revalidated: false, revalidateError: e instanceof Error ? e.message : String(e), prUrl: htmlUrl };
  }
}

/**
 * The deliberate slower path (spec §10 sequencing note item 2, WordPress's
 * own "Submit for Review" terminology): opens a PR and stops there, no
 * merge. A later `publish` call on the same slug reuses this exact PR
 * (`findOrCreatePullRequest` above) rather than opening a second one.
 */
export async function submitForReview(
  config: GitHubApiConfig,
  slug: string,
  collection = 'blog',
): Promise<{ prUrl: string }> {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!(await branchExists(config, branch))) throw new PostNotFoundError(`No draft branch for "${slug}" to submit for review`);
  const { htmlUrl } = await findOrCreatePullRequest(config, branch, slug);
  return { prUrl: htmlUrl };
}

/**
 * Simplified from content-ops.ts's version: in the remote model, branches
 * already live server-side the moment they're created (createDraftBranch
 * IS the push, there's no separate local-only state) — so preview just
 * confirms the branch exists and returns its name.
 */
/**
 * The remote twin of content-ops.ts's own preview() — same "omit `url`
 * rather than guess one" posture when previewWorkerUrl isn't configured.
 * Real gap found live (2026-07-26 field feedback): this had never gotten
 * the same fix the local server's preview() already had, so every remote
 * preview() call returned only a branch name — a whole post's worth of
 * components (cards, carousels, fractional columns, a video embed) got
 * written and published completely blind, with no way to confirm any of
 * it actually rendered right before it went live.
 */
export async function preview(
  config: GitHubApiConfig,
  slug: string,
  collection = 'blog',
): Promise<{ branch: string; url?: string }> {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!(await branchExists(config, branch))) throw new PostNotFoundError(`No draft branch for "${slug}"`);
  const workerUrl = config.previewWorkerUrl;
  const url = workerUrl ? `${workerUrl.replace(/\/$/, '')}/draft/${collection}/${slug}` : undefined;
  return url ? { branch, url } : { branch };
}

/**
 * Undoes a delete — reads the post's html/metadata as they existed in
 * the commit right before the delete and recreates it via createPost,
 * rather than reinventing existence/validation/schema-default logic here.
 * Real, live-history difference from a typical database-backed CMS: git
 * already keeps every deleted version permanently recoverable, this just
 * surfaces that as a real callable action instead of a fact you'd need to
 * already know to go dig `git log` for (spec §10 item 9's own note; the
 * concrete trigger was hitting a competitor's hard-delete-only
 * behavior).
 *
 * Scoped to `main` only, not "wherever the delete happened" — deletePost
 * itself only ever runs against an unlocked slug (assertSlugEditable), so
 * in the normal flow a delete lands on main. A delete somehow executed
 * against a draft branch (there's no product path that does this today)
 * is out of scope here, same as it would be for a human trying to
 * reconstruct it by hand.
 */
export async function restorePost(
  config: GitHubApiConfig,
  slug: string,
  author?: AuthorIdentity,
  collection = 'blog',
): Promise<void> {
  assertValidSlug(slug);
  const htmlPath = entryHtmlPath(collection, slug);
  const jsonPath = entryJsonPath(collection, slug);

  const existing = await getFile(config, htmlPath, 'main');
  if (existing) throw new PostExistsError(`Post "${slug}" already exists — nothing to restore`);

  // html and index.json are always written as two separate commits (see
  // createPost/editPost/deletePost) — a real bug found by the realtest
  // suite here: resolving one "prior commit" and reading both files at
  // that same sha assumed they were staggered together, but the commit
  // right before html's own last change and the commit right before
  // json's own last change are frequently different shas (e.g. right
  // after createPost, html's own history starts one commit earlier than
  // json's does, since json is committed second). Resolving each file's
  // prior version independently is what actually matches "undo the last
  // change to each file," which is the real semantics restorePost wants.
  const [priorHtmlSha, priorJsonSha] = await Promise.all([
    previousCommitForPath(config, htmlPath, 'main'),
    previousCommitForPath(config, jsonPath, 'main'),
  ]);
  if (!priorHtmlSha || !priorJsonSha) throw new PostNotFoundError(`No prior version of "${slug}" found in git history to restore`);

  const priorHtml = await getFile(config, htmlPath, priorHtmlSha);
  const priorJson = await getFile(config, jsonPath, priorJsonSha);
  if (!priorHtml || !priorJson) {
    throw new PostNotFoundError(`Found history for "${slug}" but its content or metadata is missing at that commit — cannot restore`);
  }
  await createPost(config, slug, priorHtml.content, JSON.parse(priorJson.content) as EntryMetadata, author, collection, 'main');
}

/**
 * Undoes the most recent publish for a slug: reads content as it existed
 * one commit before the latest change to main, then runs that content back
 * through the exact same locked draft-branch -> PR -> merge pipeline any
 * other publish uses, rather than writing straight to main outside review
 * (spec §10 item 9's "rollback = revert the PR" design — implemented by
 * reusing the existing edit/publish primitives against historical content
 * rather than a bespoke git-revert-diff mechanism, same
 * rides-existing-primitives instinct as the rest of this module).
 *
 * Scoped to html + metadata only, matching what publish() itself
 * changes — does not attempt to also revert images added in the version
 * being rolled back (addImage is a deliberately separate concern, same
 * split as elsewhere in this module).
 */
export async function rollbackContent(
  config: GitHubApiConfig,
  slug: string,
  author?: AuthorIdentity,
  collection = 'blog',
): Promise<{ revalidated: boolean; revalidateError?: string; prUrl: string; rolledBackTo: string }> {
  assertValidSlug(slug);
  const htmlPath = entryHtmlPath(collection, slug);
  const jsonPath = entryJsonPath(collection, slug);

  const [currentHtml, currentJson] = await Promise.all([getFile(config, htmlPath, 'main'), getFile(config, jsonPath, 'main')]);
  if (!currentHtml || !currentJson) throw new PostNotFoundError(`No post with slug "${slug}" to roll back`);

  // html and index.json each get their own independent "commit right
  // before its own last change" — a real bug found by the realtest suite:
  // when the version being rolled back only actually changed one of the
  // two files (e.g. an edit that touched html but left metadata
  // untouched), the unchanged file genuinely has no distinct prior commit
  // at all — its current content already is what it was before too.
  // Requiring *both* to have independent history (as an earlier version
  // of this function did) incorrectly refused to roll back in exactly
  // that common case. Only refusing when *neither* file has changed since
  // creation (nothing has ever been published over) is what actually
  // matches "is there an earlier version to roll back to."
  const [priorHtmlSha, priorJsonSha] = await Promise.all([
    previousCommitForPath(config, htmlPath, 'main'),
    previousCommitForPath(config, jsonPath, 'main'),
  ]);
  if (!priorHtmlSha && !priorJsonSha) throw new PostNotFoundError(`"${slug}" has no earlier published version to roll back to`);

  const priorHtml = priorHtmlSha ? await getFile(config, htmlPath, priorHtmlSha) : currentHtml;
  const priorJson = priorJsonSha ? await getFile(config, jsonPath, priorJsonSha) : currentJson;
  if (!priorHtml || !priorJson) {
    throw new PostNotFoundError(`Found history for "${slug}" but its content or metadata is missing at that commit — cannot roll back`);
  }

  const branch = await createDraftBranch(config, slug, collection);
  await editPost(
    config,
    slug,
    { html: priorHtml.content, metadata: JSON.parse(priorJson.content) as EntryMetadata },
    author,
    collection,
    branch,
  );
  const result = await publish(config, slug, collection);
  return { ...result, rolledBackTo: priorHtmlSha ?? priorJsonSha! };
}
