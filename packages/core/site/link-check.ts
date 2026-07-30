import { JSDOM } from 'jsdom';
import type { Post } from '../lib/posts.ts';
import { outputPath } from '../lib/posts.ts';

export interface LinkCheckCollection {
  prefix: string;
  posts: Post[];
  /**
   * Additional valid paths within this prefix that aren't backed by a real
   * Post entry — e.g. the docs prefix's auto-generated reference pages
   * (site/docs-nav.ts::REFERENCE_PAGES). Needed since 2026-07-29's nested
   * `path` support widened the regex below to match slash-containing hrefs
   * like `/docs/reference/style-guide/`, which the old single-segment
   * regex could never match at all (silently skipped, not validated) — now
   * that they're actually checked, their real targets need to be listed as
   * known.
   */
  extraPaths?: string[];
}

/**
 * Scans every entry's rendered HTML for internal /<prefix>/<path>/ links
 * (across every collection passed in) and confirms the referenced path
 * actually exists within that same collection — the same
 * mechanism-over-memory instinct as the allowlist and the alt-text check: a
 * stale internal link (a renamed or deleted entry another entry still links
 * to) shouldn't survive silently into production. Only
 * /<prefix>/<path>/-shaped hrefs matching a known prefix are checked;
 * external and relative-but-not-entry-shaped links (e.g. "/") aren't this
 * function's concern. `<path>` matches an entry's `outputPath` — `slug`
 * unless a `path` override is set — including nested (`/`-separated)
 * segments.
 */
export function checkInternalLinks(collections: LinkCheckCollection[]): string[] {
  const knownByPrefix = new Map(
    collections.map((c) => [c.prefix, new Set([...c.posts.map((p) => outputPath(p)), ...(c.extraPaths ?? [])])]),
  );
  const prefixPattern = collections.map((c) => c.prefix).join('|');
  const regex = new RegExp(`^/(${prefixPattern})/([a-z0-9-]+(?:/[a-z0-9-]+)*)/?$`);
  const broken: string[] = [];

  for (const { posts } of collections) {
    for (const post of posts) {
      const dom = new JSDOM(`<!doctype html><body>${post.html}</body>`);
      for (const a of Array.from(dom.window.document.querySelectorAll('a'))) {
        const href = a.getAttribute('href') ?? '';
        const match = href.match(regex);
        if (!match) continue;
        const [, prefix, linkedPath] = match;
        if (!knownByPrefix.get(prefix)?.has(linkedPath)) {
          broken.push(`"${post.slug}" links to /${prefix}/${linkedPath}/, which doesn't exist`);
        }
      }
    }
  }

  return broken;
}
