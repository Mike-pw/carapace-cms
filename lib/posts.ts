import fs from 'node:fs';
import { sanitizeHtml } from './sanitize.ts';
import { listSlugs, entryHtmlPath, entryJsonPath } from './content-paths.ts';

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

// No live server evaluates this per-request anymore — it's read once per
// static-site build invocation. Cloudflare Pages' production environment
// variables set NODE_ENV=production explicitly; local dev builds leave it
// unset.
function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production';
}

function readPost(slug: string, collection: string): Post {
  const rawHtml = fs.readFileSync(entryHtmlPath(collection, slug), 'utf8');
  const frontmatter = JSON.parse(
    fs.readFileSync(entryJsonPath(collection, slug), 'utf8'),
  ) as PostFrontmatter;
  return { slug, ...frontmatter, html: sanitizeHtml(rawHtml) };
}

export function getAllPosts(collection = 'blog'): Post[] {
  const posts = listSlugs(collection).map((slug) => readPost(slug, collection));
  const visible = isProductionEnv() ? posts.filter((p) => !p.draft) : posts;
  return visible.sort((a, b) => (a.date < b.date ? 1 : -1));
}

function getPostBySlug(slug: string, collection = 'blog'): Post | null {
  if (!listSlugs(collection).includes(slug)) return null;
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
