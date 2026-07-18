/**
 * A declarative Speculation Rules hint — the browser may prerender a post
 * page before it's clicked, for a faster-feeling navigation. This is data,
 * not executable JS (same category as JSON-LD): browsers that don't
 * support it just ignore the tag, so it's a pure progressive enhancement,
 * not a dependency. Identical on every page, so it gets one hash in the
 * global CSP baseline (site/headers.ts) rather than a per-path one like
 * JSON-LD, which genuinely varies per post.
 */
export const SPECULATION_RULES_CONTENT = JSON.stringify({
  prerender: [
    { where: { href_matches: '/blog/*' }, eagerness: 'moderate' },
    { where: { href_matches: '/docs/*' }, eagerness: 'moderate' },
  ],
});
