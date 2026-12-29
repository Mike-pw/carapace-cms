import { describe, expect, test } from 'vitest';
import { blockFacts, crumbs, dataBlock, priceOf, structuredData } from '../src/structured.js';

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

describe('what a page’s blocks say', () => {
  const source = `# Prices

{% section %}
{% details summary="Can I change my booking?" %}
Yes, up to a day before.

- By phone
- By **email**
{% /details %}

{% details summary="Do you fix e-bikes?" %}
We do.
{% /details %}

{% details summary="Our terms" %}
Not a question.
{% /details %}
{% /section %}

{% grid columns=2 %}
{% plan name="Tune-up" price="$60" per="per bike" href="/contact/" action="Book" %}
- Gears and brakes adjusted
- Chain cleaned and oiled
{% /plan %}

{% plan name="Loan bike" price="Free" %}
While yours is with us.
{% /plan %}
{% /grid %}
`;

  test('a details block whose summary is a question is a question, wherever it sits, and any other is not', () => {
    expect(blockFacts(source).questions).toEqual([
      { question: 'Can I change my booking?', answer: 'Yes, up to a day before.\nBy phone\nBy email' },
      { question: 'Do you fix e-bikes?', answer: 'We do.' },
    ]);
  });

  test('each plan is read with what it includes', () => {
    expect(blockFacts(source).plans).toEqual([
      { name: 'Tune-up', price: '$60', per: 'per bike', href: '/contact/', holds: 'Gears and brakes adjusted\nChain cleaned and oiled' },
      { name: 'Loan bike', price: 'Free', holds: 'While yours is with us.' },
    ]);
  });

  test('a page with neither says nothing', () => {
    expect(blockFacts('# Hello\n\nSome words.\n')).toEqual({ questions: [], plans: [] });
  });
});

describe('a price, read with no guess', () => {
  test.each([
    ['€60', undefined, { price: '60', currency: 'EUR' }],
    ['60 €', undefined, { price: '60', currency: 'EUR' }],
    ['£1,200', undefined, { price: '1200', currency: 'GBP' }],
    ['CAD 60', undefined, { price: '60', currency: 'CAD' }],
    ['60.5 USD', undefined, { price: '60.50', currency: 'USD' }],
    ['1.200,50 €', undefined, { price: '1200.50', currency: 'EUR' }],
    ['$60', 'CAD', { price: '60', currency: 'CAD' }],
    ['CA$60', 'CAD', { price: '60', currency: 'CAD' }],
    ['60', 'CAD', { price: '60', currency: 'CAD' }],
    ['€60', 'CAD', { price: '60', currency: 'EUR' }],
    ['1 200,50 €', undefined, { price: '1200.50', currency: 'EUR' }],
  ])('%s with the site’s currency %s', (price, currency, read) => {
    expect(priceOf(price, currency)).toEqual(read);
  });

  test.each(['$60', '¥900', 'Free', 'from €60', '€60 to €80', '€60 + tax', '€1.200.50', '€12,3456', '€1 20', 'Call us'])('%s is not read', (price) => {
    expect(priceOf(price)).toBeUndefined();
  });

  test('words beside the number are not read even with the site’s currency', () => {
    expect(priceOf('from $60', 'CAD')).toBeUndefined();
    expect(priceOf('Free', 'CAD')).toBeUndefined();
  });
});

