export interface SiteInfo {
  name: string;
  description: string;
  url: string;
  /**
   * Where the nav's "Docs" link points — the first real docs page
   * (site/build.ts computes this from the actual docs nav order) rather
   * than the plain index/listing page, so clicking Docs lands a reader on
   * content immediately instead of a page of links to click through.
   * Optional: defaults to the index itself, for callers with no docs nav
   * to compute this from — workers/preview/index.ts renders one post/doc
   * per request, not a full site, so it has no reasonable answer here and
   * doesn't try to fake one.
   */
  docsLandingPath?: string;
  /** Social profile URLs — schema.org Organization's `sameAs`. Sourced from the site singleton (lib/site.ts), not env vars — no code-level default makes sense here. */
  sameAs?: string[];
  /** Sitewide default OG image, absolute URL — the fallback when a page has no more specific ogImageUrl of its own. */
  ogImage?: string;
}

const DEFAULT_DOCS_LANDING_PATH = '/docs/';

let siteInfo: Omit<SiteInfo, 'docsLandingPath'> & { docsLandingPath: string } = {
  name: 'Carapace',
  description: 'A git-native, MCP-driven blog with no headless CMS.',
  url: 'http://localhost:3000',
  docsLandingPath: DEFAULT_DOCS_LANDING_PATH,
};

/**
 * Templates that get bundled into a Worker (layout.default.ts,
 * structured-data.ts — both reachable from workers/preview/index.ts via
 * post.default.ts/docs.default.ts) can't resolve site/config.ts themselves
 * the way build.ts does (resolve-override.ts's loadAdopterConfig is
 * fs-based, impossible once Wrangler bundles a Worker — confirmed live via
 * a real `wrangler deploy --dry-run`, not assumed). This module has zero
 * Node-only imports for exactly that reason, so it's safe to bundle
 * anywhere. Both entry points that DO have a real way to read config —
 * build.ts (loadAdopterConfig) and each Worker's own thin entry file (a
 * plain static import of the adopter's site/config.ts, which config.ts's
 * own env() guard already makes Worker-safe) — call configureSiteInfo
 * once at startup; every template that needs SITE_NAME/SITE_DESCRIPTION/
 * SITE_URL reads it from here instead of resolving config.ts itself.
 */
export function configureSiteInfo(info: SiteInfo): void {
  siteInfo = { ...info, docsLandingPath: info.docsLandingPath ?? DEFAULT_DOCS_LANDING_PATH };
}

export function getSiteInfo(): SiteInfo {
  return siteInfo;
}
