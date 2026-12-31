// What the site's own check may tell the guard about a change that only
// touches content: that search engines can lose something by it. A code names
// the kind and nothing about the site. No page, path or word of the site's is
// ever sent, so there is nothing here to log or to keep.

export const SEARCH_CODES = ['unlisted', 'address-gone', 'sitemap-lost', 'data-lost', 'site-address', 'title', 'not-compared'] as const;
export type SearchCode = (typeof SEARCH_CODES)[number];

/** One plain sentence for each code, for the check and for the page the owner approves on. */
export const SEARCH_SAYS: Record<SearchCode, string> = {
  unlisted: 'A page that search engines list is now hidden from them.',
  'address-gone': 'An address is gone, and nothing sends its visitors on.',
  'sitemap-lost': 'The sitemap is gone.',
  'data-lost': 'Structured data is gone from a page.',
  'site-address': 'The site’s address changed, so every page tells search engines it lives somewhere else.',
  title: 'The title of a page that is already live changed. It is what a search result shows.',
  'not-compared': 'The check couldn’t compare this change with the main branch, so nobody knows what search engines would find differently.',
};

/**
 * The same, for the page the owner approves on: a short name, why it can cost the site, and where to look.
 * The guard never saw the page, so "where" is always the check's comment or the site's own settings.
 */
export const SEARCH_SHOWS: Record<SearchCode, { name: string; why: string; look: string }> = {
  unlisted: {
    name: 'A page hidden from search',
    why: 'Search engines drop a hidden page from their results, and it can take weeks to come back.',
    look: 'The check’s comment names the page. Is it meant to be hidden?',
  },
  'address-gone': {
    name: 'An address gone',
    why: 'Links and search results that point to the old address end at a page that isn’t found.',
    look: 'The check’s comment names the address. Does it need a redirect?',
  },
  'sitemap-lost': {
    name: 'The sitemap gone',
    why: 'Search engines use the sitemap to find the site’s pages.',
    look: 'The check’s comment says what happened to it.',
  },
  'data-lost': {
    name: 'Structured data gone',
    why: 'Search engines read it to show more than a title, such as a date, a price or opening hours.',
    look: 'The check’s comment names the page.',
  },
  'site-address': {
    name: 'The site’s address changed',
    why: 'Search engines treat a new address as a new site, and the old one loses its place.',
    look: 'The address in the site’s settings. Is the site really moving?',
  },
  title: {
    name: 'A live page’s title changed',
    why: 'A new title can change where the page ranks and how often people click it.',
    look: 'The check’s comment names the page.',
  },
  'not-compared': {
    name: 'Not compared with the main branch',
    why: 'Nothing looked for a hidden page, a lost address or a changed title.',
    look: 'The check’s comment says why the comparison didn’t run.',
  },
};

/** The codes in a list, each once and in the order above. Null when anything in it isn't a code. */
export function readCodes(value: unknown): SearchCode[] | null {
  if (!Array.isArray(value) || value.length > SEARCH_CODES.length) return null;
  if (!value.every((code) => (SEARCH_CODES as readonly unknown[]).includes(code))) return null;
  return SEARCH_CODES.filter((code) => value.includes(code));
}
