import type { Post } from '../../lib/posts.ts';
import { outputPath } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.default.ts';
import { getSiteInfo } from '../site-info.ts';
import { articleJsonLd, breadcrumbJsonLd, type JsonLd } from '../structured-data.ts';
import { renderBreadcrumb, type BreadcrumbItem } from '../breadcrumb.ts';
import { editUrl } from '../edit-link.ts';
import { REFERENCE_PAGES, type DocsNavSection, type DocsNavItem } from '../docs-nav.ts';
import type { TocEntry } from '../toc.ts';

export interface RenderedDocsPage {
  html: string;
  /** Raw JSON-LD script contents (not the <script> tag) — for site/build.ts to hash into _headers. */
  jsonLdContents: string[];
}

/**
 * Sidebar nav (spec §10 item 11) — the same grouped structure on every
 * docs-area page, including the auto-generated reference pages (a docs
 * reader shouldn't lose navigation just by clicking into the Tool
 * Reference page — site/docs-reference.ts imports this directly rather
 * than duplicating it). `currentSlug` gets `aria-current="page"`, not a
 * class, so screen readers announce it without needing separate
 * visual-only styling to carry that meaning.
 *
 * Each section is a <details>, not a plain <div> — real, native nesting
 * (expand/collapse, disclosure triangle, keyboard-operable) for free, no
 * JS. All sections share one `name` attribute, which real, current
 * browsers (Chrome 120+/Safari 17.4+/Firefox 122+) treat as an exclusive
 * accordion group — opening one auto-closes the others, still zero JS
 * (found live, 2026-07-26: an unnamed group left every section open
 * always, which got noisy fast with more than a couple sections). Only
 * the section containing currentSlug starts open, so a reader always
 * lands with their own location visible without extra clicks; if nothing
 * matches (e.g. a page not in this nav at all), the first section opens
 * instead of leaving the whole sidebar collapsed.
 */
export function renderSidebar(nav: DocsNavSection[], currentSlug: string): string {
  const navItem = (item: DocsNavItem) =>
    `<li><a href="/docs/${item.path}/"${item.slug === currentSlug ? ' aria-current="page"' : ''}>${escapeHtml(item.title)}</a></li>`;

  const containsCurrent = (items: DocsNavItem[]) => items.some((item) => item.slug === currentSlug);
  const groups = [...nav.map((section) => section.items), REFERENCE_PAGES];
  const openIndex = groups.findIndex(containsCurrent);
  const fallbackIndex = openIndex === -1 ? 0 : openIndex;

  const detailsBlock = (title: string, items: DocsNavItem[], index: number) =>
    `<details class="docs-sidebar-section" name="docs-sidebar"${index === fallbackIndex ? ' open' : ''}>
<summary>${escapeHtml(title)}</summary>
<ul>
${items.map(navItem).join('\n')}
</ul>
</details>`;

  const sections = nav.map((section, i) => detailsBlock(section.section, section.items, i)).join('\n');
  const referenceSection = detailsBlock('Reference', REFERENCE_PAGES, nav.length);

  return `<nav class="docs-sidebar" aria-label="Docs navigation">
${sections}
${referenceSection}
</nav>`;
}

/**
 * Pure — just templates over already-extracted TocEntry[] data, no jsdom
 * (that lives in site/toc.ts, called only from site/build.ts). Safe for
 * this file to own, unlike the extraction itself, since this file is
 * imported directly by workers/preview/index.ts.
 *
 * Its own right-hand column (spec §10 item 11 revisit, 2026-07-24), not
 * inline at the top of the article — the anchors it links to (real,
 * copy/pasteable #hash URLs into each heading) stay reachable while
 * scrolling, the actual point of a table of contents on a long reference
 * page.
 */
function renderToc(toc: TocEntry[]): string {
  if (toc.length === 0) return '';
  const items = toc
    .map((entry) => `<li class="toc-level-${entry.level}"><a href="#${entry.id}">${escapeHtml(entry.text)}</a></li>`)
    .join('\n');
  return `<aside class="docs-toc-sidebar">
<nav class="docs-toc" aria-label="Table of contents">
<h2>On this page</h2>
<ul>
${items}
</ul>
</nav>
</aside>`;
}

/**
 * Version switcher (spec §10 item 11: "the field alone isn't the feature —
 * a reader needs to see and change it") — plain links to the per-version
 * listing page (site/templates/docs-version.ts), not a JS <select>; see
 * that file's own comment for why. Renders nothing for a doc with no
 * docs_version (draft previews via renderDocsPage's simpler-subset path,
 * same as an omitted nav/toc) or when it's the only version in use — a
 * switcher with nothing to switch to isn't a feature, just noise.
 */
function renderVersionSwitcher(currentVersion?: string, allVersions?: string[]): string {
  if (!currentVersion) return '';
  const others = (allVersions ?? []).filter((v) => v !== currentVersion);
  if (others.length === 0) return `<p class="docs-version">Version ${escapeHtml(currentVersion)}</p>`;

  const links = others
    .map((v) => `<a href="/docs/version/${escapeHtml(v)}/">${escapeHtml(v)}</a>`)
    .join(', ');
  return `<p class="docs-version">Version ${escapeHtml(currentVersion)} &middot; other versions: ${links}</p>`;
}

