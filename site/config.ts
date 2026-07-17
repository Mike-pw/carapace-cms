/**
 * Single place for everything genuinely configurable about the site build —
 * sitemap/canonical/OG tags need a real absolute origin, robots.txt needs an
 * editable crawler list, OG images need brand colors. Nothing here is a
 * runtime seam (§2 of the spec) — it's plain constants a future adopter (or
 * a future create-carapace scaffold prompt) edits directly.
 */

// Sitemap entries, canonical tags, and OG url/image tags all require an
// absolute origin — there's no way around that, on any static host. Not a
// repeat of the old BASE_PATH/CUSTOM_DOMAIN mistake (a GitHub-Pages subpath
// quirk, removed during the Cloudflare migration) — this is an unavoidable
// protocol requirement of sitemaps/OG tags themselves. Must be set as a
// real Cloudflare Pages project environment variable in production, or
// these URLs silently point at localhost.
export const SITE_URL = (process.env.SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export const SITE_NAME = process.env.SITE_NAME ?? 'Carapace';

export const SITE_DESCRIPTION =
  process.env.SITE_DESCRIPTION ?? 'A git-native, MCP-driven blog with no headless CMS.';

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
