import type { Post } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';
import { organizationJsonLd } from '../structured-data.ts';
import { loadAdopterConfig } from '../resolve-override.ts';

const { SITE_NAME } = await loadAdopterConfig();

export interface RenderedHome {
  html: string;
  jsonLdContents: string[];
}

export function renderHome(posts: Post[], canonicalUrl: string): RenderedHome {
  const items = posts
    .map(
      (post) =>
        `<li><a href="/blog/${post.slug}/">${escapeHtml(post.title)}</a> <time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time></li>`,
    )
    .join('\n');

  const body = `<main class="home" id="main-content">
<h1>${escapeHtml(SITE_NAME)}</h1>
<ul>
${items}
</ul>
</main>`;

  const jsonLdContents = [JSON.stringify(organizationJsonLd())];
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: SITE_NAME,
    body,
    extraStyles: ['/home.css'],
    canonicalUrl,
    jsonLdScripts,
  });

  return { html, jsonLdContents };
}
