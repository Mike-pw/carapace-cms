import { getRelatedPosts, type Post } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.ts';
import { articleJsonLd, breadcrumbJsonLd } from '../structured-data.ts';

export interface RenderedPost {
  html: string;
  /** Raw JSON-LD script contents (not the <script> tag) — for site/build.ts to hash into _headers. */
  jsonLdContents: string[];
}

export function renderPost(
  post: Post,
  opts: { canonicalUrl: string; ogImageUrl: string; markdownUrl: string },
): RenderedPost {
  const related = getRelatedPosts(post.slug);
  const relatedHtml =
    related.length > 0
      ? `<nav class="related-posts" aria-label="Related posts">
<h2>Related posts</h2>
<ul>
${related
  .map(
    (r) =>
      `<li><a href="/blog/${r.slug}/">${escapeHtml(r.title)}</a> <time datetime="${escapeHtml(r.date)}">${escapeHtml(r.date)}</time></li>`,
  )
  .join('\n')}
</ul>
</nav>`
      : '';

  // post.html is already sanitized by lib/posts.ts and injected raw — the
  // one place in this file that intentionally does NOT go through
  // escapeHtml(). Everything else here is plain text and must be escaped.
  const body = `<article class="post" id="main-content">
<h1>${escapeHtml(post.title)}</h1>
<time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time>
${post.html}
${relatedHtml}
</article>`;

  // JSON.stringify runs exactly once per object — the same string gets
  // embedded in the <script> tag and hashed for CSP, so they can never
  // drift from each other (a re-serialization anywhere would change the
  // hash and silently break the script under CSP).
  const jsonLdContents = [articleJsonLd(post, opts.canonicalUrl), breadcrumbJsonLd(post, opts.canonicalUrl)].map(
    (obj) => JSON.stringify(obj),
  );
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: post.title,
    body,
    extraStyles: ['/post.css'],
    canonicalUrl: opts.canonicalUrl,
    ogImageUrl: opts.ogImageUrl,
    markdownUrl: opts.markdownUrl,
    jsonLdScripts,
  });

  return { html, jsonLdContents };
}
