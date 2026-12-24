import { describe, expect, test } from 'vitest';
import { isCurrent, siteDetails } from '../src/site.js';

describe('what the default layout reads from content/site.json', () => {
  test('a site with no file gets no name, no menu, no footer line and the link to Carapace', () => {
    expect(siteDetails(undefined)).toEqual({ name: '', nav: [], footer: '', credit: true });
  });

  test('name, nav, footer and credit are read, and any other key is left alone', () => {
    expect(
      siteDetails({ name: 'My site', nav: [{ label: 'Home', href: '/', extra: 1 }], footer: 'Open daily.', credit: false, setup: true }),
    ).toEqual({ name: 'My site', nav: [{ label: 'Home', href: '/' }], footer: 'Open daily.', credit: false });
  });

  test.each([
    [[], 'the file must hold one object'],
    [{ name: 3 }, '"name" must be text'],
    [{ nav: { label: 'Home', href: '/' } }, '"nav" must be a list'],
    [{ nav: [{ label: 'Home', href: '/' }, { label: 'About' }] }, 'item 2 of "nav" needs a "label" and an "href"'],
    [{ footer: ['a'] }, '"footer" must be one line of text'],
    [{ credit: 'no' }, '"credit" must be true or false'],
  ])('a value of the wrong kind is an error that names the file and the field: %j', (raw, message) => {
    expect(() => siteDetails(raw)).toThrow(`content/site.json: ${message}`);
  });
});

describe('which menu link is marked', () => {
  test('the page itself, with or without its last slash', () => {
    expect(isCurrent('/about/', '/about/')).toBe('page');
    expect(isCurrent('/about', '/about/')).toBe('page');
    expect(isCurrent('/about/', '/about')).toBe('page');
  });

  test('the section a page is in, with a value of its own', () => {
    expect(isCurrent('/docs/', '/docs/blocks/')).toBe('true');
    expect(isCurrent('/docs', '/docs/blocks/deeper/')).toBe('true');
    expect(isCurrent('/doc/', '/docs/blocks/')).toBeUndefined();
  });

  test('the home link on the home page only', () => {
    expect(isCurrent('/', '/')).toBe('page');
    expect(isCurrent('/', '/about/')).toBeUndefined();
  });
});
