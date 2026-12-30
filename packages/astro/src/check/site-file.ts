import { readFileSync } from 'node:fs';
import path from 'node:path';
import { closest, distance, isNear } from '../closest.js';
import { siteFile } from '../site.js';
import type { Problem } from './page.js';

/**
 * Two things about `content/site.json` that nothing else says. A key that is
 * one slip away from a setting is read as the site's own key, so the setting
 * it was meant to be is silently left out: `"nva"` gives a site with no menu.
 * And a finished site with no address has no sitemap and no canonical link,
 * which only the build's log said. Both are warnings.
 */

/** Every key of `content/site.json` that Carapace reads. Any other key is the site's own. */
export const siteKeys = ['name', 'url', 'nav', 'footer', 'credit', 'action', 'business', 'notice', 'breadcrumb', 'sectionLinks', 'colourSwitch', 'currency', 'lang', 'words', 'setup'] as const;

/** The file's own object and its text, or undefined when it isn't there or can't be read. The layout says what is wrong with one that can't. */
function read(root: string): { raw: Record<string, unknown>; text: string } | undefined {
  try {
    const text = readFileSync(path.resolve(root, siteFile), 'utf8');
    const raw: unknown = JSON.parse(text);
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? { raw: raw as Record<string, unknown>, text } : undefined;
  } catch {
    return undefined;
  }
}

/** The line a key is written on, counted from 1. */
const lineOf = (text: string, key: string): number => {
  const at = text.indexOf(`"${key}"`);
  return at < 0 ? 1 : text.slice(0, at).split('\n').length;
};

/** A key that reads as a slip of a setting the file doesn't have: `"nva"` for `"nav"`, `"fotter"` for `"footer"`. */
export function siteKeyProblems(root: string): Problem[] {
  const file = read(root);
  if (!file) return [];
  const known: readonly string[] = siteKeys;
  const unset = known.filter((key) => !(key in file.raw));
  return Object.keys(file.raw)
    .filter((key) => !known.includes(key))
    .flatMap((key): Problem[] => {
      const meant = closest(key.toLowerCase(), unset.map((each) => each.toLowerCase()));
      const setting = unset.find((each) => each.toLowerCase() === meant);
      // Two letters swapped count as two changes, so a short key is allowed two.
      if (!setting || !(isNear(key.toLowerCase(), meant) || distance(key.toLowerCase(), meant) <= 2)) return [];
      return [
        {
          level: 'warn',
          file: siteFile,
          line: lineOf(file.text, key),
          message: `"${key}" is not a setting Carapace reads, so it does nothing. It looks like "${setting}", which this file doesn’t set.`,
          fix: `Rename it to "${setting}". If it is a key of the site’s own, leave it.`,
        },
      ];
    });
}

/** A site that is past its first build and has no address: no page of the built site names the one address it is found at. */
export function noAddressProblems(root: string, pages: readonly { html: string }[]): Problem[] {
  const file = read(root);
  if (!file || file.raw.setup === true || 'url' in file.raw) return [];
  if (pages.length === 0 || pages.some(({ html }) => /<link\s[^>]*rel=["']?canonical["']?/i.test(html))) return [];
  return [
    {
      level: 'warn',
      file: siteFile,
      line: 1,
      message: 'The site doesn’t say its address, so it has no sitemap and no page names the one address search engines should list.',
      fix: 'Add "url" with the address people will type, such as "url": "https://example.com". Ask the person which address that is. Until they have their own, it is the address the host gave the live site.',
    },
  ];
}
