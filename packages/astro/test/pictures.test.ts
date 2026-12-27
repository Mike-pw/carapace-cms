import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { columnWidth, sizesFor, takesFormats, wideSizes } from '../src/pictures.js';

describe('the sizes a picture is written in', () => {
  test('a wide file in a column of text: for a phone, the column, and one and a half and twice the dots', () => {
    expect(sizesFor(3000)).toEqual({ width: 704, widths: [480, 704, 1056, 1408], sizes: '(min-width: 704px) 704px, 100vw' });
    expect(columnWidth).toBe(704);
  });

  test('a file is never made bigger than it is, and its own width is the largest size', () => {
    expect(sizesFor(1000)).toEqual({ width: 704, widths: [480, 704, 1000], sizes: '(min-width: 704px) 704px, 100vw' });
    expect(sizesFor(600)).toEqual({ width: 600, widths: [480, 600], sizes: '(min-width: 600px) 600px, 100vw' });
    expect(sizesFor(300)).toEqual({ width: 300, widths: [300], sizes: '(min-width: 300px) 300px, 100vw' });
  });

  test('a block that draws a picture narrower says how wide', () => {
    expect(sizesFor(3000, 320)).toEqual({ width: 320, widths: [320, 480, 640], sizes: '(min-width: 320px) 320px, 100vw' });
  });

  test('a picture as wide as the screen', () => {
    expect(wideSizes(4000)).toEqual({ width: 4000, widths: [640, 960, 1280, 1920, 2560], sizes: '100vw' });
    expect(wideSizes(1800)).toEqual({ width: 1800, widths: [640, 960, 1280, 1800], sizes: '100vw' });
  });

  test('a drawing and an animation are one file each', () => {
    expect(['jpg', 'jpeg', 'png', 'webp', 'avif'].every(takesFormats)).toBe(true);
    expect(['svg', 'gif'].some(takesFormats)).toBe(false);
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('pictures in a built page', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-pictures/site');
  const built = (page: string): string => readFileSync(path.join(root, 'dist', page, 'index.html'), 'utf8');
  /** Each picture of a page: its whole `<picture>`, or its `<img>` when it has none. */
  const pictures = (page: string): string[] => built(page).match(/<picture>.*?<\/picture>|<img[^>]*>/g) ?? [];
  const page = (name: string, body: string): void =>
    writeFileSync(path.join(root, 'content', `${name}.mdoc`), `---\ntitle: Pictures, ${name}\ndescription: A page that draws pictures, to read what the build writes for each of them.\n---\n\n# Pictures, ${name}\n\n${body}\n`);

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    cpSync(path.join(import.meta.dirname, 'fixtures/pictures'), path.join(root, 'content'), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/unsafe-image/content/shapes.svg'), path.join(root, 'content/shapes.svg'));
    page('photos', '{% media src="./hills.jpg" alt="Hills, by the media block" /%}\n\nWords between.\n\n![Hills, as a Markdown image](./hills.jpg)\n\n{% figure caption="Hills again." %}\n{% media src="./hills.jpg" alt="Hills, in a figure" /%}\n{% /figure %}');
    page('small', '![A small picture](./small.jpg)');
    page('png', '{% media src="./photo.png" alt="A photo saved as a PNG" /%}');
    page('others', '{% media src="./dot.gif" alt="An animation" /%}\n\n{% media src="./shapes.svg" alt="A drawing" /%}\n\n{% media src="https://images.example/far.jpg" alt="From another site" /%}');
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The site with pictures didn't build.\n${stdout}${stderr}`);
    }
  }, 240_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('a photo comes in four sizes, in AVIF first and WebP for a browser without it', () => {
    const [first = ''] = pictures('photos');
    expect(first).toMatch(/^<picture><source srcset="[^"]+\.avif 480w, [^"]+\.avif 704w, [^"]+\.avif 1056w, [^"]+\.avif 1408w" type="image\/avif" sizes="\(min-width: 704px\) 704px, 100vw"><img src="[^"]+\.webp" srcset="[^"]+\.webp 480w, [^"]+\.webp 704w, [^"]+\.webp 1056w, [^"]+\.webp 1408w"/);
    expect(first).toContain('alt="Hills, by the media block"');
  });

  test('a picture says its width and height, so nothing jumps as it loads', () => {
    for (const each of pictures('photos')) expect(each).toMatch(/ width="704" height="469"/);
  });

  test('the first picture on a page loads first, and every other one waits', () => {
    const [first = '', ...rest] = pictures('photos');
    expect(first).toContain('loading="eager"');
    expect(first).toContain('fetchpriority="high"');
    expect(rest).toHaveLength(2);
    for (const each of rest) {
      expect(each).toContain('loading="lazy"');
      expect(each).not.toContain('fetchpriority="high"');
    }
  });

  test('a Markdown image is drawn the way the media block draws one', () => {
    const [block = '', markdown = ''] = pictures('photos');
    const shape = (picture: string): string => picture.replace(/\/_astro\/[^" ]+\.(avif|webp)/g, '$1').replace(/ alt="[^"]*"/, '').replace(/ (loading|decoding|fetchpriority)="[^"]*"/g, '');
    expect(shape(markdown)).toBe(shape(block));
    expect(markdown).toContain('alt="Hills, as a Markdown image"');
  });

  test('a small file is never made bigger', () => {
    const [small = ''] = pictures('small');
    expect(small).toMatch(/\.avif 480w, [^"]+\.avif 600w" type="image\/avif" sizes="\(min-width: 600px\) 600px, 100vw"/);
    expect(small).toContain(' width="600" height="400"');
  });

  test('a PNG photo is sent as AVIF or WebP too', () => {
    const [png = ''] = pictures('png');
    expect(png).toMatch(/\.avif 480w, [^"]+\.avif 704w, [^"]+\.avif 900w" type="image\/avif"/);
    expect(png).toMatch(/<img src="[^"]+\.webp"/);
  });

  test('an animation and a drawing are one file each, with their width and height', () => {
    const [gif = '', svg = '', far = ''] = pictures('others');
    // An animation is one WebP, as Astro writes it. It gets no sizes: each would be the whole film again.
    expect(gif).toMatch(/^<img src="\/_astro\/dot\.[^"]+\.webp"/);
    expect(gif).not.toContain('srcset');
    expect(gif).toContain(' width="1" height="1"');
    expect(svg).toMatch(/^<img src="\/_astro\/shapes\.[^"]+\.svg"/);
    expect(far).toBe('<img class="media media-image" src="https://images.example/far.jpg" alt="From another site" loading="lazy" decoding="async">');
  });

  test('what a visitor downloads for a photo is a fraction of the file', () => {
    const assets = path.join(root, 'dist/_astro');
    const sizes = readdirSync(assets).filter((name) => /^hills\..*\.avif$/.test(name)).map((name) => statSync(path.join(assets, name)).size);
    expect(sizes.length).toBeGreaterThanOrEqual(4);
    // The file is 144 KB. The largest size a sharp screen gets is well under half of it.
    expect(Math.max(...sizes)).toBeLessThan(70_000);
  });
});
