import type { Post } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.ts';
import { articleJsonLd, breadcrumbJsonLd } from '../structured-data.ts';
import { editUrl } from '../edit-link.ts';

export interface RenderedDocsPage {
  html: string;
  /** Raw JSON-LD script contents (not the <script> tag) — for site/build.ts to hash into _headers. */
  jsonLdContents: string[];
}

export function renderDocsPage(
  doc: Post,
  opts: { canonicalUrl: string; noindex?: boolean; assetBaseUrl?: string },
): RenderedDocsPage {
  const edit = editUrl('docs', doc.slug);
  const editLink = edit
    ? `<p class="edit-link"><a href="${escapeHtml(edit)}">Suggest an edit</a></p>`
    : '';

  // doc.html is already sanitized by lib/posts.ts and injected raw — same
  // trust boundary as site/templates/post.ts. Everything else here is plain
  // text and must be escaped.
  const body = `<article class="docs-page" id="main-content" data-pagefind-body>
<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/docs/">Docs</a></nav>
<h1>${escapeHtml(doc.title)}</h1>
${doc.html}
${editLink}
</article>`;

  const jsonLdContents = [articleJsonLd(doc, opts.canonicalUrl), breadcrumbJsonLd(doc, opts.canonicalUrl)].map(
    (obj) => JSON.stringify(obj),
  );
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: doc.title,
    body,
    extraStyles: ['/docs.css'],
    canonicalUrl: opts.canonicalUrl,
    noindex: opts.noindex,
    assetBaseUrl: opts.assetBaseUrl,
    jsonLdScripts,
  });

  return { html, jsonLdContents };
}

export function renderDocsIndex(docs: Post[], canonicalUrl: string): RenderedDocsPage {
  const items = docs
    .map((d) => `<li><a href="/docs/${d.slug}/">${escapeHtml(d.title)}</a></li>`)
    .join('\n');

  const referenceItems = [
    ['tools', 'MCP Tool Reference'],
    ['style-guide', 'Style Guide Reference'],
    ['config', 'Configuration Reference'],
    ['changelog', 'Changelog'],
  ]
    .map(([slug, title]) => `<li><a href="/docs/reference/${slug}/">${escapeHtml(title)}</a></li>`)
    .join('\n');

  const body = `<main class="docs-index" id="main-content">
<h1>Docs</h1>
<ul>
${items}
</ul>
<h2>Reference</h2>
<p>Generated straight from the codebase — always current.</p>
<ul>
${referenceItems}
</ul>
</main>`;

  const html = layout({ title: 'Docs', body, extraStyles: ['/docs.css'], canonicalUrl });
  return { html, jsonLdContents: [] };
}
