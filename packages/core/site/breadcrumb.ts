import { escapeHtml } from './html.ts';

export interface BreadcrumbItem {
  label: string;
  /** Omitted on the last (current-page) item — rendered as plain text, not a link, matching aria-current semantics rather than a self-link. */
  href?: string;
}

/**
 * The one source of a page's breadcrumb trail — structured-data.ts's
 * breadcrumbJsonLd takes the exact same BreadcrumbItem[], so a caller
 * builds one array and passes it to both. Previously each template
 * (post.default.ts, docs.default.ts) hand-wrote its own visible <nav> AND
 * a separately hardcoded breadcrumbJsonLd shape — the two had already
 * drifted (docs' visible breadcrumb showed "Docs" only; its JSON-LD
 * showed "Home > title" with no "Docs" at all). One array, two renderers,
 * can't drift again.
 */
export function renderBreadcrumb(items: BreadcrumbItem[]): string {
  const inner = items
    .map((item) =>
      item.href
        ? `<a href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`
        : `<span aria-current="page">${escapeHtml(item.label)}</span>`,
    )
    .join('<span class="breadcrumb-separator" aria-hidden="true">/</span>');
  return `<nav class="breadcrumb" aria-label="Breadcrumb">${inner}</nav>`;
}
