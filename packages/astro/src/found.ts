import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { address, builtPages } from './check/html.js';
import { siteFile } from './site.js';

/**
 * What lets a site be found: its address, the list of its pages for search
 * engines (`sitemap.xml`) and the file that points them to it (`robots.txt`).
 * The build writes both from the pages it made, so nobody keeps them by hand.
 */

const wrong = (what: string): Error => new Error(`${siteFile}: ${what}`);

/**
 * The site's address from `content/site.json`, as `"url": "https://example.com"`,
 * or undefined when the file or the key isn't there. The site owns that file,
 * so an agent can set the address without touching the config.
 */
export function siteUrl(root: string): string | undefined {
  const file = path.resolve(root, siteFile);
  if (!existsSync(file)) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // The layout reads the same file and says what is wrong with it.
    return undefined;
  }
  const url = (typeof raw === 'object' && raw !== null ? raw : {}) as { url?: unknown };
  if (url.url === undefined) return undefined;
  const example = 'such as "url": "https://example.com".';
  if (typeof url.url !== 'string') throw wrong(`"url" must be the site's address, ${example}`);
  let parsed: URL;
  try {
    parsed = new URL(url.url);
  } catch {
    throw wrong(`"url" must be the site's whole address, ${example} Got "${url.url}" instead.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw wrong(`"url" must start with https://, ${example} Got "${url.url}" instead.`);
  }
  if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
    throw wrong(`"url" is the site's address with nothing after it, ${example} Got "${url.url}" instead.`);
  }
  return parsed.origin;
}

/** True when the page asks search engines to leave it out. */
const noindex = (html: string): boolean => /<meta\s[^>]*name=["']?robots["']?[^>]*content=["'][^"']*noindex/i.test(html);

const escaped = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** The file for search engines: one address a line, in the order of the addresses. */
export function sitemap(addresses: readonly string[]): string {
  const lines = addresses.map((url) => `  <url><loc>${escaped(url)}</loc></url>`);
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...lines, '</urlset>', ''].join('\n');
}

/** The names a sitemap already in the built site can have: the site's own file, or `@astrojs/sitemap`'s. */
const sitemapFiles = ['sitemap.xml', 'sitemap-index.xml'];

export interface Found {
  /** The sitemap's file in the built site, or undefined when there is none. */
  sitemap: string | undefined;
  /** How many addresses the sitemap this build wrote holds. 0 when it wrote none. */
  listed: number;
  /** What happened to `robots.txt`. */
  robots: 'written' | 'pointed' | 'left';
}

/**
 * Writes `sitemap.xml` and `robots.txt` into a built site. `site` is the
 * site's address and `base` its base path, ending in a slash.
 *
 * It only adds. A sitemap the site already has is left alone, and so is a
 * `robots.txt`, except that one with no `Sitemap:` line gets it. With no
 * address there is no sitemap, because a sitemap holds whole addresses.
 *
 * `theirs` names a sitemap that another integration writes (`@astrojs/sitemap`
 * writes `sitemap-index.xml`), so this one writes none and `robots.txt` points to that.
 *
 * Left out of the sitemap: the page for a missing address (`404.html`) and
 * any page that says `noindex`.
 */
export function writeFound(dir: string, site: string | undefined, base: string, theirs?: string): Found {
  const at = (file: string): string => path.join(dir, file);
  const whole = (file: string): string => new URL(`${base.replace(/\/$/, '')}/${file}`, site).href;

  // `theirs` is the sitemap another integration is about to write, when it runs after this one.
  let name = theirs ?? sitemapFiles.find((file) => existsSync(at(file)));
  let listed = 0;
  if (!name && site) {
    const addresses = builtPages(dir)
      .filter((file) => file !== '404.html' && !noindex(readFileSync(at(file), 'utf8')))
      .map((file) => new URL(`${base.replace(/\/$/, '')}${address(file)}`, site).href);
    if (addresses.length > 0) {
      name = sitemapFiles[0];
      listed = addresses.length;
      writeFileSync(at(name), sitemap(addresses));
    }
  }

  const line = name && site ? `Sitemap: ${whole(name)}\n` : '';
  if (!existsSync(at('robots.txt'))) {
    writeFileSync(at('robots.txt'), `User-agent: *\nAllow: /\n${line && `\n${line}`}`);
    return { sitemap: name, listed, robots: 'written' };
  }
  const robots = readFileSync(at('robots.txt'), 'utf8');
  if (line && !/^\s*sitemap\s*:/im.test(robots)) {
    writeFileSync(at('robots.txt'), `${robots.replace(/\s*$/, '')}\n\n${line}`);
    return { sitemap: name, listed, robots: 'pointed' };
  }
  return { sitemap: name, listed, robots: 'left' };
}
