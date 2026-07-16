import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sanitizeHtml } from './sanitize.ts';
import type { PostMetadata } from './posts.ts';

const CONTENT_REPO_DIR = path.join(process.cwd(), 'content');
const BLOG_DIR = path.join(CONTENT_REPO_DIR, 'blog');
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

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

function assertValidMetadata(metadata: PostMetadata): void {
  if (!metadata.title) throw new ContentValidationError('metadata.title is required');
  if (!/^\d{4}-\d{2}-\d{2}/.test(metadata.date ?? '')) {
    throw new ContentValidationError('metadata.date must be ISO 8601 (e.g. 2026-07-15)');
  }
}

function htmlPath(slug: string) {
  return path.join(BLOG_DIR, `${slug}.html`);
}

function jsonPath(slug: string) {
  return path.join(BLOG_DIR, `${slug}.json`);
}

function postExists(slug: string): boolean {
  return fs.existsSync(htmlPath(slug));
}

function draftBranchName(slug: string): string {
  return `draft/${slug}`;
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

function draftBranchInfo(slug: string): { author: string; date: string } | null {
  const branch = draftBranchName(slug);
  if (!branchExists(branch)) return null;
  const [author, date] = git(['log', '-1', '--format=%an <%ae>|%aI', branch]).split('|');
  return { author, date };
}

function assertSlugEditable(slug: string): void {
  const branch = draftBranchName(slug);
  if (branchExists(branch) && currentBranch() !== branch) {
    const info = draftBranchInfo(slug)!;
    throw new PostLockedError(
      `Post "${slug}" has an active draft on ${branch} (last touched by ${info.author} at ${info.date}). Edit that branch instead, or abandonDraft("${slug}") to release it.`,
    );
  }
}

export function listPosts(): { slug: string; metadata: PostMetadata }[] {
  return fs
    .readdirSync(BLOG_DIR)
    .filter((f) => f.endsWith('.html'))
    .map((f) => f.replace(/\.html$/, ''))
    .map((slug) => ({
      slug,
      metadata: JSON.parse(fs.readFileSync(jsonPath(slug), 'utf8')) as PostMetadata,
    }));
}

export function readPost(slug: string): { html: string; metadata: PostMetadata } {
  assertValidSlug(slug);
  if (!postExists(slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);
  return {
    html: fs.readFileSync(htmlPath(slug), 'utf8'),
    metadata: JSON.parse(fs.readFileSync(jsonPath(slug), 'utf8')) as PostMetadata,
  };
}

export function createPost(
  slug: string,
  html: string,
  metadata: PostMetadata,
  author?: AuthorIdentity,
): void {
  assertValidSlug(slug);
  if (postExists(slug)) throw new PostExistsError(`Post "${slug}" already exists`);
  assertValidHtml(html);
  assertValidMetadata(metadata);

  fs.writeFileSync(htmlPath(slug), html);
  fs.writeFileSync(jsonPath(slug), JSON.stringify(metadata, null, 2) + '\n');

  git(['add', `blog/${slug}.html`, `blog/${slug}.json`]);
  commit(`create post: ${slug}`, author);
}

export function editPost(
  slug: string,
  updates: { html?: string; metadata?: Partial<PostMetadata> },
  author?: AuthorIdentity,
): void {
  assertSlugEditable(slug);
  const current = readPost(slug);
  const html = updates.html ?? current.html;
  const metadata = { ...current.metadata, ...updates.metadata };

  if (updates.html !== undefined) assertValidHtml(html);
  assertValidMetadata(metadata);

  fs.writeFileSync(htmlPath(slug), html);
  fs.writeFileSync(jsonPath(slug), JSON.stringify(metadata, null, 2) + '\n');

  git(['add', `blog/${slug}.html`, `blog/${slug}.json`]);
  commit(`edit post: ${slug}`, author);
}

export function deletePost(slug: string, author?: AuthorIdentity): void {
  assertValidSlug(slug);
  assertSlugEditable(slug);
  if (!postExists(slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);

  git(['rm', `blog/${slug}.html`, `blog/${slug}.json`]);
  commit(`delete post: ${slug}`, author);
}

/** Starts (or refuses to start a second, competing) draft branch for a post. */
export function createDraftBranch(slug: string): void {
  assertValidSlug(slug);
  const info = draftBranchInfo(slug);
  if (info) {
    throw new PostLockedError(
      `Post "${slug}" is already checked out on ${draftBranchName(slug)} (last touched by ${info.author} at ${info.date}). Use that branch, or abandonDraft("${slug}") to release it.`,
    );
  }
  git(['checkout', 'main']);
  git(['checkout', '-b', draftBranchName(slug)]);
}

/** Discards a post's draft branch without publishing, releasing the lock on it. */
export function abandonDraft(slug: string): void {
  assertValidSlug(slug);
  const branch = draftBranchName(slug);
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

export function log(slug?: string): string {
  const args = ['log', '--oneline'];
  if (slug) {
    assertValidSlug(slug);
    args.push('--', `blog/${slug}.html`, `blog/${slug}.json`);
  }
  return git(args);
}

/** Diffs a post's current working-tree state against a ref (defaults to main). */
export function diff(slug: string, against = 'main'): string {
  assertValidSlug(slug);
  return git(['diff', against, '--', `blog/${slug}.html`, `blog/${slug}.json`]);
}

export function revertCommit(commitHash: string): void {
  git(['revert', '--no-edit', commitHash]);
}

export function revertFile(slug: string, commitHash: string): void {
  assertValidSlug(slug);
  if (!postExists(slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);
  git(['checkout', commitHash, '--', `blog/${slug}.html`, `blog/${slug}.json`]);
  git(['commit', '-m', `revert ${slug} to ${commitHash}`]);
}

export type PublishMode = 'direct' | 'pr';

/**
 * Hits a Vercel Deploy Hook to trigger a rebuild. Next.js's own on-demand
 * `revalidatePath`/`revalidateTag` API is the finer-grained alternative
 * (roadmap, see spec §8) — this stays available alongside it once that
 * exists, not replaced by it, since sometimes a full rebuild is genuinely
 * what you want (e.g. a nav/layout change vs. a single edited post).
 */
export async function revalidate(): Promise<void> {
  const url = process.env.VERCEL_DEPLOY_HOOK_URL;
  if (!url) throw new Error('VERCEL_DEPLOY_HOOK_URL is not configured');
  const res = await fetch(url, { method: 'POST' });
  if (!res.ok) {
    throw new Error(`Deploy hook responded with ${res.status} ${res.statusText}`);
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
): Promise<{ revalidated: boolean; revalidateError?: string }> {
  assertValidSlug(slug);
  const branch = draftBranchName(slug);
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

/** Pushes a draft branch so the app repo's pre-build pull can find it by name (see scripts/pull-content.mjs). */
export function preview(slug: string): { branch: string } {
  assertValidSlug(slug);
  const branch = draftBranchName(slug);
  if (!branchExists(branch)) throw new PostNotFoundError(`No draft branch for "${slug}"`);
  withPushAuth(() => git(['push', '-u', 'origin', branch]));
  return { branch };
}
