import { describe, expect, test } from 'vitest';
import { crumbs, dataBlock, structuredData } from '../src/structured.js';

const pages = [
  { id: 'index', title: 'Riverside Bikes' },
  { id: 'about', title: 'About' },
  { id: 'guides/index', title: 'Guides' },
  { id: 'guides/setup', title: 'Setting up' },
  { id: 'notes/2026/first', title: 'First note' },
];

describe('the way down to a page', () => {
  test('the home page is one step', () => {
    expect(crumbs('index', pages, 'Home')).toEqual([{ name: 'Home', path: '/' }]);
  });

  test('a page in a folder passes through the folder’s own page', () => {
    expect(crumbs('guides/setup', pages, 'Riverside Bikes')).toEqual([
      { name: 'Riverside Bikes', path: '/' },
      { name: 'Guides', path: '/guides/' },
      { name: 'Setting up', path: '/guides/setup/' },
    ]);
  });

  test('a folder’s own page is two steps, not three', () => {
    expect(crumbs('guides/index', pages, 'Home').map(({ path }) => path)).toEqual(['/', '/guides/']);
  });

  test('a folder with no page of its own is left out, so every step is a real address', () => {
    expect(crumbs('notes/2026/first', pages, 'Home').map(({ path }) => path)).toEqual(['/', '/notes/2026/first/']);
  });
});

describe('structured data', () => {
  const facts = {
    site: 'https://example.com/',
    name: 'Riverside Bikes',
    title: 'Setting up',
    description: 'How to set up a new bike.',
    url: 'https://example.com/guides/setup/',
    crumbs: crumbs('guides/setup', pages, 'Riverside Bikes'),
  };

  test('names the site, the page as part of it, and the way down', () => {
    expect(structuredData(facts)).toEqual({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', '@id': 'https://example.com/#website', url: 'https://example.com/', name: 'Riverside Bikes' },
        {
          '@type': 'WebPage',
          '@id': 'https://example.com/guides/setup/',
          url: 'https://example.com/guides/setup/',
          name: 'Setting up',
          description: 'How to set up a new bike.',
          isPartOf: { '@id': 'https://example.com/#website' },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Riverside Bikes', item: 'https://example.com/' },
            { '@type': 'ListItem', position: 2, name: 'Guides', item: 'https://example.com/guides/' },
            { '@type': 'ListItem', position: 3, name: 'Setting up', item: 'https://example.com/guides/setup/' },
          ],
        },
      ],
    });
  });

  test('the home page has no way down, and a site with no name has none in the data', () => {
    const graph = structuredData({ ...facts, name: '', url: facts.site, crumbs: crumbs('index', pages, 'Home') })['@graph'] as Record<string, unknown>[];
    expect(graph.map((item) => item['@type'])).toEqual(['WebSite', 'WebPage']);
    expect(graph[0]).not.toHaveProperty('name');
  });

  test('the business is written from the fields the footer draws, in schema.org’s own names', () => {
    const business = {
      type: 'BikeStore',
      phone: '+1 555 0100',
      email: 'hello@example.com',
      address: { street: '4 Mill Lane', city: 'Riverside', region: 'NS', postcode: 'R1 2AB', country: 'CA' },
      hours: [{ days: ['Tue', 'Sat'] as const, opens: '09:00', closes: '17:00' }],
      profiles: ['https://www.instagram.com/example'],
    };
    const graph = structuredData({ ...facts, url: facts.site, crumbs: crumbs('index', pages, 'Home'), business })['@graph'] as Record<string, unknown>[];
    expect(graph[2]).toEqual({
      '@type': 'BikeStore',
      '@id': 'https://example.com/#business',
      url: 'https://example.com/',
      name: 'Riverside Bikes',
      telephone: '+1 555 0100',
      email: 'hello@example.com',
      address: { '@type': 'PostalAddress', streetAddress: '4 Mill Lane', addressLocality: 'Riverside', addressRegion: 'NS', postalCode: 'R1 2AB', addressCountry: 'CA' },
      openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Tuesday', 'Saturday'], opens: '09:00', closes: '17:00' }],
      sameAs: ['https://www.instagram.com/example'],
    });
  });

  test('a business with no kind named is a LocalBusiness, and only what was given is written', () => {
    const graph = structuredData({ ...facts, business: { phone: '555 0100' } })['@graph'] as Record<string, unknown>[];
    expect(graph[2]).toEqual({ '@type': 'LocalBusiness', '@id': 'https://example.com/#business', url: 'https://example.com/', name: 'Riverside Bikes', telephone: '555 0100' });
    expect(structuredData(facts)['@graph']).toHaveLength(3);
  });

  test('a base path is in every step', () => {
    const graph = structuredData({ ...facts, site: 'https://example.com/shop/' })['@graph'] as { itemListElement?: { item: string }[] }[];
    expect(graph[2]?.itemListElement?.map(({ item }) => item)).toEqual([
      'https://example.com/shop/',
      'https://example.com/shop/guides/',
      'https://example.com/shop/guides/setup/',
    ]);
  });

  test('a < in a title can’t close the data block', () => {
    expect(dataBlock({ name: '</script><b>' })).toBe('{"name":"\\u003c/script>\\u003cb>"}');
  });
});
