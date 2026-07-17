import { JSDOM } from 'jsdom';
import type { Post } from '../lib/posts.ts';

/**
 * Scans every post's rendered HTML for internal /blog/<slug>/ links and
 * confirms the referenced slug actually exists among known posts — the
 * same mechanism-over-memory instinct as the allowlist and the alt-text
 * check: a stale internal link (a renamed or deleted post another post
 * still links to) shouldn't survive silently into production. Only
 * /blog/<slug>/-shaped hrefs are checked; external and relative-but-not-
 * post-shaped links (e.g. "/") aren't this function's concern.
 */
export function checkInternalLinks(posts: Post[]): string[] {
  const knownSlugs = new Set(posts.map((p) => p.slug));
  const broken: string[] = [];

  for (const post of posts) {
    const dom = new JSDOM(`<!doctype html><body>${post.html}</body>`);
    for (const a of Array.from(dom.window.document.querySelectorAll('a'))) {
      const href = a.getAttribute('href') ?? '';
      const match = href.match(/^\/blog\/([a-z0-9-]+)\/?$/);
      if (match && !knownSlugs.has(match[1])) {
        broken.push(`"${post.slug}" links to /blog/${match[1]}/, which doesn't exist`);
      }
    }
  }

  return broken;
}
