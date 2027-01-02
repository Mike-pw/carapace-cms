import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { siteEndedProblems } from '../src/check/site-file.js';
import { dayHere, endNotices } from '../src/notice-until.js';
import { dayEverywhere, drawnBusiness, endedIn, isDay, isOver, seasonSaid, siteDetails } from '../src/site.js';
import { structuredData } from '../src/structured.js';

const summer = { days: ['Sat', 'Sun'], opens: '10:00', closes: '16:00', from: '2027-06-01', until: '2027-08-31' };
const always = { days: ['Mon'], opens: '09:00', closes: '17:00' };

describe('a day', () => {
  test('is one the calendar has', () => {
    expect(isDay('2027-06-01')).toBe(true);
    expect(isDay('2028-02-29')).toBe(true);
    for (const wrong of ['2027-02-30', '2027-13-01', '2027-6-1', '01/06/2027', 'June 1', 20270601, undefined]) expect(isDay(wrong)).toBe(false);
  });

  test('is over once the next one has begun in the last place to reach it', () => {
    // Noon UTC on 3 January is midnight on 3 January twelve hours behind: 2 January is over everywhere.
    expect(dayEverywhere(new Date('2027-01-03T11:59:00Z'))).toBe('2027-01-02');
    expect(dayEverywhere(new Date('2027-01-03T12:00:00Z'))).toBe('2027-01-03');
    expect(isOver('2027-01-02', '2027-01-02')).toBe(false);
    expect(isOver('2027-01-02', '2027-01-03')).toBe(true);
    expect(isOver(undefined, '2027-01-03')).toBe(false);
  });
});

describe('a notice with a last day', () => {
  test('is drawn through that day and left out after it', () => {
    const notice = { text: 'Closed until 2 January.', until: '2027-01-02' };
    expect(siteDetails({ notice }, '2027-01-02').notice).toEqual(notice);
    expect(siteDetails({ notice }, '2027-01-03').notice).toBeUndefined();
    expect(siteDetails({ notice: { ...notice, href: '/contact/', label: 'Our hours' } }, '2027-01-01').notice?.until).toBe('2027-01-02');
  });

  test.each(['2 January', '2027-02-30', 20270102])('needs a day the calendar has: %s', (until) => {
    expect(() => siteDetails({ notice: { text: 'Closed.', until } })).toThrow('the "until" of "notice" is the last day it shows, written as "2027-01-02".');
  });

  test('is taken out of a page built before, by the visitor’s own calendar', () => {
    const page = (until: string): Document => new JSDOM(`<div class="site-notice" data-until="${until}"><p>Closed.</p></div><main>Hello</main>`).window.document;
    const shown = (until: string, now: Date): boolean => {
      const root = page(until);
      endNotices(root, now);
      return root.querySelector('.site-notice') !== null;
    };
    expect(dayHere(new Date(2027, 0, 2, 23, 59))).toBe('2027-01-02');
    expect(shown('2027-01-02', new Date(2027, 0, 2, 23, 59))).toBe(true);
    expect(shown('2027-01-02', new Date(2027, 0, 3, 0, 1))).toBe(false);
    // A value that isn't a day takes nothing out.
    expect(shown('soon', new Date(2027, 0, 3))).toBe(true);
    // A notice with no last day is never touched.
    const plain = new JSDOM('<div class="site-notice"><p>Closed.</p></div>').window.document;
    endNotices(plain, new Date(2099, 0, 1));
    expect(plain.querySelector('.site-notice')).not.toBeNull();
  });
});

describe('hours for a season', () => {
  test('say their days before the line, and go once the season is over', () => {
    const read = siteDetails({ business: { hours: [always, summer] } }, '2027-07-01').business;
    expect(drawnBusiness(read, undefined, 'en')?.hours).toEqual(['Mon, 9:00 AM to 5:00 PM', 'Jun 1 – Aug 31, 2027: Sat, Sun, 10:00 AM to 4:00 PM']);
    expect(drawnBusiness(read, undefined, 'en-GB')?.hours[1]).toBe('1 Jun – 31 Aug 2027: Sat, Sun, 10:00 to 16:00');
    expect(drawnBusiness(read)?.hours[1]).toBe('2027-06-01 – 2027-08-31: Sat, Sun, 10:00 to 16:00');
    expect(siteDetails({ business: { hours: [always, summer] } }, '2027-08-31').business?.hours).toHaveLength(2);
    expect(siteDetails({ business: { hours: [always, summer] } }, '2027-09-01').business?.hours).toEqual([always]);
  });

  test('a season in one month and one across two years read as a person writes them', () => {
    expect(seasonSaid('2027-12-24', '2028-01-02', 'en')).toBe('Dec 24, 2027 – Jan 2, 2028');
    expect(seasonSaid('2027-07-01', '2027-07-15', 'en')).toBe('Jul 1 – 15, 2027');
  });

  test.each([
    [{ ...summer, until: undefined }],
    [{ ...summer, from: undefined }],
    [{ ...summer, from: '2027-09-01' }],
    [{ ...summer, from: 'June' }],
  ])('need a first and a last day, in that order', (entry) => {
    expect(() => siteDetails({ business: { hours: [entry] } })).toThrow('item 1 of "hours" holds for a season when it has both a "from" and an "until"');
  });

  test('search engines are told the days', () => {
    const business = siteDetails({ business: { type: 'Restaurant', hours: [always, summer] } }, '2027-07-01').business;
    const data = JSON.stringify(structuredData({ site: 'https://example.com', name: 'Harbour Kitchen', title: 'Home', description: 'A place.', url: 'https://example.com', crumbs: [], business }));
    expect(data).toContain('"opens":"10:00","closes":"16:00","validFrom":"2027-06-01","validThrough":"2027-08-31"');
    expect(data).toContain('"opens":"09:00","closes":"17:00"}');
  });
});

describe('what is over is said by the check', () => {
  test('a notice and a season, each on its line, as warnings', () => {
    const raw = { name: 'Shop', notice: { text: 'Closed.', until: '2027-01-02' }, business: { hours: [always, summer] } };
    expect(endedIn(raw, '2027-01-02')).toEqual([]);
    expect(endedIn(raw, '2027-09-01')).toEqual(['The notice ended on 2027-01-02, so it is no longer shown.', 'The hours from 2027-06-01 ended on 2027-08-31, so they are no longer shown.']);
    expect(endedIn({ notice: 5 }, '2027-09-01')).toEqual([]);
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-dates-'));
    mkdirSync(path.join(root, 'content'));
    writeFileSync(path.join(root, 'content/site.json'), JSON.stringify(raw, null, 2));
    expect(siteEndedProblems(root, '2027-01-03')).toEqual([
      { level: 'warn', file: 'content/site.json', line: 3, message: 'The notice ended on 2027-01-02, so it is no longer shown.', fix: 'Take it out of content/site.json, or give it a later "until".' },
    ]);
    expect(siteEndedProblems(root, '2027-01-02')).toEqual([]);
    rmSync(root, { recursive: true, force: true });
  });
});
