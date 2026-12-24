import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { readsOnWhite, shareSvg, siteAccent } from '../src/share.js';

const shapes = (svg: string, colour: string): number => svg.split(`<path fill="${colour}"`).length - 1;
const ink = '#0d1b2a';
const quiet = '#445566';

describe('the share image', () => {
  const words = { name: 'Riverside Bikes', title: 'Repairs', description: 'What we fix, and how long it takes.' };

  test('is 1200 by 630, with a bar in the site’s colour, the name, the title and the description', () => {
    const svg = shareSvg({ ...words, accent: '#b00020' }) ?? '';
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1200" height="630">/);
    expect(svg).toContain('<rect width="1200" height="14" fill="#b00020"/>');
    expect(shapes(svg, '#b00020')).toBe(1);
    expect(shapes(svg, ink)).toBe(1);
    expect(shapes(svg, quiet)).toBe(1);
  });

  test('holds shapes and no text, so it looks the same on every machine', () => {
    const svg = shareSvg(words) ?? '';
    expect(svg).not.toContain('<text');
    expect(svg).not.toContain('font-family');
  });

  test('the same words give the same picture', () => {
    expect(shareSvg(words)).toBe(shareSvg(words));
  });

  test('a long title wraps, and stops at three lines', () => {
    const long = 'How to choose a bicycle for a long commute through a city with hills, rain, tram lines and very little room to park at either end of the day';
    expect(shapes(shareSvg({ ...words, title: 'A title of middling length that needs two lines' }) ?? '', ink)).toBe(2);
    expect(shapes(shareSvg({ ...words, title: long }) ?? '', ink)).toBe(3);
  });

  test('a long description stops at the room there is', () => {
    const svg = shareSvg({ ...words, description: 'Words and more words. '.repeat(40) }) ?? '';
    expect(shapes(svg, quiet)).toBe(3);
  });

  test('a page whose title is the site’s name doesn’t say it twice', () => {
    const svg = shareSvg({ name: 'Riverside Bikes', title: 'Riverside Bikes', description: '', accent: '#b00020' }) ?? '';
    expect(shapes(svg, '#b00020')).toBe(0);
    expect(shapes(svg, ink)).toBe(1);
  });

  test('a pale site colour stays on the bar, and the name is drawn in the heading’s colour', () => {
    expect(readsOnWhite('#b00020')).toBe(true);
    expect(readsOnWhite('#ffd54a')).toBe(false);
    const svg = shareSvg({ ...words, accent: '#ffd54a' }) ?? '';
    expect(svg).toContain('<rect width="1200" height="14" fill="#ffd54a"/>');
    expect(shapes(svg, '#ffd54a')).toBe(0);
    expect(shapes(svg, ink)).toBe(2);
  });

  test('words the font can’t draw give no picture, not a row of boxes', () => {
    expect(shareSvg({ ...words, title: '自転車の修理' })).toBeUndefined();
    expect(shareSvg({ ...words, title: 'Café Ångström, ça va' })).toBeDefined();
  });
});

describe('the site’s colour', () => {
  const site = (css?: string): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-share-'));
    if (css !== undefined) {
      mkdirSync(path.join(root, 'src/styles'), { recursive: true });
      writeFileSync(path.join(root, 'src/styles/custom.css'), css);
    }
    return root;
  };

  test('is the first --accent in src/styles/custom.css', () => {
    const root = site(':root {\n  --accent: #B00020;\n}\n@media (prefers-color-scheme: dark) {\n  :root { --accent: #ff8a9c; }\n}\n');
    expect(siteAccent(root)).toBe('#B00020');
    rmSync(root, { recursive: true, force: true });
  });

  test('is nothing when the file isn’t there, or the colour isn’t a plain hex one', () => {
    const none = site();
    const named = site(':root { --accent: rebeccapurple; }');
    expect(siteAccent(none)).toBeUndefined();
    expect(siteAccent(named)).toBeUndefined();
    rmSync(none, { recursive: true, force: true });
    rmSync(named, { recursive: true, force: true });
  });
});