function renderPrevNext(prev?: DocsNavItem, next?: DocsNavItem): string {
  if (!prev && !next) return '';
  return `<nav class="docs-prev-next" aria-label="Docs pagination">
${prev ? `<a href="/docs/${prev.path}/" rel="prev">&larr; ${escapeHtml(prev.title)}</a>` : '<span></span>'}
${next ? `<a href="/docs/${next.path}/" rel="next">${escapeHtml(next.title)} &rarr;</a>` : ''}
</nav>`;
}

export function renderDocsPage(
  doc: Post,
  opts: {
    canonicalUrl: string;
    /** Absolute URL — set only when doc.seoMetadata.ogImage names a real uploaded image; docs pages have no generated title-card fallback the way posts do. */
    ogImageUrl?: string;
    noindex?: boolean;
    assetBaseUrl?: string;
    /** Full sidebar structure — caller-computed (site/build.ts), same "keep the template a pure function" reasoning as site/templates/post.ts's `related`. Omitted (e.g. draft previews) means no sidebar, not a broken one. */
    nav?: DocsNavSection[];
    prev?: DocsNavItem;
    next?: DocsNavItem;
    /** Caller-computed via site/toc.ts (jsdom, Node-only) — never generated in this file, which workers/preview/index.ts imports directly. Omitted means no TOC, same as an empty one. doc.html must already have matching heading ids injected by that same call. */
    toc?: TocEntry[];
    /** Every distinct docs_version in use across the whole docs collection (site/docs-nav.ts::getAllDocsVersions) — caller-computed for the same "pure function over passed-in data" reason as nav/prev/next. Omitted means no switcher (draft previews), same as an omitted nav. */
    allVersions?: string[];
    /** Caller-computed (site/build.ts calls site/embeds.ts::extractVideoEmbeds + structured-data.ts::videoObjectJsonLd) — same "pure function, no filesystem" reasoning as `nav`/`prev`/`next`. Empty/omitted means no video-embed on this entry. */
    extraJsonLd?: JsonLd[];
  },
): RenderedDocsPage {
  const edit = editUrl('docs', doc.slug);
  const editLink = edit
    ? `<p class="edit-link"><a href="${escapeHtml(edit)}">Suggest an edit</a></p>`
    : '';

  const sidebarHtml = opts.nav ? renderSidebar(opts.nav, doc.slug) : '';
  const prevNextHtml = renderPrevNext(opts.prev, opts.next);
  const tocHtml = renderToc(opts.toc ?? []);
  const versionHtml = renderVersionSwitcher(doc.docs_version, opts.allVersions);

  // Home > Docs > title — no section level: a doc's `section` is a
  // sidebar-grouping label only, not a real navigable page of its own, and
  // schema.org's BreadcrumbList expects every item to resolve to a real
  // URL. Previously the visible breadcrumb (just "Docs") and the JSON-LD
  // (Home > title, no "Docs" at all) were two independently hand-written
  // shapes that had already drifted from each other — one array now
  // drives both.
  const breadcrumbItems: BreadcrumbItem[] = [
    { label: getSiteInfo().name, href: '/' },
    { label: 'Docs', href: '/docs/' },
    { label: doc.title },
  ];
  const breadcrumbHtml = renderBreadcrumb(breadcrumbItems);

  // doc.html is already sanitized by lib/posts.ts and injected raw — same
  // trust boundary as site/templates/post.ts. Everything else here is plain
  // text and must be escaped.
  const body = `<div class="docs-layout">
${sidebarHtml}
<article class="docs-page" id="main-content" data-pagefind-body>
${breadcrumbHtml}
<h1>${escapeHtml(doc.title)}</h1>
${versionHtml}
${doc.html}
${prevNextHtml}
${editLink}
</article>
${tocHtml}
</div>`;

  const jsonLdContents = [
    articleJsonLd(doc, opts.canonicalUrl, opts.ogImageUrl),
    breadcrumbJsonLd(breadcrumbItems, opts.canonicalUrl),
    ...(opts.extraJsonLd ?? []),
  ].map((obj) => JSON.stringify(obj));
  const jsonLdScripts = jsonLdContents.map((json) => `<script type="application/ld+json">${json}</script>`);

  const html = layout({
    title: doc.title,
    body,
    extraStyles: ['/docs.css'],
    description: doc.seoMetadata?.description ?? doc.excerpt,
    canonicalUrl: opts.canonicalUrl,
    ogImageUrl: opts.ogImageUrl,
    noindex: opts.noindex,
    assetBaseUrl: opts.assetBaseUrl,
    jsonLdScripts,
    readingProgress: true,
  });

  return { html, jsonLdContents };
}

export function renderDocsIndex(docs: Post[], canonicalUrl: string): RenderedDocsPage {
  const items = docs
    .map((d) => `<li><a href="/docs/${outputPath(d)}/">${escapeHtml(d.title)}</a></li>`)
    .join('\n');

  const referenceItems = REFERENCE_PAGES.map(
    (page) => `<li><a href="/docs/${page.path}/">${escapeHtml(page.title)}</a></li>`,
  ).join('\n');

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
