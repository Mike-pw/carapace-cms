import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { daysSaid, dial, drawnBusiness, isCurrent, profileName, siteDetails, timeSaid } from '../src/site.js';
import { siteWords } from '../src/words.js';

describe('what the default layout reads from content/site.json', () => {
  test('a site with no file gets no name, no menu, no footer line and the link to Carapace', () => {
    expect(siteDetails(undefined)).toEqual({ name: '', nav: [], footer: '', credit: true, breadcrumb: true, sectionLinks: true });
  });

  test('name, nav, footer and credit are read, and any other key is left alone', () => {
    expect(
      siteDetails({ name: 'My site', nav: [{ label: 'Home', href: '/', extra: 1 }], footer: 'Open daily.', credit: false, setup: true }),
    ).toEqual({ name: 'My site', nav: [{ label: 'Home', href: '/' }], footer: 'Open daily.', credit: false, breadcrumb: true, sectionLinks: true });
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

describe('the one action in the header', () => {
  test('a label and a link, which can be a page, a phone number or an email address', () => {
    for (const href of ['/book/', 'tel:+15550100', 'mailto:hello@example.com', 'https://booking.example.com/us']) {
      expect(siteDetails({ action: { label: 'Book', href } }).action).toEqual({ label: 'Book', href });
    }
    expect(siteDetails({ name: 'x' })).not.toHaveProperty('action');
  });

  test.each([
    ['Book', '"action" needs a "label" and an "href"'],
    [{ label: 'Book' }, '"action" needs a "label" and an "href"'],
    [{ label: '', href: '/book/' }, '"action" needs a "label" and an "href"'],
    [{ label: 'Book', href: 'javascript:alert(1)' }, 'the "href" of "action" must be a site path (/about/), an http(s) address, a phone number (tel:+15550100) or an email address (mailto:hello@example.com). Got "javascript:alert(1)" instead.'],
  ])('%j is refused', (action, message) => {
    expect(() => siteDetails({ action })).toThrow(`content/site.json: ${message}`);
  });
});

describe('the business’s details', () => {
  const whole = {
    type: 'Restaurant',
    phone: '+1 (555) 010-0100',
    email: 'hello@example.com',
    address: { street: '12 Harbour Road', city: 'Halifax', region: 'NS', postcode: 'B3H 1A1', country: 'CA' },
    hours: [{ days: ['Mon', 'Tue'], opens: '09:00', closes: '17:30' }],
    profiles: ['https://www.instagram.com/example'],
  };

  test('every one is optional, and what is given is read as it is', () => {
    expect(siteDetails({ business: whole }).business).toEqual(whole);
    expect(siteDetails({ business: {} }).business).toEqual({});
    expect(siteDetails({ business: { phone: '555 0100' } }).business).toEqual({ phone: '555 0100' });
  });

  test.each([
    ['Riverside Bikes', '"business" must hold the business\'s details'],
    [{ fax: '1' }, '"business" has "fax", which isn\'t one of its details. They are: type, phone, email, address, hours, profiles, map.'],
    [{ type: 'bike shop' }, '"type" in "business" is the kind of business as schema.org names it'],
    [{ phone: 'call us' }, '"phone" in "business" must be a phone number, such as "+1 555 0100".'],
    [{ phone: 5550100 }, '"phone" in "business" must be a phone number'],
    [{ email: 'hello at example.com' }, '"email" in "business" must be an email address'],
    [{ address: '12 Harbour Road' }, '"address" in "business" must hold its parts'],
    [{ address: { zip: '90210' } }, '"address" in "business" has "zip". Its parts are: street, city, region, postcode, country.'],
    [{ address: { city: 3 } }, '"city" in the address must be text.'],
    [{ hours: 'Mon to Fri 9 to 5' }, '"hours" in "business" must be a list'],
    [{ hours: [{ days: ['Monday'], opens: '09:00', closes: '17:00' }] }, 'item 1 of "hours" needs "days" as a list of Mon, Tue, Wed, Thu, Fri, Sat, Sun'],
    [{ hours: [{ days: ['Mon'], opens: '9am', closes: '5pm' }] }, 'item 1 of "hours" needs "opens" and "closes" as 24-hour times'],
    [{ hours: [{ days: ['Mon'], opens: '09:00', closes: '24:00' }] }, 'item 1 of "hours" needs "opens" and "closes" as 24-hour times'],
    [{ profiles: ['instagram.com/example'] }, '"profiles" in "business" must be a list of https addresses'],
    [{ profiles: ['javascript:alert(1)'] }, '"profiles" in "business" must be a list of https addresses'],
  ])('%j is refused, in plain words', (business, message) => {
    expect(() => siteDetails({ business })).toThrow(`content/site.json: ${message}`);
  });

  test('the example the build-site guide shows is one the layout reads', () => {
    const guide = readFileSync(path.join(import.meta.dirname, '../agents/build-site.md'), 'utf8');
    const shown = /```json\n([\s\S]*?"business"[\s\S]*?)```/.exec(guide)?.[1] ?? '';
    const read = siteDetails(JSON.parse(shown));
    expect(read.action).toEqual({ label: 'Call us', href: 'tel:+15550100' });
    expect(read.business?.hours?.[0]?.days).toHaveLength(5);
  });

  test('a phone number is dialled by its plus and digits', () => {
    expect(dial('+1 (555) 010-0100')).toBe('tel:+15550100100');
    expect(dial('555.0100')).toBe('tel:5550100');
  });

  test('days are said the way a person says them', () => {
    expect(daysSaid(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])).toBe('Mon to Fri');
    expect(daysSaid(['Sat'])).toBe('Sat');
    expect(daysSaid(['Sat', 'Sun'])).toBe('Sat, Sun');
    expect(daysSaid(['Fri', 'Mon', 'Wed'])).toBe('Mon, Wed, Fri');
    expect(daysSaid(['Sun', 'Mon', 'Tue', 'Wed', 'Fri'])).toBe('Mon to Wed, Fri, Sun');
  });

  test('a time is written as the site’s language writes it: twelve hours where people use them, as the file has it elsewhere', () => {
    expect(timeSaid('09:00', 'en')).toBe('9:00 AM');
    expect(timeSaid('17:30', 'en')).toBe('5:30 PM');
    expect(timeSaid('00:00', 'en')).toBe('12:00 AM');
    expect(timeSaid('12:00', 'en-US')).toBe('12:00 PM');
    for (const lang of ['en-GB', 'de', 'fr', 'es', 'pt-BR', 'ja']) expect(timeSaid('09:00', lang)).toBe('09:00');
    // The space before AM is a plain one, so the line reads the same in a page and in its Markdown copy.
    expect(timeSaid('09:00', 'en')).not.toMatch(/[\u00a0\u202f]/);
    // With no language, and with one the build doesn't know, as written.
    expect(timeSaid('09:00')).toBe('09:00');
    expect(timeSaid('09:00', 'not a language')).toBe('09:00');
    const business = siteDetails({ business: { hours: [{ days: ['Mon', 'Tue'], opens: '09:00', closes: '17:00' }] } }).business;
    expect(drawnBusiness(business, undefined, 'en')?.hours).toEqual(['Mon, Tue, 9:00 AM to 5:00 PM']);
    expect(drawnBusiness(business, undefined, 'en-GB')?.hours).toEqual(['Mon, Tue, 09:00 to 17:00']);
    expect(drawnBusiness(business)?.hours).toEqual(['Mon, Tue, 09:00 to 17:00']);
    // "clock" settles it where people write times another way than the language does.
    expect(timeSaid('17:30', 'en', 24)).toBe('17:30');
    expect(timeSaid('17:30', 'en-GB', 12)).toBe('5:30 pm');
    expect(timeSaid('17:30', 'de', 12)).toMatch(/^5:30 /);
    expect(timeSaid('17:30', 'de', 24)).toBe('17:30');
    expect(drawnBusiness(business, undefined, 'en', 24)?.hours).toEqual(['Mon, Tue, 09:00 to 17:00']);
    expect(siteWords({ clock: 24 }).clock).toBe(24);
    expect(siteWords({}).clock).toBeUndefined();
    expect(() => siteWords({ clock: '24' })).toThrow('"clock" must be 12 or 24');
    expect(() => siteWords({ clock: 18 })).toThrow('"clock" must be 12 or 24');
  });

  test('a profile link is named by the site it is on', () => {
    expect(profileName('https://www.instagram.com/example')).toBe('Instagram');
    expect(profileName('https://x.com/example')).toBe('X');
    expect(profileName('https://example.social/@us')).toBe('example.social');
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

  test('the money the prices are in is a three-letter code', () => {
    expect(siteDetails({ currency: 'CAD' }).currency).toBe('CAD');
    expect(siteDetails({})).not.toHaveProperty('currency');
    expect(() => siteDetails({ currency: '$' })).toThrow('"currency" must be a three-letter code in capitals, such as "currency": "CAD".');
  });
});
