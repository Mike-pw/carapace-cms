import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { listingChanges } from '../src/check/listing.js';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'carapace-listing-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const page = (more = ''): string => `---\ntitle: A page\ndescription: A page.\n${more}---\n\n# A page\n`;
const hidden = page('noindex: true\n');

/** A site's folder with these files in it. */
function site(name: string, files: Record<string, string>): string {
  const root = path.join(folder, name);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
}

describe('a change against main, for search engines', () => {
  test('a page that was listed and now says noindex is a warning that names it', () => {
    const main = site('main', { 'content/index.mdoc': page(), 'content/about.mdoc': page() });
    const root = site('change', { 'content/index.mdoc': page(), 'content/about.mdoc': hidden });
    expect(listingChanges(root, main)).toEqual({
      problems: [
        {
          level: 'warn',
          file: 'content/about.mdoc',
          line: 1,
          message: 'This page will no longer be listed by search engines: /about/. It was listed on main, and this change adds noindex: true.',
          fix: 'If that is meant, there is nothing to do. If it isn’t, take noindex: true out of the page’s metadata.',
        },
      ],
    });
  });

  test('several are one warning, the home page among them', () => {
    const main = site('main', { 'content/index.mdoc': page(), 'content/about.mdoc': page(), 'content/guides/index.mdoc': page() });
    const root = site('change', { 'content/index.mdoc': hidden, 'content/about.mdoc': hidden, 'content/guides/index.mdoc': hidden });
    const { problems } = listingChanges(root, main);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toBe('These 3 pages will no longer be listed by search engines: /about/, /guides/, /. They were listed on main, and this change adds noindex: true.');
  });

  test('a new page that starts unlisted says nothing', () => {
    const main = site('main', { 'content/index.mdoc': page() });
    const root = site('change', { 'content/index.mdoc': page(), 'content/thanks.mdoc': hidden });
    expect(listingChanges(root, main)).toEqual({ problems: [] });
  });

  test('a page that was unlisted and now is listed is one plain line, and no warning', () => {
    const main = site('main', { 'content/index.mdoc': page(), 'content/draft-offer.mdoc': hidden });
    const root = site('change', { 'content/index.mdoc': page(), 'content/draft-offer.mdoc': page() });
    expect(listingChanges(root, main)).toEqual({ problems: [], said: 'This page will now be listed by search engines: /draft-offer/. This change takes noindex: true out.' });
  });

  test('a change of the site’s address is a warning, and setting one for the first time is not', () => {
    const main = site('main', { 'content/index.mdoc': page(), 'content/site.json': '{ "url": "https://old.example" }' });
    const root = site('change', { 'content/index.mdoc': page(), 'content/site.json': '{ "url": "https://new.example" }' });
    const { problems } = listingChanges(root, main);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ level: 'warn', file: 'content/site.json', line: 1 });
    expect(problems[0]?.message).toContain('https://old.example');
    expect(problems[0]?.message).toContain('https://new.example');
    expect(listingChanges(root, site('first', { 'content/index.mdoc': page(), 'content/site.json': '{}' }))).toEqual({ problems: [] });
  });

  test('a main with no content yet has nothing to compare with', () => {
    expect(listingChanges(site('change', { 'content/index.mdoc': hidden }), site('main', { 'README.md': 'Hello' }))).toEqual({ problems: [] });
  });
});