describe('structured data from a page’s dates and blocks', () => {
  const facts = {
    site: 'https://example.com/',
    name: 'Riverside Bikes',
    title: 'Prices',
    description: 'What a service costs.',
    url: 'https://example.com/prices/',
    crumbs: crumbs('about', pages, 'Home'),
  };
  const graphOf = (more: Partial<Parameters<typeof structuredData>[0]>) => structuredData({ ...facts, ...more })['@graph'] as Record<string, unknown>[];
  const two = [
    { question: 'Can I change my booking?', answer: 'Yes.' },
    { question: 'Do you fix e-bikes?', answer: 'We do.' },
  ];

  test('two questions make the page an FAQPage, with the fields Google’s guide named: Question, name, acceptedAnswer, Answer, text', () => {
    const page = graphOf({ blocks: { questions: two, plans: [] } })[1];
    expect(page?.['@type']).toEqual(['WebPage', 'FAQPage']);
    expect(page?.mainEntity).toEqual([
      { '@type': 'Question', name: 'Can I change my booking?', acceptedAnswer: { '@type': 'Answer', text: 'Yes.' } },
      { '@type': 'Question', name: 'Do you fix e-bikes?', acceptedAnswer: { '@type': 'Answer', text: 'We do.' } },
    ]);
  });

  test('one question is not a list of questions', () => {
    const page = graphOf({ blocks: { questions: two.slice(0, 1), plans: [] } })[1];
    expect(page?.['@type']).toBe('WebPage');
    expect(page).not.toHaveProperty('mainEntity');
  });

  test('a page’s dates are written as days', () => {
    const page = graphOf({ published: new Date('2026-07-10'), updated: new Date('2026-08-01') })[1];
    expect(page).toMatchObject({ datePublished: '2026-07-10', dateModified: '2026-08-01' });
  });

  test('an article with a date is an Article about the page, and one with no date is not', () => {
    const graph = graphOf({ article: true, published: new Date('2026-07-10') });
    expect(graph[2]).toEqual({
      '@type': 'Article',
      '@id': 'https://example.com/prices/#article',
      headline: 'Prices',
      description: 'What a service costs.',
      datePublished: '2026-07-10',
      mainEntityOfPage: { '@id': 'https://example.com/prices/' },
      isPartOf: { '@id': 'https://example.com/#website' },
    });
    expect(graphOf({ article: true }).map((item) => item['@type'])).not.toContain('Article');
    expect(graphOf({ published: new Date('2026-07-10') }).map((item) => item['@type'])).not.toContain('Article');
  });

  const plans = [
    { name: 'Tune-up', price: '$60', per: 'per bike', href: '/contact/', holds: 'Gears adjusted' },
    { name: 'Full service', price: '€140', holds: '' },
    { name: 'Loan bike', price: 'Free', holds: 'While yours is with us.' },
  ];

  test('each plan is an offer the business makes, with a price only where one can be read', () => {
    const graph = graphOf({ blocks: { questions: [], plans }, businessType: 'BikeStore', currency: 'CAD' });
    expect(graph[2]).toEqual({
      '@type': 'BikeStore',
      '@id': 'https://example.com/#business',
      name: 'Riverside Bikes',
      makesOffer: [
        {
          '@type': 'Offer',
          name: 'Tune-up',
          description: 'Gears adjusted',
          url: 'https://example.com/contact/',
          priceSpecification: { '@type': 'UnitPriceSpecification', price: '60', priceCurrency: 'CAD', unitText: 'per bike' },
        },
        { '@type': 'Offer', name: 'Full service', price: '140', priceCurrency: 'EUR' },
        { '@type': 'Offer', name: 'Loan bike', description: 'While yours is with us.' },
      ],
    });
    expect(JSON.stringify(graph)).not.toContain('"Product"');
  });

  test('with no currency set a dollar price is left out, and a site with no business is an Organization', () => {
    const [, , maker] = graphOf({ blocks: { questions: [], plans: plans.slice(0, 1) } });
    expect(maker?.['@type']).toBe('Organization');
    expect((maker?.makesOffer as Record<string, unknown>[])[0]).not.toHaveProperty('priceSpecification');
  });

  test('on the home page the offers join the business’s own details', () => {
    const graph = graphOf({ blocks: { questions: [], plans: plans.slice(1, 2) }, business: { phone: '555 0100' } });
    expect(graph.filter((item) => item['@id'] === 'https://example.com/#business')).toHaveLength(1);
    expect(graph[2]).toMatchObject({ '@type': 'LocalBusiness', telephone: '555 0100', makesOffer: [{ name: 'Full service' }] });
  });

  test('a link under a base path keeps it', () => {
    const [, , maker] = graphOf({ site: 'https://example.com/shop/', blocks: { questions: [], plans: plans.slice(0, 1) } });
    expect((maker?.makesOffer as { url: string }[])[0]?.url).toBe('https://example.com/shop/contact/');
  });

  test('the breadcrumb has the fields Google’s guide names: at least two ListItems, each with position, name and item', () => {
    const list = graphOf({}).find((item) => item['@type'] === 'BreadcrumbList') as { itemListElement: Record<string, unknown>[] };
    expect(list.itemListElement.length).toBeGreaterThanOrEqual(2);
    for (const step of list.itemListElement) expect(Object.keys(step)).toEqual(['@type', 'position', 'name', 'item']);
  });
});
