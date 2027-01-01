import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { sizesFor } from '../src/pictures.js';
import { settingsFrom } from '../src/settings.js';

/** The second batch of the core's own blocks (step C8): quote, badge, gallery and carousel. */

const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n# A page\n\n${body}\n`;
const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
const said = (body: string): string[] => checkPage(page(body), 'content/index.mdoc', settingsFrom(), there).filter(({ level }) => level === 'error').map(({ message }) => message);

describe('the second batch, in the check', () => {
  test('a quote needs to say who said it', () => {
    expect(said('{% quote by="Maya Okafor" %}\nBack on the road the same day.\n{% /quote %}')).toEqual([]);
    expect(said('{% quote %}\nBack on the road the same day.\n{% /quote %}')).toHaveLength(1);
  });

  test('a quote’s image is a picture file', () => {
    expect(said('{% quote by="Maya Okafor" image="./maya.jpg" %}\nBack on the road.\n{% /quote %}')).toEqual([]);
    expect(said('{% quote by="Maya Okafor" image="./maya.mp4" %}\nBack on the road.\n{% /quote %}')).toEqual([`'quote' takes a picture as its image. Got './maya.mp4'.`]);
  });

  test('a badge sits inside a line, and takes one of four tones', () => {
    expect(said('### Tune-up {% badge label="Popular" tone="accent" /%}')).toEqual([]);
    expect(said('### Tune-up {% badge label="Popular" tone="red" /%}')).toHaveLength(1);
    expect(said('### Tune-up {% badge /%}')).toHaveLength(1);
  });

  test('a gallery holds Markdown images and nothing else', () => {
    expect(said('{% gallery %}\n![One](./one.jpg)\n![Two](./two.jpg)\n{% /gallery %}')).toEqual([]);
    expect(said('{% gallery %}\n![One](./one.jpg)\n\n![Two](./two.jpg)\n{% /gallery %}')).toEqual([]);
    expect(said('{% gallery %}\n![One](./one.jpg)\nSome words.\n{% /gallery %}')).toEqual([`'gallery' holds Markdown images and nothing else.`]);
    expect(said('{% gallery %}\n{% /gallery %}')).toEqual([`'gallery' holds Markdown images and nothing else.`]);
    expect(said('{% gallery columns=5 %}\n![One](./one.jpg)\n{% /gallery %}')).toHaveLength(1);
  });

  test('a picture in a gallery still needs alt text', () => {
    expect(said('{% gallery %}\n![](./one.jpg)\n{% /gallery %}')).toEqual(['The image has no alt text.']);
  });

  test('a carousel needs a name for a screen reader', () => {
    expect(said('{% carousel label="Photos of the workshop" %}\n![One](./one.jpg)\n![Two](./two.jpg)\n{% /carousel %}')).toEqual([]);
    expect(said('{% carousel %}\n![One](./one.jpg)\n{% /carousel %}')).toHaveLength(1);
  });

  test('a small picture is written for one, two and three dots to the pixel, and never made bigger', () => {
    expect(sizesFor(2400, 48)).toEqual({ width: 48, widths: [48, 96, 144], sizes: '48px' });
    expect(sizesFor(600, 352)).toEqual({ width: 352, widths: [352, 600], sizes: '352px' });
  });
});

