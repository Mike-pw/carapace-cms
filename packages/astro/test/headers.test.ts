import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { headers, writeHeaders } from '../src/headers.js';

/** `starter/public/_headers` as it was in 0.1.8, the last release in which the site held the file. */
const before = `# Headers Cloudflare sends with every file. The rest of the Content Security
# Policy is a meta tag in each page, written by the build.
/*
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: frame-ancestors 'none'

# Astro puts a hash in the name of every file here, so a browser can keep it.
/_astro/*
  Cache-Control: public, max-age=31536000, immutable

# A stylesheet says it is UTF-8, so an arrow or a quote mark in it is never read as three wrong letters.
/_astro/*.css
  Content-Type: text/css; charset=utf-8
`;

/** The rules of a `_headers` file, without its comments and blank lines. */
const rules = (text: string): string[] => text.split('\n').filter((line) => line.trim() !== '' && !line.startsWith('#'));

describe('the headers the build writes', () => {
  const made: string[] = [];
  const folder = (): string => {
    const dir = mkdtempSync(path.join(tmpdir(), 'carapace-headers-'));
    made.push(dir);
    return dir;
  };
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  test('are the same rules, in the same order, as the file the starter used to hold', () => {
    expect(rules(headers())).toEqual(rules(before));
  });

  test('a site under a base path gets its own address for the hashed files', () => {
    expect(headers('/shop/')).toContain('\n/shop/_astro/*\n');
    expect(headers('/shop')).toContain('\n/shop/_astro/*.css\n');
    expect(headers('/shop/')).toContain('\n/*\n');
  });

  test('are written into the built site', () => {
    const dir = folder();
    expect(writeHeaders(dir)).toBe(true);
    expect(readFileSync(path.join(dir, '_headers'), 'utf8')).toBe(headers());
  });

  test('a site that has the file already keeps it', () => {
    const dir = folder();
    writeFileSync(path.join(dir, '_headers'), '/*\n  X-Mine: yes\n');
    expect(writeHeaders(dir)).toBe(false);
    expect(readFileSync(path.join(dir, '_headers'), 'utf8')).toBe('/*\n  X-Mine: yes\n');
  });
});
