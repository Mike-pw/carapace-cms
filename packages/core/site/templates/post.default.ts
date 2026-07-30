import type { Post } from '../../lib/posts.ts';
import { outputPath } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';
import { getSiteInfo } from '../site-info.ts';
import { articleJsonLd, breadcrumbJsonLd, type JsonLd } from '../structured-data.ts';
import { renderBreadcrumb, type BreadcrumbItem } from '../breadcrumb.ts';

export interface RenderedPost {
  html: string;
  /** Raw JSON-LD script contents (not the <script> tag) — for site/build.ts to hash into _headers. */
  jsonLdContents: string[];
}

export function renderPost(
  post: Post,
  opts: {
    canonicalUrl: string;
    ogImageUrl: string;
    markdownUrl: string;
    /** Which post-shaped collection this renders for (schema-registry.ts) — e.g. "blog", "comparisons". Drives related-post and category-cluster link targets. */
    urlPrefix: string;
    /** Caller-computed (site/build.ts calls lib/posts.ts::getRelatedPosts) — this keeps renderPost a genuinely pure function with no filesystem access of its own, which is what makes it safely callable from workers/preview/index.ts too. Omit/empty for a single-draft preview context, where "related posts" isn't a meaningful concept anyway. */
    related?: Post[];
    /** Draft previews only. */
    noindex?: boolean;
    /** Draft previews only — see LayoutOptions.assetBaseUrl. */
    assetBaseUrl?: string;
    /** Caller-computed (site/build.ts calls site/embeds.ts::extractVideoEmbeds + structured-data.ts::videoObjectJsonLd) — same "pure function, no filesystem" reasoning as `related`. Empty/omitted means no video-embed on this entry. */
    extraJsonLd?: JsonLd[];
  },
): RenderedPost {
  const related = opts.related ?? [];
  const relatedHtml =
    related.length > 0
      ? `<nav class="related-posts" aria-label="Related posts">
<h2>Related posts</h2>
<ul>
${related
  .map(
    (r) =>
      `<li><a href="/${opts.urlPrefix}/${outputPath(r)}/">${escapeHtml(r.title)}</a> <time datetime="${escapeHtml(r.date)}">${escapeHtml(r.date)}</time></li>`,
  )
  .join('\n')}
</ul>
</nav>`
      : '';

  // Surfaces the category as a real link (spec §10 item 11, renamed from
  // "pillar" 2026-07-26) rather than an invisible metadata field —
  // otherwise the category page built from it (site/build.ts) has no
  // inbound link from anywhere on the site.
  const categoryHtml = post.category
    ? `<p class="post-category">Category: <a href="/${opts.urlPrefix}/category/${escapeHtml(post.category)}/">${escapeHtml(post.category)}</a></p>`
    : '';

  const breadcrumbItems: BreadcrumbItem[] = [
    { label: getSiteInfo().name, href: '/' },
    { label: post.title },
  ];
  const breadcrumbHtml = renderBreadcrumb(breadcrumbItems);

  // post.html is already sanitized by lib/posts.ts and injected raw — the
  // one place in this file that intentionally does NOT go through
  // escapeHtml(). Everything else here is plain text and must be escaped.
  const body = `<article class="post" id="main-content" data-pagefind-body>
${breadcrumbHtml}
<h1>${escapeHtml(post.title)}</h1>
<time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time>
${categoryHtml}
${post.html}
${relatedHtml}
</article>`;

  // JSON.stringify runs exactly once per object — the same string gets
  // embedded in the <script> tag and hashed for CSP, so they can never
  // drift from each other (a re-serialization anywhere would change the
  // hash and silently break the script under CSP).
  const jsonLdContents = [
    articleJsonLd(post, opts.canonicalUrl, opts.ogImageUrl),
    breadcrumbJsonLd(breadcrumbItems, opts.canonicalUrl),
    ...(opts.extraJsonLd ?? []),
  ].map((obj) => JSON.stringify(obj));
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: post.title,
    body,
    extraStyles: ['/post.css'],
    description: post.seoMetadata?.description ?? post.excerpt,
    canonicalUrl: opts.canonicalUrl,
    ogImageUrl: opts.ogImageUrl,
    markdownUrl: opts.markdownUrl,
    noindex: opts.noindex,
    assetBaseUrl: opts.assetBaseUrl,
    jsonLdScripts,
    readingProgress: true,
  });

  return { html, jsonLdContents };
}
