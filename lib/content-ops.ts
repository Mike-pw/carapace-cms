import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { sanitizeHtml } from './sanitize.ts';
import type { EntryFrontmatter, PostFrontmatter } from './posts.ts';
import { CONTENT_REPO_DIR, collectionDir } from './content-paths.ts';

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Lowercase-only (matches SLUG_PATTERN's convention, avoids case-sensitivity
// drift between a case-insensitive local FS and case-sensitive GitHub Pages).
// No .gif (sharp silently flattens animated GIFs to one frame — a surprising
// bug, not a feature worth building around yet) and no .svg (vector, a
// different problem, separate future scope).
export const IMAGE_FILENAME_PATTERN = /^[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp)$/;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // matches mcp-server/index.ts's json body limit sizing

export function assertValidImageFilename(filename: string): void {
  // Belt-and-suspenders: the pattern below already can't match a `/`, but a
  // literal `..`/`\` check costs nothing and matches the paranoia level
  // assertValidSlug already applies to path-derived input.
  if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    throw new ContentValidationError(`Invalid image filename "${filename}" — must not contain path separators`);
  }
  if (!IMAGE_FILENAME_PATTERN.test(filename)) {
    throw new ContentValidationError(
      `Invalid image filename "${filename}" — must be lowercase alphanumeric (with . _ -) and end in .png, .jpg, .jpeg, or .webp`,
    );
  }
}

export interface AuthorIdentity {
  name: string;
  email: string;
}

export class ContentValidationError extends Error {}
export class PostNotFoundError extends Error {}
export class PostExistsError extends Error {}
export class PostLockedError extends Error {}

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: CONTENT_REPO_DIR, encoding: 'utf8' }).trim();
}

function commit(message: string, author?: AuthorIdentity): void {
  const args = ['commit', '-m', message];
  if (author) args.push('--author', `${author.name} <${author.email}>`);
  git(args);
}

function assertValidSlug(slug: string): void {
  if (!SLUG_PATTERN.test(slug)) {
    throw new ContentValidationError(`Invalid slug "${slug}" — must be lowercase kebab-case`);
  }
}

function assertValidHtml(html: string): void {
  const sanitized = sanitizeHtml(html);
  if (sanitized !== html) {
    throw new ContentValidationError(
      `Content contains disallowed HTML and was rejected.\n--- submitted ---\n${html}\n--- would become ---\n${sanitized}`,
    );
  }
}

function assertValidFrontmatter(frontmatter: EntryFrontmatter): void {
  if (!frontmatter.title) throw new ContentValidationError('frontmatter.title is required');
  if (!/^\d{4}-\d{2}-\d{2}/.test(frontmatter.date ?? '')) {
    throw new ContentValidationError('frontmatter.date must be ISO 8601 (e.g. 2026-07-15)');
  }
}

function htmlPath(collection: string, slug: string) {
  return path.join(collectionDir(collection), `${slug}.html`);
}

function jsonPath(collection: string, slug: string) {
  return path.join(collectionDir(collection), `${slug}.json`);
}

function postExists(collection: string, slug: string): boolean {
  return fs.existsSync(htmlPath(collection, slug));
}

function imageDir(collection: string, slug: string) {
  return path.join(collectionDir(collection), slug);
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
  return fs
    .readdirSync(collectionDir(collection))
    .filter((f) => f.endsWith('.html'))
    .map((f) => f.replace(/\.html$/, ''))
    .map((slug) => ({
      slug,
      frontmatter: JSON.parse(fs.readFileSync(jsonPath(collection, slug), 'utf8')) as PostFrontmatter,
    }));
}

