import fs from 'node:fs';
import path from 'node:path';
import { sanitizeHtml } from './sanitize.ts';

const CONTENT_DIR = path.join(process.cwd(), 'content', 'blog');

export interface PostMetadata {
  title: string;
  date: string; // ISO 8601
  draft?: boolean;
  tags?: string[];
}

export interface Post extends PostMetadata {
  slug: string;
  html: string; // already sanitized
}

// Vercel sets NODE_ENV=production for BOTH Preview and Production deploys —
// VERCEL_ENV is the actual signal that distinguishes them. Fall back to
// NODE_ENV for local dev/build where VERCEL_ENV is absent.
function isProductionEnv(): boolean {
  return process.env.VERCEL_ENV
    ? process.env.VERCEL_ENV === 'production'
    : process.env.NODE_ENV === 'production';
}

function getAllSlugs(): string[] {
  return fs
    .readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith('.html'))
    .map((f) => f.replace(/\.html$/, ''));
}

function readPost(slug: string): Post {
  const rawHtml = fs.readFileSync(path.join(CONTENT_DIR, `${slug}.html`), 'utf8');
  const metadata = JSON.parse(
    fs.readFileSync(path.join(CONTENT_DIR, `${slug}.json`), 'utf8'),
  ) as PostMetadata;
  return { slug, ...metadata, html: sanitizeHtml(rawHtml) };
}

export function getAllPosts(): Post[] {
  const posts = getAllSlugs().map(readPost);
  const visible = isProductionEnv() ? posts.filter((p) => !p.draft) : posts;
  return visible.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getPostBySlug(slug: string): Post | null {
  if (!getAllSlugs().includes(slug)) return null;
  const post = readPost(slug);
  if (post.draft && isProductionEnv()) return null;
  return post;
}
