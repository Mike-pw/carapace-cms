import { readFileSync } from 'node:fs';
import path from 'node:path';
import { closest, distance, isNear } from '../closest.js';
import { endedIn, siteDetails, siteFile } from '../site.js';
import type { Problem } from './page.js';

/**
 * Four things about `content/site.json` that nothing else says. A file that
 * doesn't parse and an address that isn't one are refused. A key that is
 * one slip away from a setting is read as the site's own key, so the setting
 * it was meant to be is silently left out: `"nva"` gives a site with no menu.
 * And a finished site with no address has no sitemap and no canonical link,
 * which only the build's log said. Those two are warnings.
 */

/** Every key of `content/site.json` that Carapace reads. Any other key is the site's own. */
export const siteKeys = ['name', 'url', 'nav', 'footer', 'credit', 'action', 'business', 'notice', 'breadcrumb', 'sectionLinks', 'colourSwitch', 'currency', 'lang', 'clock', 'words', 'setup'] as const;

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

/** What the layout would say is wrong with the file, or undefined when it reads. */
export function siteFileBroken(root: string): string | undefined {
  const file = read(root);
  if (!file) return undefined;
  try {
    siteDetails(file.raw);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * A value in the file that can't be read, such as a closing time of "24:00". The build says so too, but only once a page
 * is built, and a page with a `business` block was told the file had no business at all (a fresh agent's review, 2026-12-31).
 */
export function siteFileProblems(root: string): Problem[] {
  const said = siteFileBroken(root);
  const file = read(root);
  if (said === undefined || !file) return [];
  const what = said.startsWith(`${siteFile}: `) ? said.slice(siteFile.length + 2) : said;
  // The first key the message names is where to look.
  const key = [...what.matchAll(/"([A-Za-z]+)"/g)].map(([, name = '']) => name).find((name) => file.text.includes(`"${name}"`));
  return [{ level: 'error', file: siteFile, line: key ? lineOf(file.text, key) : 1, message: `${siteFile} can’t be read as it is written: ${what}`, fix: `Fix that value in ${siteFile}. Nothing from the file is drawn until it reads.` }];
}

/**
 * A notice or a season of the hours whose last day is over. The build has stopped drawing it, so nothing is
 * wrong on the site. The line is still in the file, where the next person would read it as live: a warning.
 */
export function siteEndedProblems(root: string, today?: string): Problem[] {
  const file = read(root);
  if (!file) return [];
  return endedIn(file.raw, today).map((message) => ({
    level: 'warn' as const,
    file: siteFile,
    line: lineOf(file.text, message.startsWith('The notice') ? 'notice' : 'hours'),
    message,
    fix: `Take it out of ${siteFile}, or give it a later "until".`,
  }));
}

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

/**
 * An address no live site has: plain http, or the machine the site was written on. Every page's canonical
 * link, the sitemap and the share tags are written from it, so a wrong one tells search engines the site
 * lives somewhere else while every page looks right (third review, 2026-12-30).
 */
export function siteAddressProblems(root: string): Problem[] {
  const file = read(root);
  const url = file?.raw.url;
  if (!file || typeof url !== 'string') return [];
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // The build says what is wrong with an address it can't read.
    return [];
  }
  const local = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/.test(parsed.hostname) || /\.(local|localhost|test|invalid)$/.test(parsed.hostname);
  const said = local
    ? `"url" is "${url}", an address on the machine the site was written on. Every page would tell search engines the site lives there.`
    : parsed.protocol === 'http:'
      ? `"url" is "${url}", which isn’t https. Every page would tell search engines the site lives at an address browsers warn about.`
      : undefined;
  if (said === undefined) return [];
  return [{ level: 'error', file: siteFile, line: lineOf(file.text, 'url'), message: said, fix: 'Set it to the address people will type, starting with https://. Ask the person which address that is. Until they have their own, it is the address the host gave the live site.' }];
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
