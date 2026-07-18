import { escapeHtml } from '../html.ts';
import { SITE_NAME, SITE_DESCRIPTION } from '../config.ts';
import { SPECULATION_RULES_CONTENT } from '../speculation-rules.ts';

export interface LayoutOptions {
  title: string;
  body: string;
  extraStyles?: string[];
  description?: string;
  /** Absolute URL — omitted entirely (no canonical/OG tags) for non-indexable pages like 404. */
  canonicalUrl?: string;
  ogImageUrl?: string;
  markdownUrl?: string;
  /** Pre-serialized JSON-LD <script> tag(s) — the caller already ran these through structured-data.ts + JSON.stringify. */
  jsonLdScripts?: string[];
}

export function layout(opts: LayoutOptions): string {
  const { title, body, extraStyles = [], jsonLdScripts = [] } = opts;
  const description = opts.description ?? SITE_DESCRIPTION;

  const styleLinks = ['/fonts.css', '/globals.css', '/header.css', ...extraStyles]
    .map((href) => `<link rel="stylesheet" href="${href}">`)
    .join('\n');

  // Preloaded because fonts.css's @font-face rule is otherwise the only
  // thing that tells the browser this file exists — it wouldn't start
  // fetching until fonts.css itself was fetched and parsed. This is the
  // single file virtually every page needs immediately (body text,
  // regular weight, latin) — the other 5 font files aren't preloaded,
  // since guessing every page needs them all upfront would just compete
  // for bandwidth with content that matters more.
  // crossorigin is required even though this is same-origin — fonts are
  // always fetched in anonymous CORS mode regardless, and an unmatched
  // mode makes the browser silently double-fetch the file.
  const fontPreload = `<link rel="preload" href="/fonts/ibm-plex-sans-400-normal-latin.woff2" as="font" type="font/woff2" crossorigin>`;

  const seoTags = opts.canonicalUrl
    ? `<link rel="canonical" href="${escapeHtml(opts.canonicalUrl)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(opts.canonicalUrl)}">
<meta property="og:type" content="article">
${opts.ogImageUrl ? `<meta property="og:image" content="${escapeHtml(opts.ogImageUrl)}">` : ''}
<meta name="twitter:card" content="${opts.ogImageUrl ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
${opts.ogImageUrl ? `<meta name="twitter:image" content="${escapeHtml(opts.ogImageUrl)}">` : ''}`
    : '';

  const markdownLink = opts.markdownUrl
    ? `<link rel="alternate" type="text/markdown" href="${escapeHtml(opts.markdownUrl)}">`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
${seoTags}
${markdownLink}
${fontPreload}
${styleLinks}
${jsonLdScripts.join('\n')}
<script type="speculationrules">${SPECULATION_RULES_CONTENT}</script>
</head>
<body>
<a class="skip-link" href="#main-content">Skip to content</a>
<header class="site-header">
<a href="/">${escapeHtml(SITE_NAME)}</a>
</header>
${body}
</body>
</html>
`;
}
