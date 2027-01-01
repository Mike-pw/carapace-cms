import { defaultWords, siteWords, type Words } from './words.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { address, builtPages } from './check/html.js';
import { contentFolder } from './folders.js';
import { readEntries, type DrawnList, type Lists } from './lists.js';
import { toMarkdown } from './markdown.js';
import type { Registry } from './registry/index.js';
import type { MarkdownSite } from './registry/types.js';
import { drawnBusiness, siteDetails, siteFile, type DrawnBusiness } from './site.js';

/**
 * What lets a site be found: its address, the list of its pages for search
 * engines (`sitemap.xml`), the file that points them to it (`robots.txt`), and
 * for AI tools `llms.txt`, `llms-full.txt` and a Markdown copy of each page.
 * The build writes them all from the pages it made, so nobody keeps them by hand.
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

/** The site's own words from `content/site.json`, with Carapace's for the rest. A file that can't be read has Carapace's. */
export function siteWordsAt(root: string): Words {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path.resolve(root, siteFile), 'utf8'));
  } catch {
    return defaultWords;
  }
  return siteWords(raw).words;
}

/** The business's details as the `business` block draws them, from `content/site.json`. None when the file has none, or can't be read. */
export function siteBusinessAt(root: string): DrawnBusiness | undefined {
  try {
    const raw: unknown = JSON.parse(readFileSync(path.resolve(root, siteFile), 'utf8'));
    const { lang, words, clock } = siteWords(raw);
    return drawnBusiness(siteDetails(raw).business, words, lang, clock);
  } catch {
    return undefined;
  }
}

/** The site's language, from `lang` in `content/site.json`. English when it says none. */
export function siteLangAt(root: string): string {
  try {
    return siteWords(JSON.parse(readFileSync(path.resolve(root, siteFile), 'utf8'))).lang;
  } catch {
    return 'en';
  }
}

/**
 * The site's collections as the `collection` block draws them, read from disk for the
 * Markdown copies. An entry with a page of its own has its address. One with
 * none has its own words, as Markdown, since they are drawn where the list is.
 */
export function drawnLists(root: string, lists: Lists, registry: Registry, base: string, site: MarkdownSite): Record<string, DrawnList> {
  return Object.fromEntries(
    Object.entries(lists).map(([name, list]) => [
      name,
      {
        fields: list.fields,
        entries: readEntries(root, name, lists).map(({ id, title, description, date, order, data, source }) => ({
          id,
          title,
          description,
          date,
          order,
          data,
          ...(list.pages ? { href: `${base.replace(/\/$/, '')}/${id}/` } : { body: toMarkdown(source, registry, { ...site, picture: () => undefined }).trim() }),
        })),
      },
    ]),
  );
}

/** The words on the site's own main button, from `action` in `content/site.json`, or undefined when it has none. */
export function siteActionAt(root: string): string | undefined {
  try {
    return siteDetails(JSON.parse(readFileSync(path.resolve(root, siteFile), 'utf8'))).action?.label;
  } catch {
    return undefined;
  }
}

/** The site's name from `content/site.json`, or an empty string. */
export function siteName(root: string): string {
  try {
    const raw = JSON.parse(readFileSync(path.resolve(root, siteFile), 'utf8')) as { name?: unknown };
    return typeof raw.name === 'string' ? raw.name : '';
  } catch {
    return '';
  }
}

/** True when the page asks search engines to leave it out. */
const noindex = (html: string): boolean => /<meta\s[^>]*name=["']?robots["']?[^>]*content=["'][^"']*noindex/i.test(html);

const escaped = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** The day a built page says it last changed (`updated`, or else `date`), as the page's own data block holds it. */
export const changedOn = (html: string): string | undefined =>
  (/"dateModified":"(\d{4}-\d{2}-\d{2})"/.exec(html) ?? /"datePublished":"(\d{4}-\d{2}-\d{2})"/.exec(html))?.[1];

/**
 * The file for search engines: one address a line, in the order of the
 * addresses. `changed` holds the day a page last changed, by its address, for
 * the pages that say one. A page that says none has no `lastmod`, because the
 * day of the build is not the day the page changed.
 */
export function sitemap(addresses: readonly string[], changed: ReadonlyMap<string, string> = new Map()): string {
  const lines = addresses.map((url) => {
    const day = changed.get(url);
    return `  <url><loc>${escaped(url)}</loc>${day ? `<lastmod>${day}</lastmod>` : ''}</url>`;
  });
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...lines, '</urlset>', ''].join('\n');
}

