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
  // Reserved since the spec's naming pass, built for real 2026-07-26 against
  // confirmed gaps in structured-data.ts (no description/image) and the
  // post/docs templates (no per-entry canonical or OG-image override — every
  // page silently fell back to sitewide defaults or the generated title card).
  // Unvalidated pass-through, same trust-the-caller precedent as
  // featuredImage above: `ogImage` is a filename already attached via
  // add_image_url/add_image_data, not a second image pipeline.
  seoMetadata?: {
    description?: string;
    ogImage?: string;
    canonical?: string;
  };
  // Schema-registry fields (lib/schema-registry.ts, spec §10 item 11) —
  // flat here regardless of which collection actually uses which field,
  // same existing pattern as draft/archived/tags above. category/source are
  // blog-scoped; docs_version/order/section are docs-scoped. Renamed from
  // "pillar" 2026-07-26 (marketing settled on the term) — readPost below
  // still reads a legacy "pillar" key off disk as a fallback, since every
  // post published before the rename has that literal key in its
  // index.json; nothing is ever written under the old key again.
  category?: string;
  source?: string;
  docs_version?: string;
  order?: number;
  section?: string;
  // Auto-generated image descriptions + alt text, keyed by the image's
  // filename (the bare filename it's referenced by, alongside index.html/
  // index.json — spec §5.1). Populated at upload time by
  // lib/describe-image.ts when site.imageDescriptionApiKey is configured
  // (ROADMAP.md mid-term "Image captions/descriptions", 2026-07-29):
  // `description` powers the search_images/list_images MCP tools;
  // `altText` is auto-filled into content HTML by lib/alt-text-backfill.ts
  // when an author leaves an <img> alt empty. Optional and unvalidated
  // pass-through, same trust-the-caller posture as seoMetadata/featuredImage
  // above — a human or agent can always correct a stored value later.
  images?: Record<string, { description: string; altText: string }>;
  // User-registrable taxonomies (lib/taxonomies.ts, ROADMAP.md mid-term
  // item, 2026-07-27) — a flat map keyed by taxonomy name, value shape
  // (single string vs string[]) driven by that taxonomy's own registered
  // cardinality. Unvalidated pass-through against the real registry at
  // write time, same "trust the caller" precedent as tags/seoMetadata —
  // see lib/taxonomies.ts's own module docstring for the fuller reasoning.
  // Deliberately separate from category/tags, not a replacement for
  // either — those stay their own hardcoded mechanisms.
  taxonomyValues?: Record<string, string | string[]>;
  // Optional, independently-settable output path (ROADMAP.md mid-term
  // "Nested/hierarchical output paths", 2026-07-29) — controls the URL only.
  // `slug` never doubles as URL structure: it stays the flat identifier used
  // for git branch names, editing, and lookups (content-paths.ts storage,
  // content-ops.ts/content-ops-remote.ts write locking) regardless of what
  // `path` is set to. Kebab-case segments joined by `/`
  // (content-validation.ts::assertValidPath); unset means the URL falls
  // back to the flat `/<collection>/<slug>/` shape every entry had before
  // this field existed.
  path?: string;
}

export interface Post extends EntryMetadata {
  slug: string;
  html: string; // already sanitized
}

/** The URL segment(s) an entry actually renders at — `path` when set, `slug` otherwise. */
export function outputPath(entry: Pick<EntryMetadata, 'path'> & { slug: string }): string {
  return entry.path || entry.slug;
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
  const raw = JSON.parse(fs.readFileSync(entryJsonPath(collection, slug), 'utf8')) as EntryMetadata & { pillar?: string };
  // pillar -> category read-time fallback (2026-07-26) — see EntryMetadata's
  // own comment above. Never re-written under the old key: createPost/
  // editPost (content-ops.ts/content-ops-remote.ts) only ever write "category".
  const { pillar, ...metadata } = raw;
  if (metadata.category === undefined && pillar !== undefined) metadata.category = pillar;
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

// Category queries (spec §10 item 11, renamed from "pillar" 2026-07-26) —
// "cluster linking as a query, never human memory": which posts share a
// category, and what category a given post belongs to, are both derived
// live from metadata rather than tracked by hand anywhere. Blog-scoped in
// practice (category is a blog-only schema-registry field) but not
// hardcoded to 'blog' — same collection-generic pattern every other query
// in this file already follows.
export function getPostsByCategory(category: string, collection = 'blog'): Post[] {
  return getAllPosts(collection).filter((post) => post.category === category);
}

export function getCategoryOfPost(slug: string, collection = 'blog'): string | undefined {
  return getPostBySlug(slug, collection)?.category;
}

/** Every distinct category value currently in use, sorted — the input to a category index page (site/build.ts). */
export function getAllCategories(collection = 'blog'): string[] {
  const categories = new Set(getAllPosts(collection).map((post) => post.category).filter((c): c is string => !!c));
  return [...categories].sort();
}

// Generic taxonomy queries (lib/taxonomies.ts, 2026-07-27) — the
// registrable generalization of the category-query trio above. These read
// straight off `taxonomyValues`, work for any taxonomy name regardless of
// whether it's registered (an unregistered name just returns nothing, the
// same "unenforced, registry is documentation not a gate" posture
// taxonomies.ts's own module docstring describes), and handle both
// cardinalities (a single string, or an array) transparently.
function taxonomyValuesAsArray(post: Post, taxonomyName: string): string[] {
  const value = post.taxonomyValues?.[taxonomyName];
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

export function getEntriesByTaxonomy(taxonomyName: string, value: string, collection = 'blog'): Post[] {
  return getAllPosts(collection).filter((post) => taxonomyValuesAsArray(post, taxonomyName).includes(value));
}

export function getTaxonomyValuesForEntry(slug: string, taxonomyName: string, collection = 'blog'): string | string[] | undefined {
  return getPostBySlug(slug, collection)?.taxonomyValues?.[taxonomyName];
}

/** Every distinct value currently in use for a given taxonomy, sorted — the same discoverability role getAllCategories plays for category, generalized. Feeds describe_taxonomies. */
export function getAllTaxonomyValues(taxonomyName: string, collection = 'blog'): string[] {
  const values = new Set(getAllPosts(collection).flatMap((post) => taxonomyValuesAsArray(post, taxonomyName)));
  return [...values].sort();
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
