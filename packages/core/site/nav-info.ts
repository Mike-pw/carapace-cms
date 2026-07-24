import { DEFAULT_NAV, type NavSet } from '../lib/nav.ts';

let nav: NavSet = DEFAULT_NAV;

/**
 * Same Worker-bundling constraint as site-info.ts's configureSiteInfo —
 * layout.default.ts is reachable from workers/preview/index.ts (via
 * post.default.ts/docs.default.ts), where fs-based content-repo reads
 * (lib/content-ops.ts's readNav) are structurally impossible. build.ts
 * (real fs) and each Worker's own thin entry file (already fetching nav a
 * different way — the Contents API, or nothing at all) call configureNav
 * once at startup; layout.default.ts just reads getNav() instead of
 * resolving the content repo itself.
 */
export function configureNav(value: NavSet): void {
  nav = value;
}

export function getNav(): NavSet {
  return nav;
}
