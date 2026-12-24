/**
 * Structured data: what a page is, in the form search engines and AI tools
 * read (JSON-LD, schema.org). The build writes it from the same fields that
 * draw the page, so it can't say something the page doesn't.
 */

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
}

/**
 * One graph for a page: the site, the page as part of it, and the way down to
 * the page when it isn't the home page.
 */
export function structuredData({ site, name, title, description, url, crumbs: steps }: PageFacts): Record<string, unknown> {
  const website = `${site}#website`;
  const graph: Record<string, unknown>[] = [
    { '@type': 'WebSite', '@id': website, url: site, ...(name ? { name } : {}) },
    { '@type': 'WebPage', '@id': url, url, name: title, description, isPartOf: { '@id': website } },
  ];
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
