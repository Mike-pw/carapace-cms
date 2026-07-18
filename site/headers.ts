import crypto from 'node:crypto';

const OTHER_BASELINE_HEADERS = [
  'Strict-Transport-Security: max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  'Referrer-Policy: strict-origin-when-cross-origin',
  'Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()',
];

function cspDirectives(scriptHashes: string[] = []): string {
  const directives = ["default-src 'none'", "style-src 'self'", "img-src 'self' https:", "font-src 'self'"];
  if (scriptHashes.length > 0) directives.push(`script-src ${scriptHashes.join(' ')}`);
  directives.push("base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'", "object-src 'none'");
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
export function buildHeadersFile(globalScriptHashes: string[], pageHashes: PathScriptHashes[]): string {
  const lines = [
    '/*',
    `  Content-Security-Policy: ${cspDirectives(globalScriptHashes)}`,
    ...OTHER_BASELINE_HEADERS.map((h) => `  ${h}`),
  ];

  for (const { path, hashes } of pageHashes) {
    lines.push('', path, `  Content-Security-Policy: ${cspDirectives([...globalScriptHashes, ...hashes])}`);
  }

  return lines.join('\n') + '\n';
}
