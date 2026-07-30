import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { EntryMetadata } from './posts.ts';
import { getAllTaxonomyValues } from './posts.ts';
import { contentRepoDir, collectionDir, entryDir, entryHtmlPath, entryJsonPath } from './content-paths.ts';
import {
  assertValidSlug,
  assertValidHtml,
  assertValidMetadata,
  ContentValidationError,
  PostNotFoundError,
  PostExistsError,
  PostLockedError,
} from './content-validation.ts';
import { IMAGE_FILENAME_PATTERN, processImageUpload } from './image-validation.ts';
import { backfillAltText } from './alt-text-backfill.ts';
import { mimeTypeForFilename } from './describe-image.ts';
import { resolveOverridableModule } from '../site/resolve-override.ts';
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
  resolveTaxonomies,
  mergeTaxonomiesUpdate,
  assertValidTaxonomiesUpdate,
  assertValidTaxonomyValues,
  type TaxonomiesSet,
  type PartialTaxonomiesSet,
  type Taxonomy,
} from './taxonomies.ts';
import {
  resolveCollections,
  mergeCollectionsUpdate,
  assertValidCollectionsUpdate,
  type CollectionsSet,
  type PartialCollectionsSet,
} from './collections.ts';

// Re-exported so existing importers (lib/content-ops.test.ts,
// scripts/content-cli.ts) don't need to change where they import these
// from — the actual definitions live in content-validation.ts and
// image-validation.ts (split in two so Worker-bound consumers of the
// former never bundle sharp just because it's used by the latter),
// shared with content-ops-remote.ts.
export { IMAGE_FILENAME_PATTERN, ContentValidationError, PostNotFoundError, PostExistsError, PostLockedError };

export interface AuthorIdentity {
  name: string;
  email: string;
}

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: contentRepoDir(), encoding: 'utf8' }).trim();
}

function commit(message: string, author?: AuthorIdentity): void {
  const args = ['commit', '-m', message];
  if (author) args.push('--author', `${author.name} <${author.email}>`);
  git(args);
}

function postExists(collection: string, slug: string): boolean {
  return fs.existsSync(entryHtmlPath(collection, slug));
}

/** `draft/<collection>/<slug>` — collection-qualified because slugs are only unique per collection, not repo-wide. */
export function draftBranchName(collection: string, slug: string): string {
  return `draft/${collection}/${slug}`;
}

function branchExists(name: string): boolean {
  try {
    git(['rev-parse', '--verify', '--quiet', `refs/heads/${name}`]);
    return true;
  } catch {
    return false;
  }
}

function remoteBranchExists(name: string): boolean {
  if (!hasRemote('origin')) return false;
  return git(['ls-remote', '--heads', 'origin', name]).length > 0;
}

/**
 * Every slug with an active `draft/<collection>/*` branch — local or
 * remote-only (pushed via `preview()`/`publish(..., 'pr')` but not yet
 * fetched locally) — deduped by slug. Needed because a brand-new post
 * drafted straight on its own branch has no entry on `main` at all until
 * it's merged; without this, "what's waiting for review" would silently
 * miss exactly the posts most likely to still be under review.
 *
 * The remote check degrades to "no remote-only slugs" rather than throwing
 * when `origin` is configured but unreachable — a listing tool shouldn't go
 * fully dark over a transient remote issue, matching the same
 * no-remote-is-fine precedent as `pushIfOnMain`/`remoteBranchExists`.
 */
