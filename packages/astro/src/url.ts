/** What a `url` may be, worded to finish the sentence "must be ...". */
export const urlRule =
  'a site path (/about/), a relative path (./photo.jpg) or an http(s) address';

const scheme = /^([a-z][a-z0-9+.-]*):/i;

/**
 * True for a site path, a relative path or an http(s) address. Everything else
 * is refused, so `javascript:` and `data:` never reach an `href` or `src`.
 *
 * An allow-list, not a block-list: a browser also runs `vbscript:` and reads
 * `JaVaScRiPt:`, ` javascript:` and `java\tscript:` as `javascript:`.
 */
export function isSafeUrl(value: string): boolean {
  // Browsers trim spaces around an address and drop tabs and line breaks inside
  // it, and read `\` as `/`. Refuse those rather than guess what was meant.
  if (value === '' || value !== value.trim() || /[\u0000-\u001f\u007f\\]/.test(value)) return false;

  const found = scheme.exec(value);
  if (found) return /^https?$/i.test(found[1] ?? '') && /^https?:\/\/[^/]/i.test(value);

  // `//example.com` leaves the site without saying so.
  return !value.startsWith('//');
}
