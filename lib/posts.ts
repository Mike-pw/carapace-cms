import fs from 'node:fs';
import path from 'node:path';
import { sanitizeHtml } from './sanitize.ts';
import { collectionDir } from './content-paths.ts';

export interface EntryFrontmatter {
  title: string;
  date: string; // ISO 8601
}

export interface PostFrontmatter extends EntryFrontmatter {
  draft?: boolean;
  tags?: string[];
}

export interface Post extends PostFrontmatter {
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

function getAllSlugs(collection: string): string[] {
  return fs
    .readdirSync(collectionDir(collection))
    .filter((f) => f.endsWith('.html'))
    .map((f) => f.replace(/\.html$/, ''));
}

function readPost(slug: string, collection: string): Post {
  const dir = collectionDir(collection);
  const rawHtml = fs.readFileSync(path.join(dir, `${slug}.html`), 'utf8');
  const frontmatter = JSON.parse(
    fs.readFileSync(path.join(dir, `${slug}.json`), 'utf8'),
  ) as PostFrontmatter;
  return { slug, ...frontmatter, html: sanitizeHtml(rawHtml) };
}

export function getAllPosts(collection = 'blog'): Post[] {
  const posts = getAllSlugs(collection).map((slug) => readPost(slug, collection));
  const visible = isProductionEnv() ? posts.filter((p) => !p.draft) : posts;
  return visible.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getPostBySlug(slug: string, collection = 'blog'): Post | null {
  if (!getAllSlugs(collection).includes(slug)) return null;
  const post = readPost(slug, collection);
  if (post.draft && isProductionEnv()) return null;
  return post;
}

// Ranked by number of shared tags (most overlap first), tie-broken by most
// recent. Untagged posts have nothing to relate on, so they get nothing back
// rather than an arbitrary "recent posts" fallback that isn't actually related.
export function getRelatedPosts(slug: string, limit = 3, collection = 'blog'): Post[] {
  const current = getPostBySlug(slug, collection);
  if (!current?.tags?.length) return [];

  const currentTags = new Set(current.tags);
  return getAllPosts(collection)
    .filter((post) => post.slug !== slug)
    .map((post) => ({
      post,
      shared: post.tags?.filter((tag) => currentTags.has(tag)).length ?? 0,
    }))
    .filter(({ shared }) => shared > 0)
    .sort((a, b) => b.shared - a.shared || (a.post.date < b.post.date ? 1 : -1))
    .slice(0, limit)
    .map(({ post }) => post);
}
