import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { PostFrontmatter } from './posts.ts';
import { contentRepoDir, entryDir, entryHtmlPath, entryJsonPath, listSlugs } from './content-paths.ts';
import {
  IMAGE_FILENAME_PATTERN,
  assertValidSlug,
  assertValidHtml,
  assertValidFrontmatter,
  processImageUpload,
  ContentValidationError,
  PostNotFoundError,
  PostExistsError,
  PostLockedError,
} from './content-validation.ts';

// Re-exported so existing importers (lib/content-ops.test.ts,
// scripts/content-cli.ts) don't need to change where they import these
// from — the actual definitions now live in content-validation.ts,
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
  return git(['ls-remote', '--heads', 'origin', name]).length > 0;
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

export function listPosts(collection = 'blog'): { slug: string; frontmatter: PostFrontmatter }[] {
  return listSlugs(collection).map((slug) => ({
    slug,
    frontmatter: JSON.parse(fs.readFileSync(entryJsonPath(collection, slug), 'utf8')) as PostFrontmatter,
  }));
}

export function readPost(
  slug: string,
  collection = 'blog',
): { html: string; frontmatter: PostFrontmatter } {
  assertValidSlug(slug);
  if (!postExists(collection, slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);
  return {
    html: fs.readFileSync(entryHtmlPath(collection, slug), 'utf8'),
    frontmatter: JSON.parse(fs.readFileSync(entryJsonPath(collection, slug), 'utf8')) as PostFrontmatter,
  };
}

export function createPost(
  slug: string,
  html: string,
  frontmatter: PostFrontmatter,
  author?: AuthorIdentity,
  collection = 'blog',
): void {
  assertValidSlug(slug);
  if (postExists(collection, slug)) throw new PostExistsError(`Post "${slug}" already exists`);
  assertValidHtml(html);
  assertValidFrontmatter(frontmatter);

  fs.mkdirSync(entryDir(collection, slug), { recursive: true });
  fs.writeFileSync(entryHtmlPath(collection, slug), html);
  fs.writeFileSync(entryJsonPath(collection, slug), JSON.stringify(frontmatter, null, 2) + '\n');

  git(['add', `${collection}/${slug}/index.html`, `${collection}/${slug}/index.json`]);
  commit(`create post: ${slug}`, author);
  pushIfOnMain();
}

export function editPost(
  slug: string,
  updates: { html?: string; frontmatter?: Partial<PostFrontmatter> },
  author?: AuthorIdentity,
  collection = 'blog',
): void {
  assertSlugEditable(collection, slug);
  const current = readPost(slug, collection);
  const html = updates.html ?? current.html;
  // Only merge in frontmatter fields that were actually provided — a plain
  // spread would let an omitted field (present in the object as `undefined`,
  // e.g. from the MCP tool handler always passing all four keys) silently
  // clobber the existing value instead of leaving it untouched.
  const providedFrontmatter = Object.fromEntries(
    Object.entries(updates.frontmatter ?? {}).filter(([, value]) => value !== undefined),
  );
  const frontmatter = { ...current.frontmatter, ...providedFrontmatter };

  if (updates.html !== undefined) assertValidHtml(html);
  assertValidFrontmatter(frontmatter);

  fs.writeFileSync(entryHtmlPath(collection, slug), html);
  fs.writeFileSync(entryJsonPath(collection, slug), JSON.stringify(frontmatter, null, 2) + '\n');

  git(['add', `${collection}/${slug}/index.html`, `${collection}/${slug}/index.json`]);
  commit(`edit post: ${slug}`, author);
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

  git(['add', `${collection}/${slug}/${filename}`]);
  commit(`${existed ? 'update' : 'add'} image: ${collection}/${slug}/${filename}`, author);
  pushIfOnMain();

  return { filename, width, height, bytes: normalized.length };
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
): Promise<{ revalidated: boolean; revalidateError?: string; prUrl?: string }> {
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
