import { escapeHtml } from '../html.ts';
import { getSiteInfo } from '../site-info.ts';
import { getNav } from '../nav-info.ts';
import { resolveNavHref, type NavItem } from '../../lib/nav.ts';
import { SPECULATION_RULES_CONTENT } from '../speculation-rules.ts';

/**
 * Recursive — a leaf renders as a plain link; a group renders as a native
 * `<details>`/`<summary>` dropdown, same "native disclosure, zero JS"
 * mechanism the docs sidebar accordion already established
 * (site/templates/docs.default.ts::renderSidebar), including the shared
 * `name` attribute so only one nav dropdown is open at a time — one flat
 * "site-nav" name at every nesting level (not a name unique per group),
 * matching that file's own precedent of one shared name across every
 * sibling regardless of depth, not a per-level scheme: simpler, and the
 * only real failure mode (opening one dropdown could auto-close an
 * unrelated already-open submenu elsewhere in the tree) is themselves
 * `<details>`, still keyboard-operable via Tab + Enter/Space with no
 * script needed for that part either.
 */
function renderNavItem(item: NavItem, docsLandingPath: string | undefined): string {
  if ('href' in item) {
    return `<a href="${escapeHtml(resolveNavHref(item.href, docsLandingPath))}">${escapeHtml(item.label)}</a>`;
  }
  const children = item.items
    .map((child) => `<li>${renderNavItem(child, docsLandingPath)}</li>`)
    .join('\n');
  return `<details class="site-nav-group" name="site-nav">
<summary>${escapeHtml(item.label)}</summary>
<ul>
${children}
</ul>
</details>`;
}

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
  /** Draft previews only — never true for anything the production build renders. */
  noindex?: boolean;
  /**
   * Prefix for static asset paths (stylesheets, font preloads) — empty
   * string (default) for the production build, where the page and its
   * assets share one origin. The preview Worker runs on its own
   * *.workers.dev origin and doesn't bundle/serve its own copy of these
   * files, so it sets this to the production origin instead, e.g.
   * "https://carapace-cms.com" — loading production's real,
   * current assets rather than duplicating a copy that could drift.
   */
  assetBaseUrl?: string;
  /**
   * ROADMAP.md Near-term, scoped 2026-07-29 — a thin bar tracking scroll
   * position, common on long-form blog/docs pages specifically (not
   * every page: nothing to "read progress" through on the home page or
   * an index listing). Pure CSS (`animation-timeline: scroll(root)`,
   * site/styles/globals.css), no script, following this project's own
   * "native over JS" instinct (native `<details>` for accordions, CSS
   * `interpolate-size` for the docs sidebar) — genuinely no JS fallback
   * needed, since the CSS itself degrades harmlessly (the bar simply
   * never appears) on a browser without scroll-driven-animation support,
   * same "@supports-gated, sane default either way" shape as reveal.js's
   * own reduced-motion CSS default.
   */
  readingProgress?: boolean;
}

