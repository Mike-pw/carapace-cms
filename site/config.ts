/**
 * Single place for everything genuinely configurable about the site build —
 * sitemap/canonical/OG tags need a real absolute origin, robots.txt needs an
 * editable crawler list, OG images need brand colors. Nothing here is a
 * runtime seam (§2 of the spec) — it's plain constants a future adopter (or
 * a future create-carapace scaffold prompt) edits directly.
 */

// `process` itself (not just process.env.X) is undefined in a Cloudflare
// Worker without the nodejs_compat flag — confirmed directly, a real
// startup crash, not a hypothetical: workers/preview/index.ts imports
// site/templates/layout.ts, which imports SITE_NAME/SITE_DESCRIPTION from
// here, and the reference used to execute unconditionally at module-load
// time. Guarded so this file works in both runtimes without needing that
// flag — the Worker gets these same sensible defaults, never a crash.
function env(key: string): string | undefined {
  return typeof process === 'undefined' ? undefined : process.env[key];
}

// Sitemap entries, canonical tags, and OG url/image tags all require an
// absolute origin — there's no way around that, on any static host. Not a
// repeat of the old BASE_PATH/CUSTOM_DOMAIN mistake (a GitHub-Pages subpath
// quirk, removed during the Cloudflare migration) — this is an unavoidable
// protocol requirement of sitemaps/OG tags themselves. Must be set as a
// real Cloudflare Pages project environment variable in production, or
// these URLs silently point at localhost.
export const SITE_URL = (env('SITE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');

export const SITE_NAME = env('SITE_NAME') ?? 'Carapace';

export const SITE_DESCRIPTION =
  env('SITE_DESCRIPTION') ?? 'A git-native, MCP-driven blog with no headless CMS.';

// Off by default — analytics is bring-your-own for this template, not a
// baked-in default (spec §10 item 5, real decision recorded 2026-07-20).
// This flag is how an adopter who *does* enable Cloudflare's own Web
// Analytics via their zone dashboard also gets the matching CSP allowance
// for its beacon script — Cloudflare injects that script at the edge,
// completely outside this site's own build, so without this the CSP (built
// from this site's own source, unaware of an edge-level toggle) correctly
// blocks it. Confirmed live, not hypothetical: enabling Web Analytics in
// the dashboard without this produced a real, blocked
// static.cloudflareinsights.com script-src violation. Google Analytics or
// any other third-party analytics is deliberately NOT given the same
// treatment here — this project's stance is Cloudflare's own zone
// analytics only, not a general allow-any-analytics-vendor seam.
export const CLOUDFLARE_WEB_ANALYTICS = env('CLOUDFLARE_WEB_ANALYTICS') === 'true';

// robots.txt directives for AI crawlers — a deliberate allow-list to name,
// not a default to leave unset (spec §10 item 5a).
export const AI_CRAWLER_USER_AGENTS = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'CCBot'];

// OG image colors — deliberately mirror site/styles/globals.css's current
// :root values, not the marketing plan's aspirational branding, since that
// hasn't shipped in code yet. Update these alongside globals.css until the
// tokens-as-data tier (spec §9) makes this automatic instead of duplicated.
export const OG_IMAGE_COLORS = {
  background: '#ffffff',
  text: '#1a1a1a',
  accent: '#3355ff',
};

// Self-hosted Google Fonts (scripts/fetch-google-fonts.ts reads this,
// generates site/styles/fonts.css + public/fonts/*.woff2 — not fetched at
// build time or runtime, a one-time/on-demand script since font files are
// stable committed assets, not regenerated every build). Space Grotesk is
// the marketing plan's heading font; IBM Plex Sans for body copy (not
// Inter — deliberately distinct from Mike's own personal-work branding,
// and pairs well with Space Grotesk's technical/geometric character).
// `role` is documentation, not automation — it labels intent (which
// --font-* custom property in globals.css this family is meant for) in
// both this file and the generated fonts.css, but globals.css's own
// mapping stays a manual one-time edit, same as OG_IMAGE_COLORS above.
// Deliberately just two weights per family — 400 (body/normal) and 700
// (bold/headings). Not arbitrary: browsers already render <strong>/<b>
// and h1-h6 at font-weight: 700 by default with no CSS override in play,
// so intermediate weights (500/600) would be dead bytes nothing actually
// requests. Add one back only if real content design calls for it.
export const FONTS = [
  // 400/600, not 400/700 — 600 stands in for "bold" everywhere IBM Plex
  // Sans is used (body emphasis, the header link), matching the same
  // subtler-weight call made for Space Grotesk. Requires explicit
  // font-weight: 600 overrides wherever the browser would otherwise ask
  // for 700 by default (strong/b, the header link) — see globals.css and
  // header.css. Without those overrides the requested-but-missing 700
  // would fall back to *nearest available* nominal weight matching,
  // which likely still resolves to 600 here, but explicit beats implicit.
  { family: 'IBM Plex Sans', weights: [400, 600], role: 'sans' as const },
  { family: 'Space Grotesk', weights: [600], role: 'heading' as const },
];
