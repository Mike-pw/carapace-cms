import crypto from 'node:crypto';
import { loadAdopterConfig } from './resolve-override.ts';

const { CLOUDFLARE_WEB_ANALYTICS } = await loadAdopterConfig();

const OTHER_BASELINE_HEADERS = [
  'Strict-Transport-Security: max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  'Referrer-Policy: strict-origin-when-cross-origin',
  'Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()',
];

function cspDirectives(scriptHashes: string[] = []): string {
  const directives = ["default-src 'none'", "style-src 'self'", "img-src 'self' https:", "font-src 'self'"];
  // 'self' was deliberately not part of the original baseline — every
  // script on the site was an inert data island (JSON-LD, Speculation
  // Rules), hash-pinned individually rather than broadly trusting the
  // origin. Site search (spec §10 Phase 2 item 8) is the first genuinely
  // executable JS the site ships: a hand-rolled search.js module plus
  // Pagefind's own generated runtime/index files, both self-hosted,
  // build-time-generated, non-editable content — the same trust level
  // style-src/img-src/font-src already grant 'self' broadly rather than
  // hash-pinning per file. Inline scripts still need their own hash
  // regardless of 'self' (CSP doesn't extend 'self' to inline content), so
  // the per-path hash-pinning below is unchanged and still required.
  // 'wasm-unsafe-eval' is a real, separate requirement, not an oversight
  // caught in review — found by actually clicking the search box on a real
  // deployed preview and getting nothing. Pagefind's runtime compiles and
  // instantiates WebAssembly, and browsers gate WebAssembly.instantiate()
  // behind this specific CSP source unless 'unsafe-eval' is present (which
  // this site deliberately never grants) — without it, WASM instantiation
  // throws, pagefind.init() rejects, and search silently does nothing.
  // Scoped to exactly what it permits (WASM compilation, not eval() or the
  // Function constructor) — that boundary is the entire reason
  // 'wasm-unsafe-eval' exists as its own CSP source rather than requiring
  // the broader 'unsafe-eval'.
  // Cloudflare's own Web Analytics beacon (CLOUDFLARE_WEB_ANALYTICS — see
  // site/config.ts's own comment for the full reasoning). On by default as
  // of 2026-07-22: Cloudflare injects the script at the edge, outside this
  // site's build, whenever Web Analytics is toggled on for the zone, so
  // this allowance just needs to be present ahead of time, not opted into
  // per adopter. Set CLOUDFLARE_WEB_ANALYTICS=false to drop it.
  const webAnalyticsScriptSrc = CLOUDFLARE_WEB_ANALYTICS ? ' https://static.cloudflareinsights.com' : '';
  // Cloudflare Turnstile (opt-in via the site singleton's turnstileSiteKey
  // — see lib/site.ts) is the one genuinely third-party, conditionally-
  // loaded script this site ever ships (layout.default.ts only emits its
  // <script src> when a page's own body actually renders a widget). Left
  // unconditional here anyway, same reasoning as video-embed's frame-src
  // below: an allowance that's never exercised on a page without the
  // widget costs nothing, and per-path CSP would need threading a real
  // flag through buildHeadersFile for no real benefit.
  directives.push(
    `script-src 'self' 'wasm-unsafe-eval'${webAnalyticsScriptSrc} https://challenges.cloudflare.com${scriptHashes.length > 0 ? ' ' + scriptHashes.join(' ') : ''}`,
  );
  // Another real gap the first fix didn't cover, again found by actually
  // testing the deployed site, not by reasoning about CSP in the abstract:
  // Pagefind runs its search backend inside a Web Worker, which does its
  // own fetch() calls for the wasm/index/fragment files — connect-src
  // governs fetch/XHR and isn't covered by script-src's 'self' at all, so
  // with no connect-src set it fell back to default-src 'none' and every
  // one of those fetches failed with "Failed to fetch", even though the
  // Worker itself had already loaded and started executing.
  // For the auto-injected (zone-toggle) beacon on a domain already proxied
  // through Cloudflare, RUM data reports back to this same origin's own
  // /cdn-cgi/rum endpoint (already covered by 'self') — but Cloudflare's
  // own docs list cloudflareinsights.com as the connect-src target too
  // (the manual-snippet reporting path), so it's included here rather
  // than assumed unnecessary from the zone-proxied case alone.
  const webAnalyticsConnectSrc = CLOUDFLARE_WEB_ANALYTICS ? ' https://cloudflareinsights.com' : '';
  // contact-form.js's AJAX enhancement (site/public/contact-form.js)
  // fetch()es Web3Forms directly — connect-src, same as Pagefind's own
  // fetches above, isn't covered by script-src's 'self' at all. Not
  // env-gated (same reasoning as video-embed's frame-src below): a
  // contact-form is core allowlist functionality once shipped, not a
  // per-deployment opt-in — this allowance costs nothing on a site that
  // never uses one.
  // Turnstile's own script does its own verification-token exchange via
  // fetch, same "connect-src isn't covered by script-src's 'self'"
  // reasoning as Web3Forms/Pagefind above.
  directives.push(`connect-src 'self'${webAnalyticsConnectSrc} https://api.web3forms.com https://challenges.cloudflare.com`);
  // Spec §10 item 14's video-embed component (site/embeds.ts) generates a
  // real <iframe> pointed at one of its allowed providers' embed domains —
  // frame-src has no 'self'-style implicit allowance the way img-src
  // does, and default-src 'none' blocks it without this. Not env-gated
  // like Web Analytics' allowance: video embeds are core allowlist
  // functionality once shipped (an author can always write one), not an
  // opt-in integration a deployment turns on separately. One origin per
  // provider in ALLOWED_VIDEO_PROVIDERS — Loom added 2026-07-26 alongside
  // YouTube's own privacy-enhanced domain.
  // challenges.cloudflare.com (added alongside the two video providers) is
  // where an opted-in Turnstile widget (site/contact-form.ts) renders its
  // own real iframe.
  directives.push("frame-src https://www.youtube-nocookie.com https://www.loom.com https://challenges.cloudflare.com");
  // ROADMAP.md Near-term's contact-form (site/contact-form.ts) generates a
  // real <form action="https://api.web3forms.com/submit">, which has to
  // keep working even before contact-form.js has loaded or run (it only
  // enhances the baseline native submit — see that file's own comment) —
  // form-action 'none' would silently block that native path even though
  // contact-form.js's own fetch() (connect-src, above) succeeds. Same
  // "core allowlist functionality once shipped" non-env-gated posture as
  // frame-src.
  directives.push("base-uri 'none'", "form-action https://api.web3forms.com", "frame-ancestors 'none'", "object-src 'none'");
  return directives.join('; ');
}