function listDraftBranchSlugs(collection: string): string[] {
  const prefix = `draft/${collection}/`;
  const local = git(['for-each-ref', '--format=%(refname:short)', `refs/heads/${prefix}`])
    .split('\n')
    .filter(Boolean);

  let remote: string[] = [];
  if (hasRemote('origin')) {
    try {
      remote = git(['ls-remote', '--heads', 'origin', `${prefix}*`])
        .split('\n')
        .filter(Boolean)
        .map((line) => line.split('\t')[1].replace(/^refs\/heads\//, ''));
    } catch {
      remote = [];
    }
  }

  return [...new Set([...local, ...remote].map((branch) => branch.slice(prefix.length)))];
}

/**
 * Slugs that exist on `main`, read via git plumbing rather than
 * `listSlugs()`'s filesystem scan — the working tree can be sitting on a
 * draft branch (created by `createDraftBranch` and left there across
 * separate MCP tool calls), so a filesystem read reflects whatever's
 * currently checked out, not `main` specifically. `listPosts` needs the
 * real canonical state regardless of ambient checkout position.
 */
function listMainSlugs(collection: string): string[] {
  let output: string;
  try {
    output = git(['ls-tree', '-r', '--name-only', 'main', '--', collection]);
  } catch {
    return [];
  }
  return output
    .split('\n')
    .filter((line) => line.endsWith('/index.html'))
    .map((line) => line.slice(collection.length + 1, -'/index.html'.length));
}

function readMetadataFromRef(ref: string, collection: string, slug: string): EntryMetadata {
  return JSON.parse(git(['show', `${ref}:${collection}/${slug}/index.json`])) as EntryMetadata;
}

/**
 * Soft sole-writer enforcement (spec §5.5): if MCP_PUSH_TOKEN is set, pushes
 * authenticate as that token rather than whatever ambient git credentials the
 * process has, so the MCP server can push independently of a human's own
 * git setup. Swaps the `origin` URL in only for the duration of `fn`, so
 * remote-tracking refs stay correct rather than pushing to an ad hoc URL.
 * Falls back to ambient credentials (e.g. a human running the CLI directly)
 * when unset. This is *not* real access-control enforcement — see §5.5 for
 * why that needs a separate bot identity (Phase 5), not just a token.
 */
function withPushAuth<T>(fn: () => T): T {
  const token = process.env.MCP_PUSH_TOKEN;
  if (!token) return fn();

  const originalUrl = git(['remote', 'get-url', 'origin']);
  if (!originalUrl.startsWith('https://')) return fn();

  const authedUrl = originalUrl.replace('https://', `https://x-access-token:${token}@`);
  git(['remote', 'set-url', 'origin', authedUrl]);
  try {
    return fn();
  } finally {
    git(['remote', 'set-url', 'origin', originalUrl]);
  }
}

function hasRemote(name: string): boolean {
  try {
    git(['remote', 'get-url', name]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Pushes local `main` to `origin main`, but only when the working tree is
 * actually on `main` right now — a draft branch's commits must stay local
 * until `publish` merges + pushes them. No-ops when there's no remote (solo,
 * purely-local setups) rather than throwing on every write.
 */
function pushIfOnMain(): void {
  if (currentBranch() !== 'main') return;
  if (!hasRemote('origin')) return;
  withPushAuth(() => git(['push', 'origin', 'main']));
}

function draftBranchInfo(
  collection: string,
  slug: string,
): { author: string; date: string } | null {
  const branch = draftBranchName(collection, slug);
  if (!branchExists(branch)) return null;
  const [author, date] = git(['log', '-1', '--format=%an <%ae>|%aI', branch]).split('|');
  return { author, date };
}

function assertSlugEditable(collection: string, slug: string): void {
  const branch = draftBranchName(collection, slug);
  if (branchExists(branch) && currentBranch() !== branch) {
    const info = draftBranchInfo(collection, slug)!;
    throw new PostLockedError(
      `Post "${slug}" has an active draft on ${branch} (last touched by ${info.author} at ${info.date}). Edit that branch instead, or abandonDraft("${slug}") to release it.`,
    );
  }
}

/**
 * Lists every post, published or still in flight, each with its editorial
 * status (spec §10 Phase 2 item 10) derived live from git/PR reality rather
 * than a stored field. Covers both posts already on `main` and brand-new
 * posts that only exist on a `draft/<collection>/*` branch so far — the
 * latter would otherwise be invisible to "what's waiting for review?".
 */
export async function listPosts(
  collection = 'blog',
): Promise<{ slug: string; metadata: EntryMetadata; status: EditorialStatus }[]> {
  const mainSlugs = listMainSlugs(collection);
  const draftOnlySlugs = listDraftBranchSlugs(collection).filter((slug) => !mainSlugs.includes(slug));

  const entries = [
    ...mainSlugs.map((slug) => ({ slug, metadata: readMetadataFromRef('main', collection, slug) })),
    ...draftOnlySlugs.map((slug) => ({
      slug,
      metadata: readMetadataFromRef(draftBranchName(collection, slug), collection, slug),
    })),
  ];

  return Promise.all(
    entries.map(async ({ slug, metadata }) => ({
      slug,
      metadata,
      status: await editorialStatus(collection, slug, metadata),
    })),
  );
}

export function readPost(
  slug: string,
  collection = 'blog',
): { html: string; metadata: EntryMetadata } {
  assertValidSlug(slug);
  if (!postExists(collection, slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);
  return {
    html: fs.readFileSync(entryHtmlPath(collection, slug), 'utf8'),
    metadata: JSON.parse(fs.readFileSync(entryJsonPath(collection, slug), 'utf8')) as EntryMetadata,
  };
}

function readHtmlFromRef(ref: string, collection: string, slug: string): string {
  return git(['show', `${ref}:${collection}/${slug}/index.html`]);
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
 * Grep-shaped full-text search across every entry in every registered
 * collection, including drafts not yet merged to main — real need found
 * live (2026-07-26 field feedback): hunting stale terminology after a
 * rename, or leftover references to something already removed, had no
 * way to do this except reading entries one at a time from a list.
 * Distinct from Pagefind (site/build.ts's search index): that indexes
 * only the published, live site for visitors, isn't MCP-accessible, and
 * can't see drafts — this is an authoring tool, not a visitor feature.
 *
 * Reads straight from git objects via readMetadataFromRef/readHtmlFromRef
 * (same as listPosts), never a checkout, so results are correct
 * regardless of which draft branch (if any) happens to be checked out
 * on disk right now. Plain case-insensitive substring match against
 * title + raw HTML, not a relevance-ranked search — "grep," not Pagefind,
 * on purpose: the actual want was "does this string appear anywhere,"
 * not fuzzy ranking.
 */
export function searchEntries(query: string, collection?: string): SearchResult[] {
  const collections = collection ? [collection] : Object.keys(COLLECTION_SCHEMAS);
  const q = query.toLowerCase();
  const results: SearchResult[] = [];

  for (const c of collections) {
    const mainSlugs = listMainSlugs(c);
    const draftOnlySlugs = listDraftBranchSlugs(c).filter((slug) => !mainSlugs.includes(slug));
    const candidates: { slug: string; ref: string; status: 'published' | 'draft' }[] = [
      ...mainSlugs.map((slug) => ({ slug, ref: 'main', status: 'published' as const })),
      ...draftOnlySlugs.map((slug) => ({ slug, ref: draftBranchName(c, slug), status: 'draft' as const })),
    ];

    for (const { slug, ref, status } of candidates) {
      const metadata = readMetadataFromRef(ref, c, slug);
      const html = readHtmlFromRef(ref, c, slug);
      const haystack = `${metadata.title}\n${html}`;
      if (haystack.toLowerCase().includes(q)) {
        results.push({ collection: c, slug, title: metadata.title, status, snippet: buildSnippet(haystack, query) });
      }
    }
  }
  return results;
}

export interface ImageSearchResult {
  collection: string;
  slug: string;
  /** The image's filename — a bare name referenced as <img src="<filename>">, everything needed to construct a reference without a round-trip. */
  filename: string;
  description: string;
  altText: string;
  status: 'published' | 'draft';
}

/**
 * Every described image across every entry in every collection, drafts
 * included — the input both list_images and search_images work over. Same
 * iterate-collections/iterate-entries/include-draft-only-branches shape as
 * searchEntries above (reads metadata straight from git objects via
 * readMetadataFromRef, never a checkout), so results are correct regardless
 * of which branch happens to be on disk. An image only appears once it has
 * a stored description (site.imageDescriptionApiKey must have been set when
 * it was uploaded); an image uploaded with the feature off simply isn't in
 * the library.
 */
function collectImages(collection?: string): ImageSearchResult[] {
  const collections = collection ? [collection] : Object.keys(COLLECTION_SCHEMAS);
  const results: ImageSearchResult[] = [];

  for (const c of collections) {
    const mainSlugs = listMainSlugs(c);
    const draftOnlySlugs = listDraftBranchSlugs(c).filter((slug) => !mainSlugs.includes(slug));
    const candidates: { slug: string; ref: string; status: 'published' | 'draft' }[] = [
      ...mainSlugs.map((slug) => ({ slug, ref: 'main', status: 'published' as const })),
      ...draftOnlySlugs.map((slug) => ({ slug, ref: draftBranchName(c, slug), status: 'draft' as const })),
    ];

    for (const { slug, ref, status } of candidates) {
      const metadata = readMetadataFromRef(ref, c, slug);
      for (const [filename, desc] of Object.entries(metadata.images ?? {})) {
        results.push({ collection: c, slug, filename, description: desc.description, altText: desc.altText, status });
      }
    }
  }
  return results;
}

/** Every described image across every entry — the unfiltered list_images. */
export function listImages(collection?: string): ImageSearchResult[] {
  return collectImages(collection);
}

/**
 * Grep-shaped substring search over every entry's image descriptions
 * (filename + description + altText), case-insensitive, not relevance-
 * ranked — the same "grep, not fuzzy" philosophy as searchEntries. Lets an
 * MCP agent find the right image out of hundreds/thousands by what's in it,
 * not by remembering a filename, returning enough (slug/collection/
 * filename/description/altText) to construct a reference without a separate
 * read.
 */
export function searchImages(query: string, collection?: string): ImageSearchResult[] {
  const q = query.toLowerCase();
  return collectImages(collection).filter((img) =>
    `${img.filename}\n${img.description}\n${img.altText}`.toLowerCase().includes(q),
  );
}

export function createPost(
  slug: string,
  html: string,
  metadata: EntryMetadata,
  author?: AuthorIdentity,
  collection = 'blog',
): void {
  assertValidSlug(slug);
  if (postExists(collection, slug)) throw new PostExistsError(`Post "${slug}" already exists`);
  // Backfill auto-alt-text into any <img> missing it BEFORE validation, so a
  // filled alt satisfies assertValidHtml's missing-alt gate (see
  // lib/alt-text-backfill.ts). At create time metadata.images is usually
  // empty (images attach after the entry exists), but handle it uniformly.
  const finalHtml = backfillAltText(html, metadata.images);
  assertValidHtml(finalHtml);
  assertValidMetadata(metadata);
  assertValidTaxonomyValues(metadata.taxonomyValues, collection, readTaxonomies().taxonomies);
  const withDefaults = applySchemaDefaults(collection, metadata);

  fs.mkdirSync(entryDir(collection, slug), { recursive: true });
  fs.writeFileSync(entryHtmlPath(collection, slug), finalHtml);
  fs.writeFileSync(entryJsonPath(collection, slug), JSON.stringify(withDefaults, null, 2) + '\n');

  git(['add', `${collection}/${slug}/index.html`, `${collection}/${slug}/index.json`]);
  commit(`create post: ${slug}`, author);
  pushIfOnMain();
}

export function editPost(
  slug: string,
  updates: { html?: string; metadata?: Partial<EntryMetadata> },
  author?: AuthorIdentity,
  collection = 'blog',
): void {
  assertSlugEditable(collection, slug);
  const current = readPost(slug, collection);
  const html = updates.html ?? current.html;
  // Only merge in metadata fields that were actually provided — a plain
  // spread would let an omitted field (present in the object as `undefined`,
  // e.g. from the MCP tool handler always passing all four keys) silently
  // clobber the existing value instead of leaving it untouched.
  const providedMetadata = Object.fromEntries(
    Object.entries(updates.metadata ?? {}).filter(([, value]) => value !== undefined),
  );
  const metadata = { ...current.metadata, ...providedMetadata };

  // Backfill auto-alt-text before validation, same as createPost — the
  // effective images map is the merged metadata's (whatever addImage stored
  // in index.json, plus anything this edit provides). Applied to whichever
  // HTML we're about to write.
  const finalHtml = backfillAltText(html, metadata.images);
  if (updates.html !== undefined) assertValidHtml(finalHtml);
  assertValidMetadata(metadata);
  assertValidTaxonomyValues(metadata.taxonomyValues, collection, readTaxonomies().taxonomies);

  fs.writeFileSync(entryHtmlPath(collection, slug), finalHtml);
  fs.writeFileSync(entryJsonPath(collection, slug), JSON.stringify(metadata, null, 2) + '\n');

  git(['add', `${collection}/${slug}/index.html`, `${collection}/${slug}/index.json`]);
  commit(`edit post: ${slug}`, author);
  pushIfOnMain();
}

function tokensPath(): string {
  return path.join(collectionDir('tokens'), 'tokens.json');
}

function readStoredTokens(): PartialTokenSet | null {
  if (!fs.existsSync(tokensPath())) return null;
  return JSON.parse(fs.readFileSync(tokensPath(), 'utf8')) as PartialTokenSet;
}

/**
 * Design tokens as data (spec §10 item 12, Style tier) — reuses the exact
 * same lock/branch/publish machinery every other collection already has
 * (createDraftBranch/publish/abandonDraft/preview are all already generic
 * over collection+slug, touching no post-specific files themselves), via
 * a fixed pseudo-slug: `collection: 'tokens', slug: 'tokens'`. There's
 * only ever one token set, not a list of many independent entries the
 * way blog/docs posts are, so unlike those, there's no create/delete —
 * tokens/tokens.json is created on first edit if it doesn't exist yet,
 * and always conceptually exists (falling back to DEFAULT_TOKENS when
 * the file is absent, same "reasonable default, real override" posture
 * as everything else site/config.ts documents).
 *
 * Stored on disk as a partial delta from DEFAULT_TOKENS, not the full
 * resolved set — see resolveTokens/mergeTokenUpdate in lib/tokens.ts for
 * why: small, readable diffs, and a future default-palette change in
 * code still reaches any token a deployment never explicitly overrode.
 */
export function readTokens(): TokenSet {
  return resolveTokens(readStoredTokens());
}

export function writeTokens(update: PartialTokenSet, author?: AuthorIdentity): void {
  assertSlugEditable('tokens', 'tokens');
  assertValidTokenUpdate(update);
  const merged = mergeTokenUpdate(readStoredTokens(), update);

  fs.mkdirSync(collectionDir('tokens'), { recursive: true });
  fs.writeFileSync(tokensPath(), JSON.stringify(merged, null, 2) + '\n');

  git(['add', 'tokens/tokens.json']);
  commit('edit tokens', author);
  pushIfOnMain();
}

function navPath(): string {
  return path.join(collectionDir('nav'), 'nav.json');
}

function readStoredNav(): PartialNavSet | null {
  if (!fs.existsSync(navPath())) return null;
  return JSON.parse(fs.readFileSync(navPath(), 'utf8')) as PartialNavSet;
}

/**
 * Site nav as data (spec §10 — component data, Style tier) — same fixed
 * pseudo-slug/single treatment as tokens above: `collection: 'nav',
 * slug: 'nav'`, created on first edit, always conceptually exists via
 * DEFAULT_NAV. See lib/nav.ts's own module docstring for why items/cta
 * replace wholesale rather than merging element-by-element the way
 * tokens' colors/lengths do.
 */
export function readNav(): NavSet {
  return resolveNav(readStoredNav());
}

export function writeNav(update: PartialNavSet, author?: AuthorIdentity): void {
  assertSlugEditable('nav', 'nav');
  assertValidNavUpdate(update);
  const merged = mergeNavUpdate(readStoredNav(), update);

  fs.mkdirSync(collectionDir('nav'), { recursive: true });
  fs.writeFileSync(navPath(), JSON.stringify(merged, null, 2) + '\n');

  git(['add', 'nav/nav.json']);
  commit('edit nav', author);
  pushIfOnMain();
}

function collectionsPath(): string {
  return path.join(collectionDir('collections'), 'collections.json');
}

function readStoredCollections(): PartialCollectionsSet | null {
  if (!fs.existsSync(collectionsPath())) return null;
  return JSON.parse(fs.readFileSync(collectionsPath(), 'utf8')) as PartialCollectionsSet;
}

function sitePath(): string {
  return path.join(collectionDir('site'), 'site.json');
}

function readStoredSite(): PartialSiteConfig | null {
  if (!fs.existsSync(sitePath())) return null;
  return JSON.parse(fs.readFileSync(sitePath(), 'utf8')) as PartialSiteConfig;
}

/**
 * Global site identity as data (see lib/site.ts's module docstring for the
 * full motivating incident) — same fixed pseudo-slug/single treatment
 * as tokens/nav above: `collection: 'site', slug: 'site'`, created on
 * first edit, always conceptually exists via DEFAULT_SITE_CONFIG (empty —
 * every field optional, real fallback happens at the site/build.ts call
 * site against the env-sourced AdopterConfig).
 */
export function readSite(): SiteConfig {
  return resolveSite(readStoredSite());
}

export function writeSite(update: PartialSiteConfig, author?: AuthorIdentity): void {
  assertSlugEditable('site', 'site');
  assertValidSiteUpdate(update);
  const merged = mergeSiteUpdate(readStoredSite(), update);

  fs.mkdirSync(collectionDir('site'), { recursive: true });
  fs.writeFileSync(sitePath(), JSON.stringify(merged, null, 2) + '\n');

  git(['add', 'site/site.json']);
  commit('edit site', author);
  pushIfOnMain();
}

function permissionsPath(): string {
  return path.join(collectionDir('permissions'), 'permissions.json');
}

function readStoredPermissions(): PartialPermissionsConfig | null {
  if (!fs.existsSync(permissionsPath())) return null;
  return JSON.parse(fs.readFileSync(permissionsPath(), 'utf8')) as PartialPermissionsConfig;
}

/**
 * Configurable role-based access control as data (see lib/permissions.ts's
 * own module docstring for the full design) — same fixed pseudo-slug
 * single treatment as tokens/nav/site above: `collection: 'permissions',
 * slug: 'permissions'`, created on first edit, always conceptually exists
 * via DEFAULT_PERMISSIONS (empty — every deployment starts on the built-in
 * writer/editor/designer/dev tool lists and GitHub-permission
 * auto-derivation until an adopter overrides something here).
 */
export function readPermissions(): PermissionsConfig {
  return resolvePermissions(readStoredPermissions());
}

export function writePermissions(update: PartialPermissionsConfig, author?: AuthorIdentity): void {
  assertSlugEditable('permissions', 'permissions');
  assertValidPermissionsUpdate(update);
  const merged = mergePermissionsUpdate(readStoredPermissions(), update);

  fs.mkdirSync(collectionDir('permissions'), { recursive: true });
  fs.writeFileSync(permissionsPath(), JSON.stringify(merged, null, 2) + '\n');

  git(['add', 'permissions/permissions.json']);
  commit('edit permissions', author);
  pushIfOnMain();
}

function taxonomiesPath(): string {
  return path.join(collectionDir('taxonomies'), 'taxonomies.json');
}

function readStoredTaxonomies(): PartialTaxonomiesSet | null {
  if (!fs.existsSync(taxonomiesPath())) return null;
  return JSON.parse(fs.readFileSync(taxonomiesPath(), 'utf8')) as PartialTaxonomiesSet;
}

/** The two existing hardcoded relation mechanisms a taxonomy name would otherwise silently shadow — see lib/taxonomies.ts's own module docstring for why they aren't migrated into this registry. */
function reservedTaxonomyNames(): string[] {
  return ['tags', 'category'];
}

/**
 * User-registrable taxonomies as data (see lib/taxonomies.ts's own module
 * docstring for the full design) — same fixed pseudo-slug/single
 * treatment as collections above: `collection: 'taxonomies', slug:
 * 'taxonomies'`, created on first edit, always conceptually exists via
 * DEFAULT_TAXONOMIES (empty).
 */
export function readTaxonomies(): TaxonomiesSet {
  return resolveTaxonomies(readStoredTaxonomies());
}

export function writeTaxonomies(update: PartialTaxonomiesSet, author?: AuthorIdentity): void {
  assertSlugEditable('taxonomies', 'taxonomies');
  assertValidTaxonomiesUpdate(update, reservedTaxonomyNames());
  const merged = mergeTaxonomiesUpdate(readStoredTaxonomies(), update);

  fs.mkdirSync(collectionDir('taxonomies'), { recursive: true });
  fs.writeFileSync(taxonomiesPath(), JSON.stringify(merged, null, 2) + '\n');

  git(['add', 'taxonomies/taxonomies.json']);
  commit('edit taxonomies', author);
  pushIfOnMain();
}

/**
 * The real discoverability surface for taxonomies (ROADMAP.md's own
 * "needs a matching describe_taxonomies introspection tool" — distinct
 * from readTaxonomies, which only returns the static registry). Adds
 * every distinct value currently in use per taxonomy, computed live
 * across its applicable collections — so a calling model can reuse an
 * existing value ("Guide") instead of accidentally minting a near-
 * duplicate ("guide", "guides") the unvalidated taxonomyValues pass-
 * through would otherwise silently allow.
 */
export function describeTaxonomies(): { taxonomies: (Taxonomy & { valuesInUse: string[] })[] } {
  const { taxonomies } = readTaxonomies();
  return {
    taxonomies: taxonomies.map((t) => ({
      ...t,
      valuesInUse: [...new Set(t.collections.flatMap((c) => getAllTaxonomyValues(t.name, c)))].sort(),
    })),
  };
}

/** Every name already spoken for — a dynamic collection can't reuse a static schema-registry collection or another single's own pseudo-slug. */
function reservedCollectionNames(): string[] {
  return [...Object.keys(COLLECTION_SCHEMAS), 'tokens', 'nav', 'collections', 'site', 'permissions', 'taxonomies'];
}

/**
 * User-registrable collections as data (spec item — "can an adopter add a
 * new page type at a new path without a developer," 2026-07-27) — same
 * fixed pseudo-slug/single treatment as tokens/nav above:
 * `collection: 'collections', slug: 'collections'`, created on first edit,
 * always conceptually exists via DEFAULT_COLLECTIONS. See lib/collections.ts's
 * own module docstring for why every dynamic collection is always
 * "post"-shaped, and site/build.ts for where this actually becomes routes.
 */
export function readCollections(): CollectionsSet {
  return resolveCollections(readStoredCollections());
}

export function writeCollections(update: PartialCollectionsSet, author?: AuthorIdentity): void {
  assertSlugEditable('collections', 'collections');
  assertValidCollectionsUpdate(update, reservedCollectionNames());
  const merged = mergeCollectionsUpdate(readStoredCollections(), update);

  fs.mkdirSync(collectionDir('collections'), { recursive: true });
  fs.writeFileSync(collectionsPath(), JSON.stringify(merged, null, 2) + '\n');

  git(['add', 'collections/collections.json']);
  commit('edit collections', author);
  pushIfOnMain();
}

/**
 * Uploads an image into a post's entry directory (`<collection>/<slug>/<filename>`,
 * alongside its index.html/index.json) and commits it. Requires the post to
 * already exist — this is what guarantees every entry directory this
 * function ever writes into belongs to a real post `deletePost` can find and
 * clean up later; nothing here can create an orphaned image-only slug.
 * Re-uploading the same filename overwrites in
 * place rather than accumulating historical versions, keeping repo growth
 * bounded by "one blob per distinct image ever used," not per edit.
 *
 * The upload is decoded, validated, and re-encoded through sharp before
 * anything touches disk — this rejects non-image or extension-mismatched
 * bytes outright, strips EXIF/GPS metadata (a real privacy leak otherwise,
 * permanently in git history), and normalizes orientation. sharp only keeps
 * metadata with an explicit `.withMetadata()` call, which is deliberately
 * never made here.
 */
export async function addImage(
  slug: string,
  filename: string,
  data: Buffer,
  author?: AuthorIdentity,
  collection = 'blog',
): Promise<{ filename: string; width: number; height: number; bytes: number }> {
  assertValidSlug(slug);
  if (!postExists(collection, slug)) throw new PostNotFoundError(`No post with slug "${slug}" to attach an image to`);
  assertSlugEditable(collection, slug);

  const { normalized, width, height } = await processImageUpload(filename, data);

  const dir = entryDir(collection, slug);
  const target = path.join(dir, filename);
  const existed = fs.existsSync(target);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(target, normalized);

  // Same trigger point EXIF-stripping already happens at (processImageUpload
  // above): once the bytes are on disk, if an Anthropic key is configured,
  // generate a description + alt text and persist it into index.json's
  // `images[filename]`. Committed together with the image below when it
  // succeeds, so metadata and image land atomically. Never fails the upload
  // — maybeDescribeAndStore catches everything and no-ops on any error.
  const pathsToAdd = [`${collection}/${slug}/${filename}`];
  if (await maybeDescribeAndStore(collection, slug, filename, normalized)) {
    pathsToAdd.push(`${collection}/${slug}/index.json`);
  }

  git(['add', ...pathsToAdd]);
  commit(`${existed ? 'update' : 'add'} image: ${collection}/${slug}/${filename}`, author);
  pushIfOnMain();

  return { filename, width, height, bytes: normalized.length };
}

/**
 * Resolves describeImage through the standard consumer-override convention
 * (site/resolve-override.ts) — a consumer project with its own
 * `lib/describe-image.ts` at its cwd wins, else this package's default
 * runs. resolveOverridableModule joins process.cwd() + the conventional
 * path with no `site/`-specific assumption baked in (confirmed by reading
 * it), so a `lib/`-relative conventional path works as-is. This override
 * seam is Node-local only; the remote/Worker path (content-ops-remote.ts)
 * can't do a filesystem check at request time — a documented gap, see
 * describe-image.ts's own module comment.
 */
async function resolveDescribeImage(): Promise<typeof import('./describe-image.ts').describeImage> {
  const mod = await resolveOverridableModule<typeof import('./describe-image.ts')>(
    'lib/describe-image.ts',
    () => import('./describe-image.ts'),
  );
  return mod.describeImage;
}

/**
 * Best-effort description enrichment for a just-written image. Returns
 * whether index.json was updated (so addImage knows to stage it). Wrapped
 * in a single catch-all: a missing key, network error, bad key, rate limit,
 * or malformed response all just no-op — the image upload must still
 * succeed regardless. This is a nice-to-have enrichment, not a correctness
 * gate.
 */
async function maybeDescribeAndStore(
  collection: string,
  slug: string,
  filename: string,
  bytes: Buffer,
): Promise<boolean> {
  try {
    const apiKey = readSite().imageDescriptionApiKey;
    if (!apiKey) return false;
    const describeImage = await resolveDescribeImage();
    const result = await describeImage(bytes, mimeTypeForFilename(filename), apiKey);
    if (!result) return false;
    const jsonPath = entryJsonPath(collection, slug);
    const metadata = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as EntryMetadata;
    metadata.images = { ...(metadata.images ?? {}), [filename]: result };
    fs.writeFileSync(jsonPath, JSON.stringify(metadata, null, 2) + '\n');
    return true;
  } catch {
    return false;
  }
}

export function deletePost(slug: string, author?: AuthorIdentity, collection = 'blog'): void {
  assertValidSlug(slug);
  assertSlugEditable(collection, slug);
  if (!postExists(collection, slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);

  git(['rm', '-r', `${collection}/${slug}`]);
  commit(`delete post: ${slug}`, author);
  pushIfOnMain();
}

/** Starts (or refuses to start a second, competing) draft branch for a post. Returns the branch name. */
export function createDraftBranch(slug: string, collection = 'blog'): string {
  assertValidSlug(slug);
  const info = draftBranchInfo(collection, slug);
  if (info) {
    throw new PostLockedError(
      `Post "${slug}" is already checked out on ${draftBranchName(collection, slug)} (last touched by ${info.author} at ${info.date}). Use that branch, or abandonDraft("${slug}") to release it.`,
    );
  }
  git(['checkout', 'main']);
  const branch = draftBranchName(collection, slug);
  git(['checkout', '-b', branch]);
  return branch;
}

/** Discards a post's draft branch without publishing, releasing the lock on it. */
export function abandonDraft(slug: string, collection = 'blog'): void {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!branchExists(branch)) throw new PostNotFoundError(`No draft branch for "${slug}"`);
  if (currentBranch() === branch) git(['checkout', 'main']);
  git(['branch', '-D', branch]);
}

export function checkoutBranch(name: string): void {
  git(['checkout', name]);
}

export function currentBranch(): string {
  return git(['branch', '--show-current']);
}

export function log(slug?: string, collection = 'blog'): string {
  const args = ['log', '--oneline'];
  if (slug) {
    assertValidSlug(slug);
    args.push('--', `${collection}/${slug}/index.html`, `${collection}/${slug}/index.json`);
  }
  return git(args);
}

/** Diffs a post's current working-tree state against a ref (defaults to main). */
export function diff(slug: string, against = 'main', collection = 'blog'): string {
  assertValidSlug(slug);
  return git(['diff', against, '--', `${collection}/${slug}/index.html`, `${collection}/${slug}/index.json`]);
}

export function revertCommit(commitHash: string): void {
  git(['revert', '--no-edit', commitHash]);
}

export function revertFile(slug: string, commitHash: string, collection = 'blog'): void {
  assertValidSlug(slug);
  if (!postExists(collection, slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);
  git(['checkout', commitHash, '--', `${collection}/${slug}/index.html`, `${collection}/${slug}/index.json`]);
  git(['commit', '-m', `revert ${slug} to ${commitHash}`]);
}

export type PublishMode = 'direct' | 'pr';

/**
 * POSTs to the app repo's Cloudflare Pages deploy hook, triggering a fresh
 * build (site/build.ts) and redeploy. Requires CLOUDFLARE_DEPLOY_HOOK_URL —
 * generated in the Cloudflare Pages dashboard (Settings > Builds &
 * deployments > Deploy Hooks) — see .env.example. The URL's secrecy is the
 * only auth; there's no separate token to manage.
 */
export async function revalidate(): Promise<void> {
  const hookUrl = process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
  if (!hookUrl) throw new Error('CLOUDFLARE_DEPLOY_HOOK_URL is not configured');

  const res = await fetch(hookUrl, { method: 'POST' });
  if (!res.ok) {
    throw new Error(`Deploy hook responded with ${res.status} ${res.statusText}`);
  }
}

export interface DeployStatus {
  status: string; // Cloudflare's own stage status: success/failure/canceled/building/deploying/queued/idle
  url: string;
  createdOn: string;
  modifiedOn: string;
}

/**
 * Reads the most recent Cloudflare Pages deployment's real state — closes
 * the loop `revalidate`/`publish` open: a deploy hook accepting a POST
 * proves nothing about the build actually succeeding (spec §13's gotcha
 * #3). Needs three separate pieces, not just a token: CLOUDFLARE_API_TOKEN
 * (a Pages:Read-scoped API token), CLOUDFLARE_ACCOUNT_ID, and
 * CLOUDFLARE_PAGES_PROJECT (the project's slug, e.g. "carapace-52x") — the
 * Cloudflare API endpoint needs the account and project identified, a token
 * alone can't address a single global deployments list.
 */
export async function deployStatus(): Promise<DeployStatus> {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const project = process.env.CLOUDFLARE_PAGES_PROJECT;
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

function parseOwnerRepo(remoteUrl: string): { owner: string; repo: string } {
  const match = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/);
  if (!match) {
    throw new Error(`Cannot open a PR: origin remote "${remoteUrl}" is not a GitHub URL`);
  }
  return { owner: match[1], repo: match[2] };
}

/**
 * Opens a real GitHub PR from a draft branch into main via the REST API —
 * mirrors the auth-header pattern lib/content-ops-remote.ts already uses
 * for its GitHub-API calls, rather than importing that (otherwise unrelated)
 * module. Reuses MCP_PUSH_TOKEN, the same credential already used for git
 * push — but a fine-grained PAT's "Pull requests: Write" permission is a
 * separate scope from "Contents: Write", so a 403 here is a real signal
 * that the token's scope needs widening, not a bug in this function.
 */
async function openPullRequest(branch: string, slug: string): Promise<string> {
  const token = process.env.MCP_PUSH_TOKEN;
  if (!token) {
    throw new Error('MCP_PUSH_TOKEN is required for PUBLISH_MODE=pr (needs "Pull requests: Write" scope)');
  }
  const { owner, repo } = parseOwnerRepo(git(['remote', 'get-url', 'origin']));

  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: `Publish: ${slug}`, head: branch, base: 'main' }),
  });

  if (!res.ok) {
    throw new Error(`Failed to open PR for "${branch}": HTTP ${res.status} ${await res.text()}`);
  }

  const pr = (await res.json()) as { html_url: string };
  return pr.html_url;
}

export type EditorialStatus = 'drafting' | 'in review' | 'changes requested' | 'published' | 'archived';

async function findOpenPullRequest(
  owner: string,
  repo: string,
  branch: string,
  token: string,
): Promise<{ number: number } | null> {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls?head=${owner}:${branch}&state=open`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to list PRs for "${branch}": HTTP ${res.status} ${await res.text()}`);
  }
  const prs = (await res.json()) as Array<{ number: number }>;
  return prs[0] ?? null;
}

/**
 * GitHub's own "review decision" counts only each reviewer's *latest*
 * review — an approval after a changes-requested clears it, and a stale
 * changes-requested from a reviewer who later approved shouldn't linger.
 * The REST reviews endpoint returns the full timeline, so that reduction
 * has to happen here rather than trusting a single field.
 */
async function pullRequestHasChangesRequested(
  owner: string,
  repo: string,
  prNumber: number,
  token: string,
): Promise<boolean> {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/reviews`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to list reviews for PR #${prNumber}: HTTP ${res.status} ${await res.text()}`);
  }

  const reviews = (await res.json()) as Array<{ user: { login: string }; state: string; submitted_at: string }>;
  const latestByReviewer = new Map<string, (typeof reviews)[number]>();
  for (const review of reviews) {
    const existing = latestByReviewer.get(review.user.login);
    if (!existing || review.submitted_at > existing.submitted_at) latestByReviewer.set(review.user.login, review);
  }
  return [...latestByReviewer.values()].some((r) => r.state === 'CHANGES_REQUESTED');
}

