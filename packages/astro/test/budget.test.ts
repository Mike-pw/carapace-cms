import { describe, expect, test } from 'vitest';
import { budgetProblems, fontBudget, pageBudget, pictureBudget } from '../src/check/budget.js';

const bytes = (n: number): Uint8Array => new Uint8Array(n);
const css = (text: string): Uint8Array => new TextEncoder().encode(text);
const page = (head: string, body: string, file = 'index.html') => ({ file, html: `<html lang="en"><head>\n${head}</head><body>\n${body}</body></html>` });
const reader = (files: Record<string, Uint8Array>) => (src: string) => files[src];

describe('a page inside every budget', () => {
  test('says nothing', () => {
    const files = { '/_astro/a.css': css('@font-face{src:url(/_astro/m.woff2)}'), '/_astro/a.js': bytes(20_000), '/_astro/p.webp': bytes(200_000) };
    expect(budgetProblems([page('<link rel="stylesheet" href="/_astro/a.css"><script type="module" src="/_astro/a.js"></script>', '<img src="/_astro/p.webp" alt="">')], reader(files))).toEqual([]);
  });
});

describe('each budget is a warning with its file, line and fix', () => {
  test('a page’s weight: its HTML, stylesheets and scripts, and not its pictures', () => {
    const files = { '/_astro/a.css': bytes(100_000), '/_astro/a.js': bytes(pageBudget), '/_astro/p.webp': bytes(400_000) };
    const found = budgetProblems([page('<link rel="stylesheet" href="/_astro/a.css"><script type="module" src="/_astro/a.js"></script>', '<img src="/_astro/p.webp" alt="">')], reader(files));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ level: 'warn', file: 'index.html', line: 1 });
    expect(found[0]?.message).toMatch(/^This page with its stylesheets and scripts is 60\d KB\. Past 500 KB a page is slow to open on a phone\.$/);
    expect(found[0]?.fix).toContain('Pictures are not in this number.');
  });

  test('a script from another site is not weighed, since its size isn’t known', () => {
    expect(budgetProblems([page('<script type="module" src="https://cdn.example/big.js"></script>', '')], reader({}))).toEqual([]);
  });

  test('a picture over the budget, said once however many pages show it, and a srcset is read too', () => {
    const files = { '/big.jpg': bytes(pictureBudget + 1), '/_astro/wide.webp': bytes(900_000), '/_astro/small.webp': bytes(9_000) };
    const body = '<img src="/big.jpg" alt="A">\n<picture><source srcset="/_astro/small.webp 640w, /_astro/wide.webp 1280w"><img src="/_astro/small.webp" alt="B"></picture>';
    const found = budgetProblems([page('', body), page('', body, 'about/index.html')], reader(files));
    expect(found.map(({ file, line, message }) => `${file}:${line} ${message}`)).toEqual([
      'index.html:3 The picture /big.jpg is 500 KB. Past 500 KB a picture is slow to load on a phone.',
      'index.html:4 The picture /_astro/wide.webp is 900 KB. Past 500 KB a picture is slow to load on a phone.',
    ]);
    expect(found[0]?.fix).toContain('![What it shows](./photo.jpg)');
  });

  test('more font files than the budget, counted once each across a page’s stylesheets', () => {
    const faces = (names: string[]): Uint8Array => css(names.map((name) => `@font-face{src:url("/_astro/${name}.woff2") format("woff2")}`).join(''));
    const files = { '/_astro/a.css': faces(['a', 'b', 'c']), '/_astro/b.css': faces(['c', 'd', 'e']) };
    const head = '<link rel="stylesheet" href="/_astro/a.css"><link rel="stylesheet" href="/_astro/b.css">';
    const found = budgetProblems([page(head, '')], reader(files));
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toBe(`This page’s stylesheets name 5 font files. Past ${fontBudget}, each one a visitor’s browser fetches holds the words back.`);
    expect(budgetProblems([page('<link rel="stylesheet" href="/_astro/a.css">', '')], reader(files))).toEqual([]);
  });

  test('a script in the head that holds the page', () => {
    const found = budgetProblems([page('<script src="/widget.js"></script>', '')], reader({ '/widget.js': bytes(10) }));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ level: 'warn', line: 2 });
    expect(found[0]?.message).toContain('<script src="/widget.js"> is in the page’s head with no defer');
    expect(found[0]?.fix).toContain('Or add defer.');
  });

  test.each([
    ['a module', '<script type="module" src="/a.js"></script>', ''],
    ['defer', '<script defer src="/a.js"></script>', ''],
    ['async', '<script async src="/a.js"></script>', ''],
    ['in the body', '', '<script src="/a.js"></script>'],
  ])('a script that doesn’t hold the page is fine: %s', (_, head, body) => {
    expect(budgetProblems([page(head, body)], reader({ '/a.js': bytes(10) }))).toEqual([]);
  });
});
