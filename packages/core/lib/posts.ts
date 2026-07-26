import fs from 'node:fs';
import { sanitizeHtml } from './sanitize.ts';
import { listSlugs, entryHtmlPath, entryJsonPath } from './content-paths.ts';

export interface BaseEntryMetadata {
  title: string;
  date: string; // ISO 8601
}

export interface EntryMetadata extends BaseEntryMetadata {
  draft?: boolean;
  archived?: boolean;
  tags?: string[];
  // Universal across every collection, unlike the schema-registry fields
  // below — real gap found live (2026-07-26 field feedback): the blog
  // index showed only title + date because there was nothing else to
  // show. `excerpt` is a short-form summary distinct from the full body;
  // `featuredImage` is a filename already committed into this entry's own
  // directory (same convention add_image_url/add_image_data already use),
  // resolved relative to it at render time — not a second image pipeline.
  excerpt?: string;
  featuredImage?: string;
  // Schema-registry fields (lib/schema-registry.ts, spec §10 item 11) —
  // flat here regardless of which collection actually uses which field,
  // same existing pattern as draft/archived/tags above. pillar/source are
  // blog-scoped; docs_version/order/section are docs-scoped.
  pillar?: string;
  source?: string;
  docs_version?: string;
  order?: number;
  section?: string;
}

export interface Post extends EntryMetadata {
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
  const metadata = JSON.parse(
    fs.readFileSync(entryJsonPath(collection, slug), 'utf8'),
  ) as EntryMetadata;
  return { slug, ...metadata, html: sanitizeHtml(rawHtml) };
}

// Scheduled publishing (spec §10 item 7): a post dated in the future is
// hidden from production the same way a draft is, until its own date
// arrives — workers/scheduler/ is what notices the arrival and triggers
// the rebuild that makes it visible, since a static site only reflects
// this check at the moment it was last built. Never hides anything in
// non-production builds, matching how drafts stay visible locally too.
function isFutureDated(post: EntryMetadata): boolean {
  return new Date(post.date).getTime() > Date.now();
}

export function getAllPosts(collection = 'blog'): Post[] {
  const posts = listSlugs(collection).map((slug) => readPost(slug, collection));
  const visible = isProductionEnv()
    ? posts.filter((p) => !p.draft && !p.archived && !isFutureDated(p))
    : posts;
  return visible.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getPostBySlug(slug: string, collection = 'blog'): Post | null {
  if (!listSlugs(collection).includes(slug)) return null;
  const post = readPost(slug, collection);
  if ((post.draft || post.archived || isFutureDated(post)) && isProductionEnv()) return null;
  return post;
}

// Pillar queries (spec §10 item 11) — "cluster linking as a query, never
// human memory": which posts share a pillar, and what pillar a given post
// belongs to, are both derived live from metadata rather than tracked
// by hand anywhere. Blog-scoped in practice (pillar is a blog-only
// schema-registry field) but not hardcoded to 'blog' — same
// collection-generic pattern every other query in this file already
// follows.
export function getPostsByPillar(pillar: string, collection = 'blog'): Post[] {
  return getAllPosts(collection).filter((post) => post.pillar === pillar);
}

export function getPillarOfPost(slug: string, collection = 'blog'): string | undefined {
  return getPostBySlug(slug, collection)?.pillar;
}

/** Every distinct pillar value currently in use, sorted — the input to a pillar index page (site/build.ts). */
export function getAllPillars(collection = 'blog'): string[] {
  const pillars = new Set(getAllPosts(collection).map((post) => post.pillar).filter((p): p is string => !!p));
  return [...pillars].sort();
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