export function readPost(
  slug: string,
  collection = 'blog',
): { html: string; frontmatter: PostFrontmatter } {
  assertValidSlug(slug);
  if (!postExists(collection, slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);
  return {
    html: fs.readFileSync(htmlPath(collection, slug), 'utf8'),
    frontmatter: JSON.parse(fs.readFileSync(jsonPath(collection, slug), 'utf8')) as PostFrontmatter,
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

  fs.writeFileSync(htmlPath(collection, slug), html);
  fs.writeFileSync(jsonPath(collection, slug), JSON.stringify(frontmatter, null, 2) + '\n');

  git(['add', `${collection}/${slug}.html`, `${collection}/${slug}.json`]);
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

  fs.writeFileSync(htmlPath(collection, slug), html);
  fs.writeFileSync(jsonPath(collection, slug), JSON.stringify(frontmatter, null, 2) + '\n');

  git(['add', `${collection}/${slug}.html`, `${collection}/${slug}.json`]);
  commit(`edit post: ${slug}`, author);
  pushIfOnMain();
}

/**
 * Uploads an image into a post's image directory (`<collection>/<slug>/<filename>`)
 * and commits it. Requires the post to already exist — this is what guarantees
 * every image directory this function ever creates belongs to a real post
 * `deletePost` can find and clean up later; nothing here can create an
 * orphaned image-only slug. Re-uploading the same filename overwrites in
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
  assertValidImageFilename(filename);
  if (data.byteLength > MAX_IMAGE_BYTES) {
    throw new ContentValidationError(`Image is ${data.byteLength} bytes, over the ${MAX_IMAGE_BYTES}-byte limit`);
  }

  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  const expectedFormat = ext === 'png' ? 'png' : ext === 'webp' ? 'webp' : 'jpeg';

  let decodedFormat: string | undefined;
  let normalized: Buffer;
  try {
    decodedFormat = (await sharp(data, { limitInputPixels: 268402689 }).metadata()).format;
    // .rotate() with no args auto-orients from EXIF before re-encoding —
    // dimensions can change for a 90/270-degree-rotated source, so intrinsic
    // width/height are read back from the normalized buffer below, not here.
    normalized = await sharp(data, { limitInputPixels: 268402689 }).rotate().toBuffer();
  } catch (e) {
    throw new ContentValidationError(`"${filename}" is not a valid image: ${e instanceof Error ? e.message : e}`);
  }
  if (decodedFormat !== expectedFormat) {
    throw new ContentValidationError(
      `"${filename}" claims to be ${expectedFormat} but the bytes decode as ${decodedFormat}`,
    );
  }
  const { width, height } = await sharp(normalized).metadata();

  const dir = imageDir(collection, slug);
  const target = path.join(dir, filename);
  const existed = fs.existsSync(target);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(target, normalized);

  git(['add', `${collection}/${slug}/${filename}`]);
  commit(`${existed ? 'update' : 'add'} image: ${collection}/${slug}/${filename}`, author);
  pushIfOnMain();

  return { filename, width: width!, height: height!, bytes: normalized.length };
}

export function deletePost(slug: string, author?: AuthorIdentity, collection = 'blog'): void {
  assertValidSlug(slug);
  assertSlugEditable(collection, slug);
  if (!postExists(collection, slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);

  const paths = [`${collection}/${slug}.html`, `${collection}/${slug}.json`];
  if (fs.existsSync(imageDir(collection, slug))) paths.push(`${collection}/${slug}`);
  git(['rm', '-r', ...paths]);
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
    args.push('--', `${collection}/${slug}.html`, `${collection}/${slug}.json`);
  }
  return git(args);
}

/** Diffs a post's current working-tree state against a ref (defaults to main). */
export function diff(slug: string, against = 'main', collection = 'blog'): string {
  assertValidSlug(slug);
  return git(['diff', against, '--', `${collection}/${slug}.html`, `${collection}/${slug}.json`]);
}

export function revertCommit(commitHash: string): void {
  git(['revert', '--no-edit', commitHash]);
}

export function revertFile(slug: string, commitHash: string, collection = 'blog'): void {
  assertValidSlug(slug);
  if (!postExists(collection, slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);
  git(['checkout', commitHash, '--', `${collection}/${slug}.html`, `${collection}/${slug}.json`]);
  git(['commit', '-m', `revert ${slug} to ${commitHash}`]);
}

export type PublishMode = 'direct' | 'pr';

/**
 * Dispatches the app repo's `.github/workflows/deploy.yml` via GitHub's
 * Actions REST API, which rebuilds the static site (site/build.ts) and
 * redeploys to GitHub Pages. Requires GITHUB_REPO (`owner/repo`) and
 * GITHUB_ACTIONS_TOKEN (a fine-grained PAT scoped to Actions: Read and
 * write on just this repo) — see .env.example.
 */
export async function revalidate(): Promise<void> {
  const repo = process.env.GITHUB_REPO;
  const token = process.env.GITHUB_ACTIONS_TOKEN;
  if (!repo) throw new Error('GITHUB_REPO is not configured');
  if (!token) throw new Error('GITHUB_ACTIONS_TOKEN is not configured');

  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/deploy.yml/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
    },
  );
  if (!res.ok) {
    throw new Error(`Workflow dispatch responded with ${res.status} ${res.statusText}`);
  }
}

/**
 * Merges a post's draft branch into main, pushes, and triggers a rebuild.
 * `direct` mode (the v1 default) pushes straight to main; `pr` mode isn't
 * functional yet — it needs Phase 5's CI/allowlist-scan piece to gate the
 * PR before merge.
 *
 * Revalidation is automatic here, not a separate step to remember — publish
 * is the one moment content actually reaches what's deployed, so triggering
 * the rebuild is part of what "publish" means, not an add-on. If the
 * rebuild-trigger itself fails, that's reported back but doesn't make the
 * publish look like it failed: the commit and push already genuinely
 * happened, and the rebuild trigger is independently retryable via the
 * standalone `revalidate` tool.
 */
export async function publish(
  slug: string,
  mode: PublishMode = 'direct',
  collection = 'blog',
): Promise<{ revalidated: boolean; revalidateError?: string }> {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!branchExists(branch)) {
    throw new PostNotFoundError(`No draft branch for "${slug}" to publish`);
  }

  if (mode === 'pr') {
    throw new Error(
      'PUBLISH_MODE=pr is not implemented yet — it depends on Phase 5\'s CI/allowlist-scan piece to gate the PR before merge. Use direct mode for now.',
    );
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
 * Pushes a draft branch to the content repo. v1 has no hosted preview —
 * viewing the draft means checking out this branch locally and running
 * `pnpm build`/`pnpm dev` against it. A hosted preview-subpath workflow is
 * a real future item, not built yet (see plan notes / spec §5.4).
 */
export function preview(slug: string, collection = 'blog'): { branch: string } {
  assertValidSlug(slug);
  const branch = draftBranchName(collection, slug);
  if (!branchExists(branch)) throw new PostNotFoundError(`No draft branch for "${slug}"`);
  withPushAuth(() => git(['push', '-u', 'origin', branch]));
  return { branch };
}
