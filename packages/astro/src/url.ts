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

/** What a `link` may be, worded to finish the sentence "must be ...". */
export const linkRule =
  'a site path (/about/), an http(s) address, a phone number (tel:+15550100) or an email address (mailto:hello@example.com)';

const phone = /^tel:\+?[0-9][0-9().-]*$/;
const address = /^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
// A subject is words, with %20 for a space. No `&`, so nothing can follow it, and no %0A, which would start a new line of the message's head.
const email = /^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(\?subject=(?:[A-Za-z0-9._~-]|%[2-9A-Fa-f][0-9A-Fa-f]){1,120})?$/;

/**
 * True for what a visitor can follow: everything `isSafeUrl` takes, and a
 * phone number or an email address, so a button can be "Call us". Only for
 * an attribute that is a link. A `src` loads a file and takes neither.
 *
 * Both are matched whole, so `mailto:` can carry a subject and never a `?body=` and neither
 * can be a way to write another scheme.
 */
export const isSafeLink = (value: string): boolean => isSafeUrl(value) || phone.test(value) || email.test(value);

/**
 * What to change in an email link that holds more than it may, or nothing when that isn't the trouble.
 * The rule alone reads as if an email address were refused, when it is what comes after it: a body,
 * a second address or a subject written with a space in it.
 */
export function mailExtra(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^mailto:/i.test(value)) return undefined;
  const extra = /[?,;&].*$/.exec(value)?.[0];
  if (extra === undefined) return undefined;
  const to = value.slice(0, value.length - extra.length);
  if (!address.test(to)) return undefined;
  const sample = `${to}?subject=Table%20for%20two`;
  const never = "A body or a second address can't be set from a link.";
  if (extra.startsWith('?subject=')) {
    const more = extra.indexOf('&');
    if (more >= 0) return `Take out '${extra.slice(more)}'. After the address an email link holds a subject and nothing else. ${never}`;
    return `Write the subject with %20 for each space and no other marks, such as ${sample}.`;
  }
  return `Take out '${extra}'. An email link holds one address, and after it only a subject, such as ${sample}. ${never}`;
}

/** What to change in a link that isn't one, as the check's fix line. */
export const linkFix = (value: unknown): string => mailExtra(value) ?? `Use ${linkRule}.`;