/** A value out of the built HTML, as the text it stands for. */
const plain = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** The `content` of the first `<meta>` in the page whose `name` or `property` is this. */
function meta(html: string, key: string): string | undefined {
  const tag = new RegExp(`<meta\\s[^>]*(?:name|property)=["']${key}["'][^>]*>`, 'i').exec(html)?.[0];
  const content = tag && /content=(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  return content ? plain(content[1] ?? content[2] ?? '') : undefined;
}

/** `about/index.html` has its Markdown copy at `about/index.md`. */
export const copyOf = (file: string): string => file.replace(/\.html$/, '.md');

/**
 * Writes a Markdown copy of each page in `content/` next to the built page:
 * `/about/` has `/about/index.md`. An AI tool reads that in place of the
 * HTML. `pages` is every page file from the site's root (`content/about.mdoc`),
 * and `registry` holds how each block reads as Markdown.
 *
 * A page that wasn't built (a draft) gets no copy, and neither does one that
 * says `noindex`. A copy the site has is left as it is. `read` gives a page's
 * source, which for an entry under a template is the template filled in.
 * Returns the copies it wrote, as files of the built site.
 */
export function writeCopies(
  dir: string,
  root: string,
  pages: readonly string[],
  registry: Registry,
  site: MarkdownSite = { forms: {} },
  read: (page: string) => string = (page) => readFileSync(path.join(root, page), 'utf8'),
): string[] {
  const written: string[] = [];
  for (const page of pages) {
    const slug = page.slice(contentFolder.length + 1).replace(/\.mdoc$/, '').replace(/(^|\/)index$/, '');
    const html = slug === '404' ? '404.html' : `${slug ? `${slug}/` : ''}index.html`;
    const built = path.join(dir, html);
    const copy = path.join(dir, copyOf(html));
    if (html === '404.html' || !existsSync(built) || existsSync(copy) || noindex(readFileSync(built, 'utf8'))) continue;
    writeFileSync(copy, toMarkdown(read(page), registry, { ...site, picture: shownPictures(readFileSync(built, 'utf8')) }));
    written.push(copyOf(html));
  }
  return written;
}

/**
 * Which picture a built page shows for a file its source names. The build gives each picture a new name that
 * starts with the old one, `workshop.jpg` to `/_astro/workshop.Ab12_x.webp`, so the first picture on the page
 * whose name starts that way is it.
 */
export function shownPictures(html: string): (src: string) => string | undefined {
  const shown = [...html.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/gi)].map((match) => match[1] ?? '');
  return (src) => {
    const name = src.replace(/[?#].*$/, '').split('/').pop() ?? '';
    const stem = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
    if (!stem) return undefined;
    return shown.find((address) => {
      const file = decodeURIComponent(address.replace(/[?#].*$/, '').split('/').pop() ?? '');
      return file.startsWith(`${stem}.`);
    });
  };
}

/**
 * `llms-full.txt`: every Markdown copy in one file, each under the address it
 * came from, for an AI tool that wants the whole site in one read.
 */
export function llmsFull(copies: readonly { url: string; markdown: string }[]): string {
  return copies.map(({ url, markdown }) => `Source: ${url}\n\n${markdown.trim()}\n`).join('\n---\n\n');
}

export interface Listed {
  /** The page's whole address when the site's address is known, and its path when it isn't. Its Markdown copy, when it has one. */
  url: string;
  title: string;
  description: string;
}

/**
 * `llms.txt`: the site's pages as a short Markdown list, for an AI tool that
 * reads the site (llmstxt.org). The first line is the site's name, the quote
 * under it is what the home page says about itself, and each page is a link
 * with its description.
 */
export function llmsTxt(name: string, pages: readonly Listed[]): string {
  const [home, ...rest] = pages;
  const heading = name || home?.title || 'This site';
  const lines = [`# ${heading}`, ''];
  if (home?.description) lines.push(`> ${home.description}`, '');
  lines.push('## Pages', '');
  for (const { url, title, description } of home ? [home, ...rest] : rest) {
    lines.push(`- [${title.replace(/[[\]]/g, '\\$&')}](${url})${description ? `: ${description}` : ''}`);
  }
  return `${lines.join('\n')}\n`;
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
  /** True when this build wrote `llms.txt`. A file the site has is left as it is. */
  llms: boolean;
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
 * It also writes `llms.txt`, the same pages as a Markdown list with each
 * one's title and description, unless the site has that file. `siteName` is
 * its first line.
 *
 * Left out of both: the page for a missing address (`404.html`) and any page
 * that says `noindex`.
 */
export function writeFound(dir: string, site: string | undefined, base: string, theirs?: string, siteName = ''): Found {
  const at = (file: string): string => path.join(dir, file);
  const whole = (file: string): string => new URL(`${base.replace(/\/$/, '')}/${file}`, site).href;

  // `theirs` is the sitemap another integration is about to write, when it runs after this one.
  let name = theirs ?? sitemapFiles.find((file) => existsSync(at(file)));
  let listed = 0;
  // The pages a search engine or an AI tool should know: not the 404 page, and none that says noindex.
  const pages = builtPages(dir)
    .filter((file) => file !== '404.html')
    .map((file) => ({ file, html: readFileSync(at(file), 'utf8') }))
    .filter(({ html }) => !noindex(html));
  const where = (file: string): string => {
    const path = `${base.replace(/\/$/, '')}${address(file)}`;
    return site ? new URL(path, site).href : path;
  };
  /** The same for any file of the built site, such as a page's Markdown copy. */
  const fileAt = (file: string): string => {
    const path = `${base.replace(/\/$/, '')}/${file}`;
    return site ? new URL(path, site).href : path;
  };
  const copied = pages.filter(({ file }) => existsSync(at(copyOf(file))));
  if (!existsSync(at('llms-full.txt')) && copied.length > 0) {
    writeFileSync(
      at('llms-full.txt'),
      llmsFull(copied.map(({ file }) => ({ url: where(file), markdown: readFileSync(at(copyOf(file)), 'utf8') }))),
    );
  }

  const llms = !existsSync(at('llms.txt')) && pages.length > 0;
  if (llms) {
    // A later page of a list split over pages has no copy of its own: the first page's copy holds every entry.
    const listed = pages.filter(({ file, html }) => existsSync(at(copyOf(file))) || !/<link\s[^>]*type="text\/markdown"/i.test(html)).map(({ file, html }) => ({
      // An AI tool is sent to the Markdown copy when the page has one.
      url: existsSync(at(copyOf(file))) ? fileAt(copyOf(file)) : where(file),
      // The title a shared link gets is the page's own, without the site's name after it.
      title: (meta(html, 'og:title') ?? plain(/<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? '')) || address(file),
      description: meta(html, 'description') ?? '',
    }));
    writeFileSync(at('llms.txt'), llmsTxt(siteName, listed));
  }

  if (!name && site) {
    const addresses = pages.map(({ file }) => where(file));
    if (addresses.length > 0) {
      name = sitemapFiles[0];
      listed = addresses.length;
      const changed = new Map(pages.flatMap(({ file, html }) => {
        const day = changedOn(html);
        return day ? [[where(file), day] as const] : [];
      }));
      writeFileSync(at(name), sitemap(addresses, changed));
    }
  }

  const line = name && site ? `Sitemap: ${whole(name)}\n` : '';
  if (!existsSync(at('robots.txt'))) {
    writeFileSync(at('robots.txt'), `User-agent: *\nAllow: /\n${line && `\n${line}`}`);
    return { sitemap: name, listed, robots: 'written', llms };
  }
  const robots = readFileSync(at('robots.txt'), 'utf8');
  if (line && !/^\s*sitemap\s*:/im.test(robots)) {
    writeFileSync(at('robots.txt'), `${robots.replace(/\s*$/, '')}\n\n${line}`);
    return { sitemap: name, listed, robots: 'pointed', llms };
  }
  return { sitemap: name, listed, robots: 'left', llms };
}
