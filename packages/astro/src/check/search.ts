import { links } from './html.js';
import type { Problem } from './page.js';

/**
 * What makes a site's pages easy to find, looked at across the whole built
 * site (SPEC.md, "Found by search: the warnings"). Plain, old practice that
 * every search engine shares: each page has its own title and description,
 * and another page links to it. All of it is a warning, because each takes a
 * judgement.
 */

export interface SearchPage {
  /** The built file, from the output folder: `about/index.html`. */
  file: string;
  /** The page's address, without the site's base path: `/about/`. */
  address: string;
  html: string;
}

/** A description shorter than this says too little to choose the page by. */
export const shortest = 50;
/** Past this a search result cuts the description off. */
export const longest = 160;
/** About what a search result shows on a phone. Advice in the fix, and never a warning: most good descriptions are longer. */
export const phone = 120;

const plain = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

const titleOf = (html: string): string => plain(/<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? '');

function descriptionOf(html: string): string {
  const tag = /<meta\s[^>]*name=["']description["'][^>]*>/i.exec(html)?.[0];
  const content = tag && /content=(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  return content ? plain(content[1] ?? content[2] ?? '') : '';
}

const noindex = (html: string): boolean => /<meta\s[^>]*name=["']?robots["']?[^>]*content=["'][^"']*noindex/i.exec(html) !== null;

/** An address without what comes after `?` or `#`, and with `index.html` taken off: `/about/index.html#team` is `/about/`. */
function bare(address: string): string {
  const path = address.replace(/[?#].*$/, '').replace(/(^|\/)index\.html$/, '$1');
  return path.endsWith('/') || /\.[a-z0-9]+$/i.test(path) ? path : `${path}/`;
}

export function searchProblems(pages: readonly SearchPage[], base = '/'): Problem[] {
  // A page that asks to be left out of search, and the page for a missing address, are not looked at.
  const listed = pages.filter(({ file, html }) => file !== '404.html' && !noindex(html));
  const found: Problem[] = [];
  const warn = (file: string, message: string, fix: string): void => {
    found.push({ level: 'warn', file, line: 1, message, fix });
  };

  const titles = new Map<string, string>();
  const descriptions = new Map<string, string>();
  for (const { file, address, html } of listed) {
    const title = titleOf(html);
    const description = descriptionOf(html);

    const sameTitle = title && titles.get(title);
    if (sameTitle) {
      warn(file, `This page has the same title as ${sameTitle}: “${title}”. A search result shows the title, so nobody can tell the two apart.`, 'Give each page a title of its own, in the page’s metadata: title: ...');
    } else if (title) titles.set(title, address);

    if (!description) {
      warn(file, 'This page has no description. A search result then shows whatever words the search engine picks.', 'Add one or two sentences that say what the page is for, in the page’s metadata: description: ...');
      continue;
    }
    const sameDescription = descriptions.get(description);
    if (sameDescription) {
      warn(file, `This page has the same description as ${sameDescription}. A search result shows the description, so nobody can tell the two apart.`, 'Give each page a description of its own, in the page’s metadata: description: ...');
    } else descriptions.set(description, address);

    if (description.length < shortest) {
      warn(file, `This page’s description is ${description.length} characters. That says too little to choose the page by.`, `Write one or two sentences that say what the page is for, ${shortest} to ${longest} characters, in the page’s metadata: description: ... Put what matters in the first ${phone}, since a phone shows about that many.`);
    } else if (description.length > longest) {
      warn(file, `This page’s description is ${description.length} characters. A search result cuts it off after about ${longest}.`, `Shorten it to ${longest} or fewer, in the page’s metadata: description: ... Put what matters in the first ${phone}, since a phone shows about that many.`);
    }
  }

  // Which pages some other page links to. A menu's links count: they are in every page.
  // A link in a built page starts with the site's base path, so each page's address gets it too.
  const whole = (address: string): string => bare(`${base.replace(/\/$/, '')}${address}`);
  const reached = new Set<string>();
  for (const { address, html } of pages) {
    for (const href of links(html)) {
      let to: URL;
      try {
        to = new URL(href, `https://site.invalid${whole(address)}`);
      } catch {
        continue;
      }
      if (to.host !== 'site.invalid') continue;
      const path = bare(to.pathname);
      if (path !== whole(address)) reached.add(path);
    }
    // A form sends its visitor to its thank-you page, which no link names.
    for (const [, thanks = ''] of html.matchAll(/\sdata-thanks="([^"]+)"/g)) {
      try {
        reached.add(bare(new URL(thanks, `https://site.invalid${whole(address)}`).pathname));
      } catch {
        // Not an address.
      }
    }
  }
  for (const { file, address } of listed) {
    if (address === '/' || reached.has(whole(address))) continue;
    warn(file, 'No other page links to this page. A visitor can’t get to it, and a search engine finds pages by following links.', `Link to it from a page that leads to it, such as [words that say what it is](${address}), or add it to "nav" in content/site.json. A page nobody should find says noindex: true in its metadata.`);
  }
  return found;
}
