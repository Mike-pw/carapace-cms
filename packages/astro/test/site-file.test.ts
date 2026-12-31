import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { noAddressProblems, siteAddressProblems, siteKeyProblems } from '../src/check/site-file.js';

/** A site folder that holds only `content/site.json`. */
function site(json: unknown): string {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-site-file-'));
  mkdirSync(path.join(root, 'content'));
  writeFileSync(path.join(root, 'content/site.json'), typeof json === 'string' ? json : JSON.stringify(json, null, 2));
  return root;
}

const told = (problems: readonly { level: string; file: string; line: number; message: string }[]): string[] => problems.map(({ level, file, line, message }) => `${level} ${file}:${line} ${message}`);

describe('a key of content/site.json that is a slip of a setting', () => {
  test('is a warning with the setting it looks like, on its own line', () => {
    expect(told(siteKeyProblems(site({ name: 'Shop', nva: [], fotter: 'Open daily' })))).toEqual([
      'warn content/site.json:3 "nva" is not a setting Carapace reads, so it does nothing. It looks like "nav", which this file doesn’t set.',
      'warn content/site.json:4 "fotter" is not a setting Carapace reads, so it does nothing. It looks like "footer", which this file doesn’t set.',
    ]);
  });

  test('a key of the site’s own says nothing, and neither does one near a setting the file already has', () => {
    expect(siteKeyProblems(site({ name: 'Shop', nav: [], navy: true, social: { mastodon: 'x' }, tagline: 'Bikes' }))).toEqual([]);
  });

  test('a file that isn’t there or can’t be read says nothing here', () => {
    expect(siteKeyProblems(mkdtempSync(path.join(tmpdir(), 'carapace-site-file-')))).toEqual([]);
    expect(siteKeyProblems(site('{ not json'))).toEqual([]);
  });
});

describe('a built site that doesn’t say its address', () => {
  const page = { html: '<!doctype html><html><head><title>Home</title></head><body></body></html>' };
  const withAddress = { html: '<!doctype html><html><head><link rel="canonical" href="https://shop.example/"></head><body></body></html>' };

  test('is one warning, once the first build is done', () => {
    expect(told(noAddressProblems(site({ name: 'Shop', setup: false }), [page]))).toEqual([
      'warn content/site.json:1 The site doesn’t say its address, so it has no sitemap and no page names the one address search engines should list.',
    ]);
    expect(noAddressProblems(site({ name: 'Shop' }), [page])).toHaveLength(1);
  });

  test('a site still waiting for its first build, one with "url", and one whose pages name their address say nothing', () => {
    expect(noAddressProblems(site({ name: 'Shop', setup: true }), [page])).toEqual([]);
    expect(noAddressProblems(site({ name: 'Shop', url: 'https://shop.example' }), [page])).toEqual([]);
    // The address is in the Astro config.
    expect(noAddressProblems(site({ name: 'Shop' }), [page, withAddress])).toEqual([]);
  });
});

describe('an address no live site has', () => {
  test('plain http and the machine the site was written on are errors, on the line that says them', () => {
    expect(told(siteAddressProblems(site({ name: 'Shop', url: 'http://shop.example' })))).toEqual([
      'error content/site.json:3 "url" is "http://shop.example", which isn’t https. Every page would tell search engines the site lives at an address browsers warn about.',
    ]);
    expect(told(siteAddressProblems(site({ url: 'http://localhost:4321' })))[0]).toContain('an address on the machine the site was written on');
    expect(siteAddressProblems(site({ url: 'https://127.0.0.1' }))).toHaveLength(1);
  });

  test('an https address, a missing one and one the build can’t read say nothing here', () => {
    expect(siteAddressProblems(site({ url: 'https://shop.example' }))).toEqual([]);
    expect(siteAddressProblems(site({ url: 'https://my-site.someone.workers.dev' }))).toEqual([]);
    expect(siteAddressProblems(site({ name: 'Shop' }))).toEqual([]);
    expect(siteAddressProblems(site({ url: 'not an address' }))).toEqual([]);
  });
});
