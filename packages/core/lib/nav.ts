import { ContentValidationError } from './content-validation.ts';

/**
 * Site navigation as data — same "content, not code" treatment as design
 * tokens (lib/tokens.ts), applied to the top nav's links instead of the
 * palette. Pure, transport-agnostic (no git, no filesystem, no HTTP): this
 * needs to be importable by both the local fs-backed MCP server and the
 * Worker-hosted remote one, unmodified, exactly like tokens.ts.
 *
 * Unlike tokens (a fixed, enumerated set of names each mapped to a real
 * CSS custom property), nav items are a free-form ordered list — there's
 * no fixed vocabulary to allowlist against, just a shape (label + href)
 * and a basic safety check on href.
 */

export interface NavItem {
  label: string;
  href: string;
}

export interface NavSet {
  /** The plain text links in the nav bar, left to right. */
  items: NavItem[];
  /** The one filled-button call to action, rendered separately from items. */
  cta: NavItem;
}

/**
 * Exactly the links site/templates/layout.default.ts used to hardcode.
 * "Docs" and the CTA both use the literal '/docs/' placeholder — see
 * resolveNavHref below for why that's not a real default so much as a
 * signal to substitute the actual computed docs landing page.
 */
export const DEFAULT_NAV: NavSet = {
  items: [
    { label: 'About', href: '/about/' },
    { label: 'Blog', href: '/blog/' },
    { label: 'Docs', href: '/docs/' },
  ],
  cta: { label: 'Get Started', href: '/docs/' },
};

/** A deliberately deep-but-partial shape — edit_nav only ever sends what actually changed, not the full set (same posture as tokens' PartialTokenSet). */
export type PartialNavSet = {
  items?: NavItem[];
  cta?: NavItem;
};

/**
 * Site-relative paths or plain https:// URLs only — no javascript:/data:/
 * mailto: or anything else a nav link has no legitimate reason to be.
 */
const HREF_PATTERN = /^(\/[\w\-./~!$&'()*+,;=:@%]*|https:\/\/[\w\-./~!$&'()*+,;=:@%?#]+)$/;

function assertValidNavItem(item: unknown, context: string): asserts item is NavItem {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    throw new ContentValidationError(`${context} must be an object with "label" and "href"`);
  }
  const { label, href, ...rest } = item as Record<string, unknown>;
  const unknown = Object.keys(rest);
  if (unknown.length > 0) {
    throw new ContentValidationError(`${context} has unknown field(s): ${unknown.join(', ')} — only "label" and "href" exist`);
  }
  if (typeof label !== 'string' || label.trim().length === 0) {
    throw new ContentValidationError(`${context}.label must be a non-empty string`);
  }
  if (typeof href !== 'string' || !HREF_PATTERN.test(href)) {
    throw new ContentValidationError(`${context}.href must be a site-relative path (starting with "/") or an https:// URL`);
  }
}

/**
 * Validates a partial nav update — whatever's actually present, checked
 * against the shape above. Throws on any top-level key that isn't "items"
 * or "cta", same allowlist posture as assertValidTokenUpdate/
 * assertValidFrontmatter elsewhere in this project.
 */
export function assertValidNavUpdate(update: unknown): asserts update is PartialNavSet {
  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    throw new ContentValidationError('Nav update must be an object');
  }
  const { items, cta, ...rest } = update as Record<string, unknown>;
  const unknownTop = Object.keys(rest);
  if (unknownTop.length > 0) {
    throw new ContentValidationError(`Unknown nav field(s): ${unknownTop.join(', ')} — only "items" and "cta" exist`);
  }
  if (items !== undefined) {
    if (!Array.isArray(items)) throw new ContentValidationError('"items" must be an array');
    items.forEach((item, i) => assertValidNavItem(item, `items[${i}]`));
  }
  if (cta !== undefined) {
    assertValidNavItem(cta, 'cta');
  }
}

/**
 * Resolves a stored partial (whatever's actually in nav/nav.json, possibly
 * nothing at all) over the code-defined default — items and cta each
 * replace their default wholesale when present, rather than merging
 * element-by-element the way tokens' colors/lengths records do. An
 * ordered list has no natural per-element merge key the way a fixed set of
 * token names does, so a stored "items" is the whole nav bar, not a patch
 * to specific entries.
 */
export function resolveNav(stored: PartialNavSet | null): NavSet {
  if (!stored) return DEFAULT_NAV;
  return {
    items: stored.items ?? DEFAULT_NAV.items,
    cta: stored.cta ?? DEFAULT_NAV.cta,
  };
}

/** Same "store only the delta" reasoning as mergeTokenUpdate — an edit that only touches cta shouldn't rewrite items back to disk unchanged. */
export function mergeNavUpdate(stored: PartialNavSet | null, update: PartialNavSet): PartialNavSet {
  return {
    ...(update.items !== undefined ? { items: update.items } : stored?.items !== undefined ? { items: stored.items } : {}),
    ...(update.cta !== undefined ? { cta: update.cta } : stored?.cta !== undefined ? { cta: stored.cta } : {}),
  };
}

/**
 * "Docs" and the CTA don't have a fixed URL — they're supposed to track
 * the first real docs page (site-info.ts's docsLandingPath), computed at
 * build time from whatever's actually in the docs collection, not a value
 * a Designer would hand-type. Rather than a second href-templating syntax,
 * the literal default placeholder ('/docs/') doubles as that signal: an
 * item left at the default gets the computed landing page substituted, one
 * deliberately pointed elsewhere is respected exactly as stored.
 */
export function resolveNavHref(href: string, docsLandingPath: string | undefined): string {
  return href === '/docs/' ? (docsLandingPath ?? '/docs/') : href;
}
