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

/** The codes in a list, each once and in the order above. Null when anything in it isn't a code. */
export function readCodes(value: unknown): SearchCode[] | null {
  if (!Array.isArray(value) || value.length > SEARCH_CODES.length) return null;
  if (!value.every((code) => (SEARCH_CODES as readonly unknown[]).includes(code))) return null;
  return SEARCH_CODES.filter((code) => value.includes(code));
}
