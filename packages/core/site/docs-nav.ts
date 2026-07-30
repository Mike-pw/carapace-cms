import type { Post } from '../lib/posts.ts';
import { outputPath } from '../lib/posts.ts';

/**
 * Docs sidebar nav + next/previous (spec §10 item 11) — grouping/ordering
 * is presentation logic over already-loaded Post data, not a generic
 * query, so it lives here (site/) rather than lib/posts.ts, matching how
 * site/seo.ts and site/markdown.ts are also "site-specific logic given
 * post data" rather than data queries themselves.
 */

export interface DocsNavItem {
  slug: string;
  /** The URL segment(s) this item actually links to — `outputPath(doc)`, same as `slug` when no `path` override is set. */
  path: string;
  title: string;
}

export interface DocsNavSection {
  section: string;
  items: DocsNavItem[];
}

/** Docs with no `section` set land in one bucket, listed first — not silently dropped from the sidebar. */
export const UNSECTIONED_LABEL = 'General';

/**
 * The four auto-generated reference pages — one list, shared by the docs
 * sidebar and the docs index page, rather than duplicated in both
 * (previously only in renderDocsIndex; adding the sidebar was the second
 * place this same list needed to exist, so it moved here instead of
 * copying it again).
 */
export const REFERENCE_PAGES: DocsNavItem[] = [
  { slug: 'reference/tools', path: 'reference/tools', title: 'MCP Tool List' },
  { slug: 'reference/style-guide', path: 'reference/style-guide', title: 'Style Guide' },
  { slug: 'reference/config', path: 'reference/config', title: 'Configuration' },
  { slug: 'reference/changelog', path: 'reference/changelog', title: 'Changelog' },
];

function compareByOrderThenTitle(a: Post, b: Post): number {
  if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
  if (a.order !== undefined) return -1; // ordered docs sort before unordered ones
  if (b.order !== undefined) return 1;
  return a.title.localeCompare(b.title);
}

/**
 * Groups docs by section (General first, then alphabetical), sorted by
 * `order` within each section — docs with no order fall after ordered
 * ones, alphabetically by title among themselves. Deliberately doesn't
 * include the auto-generated reference pages (Tool/Style-Guide/Config/
 * Changelog) — those aren't real collection entries with order/section,
 * so site/build.ts appends a fixed "Reference" section itself.
 */
export function buildDocsNav(docs: Post[]): DocsNavSection[] {
  const bySection = new Map<string, Post[]>();
  for (const doc of docs) {
    const section = doc.section ?? UNSECTIONED_LABEL;
    const existing = bySection.get(section);
    if (existing) existing.push(doc);
    else bySection.set(section, [doc]);
  }

  const sectionNames = [...bySection.keys()].sort((a, b) => {
    if (a === UNSECTIONED_LABEL) return -1;
    if (b === UNSECTIONED_LABEL) return 1;
    return a.localeCompare(b);
  });

  return sectionNames.map((section) => ({
    section,
    items: bySection
      .get(section)!
      .sort(compareByOrderThenTitle)
      .map((doc) => ({ slug: doc.slug, path: outputPath(doc), title: doc.title })),
  }));
}

/** Flattens the grouped sidebar structure into the one ordered sequence next/previous walks. */
export function flattenDocsNav(nav: DocsNavSection[]): DocsNavItem[] {
  return nav.flatMap((s) => s.items);
}

export function getPrevNext(flat: DocsNavItem[], slug: string): { prev?: DocsNavItem; next?: DocsNavItem } {
  const index = flat.findIndex((item) => item.slug === slug);
  if (index === -1) return {};
  return { prev: flat[index - 1], next: flat[index + 1] };
}

/**
 * Every distinct `docs_version` currently in use, newest first — the input
 * to both the version switcher (site/templates/docs.ts) and the per-version
 * listing pages (site/templates/docs-version.ts). Sorted with localeCompare's
 * numeric mode so "0.10.0" sorts after "0.9.0", not before it lexically.
 */
export function getAllDocsVersions(docs: Post[]): string[] {
  const versions = new Set(docs.map((d) => d.docs_version).filter((v): v is string => !!v));
  return [...versions].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}