describe('a small picture, in the check', () => {
  const root = path.join(import.meta.dirname, 'pictures');
  const find: FindFile = (name) => ({ path: `content/${name}`, exists: true, file: path.join(root, name.replace('./', '')) });
  const warnings = (body: string): string[] => checkPage(page(body), 'content/index.mdoc', settingsFrom(), find).filter(({ level }) => level === 'warn').map(({ message }) => message);

  test('a 600 px photo is enough in a gallery, a carousel and beside a quote, and too small in the column of text', () => {
    expect(warnings('{% gallery %}\n![Hills](./small.jpg)\n{% /gallery %}')).toEqual([]);
    expect(warnings('{% carousel label="Hills" %}\n![Hills](./small.jpg)\n{% /carousel %}')).toEqual([]);
    expect(warnings('{% quote by="Maya Okafor" image="./small.jpg" %}\nBack on the road.\n{% /quote %}')).toEqual([]);
    expect(warnings('![Hills](./small.jpg)')).toHaveLength(1);
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('the second batch in a built site', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-second-blocks/site');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');
  const strip = (html: string): string => html.replace(/\/_astro\/[a-z]+\.[\w-]+\.(avif|webp)/g, '$1');

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    for (const name of ['hills.jpg', 'small.jpg']) cpSync(path.join(import.meta.dirname, 'pictures', name), path.join(root, 'content', name));
    writeFileSync(
      path.join(root, 'content/second.mdoc'),
      '---\ntitle: The second batch of blocks\ndescription: A page that draws the quote, the badge, the gallery and the carousel, to read what the build writes.\n---\n\n# The second batch\n\n' +
        '{% quote by="Maya Okafor" role="Customer since 2019" image="./small.jpg" %}\nBack on the road the same day.\n{% /quote %}\n\n' +
        '### Tune-up {% badge label="Popular" tone="accent" /%}\n\n' +
        '{% gallery columns=2 %}\n![Hills, one](./hills.jpg)\n![Hills, two](./small.jpg)\n{% /gallery %}\n\n' +
        '{% carousel label="Photos of the workshop" %}\n![The bench](./hills.jpg)\n![The stand](./hills.jpg)\n{% /carousel %}\n\n' +
        '![Hills, in the column](./hills.jpg)\n\n' +
        '{% gallery columns=4 crop=false %}\n![Hills, whole](./hills.jpg)\n![Hills, small and whole](./small.jpg)\n{% /gallery %}\n\n' +
        '{% gallery lightbox=true %}\n![Hills, to open](./hills.jpg)\n![Hills, to open again](./hills.jpg)\n{% /gallery %}\n\n' +
        '{% carousel label="The people who work here" focus="top" %}\n![Dana](./hills.jpg)\n![Sam](./hills.jpg)\n{% /carousel %}\n\n' +
        '{% gallery columns=2 focus="left" %}\n![Hills, from the left](./hills.jpg)\n{% /gallery %}\n\n' +
        '{% gallery columns=2 crop=false focus="left" %}\n![Hills, whole again](./hills.jpg)\n{% /gallery %}\n',
    );
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The site with the second batch didn't build.\n${stdout}${stderr}`);
    }
  }, 240_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('a quote is a figure: the words, then who said them, with a small round picture that says nothing', () => {
    const html = strip(built('second/index.html'));
    expect(html).toMatch(/<figure class="quote"><blockquote><p>Back on the road the same day\.<\/p><\/blockquote><figcaption><picture>.*?<\/picture><span><cite>Maya Okafor<\/cite><span class="quote-role">Customer since 2019<\/span><\/span><\/figcaption><\/figure>/);
    const [portrait = ''] = html.match(/<picture>.*?<\/picture>/) ?? [];
    expect(portrait).toContain('srcset="avif 48w, avif 96w, avif 144w"');
    expect(portrait).toContain(' width="48" height="48"');
    expect(portrait).toContain('class="quote-picture pic-1x1 pic-center"');
    expect(portrait).toContain('loading="lazy"');
    expect(portrait).not.toMatch(/ alt="[^"]/);
  });

  test('a badge is a pill inside its line', () => {
    expect(built('second/index.html')).toMatch(/<h3 id="[^"]+">Tune-up <span class="badge badge-accent">Popular<\/span><\/h3>/);
  });

  test('a gallery’s pictures are cut to four by three, and one that is too small is never made bigger', () => {
    const html = strip(built('second/index.html'));
    const gallery = html.slice(html.indexOf('<div class="gallery gallery-2">'), html.indexOf('<div class="carousel"'));
    const pictures = gallery.match(/<picture>.*?<\/picture>/g) ?? [];
    expect(pictures).toHaveLength(2);
    expect(pictures[0]).toContain('srcset="avif 352w, avif 704w, avif 1056w"');
    expect(pictures[1]).toContain('srcset="avif 352w, avif 600w"');
    for (const each of pictures) {
      expect(each).toContain(' width="352" height="264"');
      expect(each).toContain('class="gallery-picture pic-4x3 pic-center"');
    }
    expect(pictures[0]).toContain('alt="Hills, one"');
  });

  test('a gallery with crop=false keeps each picture’s own shape, in columns', () => {
    const html = strip(built('second/index.html'));
    const gallery = html.slice(html.indexOf('<div class="gallery gallery-4 gallery-whole">'));
    expect(gallery.startsWith('<div class="gallery gallery-4 gallery-whole">')).toBe(true);
    const pictures = gallery.slice(0, gallery.indexOf('</div>')).match(/<picture>.*?<\/picture>/g) ?? [];
    expect(pictures).toHaveLength(2);
    // The same sizes as a cropped one, and the file's own three by two where a cropped one is four by three.
    expect(pictures[0]).toContain('srcset="avif 352w, avif 704w, avif 1056w"');
    expect(pictures[0]).toContain(' width="352" height="235"');
    expect(pictures[0]).toContain('alt="Hills, whole"');
    for (const each of pictures) {
      expect(each).toContain('class="gallery-picture"');
      expect(each).not.toContain('pic-4x3');
      expect(each).toContain('loading="lazy"');
    }
  });

  test('a gallery with lightbox=true makes each picture a button that opens it large', () => {
    const html = strip(built('second/index.html'));
    const gallery = html.slice(html.lastIndexOf('<div class="gallery gallery-3">'));
    const opens = gallery.match(/<button class="gallery-open" type="button" popovertarget="lightbox-\d+">/g) ?? [];
    // The same file twice is two pictures, each with a name of its own on the page.
    expect(opens.map((each) => /lightbox-\d+/.exec(each)?.[0])).toEqual(['lightbox-1', 'lightbox-2']);
    const large = /<span class="lightbox" id="lightbox-1" popover>(.*?)<\/span><\/button><span class="lightbox-bar"/.exec(gallery)?.[1] ?? '';
    expect(large).toContain('<button class="lightbox-close" type="button" popovertarget="lightbox-1" popovertargetaction="hide" aria-label="Close">');
    // The large one is as wide as the screen, in its own shape, and waits until it is opened.
    expect(large).toContain('sizes="100vw"');
    expect(large).toContain('class="lightbox-picture"');
    expect(large).toContain('loading="lazy"');
    expect(large).toContain('alt="Hills, to open"');
    expect(large).not.toContain('pic-4x3');
    // The bar under it is drawn hidden, with its names and the count's wording from the site's words. The script shows it.
    expect(gallery).toContain('<span class="lightbox-bar" hidden data-count="{n} of {total}"><button class="lightbox-button" type="button" data-go="-1" aria-label="Previous">');
    expect(gallery).toContain('<button class="lightbox-button" type="button" data-full aria-label="Full screen" hidden>');
    expect(gallery).toContain('<span class="lightbox-count"></span>');
    // A gallery that doesn't ask has no button.
    expect(html.slice(html.indexOf('<div class="gallery gallery-2">'), html.indexOf('<div class="carousel"'))).not.toContain('<button');
  });

  test('lightbox is true or false and nothing else', () => {
    expect(said('{% gallery lightbox=true %}\n![One](./one.jpg)\n{% /gallery %}')).toEqual([]);
    expect(said('{% gallery lightbox="yes" %}\n![One](./one.jpg)\n{% /gallery %}')).toHaveLength(1);
  });

  test('crop is true or false and nothing else', () => {
    expect(said('{% gallery crop=false %}\n![One](./one.jpg)\n{% /gallery %}')).toEqual([]);
    expect(said('{% gallery crop=true %}\n![One](./one.jpg)\n{% /gallery %}')).toEqual([]);
    expect(said('{% gallery crop="no" %}\n![One](./one.jpg)\n{% /gallery %}')).toHaveLength(1);
  });

  test('a carousel is a named region that takes the keyboard, with every item in the page', () => {
    const html = strip(built('second/index.html'));
    expect(html).toContain('<div class="carousel" role="region" aria-label="Photos of the workshop" tabindex="0">');
    const carousel = html.slice(html.indexOf('<div class="carousel"'));
    expect(carousel.match(/class="carousel-picture pic-4x3 pic-center"/g)).toHaveLength(2);
  });

  test('focus says which part of each picture the crop keeps, on a carousel and on a gallery', () => {
    const html = strip(built('second/index.html'));
    const people = html.slice(html.indexOf('aria-label="The people who work here"'));
    expect(people.slice(0, people.indexOf('</div>')).match(/class="carousel-picture pic-4x3 pic-top"/g)).toHaveLength(2);
    expect(html).toMatch(/alt="Hills, from the left"[^>]*class="gallery-picture pic-4x3 pic-left"/);
    // A gallery that crops nothing has no part to keep.
    expect(html).toMatch(/alt="Hills, whole again"[^>]*class="gallery-picture"/);
    // The block itself is drawn as before: the option is for its pictures.
    expect(html).not.toContain('focus="');
    expect(said('{% carousel label="People" focus="top" %}\n![One](./one.jpg)\n{% /carousel %}')).toEqual([]);
    expect(said('{% gallery focus="middle" %}\n![One](./one.jpg)\n{% /gallery %}')).toHaveLength(1);
  });

  test('its two buttons are drawn hidden, with their names from the site’s words, so a page with scripts off shows none', () => {
    const html = strip(built('second/index.html'));
    expect(html).toContain(
      '<p class="carousel-buttons" hidden><button class="carousel-button" type="button" data-move="-1" aria-label="Previous"><span aria-hidden="true">←</span></button><button class="carousel-button" type="button" data-move="1" aria-label="Next"><span aria-hidden="true">→</span></button></p>',
    );
  });

  test('the page carries one script for each block that has one, their hashes are in the page’s policy, and a page with none carries no script', () => {
    const html = built('second/index.html');
    // One for the carousel's buttons and one for the gallery's large pictures, however many of each the page holds.
    const scripts = html.match(/<script(?! type="application\/ld\+json")[^>]*>/g) ?? [];
    expect(scripts).toHaveLength(2);
    expect(/<meta http-equiv="content-security-policy" content="([^"]*)"/i.exec(html)?.[1]).toMatch(/script-src[^;]*'sha256-/);
    const home = built('index.html');
    expect(home).not.toContain('class="carousel"');
    expect(home).not.toMatch(/<script(?! type="application\/ld\+json")/);
  });

  test('a picture after them, in the column of text, is drawn as it always was', () => {
    const html = strip(built('second/index.html'));
    expect(html).toMatch(/sizes="\(min-width: 704px\) 704px, 100vw"[^>]*><img [^>]*class="media media-image"/);
  });

  test('the Markdown copy holds the quote and who said it, the badge’s words, and every picture', () => {
    const copy = built('second/index.md');
    for (const line of ['> Back on the road the same day.', '— Maya Okafor, Customer since 2019', '### Tune-up (Popular)', '![Hills, one](/_astro/hills.', '![The bench](/_astro/hills.']) expect(copy).toContain(line);
  });
});
