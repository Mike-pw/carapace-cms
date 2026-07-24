import type { Post } from '../../lib/posts.ts';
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
 */
export function renderBlogIndex(posts: Post[], canonicalUrl: string): RenderedBlogIndex {
  const items = posts
    .map(
      (post) =>
        `<li><a href="/blog/${post.slug}/">${escapeHtml(post.title)}</a> <time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time></li>`,
    )
    .join('\n');

  const body = `<main class="home" id="main-content">
<h1>Blog</h1>
<ul>
${items}
</ul>
</main>`;

  const jsonLdContents = [JSON.stringify(organizationJsonLd())];
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: 'Blog',
    body,
    extraStyles: ['/home.css'],
    canonicalUrl,
    jsonLdScripts,
  });

  return { html, jsonLdContents };
}
