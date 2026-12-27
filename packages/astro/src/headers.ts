import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The file Cloudflare and Netlify read headers from, at the root of the built site. */
export const headersFile = '_headers';

/**
 * The headers a host sends with every file, in the `_headers` format.
 *
 * These are the ones a `<meta>` tag can't set. The rest of the Content
 * Security Policy is in each page, where the build writes it.
 */
export function headers(base = '/'): string {
  const under = base.replace(/\/$/, '');
  return [
    '# Written by Carapace on every build. The rest of the Content Security',
    '# Policy is a meta tag in each page.',
    '/*',
    '  Strict-Transport-Security: max-age=31536000',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    "  Content-Security-Policy: frame-ancestors 'none'",
    '',
    '# Astro puts a hash in the name of every file here, so a browser can keep it.',
    `${under}/_astro/*`,
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '# A stylesheet says it is UTF-8, so an arrow or a quote mark in it is never read as three wrong letters.',
    `${under}/_astro/*.css`,
    '  Content-Type: text/css; charset=utf-8',
    '',
  ].join('\n');
}

/**
 * Writes `_headers` into the built site, unless the site has that file
 * already (from its own `public/`). Returns whether it wrote one.
 *
 * It is written into the built site and not into `public/`, so the site
 * holds no copy that a change could loosen.
 */
export function writeHeaders(dir: string, base = '/'): boolean {
  const file = path.join(dir, headersFile);
  if (existsSync(file)) return false;
  writeFileSync(file, headers(base));
  return true;
}
