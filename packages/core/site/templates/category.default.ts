import type { Post } from '../../lib/posts.ts';
import { outputPath } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';

/**
 * A category's cluster page (spec §10 item 11, renamed from "pillar"
 * 2026-07-26) — "a category page lists its cluster via query," the
 * item's own done-criterion. Same shape as the home page (a plain link
 * listing), so it deliberately reuses `.home`'s styling rather than a new
 * stylesheet — see notfound.ts for the same precedent. Not marked
 * data-pagefind-body for the same reason home.ts and the docs index
 * aren't: a pure list of links to pages that are already individually
 * indexed has nothing unique to search.
 */
export function renderCategoryPage(
  category: string,
  posts: Post[],
  canonicalUrl: string,
  urlPrefix: string,
  displayName: string,
): { html: string } {
  const items = posts
    .map(
      (post) =>
        `<li><a href="/${urlPrefix}/${outputPath(post)}/">${escapeHtml(post.title)}</a> <time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time></li>`,
    )
    .join('\n');

  const body = `<main class="home" id="main-content">
<p><a href="/${urlPrefix}/">&larr; All ${escapeHtml(displayName.toLowerCase())}</a></p>
<h1>${escapeHtml(category)}</h1>
<ul>
${items}
</ul>
</main>`;

  const html = layout({ title: `${category} — category`, body, extraStyles: ['/home.css'], canonicalUrl });
  return { html };
}