/**
 * Derives editorial status from git/PR reality rather than a stored field
 * (spec §10 Phase 2 item 10) — no state machine, no database, so it can't
 * drift from what's actually true. `archived` is the one genuinely-stored
 * flag (nothing in git state means "retired"); every other status is read
 * live: a draft branch existing means drafting, an open PR against it means
 * in review (or changes requested, per its latest reviews), and neither
 * existing means the post already made it to main.
 *
 * Falls back to the branch-only answer ("drafting", not checking for a PR)
 * whenever PR state genuinely can't be determined — no MCP_PUSH_TOKEN
 * configured, or origin isn't a GitHub remote — rather than throwing,
 * matching pushIfOnMain's same no-remote-is-fine precedent for purely-local
 * solo setups (spec §5.5).
 */
async function editorialStatus(
  collection: string,
  slug: string,
  metadata: EntryMetadata,
): Promise<EditorialStatus> {
  if (metadata.archived) return 'archived';

  const branch = draftBranchName(collection, slug);
  if (!branchExists(branch) && !remoteBranchExists(branch)) return 'published';

  const token = process.env.MCP_PUSH_TOKEN;
  if (!token) return 'drafting';

  let owner: string;
  let repo: string;
  try {
    ({ owner, repo } = parseOwnerRepo(git(['remote', 'get-url', 'origin'])));
  } catch {
    return 'drafting';
  }

  const pr = await findOpenPullRequest(owner, repo, branch, token);
  if (!pr) return 'drafting';

  const changesRequested = await pullRequestHasChangesRequested(owner, repo, pr.number, token);
  return changesRequested ? 'changes requested' : 'in review';
}

