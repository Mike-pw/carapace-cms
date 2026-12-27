/**
 * Structured data: what a page is, in the form search engines and AI tools
 * read (JSON-LD, schema.org). The build writes it from the same fields that
 * draw the page, so it can't say something the page doesn't.
 */

import type { Business, Day } from './site.js';

export interface Crumb {
  name: string;
  /** The page's address on the site, such as `/guides/`. */
  path: string;
}

/**
 * The way from the home page down to a page: the home page, each folder above
 * the page that has a page of its own, then the page. `pages` is every page of
 * the site by its id (`guides/index` or `guides/setup`), and `home` is the
 * name the first step gets.
 */
export function crumbs(id: string, pages: readonly { id: string; title: string }[], home: string): Crumb[] {
  const slug = (page: string): string => (page === 'index' ? '' : page.replace(/\/index$/, ''));
  const titles = new Map(pages.map((page) => [slug(page.id), page.title]));
  const parts = slug(id).split('/').filter(Boolean);
  const steps: Crumb[] = [{ name: home, path: '/' }];
  parts.forEach((_, index) => {
    const here = parts.slice(0, index + 1).join('/');
    const title = titles.get(here);
    if (title !== undefined) steps.push({ name: title, path: `/${here}/` });
  });
  return steps;
}

export interface PageFacts {
  /** The site's home address, ending in a slash, such as `https://example.com/`. */
  site: string;
  /** The site's name, or an empty string. */
  name: string;
  title: string;
  description: string;
  /** The page's own whole address. */
  url: string;
  /** The way down to the page, from `crumbs`. One step means the home page. */
  crumbs: readonly Crumb[];
  /** The business's details from `content/site.json`, on the page that describes the business. */
  business?: Business;
}

const dayNames: Record<Day, string> = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

/** The business as schema.org describes one, from the same fields the footer draws. */
function businessNode(site: string, name: string, business: Business): Record<string, unknown> {
  const { type, phone, email, address, hours, profiles } = business;
  return {
    '@type': type ?? 'LocalBusiness',
    '@id': `${site}#business`,
    url: site,
    ...(name ? { name } : {}),
    ...(phone ? { telephone: phone } : {}),
    ...(email ? { email } : {}),
    ...(address
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(address.street ? { streetAddress: address.street } : {}),
            ...(address.city ? { addressLocality: address.city } : {}),
            ...(address.region ? { addressRegion: address.region } : {}),
            ...(address.postcode ? { postalCode: address.postcode } : {}),
            ...(address.country ? { addressCountry: address.country } : {}),
          },
        }
      : {}),
    ...(hours?.length
      ? {
          openingHoursSpecification: hours.map((entry) => ({
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: entry.days.map((day) => dayNames[day]),
            opens: entry.opens,
            closes: entry.closes,
          })),
        }
      : {}),
    ...(profiles?.length ? { sameAs: [...profiles] } : {}),
  };
}

/**
 * One graph for a page: the site, the page as part of it, and the way down to
 * the page when it isn't the home page.
 */
export function structuredData({ site, name, title, description, url, crumbs: steps, business }: PageFacts): Record<string, unknown> {
  const website = `${site}#website`;
  const graph: Record<string, unknown>[] = [
    { '@type': 'WebSite', '@id': website, url: site, ...(name ? { name } : {}) },
    { '@type': 'WebPage', '@id': url, url, name: title, description, isPartOf: { '@id': website } },
  ];
  if (business) graph.push(businessNode(site, name, business));
  if (steps.length > 1) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: steps.map((step, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: step.name,
        item: new URL(step.path.slice(1), site).href,
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

/** The text of a data block. A `<` is written as `\u003c`, so nothing in it can close the block. */
export const dataBlock = (data: unknown): string => JSON.stringify(data).replace(/</g, '\\u003c');