export function layout(opts: LayoutOptions): string {
  const siteInfo = getSiteInfo();
  const nav = getNav();
  const { title, body, extraStyles = [], jsonLdScripts = [] } = opts;
  const description = opts.description ?? siteInfo.description;
  const assetBase = opts.assetBaseUrl ?? '';

  const navLinksMarkup = nav.items.map((item) => renderNavItem(item, siteInfo.docsLandingPath)).join('\n');
  const ctaMarkup = `<a href="${escapeHtml(resolveNavHref(nav.cta.href, siteInfo.docsLandingPath))}" class="button-primary site-cta">${escapeHtml(nav.cta.label)}</a>`;

  const styleLinks = ['/fonts.css', '/globals.css', '/header.css', ...extraStyles]
    .map((href) => `<link rel="stylesheet" href="${assetBase}${href}">`)
    .join('\n');

  // Preloaded because fonts.css's @font-face rules are otherwise the only
  // thing that tells the browser these files exist — they wouldn't start
  // fetching until fonts.css itself was fetched and parsed. That head
  // start is what lets font-display: optional's short first-paint budget
  // actually succeed on a cold visit instead of falling back. Two files:
  // body text (regular, latin) and the heading font — every page has a
  // prominent above-the-fold heading, so both are needed immediately on
  // essentially every view. The remaining font files (bold body,
  // latin-ext subsets) aren't preloaded: guessing every page needs them
  // upfront would just compete for bandwidth with content that matters.
  // crossorigin is required even though this is same-origin — fonts are
  // always fetched in anonymous CORS mode regardless, and an unmatched
  // mode makes the browser silently double-fetch the file.
  const fontPreload = [
    '/fonts/ibm-plex-sans-400-normal-latin.woff2',
    '/fonts/space-grotesk-600-normal-latin.woff2',
  ]
    .map((href) => `<link rel="preload" href="${assetBase}${href}" as="font" type="font/woff2" crossorigin>`)
    .join('\n');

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

  // Search only renders on the real production build, not the Preview
  // Worker (assetBaseUrl set): the Pagefind index is a build-time artifact
  // of whatever's currently on main, and loading it plus search.js
  // cross-origin from *.workers.dev would need its own CORS carve-out for
  // a preview-only edge case — same "preview is a deliberately simpler
  // subset" precedent as the Worker's own images/OG-image gaps.
  const searchMarkup = assetBase
    ? ''
    : `<div class="site-search" data-site-search>
<label for="site-search-input" class="visually-hidden">Search</label>
<input type="search" id="site-search-input" placeholder="Search" autocomplete="off" data-site-search-input>
<ul class="site-search-results" data-site-search-results hidden></ul>
</div>`;
  const searchScript = assetBase ? '' : '<script type="module" src="/search.js"></script>';
  // Unlike search.js, this has no Pagefind-index/CORS dependency — pure
  // DOM decoration of whatever <pre> elements are already on the page —
  // so it loads unconditionally, including on the Preview Worker.
  const codeCopyScript = `<script type="module" src="${assetBase}/code-copy.js"></script>`;
  // Same unconditional-load reasoning as code-copy.js: no Pagefind/CORS
  // dependency, just IntersectionObserver against whatever [reveal]
  // elements are already on the page.
  const revealScript = `<script type="module" src="${assetBase}/reveal.js"></script>`;
  // Same unconditional-load reasoning as reveal.js/code-copy.js — queries
  // the page once for its own reserved tag and does nothing if none
  // present. Real module imports resolve their own dependencies
  // (counter.js/reveal.js -> in-view.js) automatically, no separate
  // wiring needed here.
  const counterScript = `<script type="module" src="${assetBase}/counter.js"></script>`;
  const toggleScript = `<script type="module" src="${assetBase}/toggle.js"></script>`;
  const selectGroupScript = `<script type="module" src="${assetBase}/select-group.js"></script>`;
  // Same unconditional-load reasoning as every other JS-behavior
  // primitive here — queries for filter-search, no-ops if none present.
  // select-group.js imports applyFilters from here directly (a real ES
  // module import, not a second copy of the logic), so this executes
  // once regardless of which script tag the browser loads first.
  const filterScript = `<script type="module" src="${assetBase}/filter.js"></script>`;
  // Dogfoods the toggle primitive (2026-07-27) rather than duplicating
  // its own scroll-to-top click handler — real site chrome (like
  // search/header), not MCP-authored content, but toggle.js doesn't care
  // where a <toggle> tag came from, and reusing it here is the real proof
  // it composes cleanly outside content too. Starts hidden; back-to-top.js
  // only handles revealing it once the header scrolls out of view
  // (in-view.js's inView(), observing .site-header itself — no extra
  // sentinel markup needed) — the click-to-scroll behavior is toggle.js's.
  const backToTopMarkup = '<toggle scroll id="back-to-top" class="back-to-top" aria-label="Back to top" hidden>↑</toggle>';
  const backToTopScript = `<script type="module" src="${assetBase}/back-to-top.js"></script>`;
  // No-ops on any page without a .docs-toc (every page except docs) —
  // same "load unconditionally, do nothing if nothing to do" posture as
  // code-copy.js.
  const scrollspyScript = `<script type="module" src="${assetBase}/scrollspy.js"></script>`;
  // Same unconditional-load reasoning as every other JS-behavior primitive
  // here — queries for its own reserved tag/attribute and no-ops if none
  // present.
  const marqueeScript = `<script type="module" src="${assetBase}/marquee.js"></script>`;
  const imageCompareScript = `<script type="module" src="${assetBase}/image-compare.js"></script>`;
  const readingProgressMarkup = opts.readingProgress ? '<div class="reading-progress" aria-hidden="true"></div>' : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="${assetBase}/favicon.svg" type="image/svg+xml">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
${opts.noindex ? '<meta name="robots" content="noindex">' : ''}
${seoTags}
${markdownLink}
${fontPreload}
${styleLinks}
${jsonLdScripts.join('\n')}
<script type="speculationrules">${SPECULATION_RULES_CONTENT}</script>
</head>
<body>
${readingProgressMarkup}
<a class="skip-link" href="#main-content">Skip to content</a>
<header class="site-header">
<a href="/" class="site-logo">${escapeHtml(siteInfo.name)}</a>
<nav class="site-nav" aria-label="Primary">
${navLinksMarkup}
</nav>
${searchMarkup}
${ctaMarkup}
</header>
${body}
${backToTopMarkup}
${searchScript}
${codeCopyScript}
${revealScript}
${counterScript}
${toggleScript}
${selectGroupScript}
${filterScript}
${backToTopScript}
${scrollspyScript}
${marqueeScript}
${imageCompareScript}
</body>
</html>
`;
}
