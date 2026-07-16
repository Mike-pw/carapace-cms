import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sanitizeHtml } from './sanitize.ts';
import type { PostMetadata } from './posts.ts';

const CONTENT_REPO_DIR = path.join(process.cwd(), 'content');
const BLOG_DIR = path.join(CONTENT_REPO_DIR, 'blog');
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export class ContentValidationError extends Error {}
export class PostNotFoundError extends Error {}
export class PostExistsError extends Error {}

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: CONTENT_REPO_DIR, encoding: 'utf8' }).trim();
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

export function createPost(slug: string, html: string, metadata: PostMetadata): void {
  assertValidSlug(slug);
  if (postExists(slug)) throw new PostExistsError(`Post "${slug}" already exists`);
  assertValidHtml(html);
  assertValidMetadata(metadata);

  fs.writeFileSync(htmlPath(slug), html);
  fs.writeFileSync(jsonPath(slug), JSON.stringify(metadata, null, 2) + '\n');

  git(['add', `blog/${slug}.html`, `blog/${slug}.json`]);
  git(['commit', '-m', `create post: ${slug}`]);
}

export function editPost(
  slug: string,
  updates: { html?: string; metadata?: Partial<PostMetadata> },
): void {
  const current = readPost(slug);
  const html = updates.html ?? current.html;
  const metadata = { ...current.metadata, ...updates.metadata };

  if (updates.html !== undefined) assertValidHtml(html);
  assertValidMetadata(metadata);

  fs.writeFileSync(htmlPath(slug), html);
  fs.writeFileSync(jsonPath(slug), JSON.stringify(metadata, null, 2) + '\n');

  git(['add', `blog/${slug}.html`, `blog/${slug}.json`]);
  git(['commit', '-m', `edit post: ${slug}`]);
}

export function deletePost(slug: string): void {
  assertValidSlug(slug);
  if (!postExists(slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);

  git(['rm', `blog/${slug}.html`, `blog/${slug}.json`]);
  git(['commit', '-m', `delete post: ${slug}`]);
}

export function createBranch(name: string): void {
  git(['checkout', '-b', name]);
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

export function revertCommit(commitHash: string): void {
  git(['revert', '--no-edit', commitHash]);
}

export function revertFile(slug: string, commitHash: string): void {
  assertValidSlug(slug);
  if (!postExists(slug)) throw new PostNotFoundError(`No post with slug "${slug}"`);
  git(['checkout', commitHash, '--', `blog/${slug}.html`, `blog/${slug}.json`]);
  git(['commit', '-m', `revert ${slug} to ${commitHash}`]);
}
