import fs from 'node:fs';
import { sanitizeHtml } from './sanitize.ts';
import { listSlugs, entryHtmlPath, entryJsonPath } from './content-paths.ts';

export interface EntryFrontmatter {
  title: string;
  date: string; // ISO 8601
}

export interface PostFrontmatter extends EntryFrontmatter {
  draft?: boolean;
  archived?: boolean;
  tags?: string[];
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

// Scheduled publishing (spec §10 item 7): a post dated in the future is
// hidden from production the same way a draft is, until its own date
// arrives — workers/scheduler/ is what notices the arrival and triggers
// the rebuild that makes it visible, since a static site only reflects
// this check at the moment it was last built. Never hides anything in
// non-production builds, matching how drafts stay visible locally too.
function isFutureDated(post: PostFrontmatter): boolean {
  return new Date(post.date).getTime() > Date.now();
}

export function getAllPosts(collection = 'blog'): Post[] {
  const posts = listSlugs(collection).map((slug) => readPost(slug, collection));
  const visible = isProductionEnv()
    ? posts.filter((p) => !p.draft && !p.archived && !isFutureDated(p))
    : posts;
  return visible.sort((a, b) => (a.date < b.date ? 1 : -1));
}

function getPostBySlug(slug: string, collection = 'blog'): Post | null {
  if (!listSlugs(collection).includes(slug)) return null;
  const post = readPost(slug, collection);
  if ((post.draft || post.archived || isFutureDated(post)) && isProductionEnv()) return null;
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
