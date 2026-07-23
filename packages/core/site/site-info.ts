export interface SiteInfo {
  name: string;
  description: string;
  url: string;
}

let siteInfo: SiteInfo = {
  name: 'Carapace',
  description: 'A git-native, MCP-driven blog with no headless CMS.',
  url: 'http://localhost:3000',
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
  siteInfo = info;
}

export function getSiteInfo(): SiteInfo {
  return siteInfo;
}
