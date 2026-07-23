import { JSDOM } from 'jsdom';
import type { Post } from '../lib/posts.ts';

export interface LinkCheckCollection {
  prefix: string;
  posts: Post[];
}

/**
 * Scans every entry's rendered HTML for internal /<prefix>/<slug>/ links
 * (across every collection passed in) and confirms the referenced slug
 * actually exists within that same collection — the same
 * mechanism-over-memory instinct as the allowlist and the alt-text check: a
 * stale internal link (a renamed or deleted entry another entry still links
 * to) shouldn't survive silently into production. Only
 * /<prefix>/<slug>/-shaped hrefs matching a known prefix are checked;
 * external and relative-but-not-entry-shaped links (e.g. "/") aren't this
 * function's concern.
 */
export function checkInternalLinks(collections: LinkCheckCollection[]): string[] {
  const knownByPrefix = new Map(collections.map((c) => [c.prefix, new Set(c.posts.map((p) => p.slug))]));
  const prefixPattern = collections.map((c) => c.prefix).join('|');
  const regex = new RegExp(`^/(${prefixPattern})/([a-z0-9-]+)/?$`);
  const broken: string[] = [];

  for (const { posts } of collections) {
    for (const post of posts) {
      const dom = new JSDOM(`<!doctype html><body>${post.html}</body>`);
      for (const a of Array.from(dom.window.document.querySelectorAll('a'))) {
        const href = a.getAttribute('href') ?? '';
        const match = href.match(regex);
        if (!match) continue;
        const [, prefix, slug] = match;
        if (!knownByPrefix.get(prefix)?.has(slug)) {
          broken.push(`"${post.slug}" links to /${prefix}/${slug}/, which doesn't exist`);
        }
      }
    }
  }

  return broken;
}
