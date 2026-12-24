import { contentFolder } from './folders.js';

/** The file the default layout reads the site's name and menu from. */
export const siteFile = `${contentFolder}/site.json`;

/** The address of a small link the default layout's footer ends with, unless the site turns it off. */
export const creditLink = 'https://carapace-cms.com';

export interface SiteDetails {
  /** The site's name: in the header, the footer and after each page's title. */
  name: string;
  /** The menu, in order. */
  nav: readonly { label: string; href: string }[];
  /** One line of text in the footer. */
  footer: string;
  /** Whether the footer ends with "Built with Carapace". On unless the file says `"credit": false`. */
  credit: boolean;
}

const wrong = (what: string): Error => new Error(`${siteFile}: ${what}`);

/**
 * What the default layout draws from `content/site.json`: `name`, `nav`,
 * `footer` and `credit`. `url`, the address, is read by the build (`found.ts`). Every one is optional, and a site with no file gets
 * a page with no header. Any other key is the site's own and is left alone.
 * A value of the wrong kind stops the build, in plain words.
 */
export function siteDetails(raw: unknown): SiteDetails {
  if (raw === undefined || raw === null) return { name: '', nav: [], footer: '', credit: true };
  if (typeof raw !== 'object' || Array.isArray(raw)) throw wrong('the file must hold one object, such as { "name": "My site", "nav": [] }.');
  const { name = '', nav = [], footer = '', credit = true } = raw as Record<string, unknown>;
  if (typeof name !== 'string') throw wrong('"name" must be text, such as "name": "My site".');
  if (typeof footer !== 'string') throw wrong('"footer" must be one line of text.');
  if (typeof credit !== 'boolean') throw wrong('"credit" must be true or false.');
  if (!Array.isArray(nav)) throw wrong('"nav" must be a list, such as "nav": [{ "label": "Home", "href": "/" }].');
  const links = nav.map((item: unknown, index) => {
    const { label, href } = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    if (typeof label !== 'string' || label === '' || typeof href !== 'string' || href === '') {
      throw wrong(`item ${index + 1} of "nav" needs a "label" and an "href", such as { "label": "About", "href": "/about/" }.`);
    }
    return { label, href };
  });
  return { name, nav: links, footer, credit };
}

/** A path without its last slash, so `/about` and `/about/` are the same page. */
const bare = (path: string): string => (path === '/' ? path : path.replace(/\/$/, ''));

/**
 * The `aria-current` value of a menu link: `page` on the page it leads to, `true` on a page
 * deeper in its section (`/docs/` on `/docs/blocks/`), and nothing anywhere else. The home link
 * is marked on the home page only.
 */
export function isCurrent(href: string, path: string): 'page' | 'true' | undefined {
  const link = bare(href);
  const here = bare(path);
  if (link === here) return 'page';
  return link !== '/' && here.startsWith(`${link}/`) ? 'true' : undefined;
}