/** CSP script-src hash-allowance value for a specific inline script's exact content. */
export function scriptHash(scriptContent: string): string {
  return `'sha256-${crypto.createHash('sha256').update(scriptContent).digest('base64')}'`;
}

export interface PathScriptHashes {
  path: string;
  hashes: string[]; // outputs of scriptHash(), one per inline <script> on that page
}

/**
 * The static CSP baseline from Phase 1 item 5, plus one per-path
 * script-src allowance for each page's build-time-generated JSON-LD
 * <script> content — computed from its exact rendered bytes, so a mismatch
 * anywhere between what's rendered and what's hashed here means the script
 * gets silently blocked in a real browser under this CSP, not a
 * hypothetical risk.
 *
 * Cloudflare Pages' _headers matching resolves conflicts per header name,
 * not as an all-or-nothing block replacement — a path-specific
 * Content-Security-Policy line overrides the global one for that header
 * only. Every other header (HSTS, X-Frame-Options, etc.) still applies
 * from the /* block, so those don't need repeating per path. But because
 * it's a *replacement*, not a merge, a path-specific script-src has to
 * include globalScriptHashes itself too (e.g. the sitewide Speculation
 * Rules script) — the global /* CSP line stops applying the moment any
 * page has its own path-specific override.
 */
export function buildHeadersFile(
  globalScriptHashes: string[],
  pageHashes: PathScriptHashes[],
  cssFiles: string[] = [],
): string {
  const lines = [
    '/*',
    `  Content-Security-Policy: ${cspDirectives(globalScriptHashes)}`,
    ...OTHER_BASELINE_HEADERS.map((h) => `  ${h}`),
  ];

  // Without these, Cloudflare Pages serves everything with max-age=0,
  // must-revalidate — a revalidation round-trip on every single navigation,
  // which is what caused visible font re-flashing between pages (found by
  // curling the real production response headers, not hypothesized).
  // HTML deliberately keeps that default: publishing must never look stale.
  //
  // Fonts are immutable-cacheable because they only ever change via a
  // deliberate manual `pnpm fonts` re-run, which also changes nothing
  // about their filenames' meaning mid-flight for a deployed visitor —
  // worst case a returning visitor keeps a previous (valid) font file.
  // Access-Control-Allow-Origin is needed here specifically because the
  // preview Worker (workers/preview/) renders pages on its own
  // *.workers.dev origin but loads these same, real production font
  // files rather than duplicating a copy — cross-origin @font-face
  // requests are CORS-restricted by the Font Loading spec regardless of
  // origin, unlike a plain <link rel="stylesheet">, which isn't. Fonts
  // are public, non-sensitive assets, so a permissive origin is fine.
  lines.push(
    '',
    '/fonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  Access-Control-Allow-Origin: *',
  );

  // CSS is enumerated per real file (the build passes the actual styles
  // dir contents) rather than a /*.css glob — Pages' _headers matching
  // rules around mid-pattern splats are underdocumented, and an explicit
  // list is verifiable from the emitted file alone. Short TTL, not
  // immutable: these aren't content-hashed filenames, so there's no way
  // for a returning visitor (or Cloudflare's own edge cache) to know a
  // deploy changed one without either waiting this out or an explicit
  // purge — found live 2026-07-24, a real style change stayed invisible
  // on the production site well past the previous 3600s value, and this
  // project has no cache-purge step in its deploy flow yet (the scoped
  // OAuth token `wrangler login` uses has no Cache Purge permission,
  // deliberately narrow — see provision-cloudflare.ts's own SCOPES
  // comment). 60s is a stopgap until either content-hashed filenames or
  // a real purge step exists — short enough that iterating on styles
  // doesn't require thinking about caching at all.
  for (const file of cssFiles) {
    lines.push('', `/${file}`, '  Cache-Control: public, max-age=60');
  }

  for (const { path, hashes } of pageHashes) {
    lines.push('', path, `  Content-Security-Policy: ${cspDirectives([...globalScriptHashes, ...hashes])}`);
  }

  return lines.join('\n') + '\n';
}
