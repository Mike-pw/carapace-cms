import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { logoFile, readsOnWhite, shareSvg, siteAccent } from '../src/share.js';

const shapes = (svg: string, colour: string): number => svg.split(`<path fill="${colour}"`).length - 1;
const ink = '#0d1b2a';
const quiet = '#445566';

describe('the share image', () => {
  const words = { name: 'Riverside Bikes', title: 'Repairs', description: 'What we fix, and how long it takes.' };

  test('is 1200 by 630, with the name, the title and the description on the left and a panel in the site’s colour on the right', () => {
    const svg = shareSvg({ ...words, accent: '#b00020' }) ?? '';
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1200" height="630">/);
    expect(svg).toContain('<rect width="380" height="630" fill="#b00020"/>');
    expect(shapes(svg, '#b00020')).toBe(1);
    expect(shapes(svg, ink)).toBe(1);
    expect(shapes(svg, quiet)).toBe(1);
    // No button unless one is asked for.
    expect(svg).not.toContain('rx="32"');
  });

  test('the words stop before the panel', () => {
    const svg = shareSvg({ ...words, title: 'Wide words '.repeat(12), description: 'More wide words. '.repeat(20), action: 'Book a repair' }) ?? '';
    const furthest = Math.max(...[...svg.matchAll(/<path fill="[^"]+" d="([^"]+)"/g)].flatMap(([, d = '']) => [...d.matchAll(/[ML](-?[\d.]+) /g)].map(([, x]) => Number(x))));
    // A letter may hang a pixel or two past where its line ends.
    expect(furthest).toBeLessThan(820 - 40);
  });

  test('a button at the foot says what to do next, in the site’s colour', () => {
    const svg = shareSvg({ ...words, accent: '#b00020', action: 'Book a repair' }) ?? '';
    expect(svg).toMatch(/<rect x="80" y="486" width="\d+" height="64" rx="32" fill="#b00020"\/><path fill="#ffffff"/);
    // On a pale colour the button's words are dark.
    expect(shareSvg({ ...words, accent: '#ffd54a', action: 'Book a repair' })).toMatch(/rx="32" fill="#ffd54a"\/><path fill="#0d1b2a"/);
  });

  test('with a logo to lay over it, the name is left out and the title starts lower', () => {
    const [plain, withLogo] = [shareSvg({ ...words, accent: '#b00020' }) ?? '', shareSvg({ ...words, accent: '#b00020', logo: true }) ?? ''];
    expect(shapes(plain, '#b00020')).toBe(1);
    expect(shapes(withLogo, '#b00020')).toBe(0);
    expect(shapes(withLogo, ink)).toBe(1);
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
    expect(shapes(shareSvg({ ...words, title: 'A title of middling length, two lines' }) ?? '', ink)).toBe(2);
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

  test('a pale site colour stays on the panel, and the name is drawn in the heading’s colour', () => {
    expect(readsOnWhite('#b00020')).toBe(true);
    expect(readsOnWhite('#ffd54a')).toBe(false);
    const svg = shareSvg({ ...words, accent: '#ffd54a' }) ?? '';
    expect(svg).toContain('<rect width="380" height="630" fill="#ffd54a"/>');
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

describe('the site’s logo, for the share image', () => {
  test('is src/assets/logo.svg, or a picture of the same name, and nothing when there is none', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-logo-'));
    expect(logoFile(root)).toBeUndefined();
    mkdirSync(path.join(root, 'src/assets'), { recursive: true });
    writeFileSync(path.join(root, 'src/assets/logo.png'), '');
    expect(logoFile(root)).toBe(path.join(root, 'src/assets/logo.png'));
    writeFileSync(path.join(root, 'src/assets/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(logoFile(root)).toBe(path.join(root, 'src/assets/logo.svg'));
    rmSync(root, { recursive: true, force: true });
  });
});
