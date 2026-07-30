import type { Post } from '../../lib/posts.ts';
import { outputPath } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';
import { organizationJsonLd } from '../structured-data.ts';

export interface RenderedBlogIndex {
  html: string;
  jsonLdContents: string[];
}

/**
 * Split out from what used to be home.default.ts (2026-07-24) — the
 * homepage now carries welcome/intro copy instead, so the post listing
 * that used to live at `/` moved here, to its own `/blog/` route. Reuses
 * `.home`/home.css rather than a new stylesheet — it's the same "simple
 * content page" container/list styling either page needs, not something
 * specific to being the site root.
 *
 * Generalized 2026-07-26 to render the index for any "post"-shaped
 * collection (schema-registry.ts), not just literally `blog` — urlPrefix
 * and displayName are what build.ts's per-collection loop now supplies
 * instead of a hardcoded '/blog/'/'Blog'.
 */
export function renderBlogIndex(
  posts: Post[],
  canonicalUrl: string,
  urlPrefix: string,
  displayName: string,
): RenderedBlogIndex {
  const items = posts
    .map((post) => {
      const postPath = outputPath(post);
      const thumbnail = post.featuredImage
        ? `<a href="/${urlPrefix}/${postPath}/" class="blog-index-thumbnail" tabindex="-1" aria-hidden="true"><img src="/${urlPrefix}/${postPath}/${escapeHtml(post.featuredImage)}" alt="" loading="lazy"></a>`
        : '';
      const excerpt = post.excerpt ? `<p class="blog-index-excerpt">${escapeHtml(post.excerpt)}</p>` : '';
      return `<li class="blog-index-item">
${thumbnail}
<div>
<a href="/${urlPrefix}/${postPath}/">${escapeHtml(post.title)}</a> <time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time>
${excerpt}
</div>
</li>`;
    })
    .join('\n');

  const body = `<main class="home" id="main-content">
<h1>${escapeHtml(displayName)}</h1>
<ul>
${items}
</ul>
</main>`;

  const jsonLdContents = [JSON.stringify(organizationJsonLd())];
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: displayName,
    body,
    extraStyles: ['/home.css'],
    canonicalUrl,
    jsonLdScripts,
  });

  return { html, jsonLdContents };
}
