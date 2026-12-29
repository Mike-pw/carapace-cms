import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { removeUnlinkedOriginals } from '../src/originals.js';

/** A picture's original that no built file names is taken out of the built site (step L5, point 9). */

const built = (files: Record<string, string>): string => {
  const out = mkdtempSync(path.join(tmpdir(), 'carapace-originals-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    writeFileSync(path.join(out, file), text);
  }
  return out;
};

describe('after the build', () => {
  test('an original no page links to goes, and the copies the page uses stay', () => {
    const out = built({
      'index.html': '<picture><source srcset="/_astro/hill.Ab12_x.avif 800w"><img src="/_astro/hill.Ab12_y.webp"></picture>',
      '_astro/hill.Ab12.jpg': 'original',
      '_astro/hill.Ab12_x.avif': 'small',
      '_astro/hill.Ab12_y.webp': 'small',
      '_astro/Page.css': 'a{}',
    });
    expect(removeUnlinkedOriginals(out)).toEqual(['_astro/hill.Ab12.jpg']);
    expect(existsSync(path.join(out, '_astro/hill.Ab12.jpg'))).toBe(false);
    for (const kept of ['hill.Ab12_x.avif', 'hill.Ab12_y.webp', 'Page.css']) expect(existsSync(path.join(out, '_astro', kept))).toBe(true);
  });

  test('an original a page, a stylesheet or a feed does name stays', () => {
    const out = built({
      'index.html': '<a href="/_astro/map.Zz99.png">The full map</a>',
      '_astro/Page.css': '.hero{background:url(/_astro/sky.Qq11.jpg)}',
      'rss.xml': '<enclosure url="https://example.com/_astro/cover.Ww22.jpeg"/>',
      'about/index.html': '<img src="/_astro/my%20dog.Rr33.png">',
      '_astro/map.Zz99.png': 'x',
      '_astro/sky.Qq11.jpg': 'x',
      '_astro/cover.Ww22.jpeg': 'x',
      '_astro/my dog.Rr33.png': 'x',
    });
    expect(removeUnlinkedOriginals(out)).toEqual([]);
  });

  test('only pictures in the assets folder are its to remove', () => {
    const out = built({ 'index.html': '<p>Hello</p>', 'photos/hill.jpg': 'x', '_astro/chunk.Xx.js': 'x', '_astro/font.Yy.woff2': 'x', 'static/hill.Ab12.jpg': 'x' });
    expect(removeUnlinkedOriginals(out)).toEqual([]);
    expect(removeUnlinkedOriginals(out, 'static')).toEqual(['static/hill.Ab12.jpg']);
    expect(removeUnlinkedOriginals(built({ 'index.html': 'x' }))).toEqual([]);
  });
});
