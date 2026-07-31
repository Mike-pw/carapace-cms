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
 *
 * `NavItem` is recursive (ROADMAP.md's "Nav dropdown/grouping", scoped
 * 2026-07-29, built 2026-07-30) — either a leaf (`label` + `href`, the
 * original and still-only shape most items use) or a group (`label` +
 * `items`, a nested list of more `NavItem`s), no depth cap. One reusable
 * shape covers a top-nav dropdown today and a labeled multi-level sidebar
 * later (e.g. a future `resources` collection grouped by type) — not two
 * separate concepts. Deliberately just the data shape, not a live query:
 * a group's `items` is exactly what's stored, not "every doc in category
 * X" computed at render time — that idea was explicitly descoped when
 * this was scoped with the site owner. `cta` stays a `NavLeaf`
 * specifically — the one call-to-action button can't be a dropdown.
 */

export interface NavLeaf {
  label: string;
  href: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export type NavItem = NavLeaf | NavGroup;

export interface NavSet {
  /** The plain text links (and groups) in the nav bar, left to right. */
  items: NavItem[];
  /** The one filled-button call to action, rendered separately from items — always a single link, never a group. */
  cta: NavLeaf;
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

/** A deliberately deep-but-partial shape — update_single (name: "nav") only ever sends what actually changed, not the full set (same posture as tokens' PartialTokenSet). */
export type PartialNavSet = {
  items?: NavItem[];
  cta?: NavLeaf;
};

/**
 * Site-relative paths or plain https:// URLs only — no javascript:/data:/
 * mailto: or anything else a nav link has no legitimate reason to be.
 */
const HREF_PATTERN = /^(\/[\w\-./~!$&'()*+,;=:@%]*|https:\/\/[\w\-./~!$&'()*+,;=:@%?#]+)$/;

/**
 * Recursive — a group's `items` are each validated the same way, leaf or
 * group, no depth limit (the site owner's explicit call: a nav tree isn't
 * expected to get deep enough in practice for a hardcoded cap to earn its
 * cost, and an adversarial arbitrarily-deep input is no different a risk
 * than any other recursive content shape this project already trusts the
 * authenticated MCP caller with, e.g. HTML nesting itself).
 */
function assertValidNavItem(item: unknown, context: string): asserts item is NavItem {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    throw new ContentValidationError(`${context} must be an object with "label" and either "href" (a link) or "items" (a dropdown group)`);
  }
  const { label, href, items, ...rest } = item as Record<string, unknown>;
  const unknown = Object.keys(rest);
  if (unknown.length > 0) {
    throw new ContentValidationError(
      `${context} has unknown field(s): ${unknown.join(', ')} — only "label" and either "href" or "items" exist`,
    );
  }
  if (typeof label !== 'string' || label.trim().length === 0) {
    throw new ContentValidationError(`${context}.label must be a non-empty string`);
  }
  if (href !== undefined && items !== undefined) {
    throw new ContentValidationError(`${context} can't have both "href" and "items" — it's either a link or a group, not both`);
  }
  if (href === undefined && items === undefined) {
    throw new ContentValidationError(`${context} must have either "href" (a link) or "items" (a dropdown group)`);
  }
  if (href !== undefined) {
    if (typeof href !== 'string' || !HREF_PATTERN.test(href)) {
      throw new ContentValidationError(`${context}.href must be a site-relative path (starting with "/") or an https:// URL`);
    }
    return;
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new ContentValidationError(`${context}.items must be a non-empty array of nav items`);
  }
  items.forEach((child, i) => assertValidNavItem(child, `${context}.items[${i}]`));
}

/** Same shape check as assertValidNavItem, but rejects the group variant — used for `cta`, which must always be a single link. */
function assertValidNavLeaf(item: unknown, context: string): asserts item is NavLeaf {
  assertValidNavItem(item, context);
  if ('items' in item) {
    throw new ContentValidationError(`${context} must be a single link (label + href), not a group — the call to action can't be a dropdown`);
  }
}

/**
 * Validates a partial nav update — whatever's actually present, checked
 * against the shape above. Throws on any top-level key that isn't "items"
 * or "cta", same allowlist posture as assertValidTokenUpdate/
 * assertValidMetadata elsewhere in this project.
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
    assertValidNavLeaf(cta, 'cta');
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

/** Recursive counterpart to resolveNavHref — walks a group's `items` so the docs-landing-page substitution reaches a leaf at any depth, not just the top level. */
export function resolveNavItemHref(item: NavItem, docsLandingPath: string | undefined): NavItem {
  if ('href' in item) return { ...item, href: resolveNavHref(item.href, docsLandingPath) };
  return { ...item, items: item.items.map((child) => resolveNavItemHref(child, docsLandingPath)) };
}
