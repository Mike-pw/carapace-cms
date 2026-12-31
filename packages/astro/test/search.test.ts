import { describe, expect, test } from 'vitest';
import { searchProblems } from '../src/check/search.js';

const good = 'What each repair costs at the workshop, in one table, so there are no surprises.';
const page = (address: string, title: string, description: string, body = '', head = '') => ({
  file: address === '/' ? 'index.html' : `${address.slice(1)}index.html`,
  address,
  html: `<html lang="en"><head><title>${title}</title>${description ? `<meta name="description" content="${description}">` : ''}${head}</head><body>${body}</body></html>`,
});
const nav = '<a href="/">Home</a><a href="/prices/">Prices</a>';

describe('a site with nothing to say about', () => {
  test('says nothing', () => {
    expect(searchProblems([page('/', 'Home', `${good} Home.`, nav), page('/prices/', 'Prices', good, nav)])).toEqual([]);
  });
});

describe('titles and descriptions', () => {
  test('two pages with one title: the second is named, with the first', () => {
    const found = searchProblems([page('/', 'Bikes', `${good} A.`, nav), page('/prices/', 'Bikes', good, nav)]);
    expect(found).toEqual([
      {
        level: 'warn',
        file: 'prices/index.html',
        line: 1,
        message: 'This page has the same title as /: “Bikes”. A search result shows the title, so nobody can tell the two apart.',
        fix: 'Give each page a title of its own, in the page’s metadata: title: ...',
      },
    ]);
  });

  test('two pages with one description', () => {
    const found = searchProblems([page('/', 'Home', good, nav), page('/prices/', 'Prices', good, nav)]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ level: 'warn', file: 'prices/index.html', message: expect.stringContaining('the same description as /.') });
  });

  test('none, a short one and a long one', () => {
    const found = searchProblems([page('/', 'Home', '', nav), page('/prices/', 'Prices', 'Prices.', nav), page('/about/', 'About', 'x'.repeat(161), '<a href="/about/x">x</a>')]);
    expect(found.map(({ file, message }) => `${file}: ${message.split('.')[0]}`)).toEqual([
      'index.html: This page has no description',
      'prices/index.html: This page’s description is 7 characters',
      'about/index.html: This page’s description is 161 characters',
      'about/index.html: No other page links to this page',
    ]);
    expect(found.every(({ level, fix }) => level === 'warn' && fix.length > 0)).toBe(true);
  });
});

describe('a page nothing links to', () => {
  test('a form’s thank-you page is reached by the form, so it isn’t one', () => {
    const form = '<form data-thanks="/thanks/"><button>Send</button></form>';
    const found = searchProblems([page('/', 'Home', good, form), page('/thanks/', 'Thank you', `${good} Sent.`, '<a href="/">Home</a>')]);
    expect(found.filter(({ message }) => message.startsWith('No other page links'))).toEqual([]);
  });

  const lost = page('/lost/', 'Lost', `${good} Lost.`, nav);

  test('is named, and the home page never is', () => {
    const found = searchProblems([page('/', 'Home', `${good} Home.`, '<a href="/prices/">Prices</a>'), page('/prices/', 'Prices', good, ''), lost]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ level: 'warn', file: 'lost/index.html', line: 1 });
    expect(found[0]?.fix).toContain('[words that say what it is](/lost/)');
  });

  test.each([
    ['a path', '/lost/'],
    ['a path with no slash at its end', '/lost'],
    ['a link to a part of it', '/lost/#team'],
    ['a link from beside it', '../lost/'],
    ['the file itself', '/lost/index.html'],
  ])('a link from another page counts: %s', (_, href) => {
    expect(searchProblems([page('/', 'Home', `${good} Home.`, nav), page('/prices/', 'Prices', good, `${nav}<a href="${href}">Lost</a>`), lost])).toEqual([]);
  });

  test('a link to itself and a link from another site don’t count', () => {
    const self = page('/lost/', 'Lost', `${good} Lost.`, `${nav}<a href="/lost/">Here</a><a href="https://other.example/lost/">There</a>`);
    expect(searchProblems([page('/', 'Home', `${good} Home.`, nav), page('/prices/', 'Prices', good, nav), self])).toHaveLength(1);
  });

  test('a page that says noindex, and the page for a missing address, are left alone', () => {
    const hidden = page('/thanks/', 'Home', '', '', '<meta name="robots" content="noindex">');
    const missing = { ...page('/404/', 'Home', ''), file: '404.html' };
    expect(searchProblems([page('/', 'Home', `${good} Home.`, nav), page('/prices/', 'Prices', good, nav), hidden, missing])).toEqual([]);
  });

  test('under a base path the links hold it and the addresses don’t', () => {
    const under = '<a href="/shop/">Home</a><a href="/shop/prices/">Prices</a>';
    expect(searchProblems([page('/', 'Home', `${good} Home.`, under), page('/prices/', 'Prices', good, under)], '/shop/')).toEqual([]);
    expect(searchProblems([page('/', 'Home', `${good} Home.`, nav), page('/prices/', 'Prices', good, nav)], '/shop/')).toHaveLength(1);
  });
});
