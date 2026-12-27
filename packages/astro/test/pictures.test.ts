import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkPage } from '../src/check/index.js';
import { pictureFile } from '../src/check/picture-file.js';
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
    expect(sizesFor(3000, 800)).toEqual({ width: 800, widths: [480, 800, 1200, 1600], sizes: '(min-width: 800px) 800px, 100vw' });
    // A small one is the same size on every screen.
    expect(sizesFor(3000, 320)).toEqual({ width: 320, widths: [320, 640, 960], sizes: '320px' });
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

describe('what the check says about a picture file', () => {
  const folder = path.join(import.meta.dirname, 'pictures');
  const made = path.join(import.meta.dirname, 'fixtures-tmp-picture-files');
  const find = (src: string) => {
    const file = [folder, made].map((each) => path.join(each, src)).find((each) => statSync(each, { throwIfNoEntry: false })) ?? path.join(folder, src);
    return { path: `content/${src.replace('./', '')}`, exists: statSync(file, { throwIfNoEntry: false }) !== undefined, file };
  };
  const warnings = (body: string) =>
    checkPage(`---\ntitle: Pictures\ndescription: A page that draws one picture, for the check to say what it thinks of the file.\n---\n\n# Pictures\n\n${body}\n`, 'content/pictures.mdoc', undefined, find);

  beforeAll(() => {
    mkdirSync(made, { recursive: true });
    // The start of a PNG that says it is 6000 px wide: the check reads a file's start and never the picture.
    const head = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(head);
    head.write('IHDR', 12, 'latin1');
    head.writeUInt32BE(6000, 16);
    head.writeUInt32BE(4000, 20);
    head[24] = 8;
    head[25] = 6;
    writeFileSync(path.join(made, 'huge.png'), head);
  });
  afterAll(() => rmSync(made, { recursive: true, force: true }));

  test('reads the format, the width and the height from the start of a file', () => {
    expect(pictureFile(path.join(folder, 'hills.jpg'))).toEqual({ format: 'jpg', width: 1800, height: 1200, bytes: 144025, opaque: false });
    expect(pictureFile(path.join(folder, 'photo.png'))).toMatchObject({ format: 'png', width: 900, height: 600, opaque: true });
    expect(pictureFile(path.join(folder, 'dot.gif'))).toMatchObject({ format: 'gif', width: 1, height: 1 });
    expect(pictureFile(path.join(import.meta.dirname, 'pictures.test.ts'))).toBeUndefined();
    expect(pictureFile(path.join(folder, 'no-such-file.jpg'))).toBeUndefined();
  });

  test('a photo wide enough for a sharp screen has nothing said about it', () => {
    expect(warnings('{% media src="./hills.jpg" alt="Hills" /%}\n\n![Hills](./hills.jpg)')).toEqual([]);
  });

  test('a photo too small to look sharp is a warning, from the media block and from a Markdown image', () => {
    const found = warnings('{% media src="./small.jpg" alt="Hills" /%}\n\n![Hills](./small.jpg)');
    expect(found).toEqual([
      {
        level: 'warn',
        file: 'content/pictures.mdoc',
        line: 8,
        message: "'./small.jpg' is 600 px wide. A picture in a column of text is drawn 704 px wide, and from 1408 px of file on a sharp screen, so this one is drawn smaller and looks soft there.",
        fix: 'Use a file at least 1408 px wide if there is one. A small logo is fine as it is.',
      },
      expect.objectContaining({ level: 'warn', line: 10 }),
    ]);
  });

  test('a photo saved as a PNG is a warning', () => {
    expect(warnings('{% media src="./photo.png" alt="Hills" /%}')).toEqual([
      expect.objectContaining({
        level: 'warn',
        line: 8,
        message: "'./photo.png' is a PNG of 0.7 MB with no see-through part, which is what a photo saved as a PNG looks like.",
        fix: 'Save a photo as a JPEG. A PNG is for a drawing, a screenshot or a picture with a see-through part.',
      }),
    ]);
  });

  test('a file far wider than any screen is a warning', () => {
    expect(warnings('{% media src="./huge.png" alt="Hills" /%}')).toEqual([
      expect.objectContaining({
        level: 'warn',
        message: "'./huge.png' is 6000 px wide and 0.0 MB. No screen is drawn more than 2560 px across, so the rest only slows each build and each copy of the repo.",
        fix: 'Save it 2560 px wide and name that file.',
      }),
    ]);
  });

  test('a picture in public/ is a warning, since it is sent in one size', () => {
    expect(warnings('{% media src="/team.jpg" alt="The team" /%}')).toEqual([
      expect.objectContaining({
        level: 'warn',
        line: 8,
        message: "'/team.jpg' is a picture in public/, so it is sent as it is: one size for every screen, and the page jumps as it loads.",
        fix: "Put the file next to the page and name it './team.jpg'. Then it is sent in the size and format each screen needs.",
      }),
    ]);
    expect(warnings('{% media src="/logo.svg" alt="The logo" /%}')).toEqual([]);
  });

  test('a poster and captions are for a video, and are files next to the page', () => {
    expect(warnings('{% media src="./hills.jpg" alt="Hills" poster="./small.jpg" /%}')).toEqual([
      expect.objectContaining({ level: 'error', message: "'media' has poster, and only a video takes one.", fix: 'Take poster out, or set type="video".' }),
    ]);
    expect(warnings('{% media src="https://videos.example/a.mp4" type="video" alt="A film" poster="./dot.vtt" /%}')[0]?.message).toContain("names './dot.vtt', and there is no file");
    expect(warnings('{% media src="https://videos.example/a.mp4" type="video" alt="A film" captions="./hills.jpg" /%}')).toEqual([
      expect.objectContaining({ level: 'error', message: "'media' takes a .vtt file as its captions. Got './hills.jpg'.", fix: 'Name a .vtt file next to the page.' }),
    ]);
    expect(warnings('{% media src="https://videos.example/a.mp4" type="video" alt="A film" poster="/p.jpg" /%}')).toEqual([
      expect.objectContaining({ level: 'error', message: "'media' takes a file next to the page as its poster. Got '/p.jpg'." }),
    ]);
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
    cpSync(path.join(import.meta.dirname, 'pictures'), path.join(root, 'content'), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/unsafe-image/content/shapes.svg'), path.join(root, 'content/shapes.svg'));
    page('photos', '{% media src="./hills.jpg" alt="Hills, by the media block" /%}\n\nWords between.\n\n![Hills, as a Markdown image](./hills.jpg)\n\n{% figure caption="Hills again." %}\n{% media src="./hills.jpg" alt="Hills, in a figure" /%}\n{% /figure %}');
    page('small', '![A small picture](./small.jpg)');
    page('png', '{% media src="./photo.png" alt="A photo saved as a PNG" /%}');
    writeFileSync(path.join(root, 'content/clip.mp4'), 'not a real film, and the build never opens it');
    writeFileSync(path.join(root, 'content/clip.vtt'), 'WEBVTT\n\n00:00.000 --> 00:02.000\nHello.\n');
    page('film', '{% media\n   src="./clip.mp4"\n   type="video"\n   alt="A film of the hills"\n   poster="./hills.jpg"\n   captions="./clip.vtt" /%}\n\n{% media src="./clip.mp4" type="video" alt="The same film, with no poster" /%}');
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

  test('a picture carries none of Astro\'s own attributes, since the package\'s stylesheet keeps it in its column', () => {
    for (const each of pictures('photos')) expect(each).not.toContain('data-astro');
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

  test('a video with a poster downloads nothing until play, and has its captions', () => {
    const [withPoster = '', without = ''] = built('film').match(/<video.*?<\/video>/g) ?? [];
    expect(withPoster).toMatch(/^<video class="media media-video" src="\/_astro\/clip\.[^"]+\.mp4" controls aria-label="A film of the hills" preload="none" poster="\/_astro\/hills\.[^"]+\.webp" width="1408" height="939"><track kind="captions" src="\/_astro\/clip\.[^"]+\.vtt" srclang="en" label="Captions"><\/video>$/);
    // With no poster, the player reads enough of the film to show its first frame.
    expect(without).toContain('preload="metadata"');
    expect(without).not.toContain('poster=');
  });

  test('what a visitor downloads for a photo is a fraction of the file', () => {
    const assets = path.join(root, 'dist/_astro');
    const sizes = readdirSync(assets).filter((name) => /^hills\..*\.avif$/.test(name)).map((name) => statSync(path.join(assets, name)).size);
    expect(sizes.length).toBeGreaterThanOrEqual(4);
    // The file is 144 KB. The largest size a sharp screen gets is well under half of it.
    expect(Math.max(...sizes)).toBeLessThan(70_000);
  });
});
