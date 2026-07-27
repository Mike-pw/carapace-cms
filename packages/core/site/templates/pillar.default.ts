import type { Post } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';

/**
 * A pillar's cluster page (spec §10 item 11) — "a pillar page lists its
 * cluster via query," the item's own done-criterion. Same shape as the
 * home page (a plain link listing), so it deliberately reuses `.home`'s
 * styling rather than a new stylesheet — see notfound.ts for the same
 * precedent. Not marked data-pagefind-body for the same reason home.ts
 * and the docs index aren't: a pure list of links to pages that are
 * already individually indexed has nothing unique to search.
 */
export function renderPillarPage(
  pillar: string,
  posts: Post[],
  canonicalUrl: string,
  urlPrefix: string,
  displayName: string,
): { html: string } {
  const items = posts
    .map(
      (post) =>
        `<li><a href="/${urlPrefix}/${post.slug}/">${escapeHtml(post.title)}</a> <time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time></li>`,
    )
    .join('\n');

  const body = `<main class="home" id="main-content">
<p><a href="/${urlPrefix}/">&larr; All ${escapeHtml(displayName.toLowerCase())}</a></p>
<h1>${escapeHtml(pillar)}</h1>
<ul>
${items}
</ul>
</main>`;

  const html = layout({ title: `${pillar} — pillar`, body, extraStyles: ['/home.css'], canonicalUrl });
  return { html };
}