/**
 * `direct` mode merges a post's draft branch into main, pushes, and
 * triggers a rebuild — the one moment content actually reaches what's
 * deployed, so triggering the rebuild is part of what "publish" means, not
 * an add-on. If the rebuild-trigger itself fails, that's reported back but
 * doesn't make the publish look like it failed: the commit and push already
 * genuinely happened, and the rebuild trigger is independently retryable
 * via the standalone `revalidate` tool.
 *
 * `pr` mode pushes the branch and opens a real GitHub PR instead of
 * merging — nothing reaches main or gets revalidated until a human merges
 * it themselves, same review-before-merge model as any other GitHub PR.
 */
export async function publish(
  slug: string,
  mode: PublishMode = 'direct',
  collection = 'blog',
  revalidateNow = true,
): Promise<{ revalidated: boolean; revalidateSkipped?: boolean; revalidateError?: string; prUrl?: string }> {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!branchExists(branch)) {
    throw new PostNotFoundError(`No draft branch for "${slug}" to publish`);
  }

  if (mode === 'pr') {
    withPushAuth(() => git(['push', '-u', 'origin', branch]));
    const prUrl = await openPullRequest(branch, slug);
    return { revalidated: false, prUrl };
  }

  const pushedToRemote = remoteBranchExists(branch);

  git(['checkout', 'main']);
  git(['merge', '--no-edit', branch]);
  withPushAuth(() => {
    git(['push', 'origin', 'main']);
    git(['branch', '-d', branch]);
    if (pushedToRemote) git(['push', 'origin', '--delete', branch]);
  });

  // Formalizes the batch-publish pattern revalidate's own tool description
  // already implied but never made concrete: several publish() calls with
  // revalidateNow: false, then one real revalidate() (or a final
  // publish() left at its true default) — one rebuild for N publishes,
  // not N rebuilds. Real friction found live (2026-07-26 field feedback):
  // publishing 20+ entries with no working alternative triggered the
  // equivalent of 20+ individual rebuilds. `revalidateSkipped` (not just
  // `revalidated: false`) distinguishes "deliberately deferred" from "the
  // Cloudflare hook actually failed" — same failure signal, different
  // meaning, so a caller reading the response can tell them apart.
  if (!revalidateNow) {
    return { revalidated: false, revalidateSkipped: true };
  }

  try {
    await revalidate();
    return { revalidated: true };
  } catch (e) {
    return { revalidated: false, revalidateError: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Pushes a draft branch to the content repo, and returns the hosted
 * preview URL a reviewer can open — the Preview Worker (workers/preview/,
 * spec §10 Phase 2 item 6) renders draft/<collection>/<slug> live from
 * that branch via the GitHub API. `url` is omitted (not a broken/guessed
 * link) when PREVIEW_WORKER_URL isn't configured — the branch still gets
 * pushed either way, so the underlying draft-sharing mechanism works
 * regardless of whether the Worker is deployed yet.
 */
export function preview(slug: string, collection = 'blog'): { branch: string; url?: string } {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!branchExists(branch)) throw new PostNotFoundError(`No draft branch for "${slug}"`);
  withPushAuth(() => git(['push', '-u', 'origin', branch]));

  const workerUrl = process.env.PREVIEW_WORKER_URL;
  const url = workerUrl ? `${workerUrl.replace(/\/$/, '')}/draft/${collection}/${slug}` : undefined;
  return url ? { branch, url } : { branch };
}
