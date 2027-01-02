import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { settingsFrom } from '../src/settings.js';

/** The third batch of the core's own blocks (step C9): people, timeline, plans and logos. */

const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n# A page\n\n${body}\n`;
const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
const said = (body: string): string[] => checkPage(page(body), 'content/index.mdoc', settingsFrom(), there).filter(({ level }) => level === 'error').map(({ message }) => message).filter((message) => !message.endsWith('is an old block. It no longer works.'));

const ana = '{% person name="Ana Ruiz" role="Head mechanic" %}\nTwenty years of building wheels.\n{% /person %}';
const tuneUp = '{% plan\n   name="Tune-up"\n   price="$60"\n   per="per bike"\n   href="/contact/"\n   action="Book a tune-up" %}\n- Gears and brakes adjusted\n{% /plan %}';

/** A block inside another, or by itself when there is no other. */
const inside = (holder: string, block: string): string => (holder ? `{% ${holder} %}\n${block}\n{% /${holder.split(' ')[0]} %}` : block);

describe('the third batch, in the check', () => {
  test('the old people holds person blocks and nothing else', () => {
    expect(said(`{% people %}\n${ana}\n{% /people %}`)).toEqual([]);
    expect(said(`{% people %}\n${ana}\n\nSome words.\n{% /people %}`)).toEqual([`'people' holds 'person' blocks and nothing else.`]);
    expect(said('{% people %}\n{% /people %}')).toEqual([`'people' holds 'person' blocks and nothing else.`]);
  });

  test('a person goes anywhere, and needs a name', () => {
    for (const holder of ['', 'grid', 'stack', 'section', 'carousel label="The team"']) expect(said(inside(holder, ana)), holder).toEqual([]);
    expect(said('{% person role="Head mechanic" %}\nWheels.\n{% /person %}')).toHaveLength(1);
  });

  test('a person’s image is a picture file', () => {
    expect(said('{% person name="Ana Ruiz" image="./ana.jpg" /%}')).toEqual([]);
    expect(said('{% person name="Ana Ruiz" image="./ana.mp4" /%}')).toEqual([`'person' takes a picture as its image. Got './ana.mp4'.`]);
  });

  test('a timeline is one list, and each item starts with its date in bold', () => {
    expect(said('{% timeline %}\n- **1987** The shop opens.\n- **2004** We start building wheels.\n{% /timeline %}')).toEqual([]);
    expect(said('{% timeline %}\n- 1987, the shop opens.\n{% /timeline %}')).toEqual([`An item in 'timeline' doesn't start with its date in bold.`]);
    expect(said('{% timeline %}\nThe shop opens.\n{% /timeline %}')).toEqual([`'timeline' holds one list and nothing else.`]);
    expect(said('{% timeline %}\n{% /timeline %}')).toEqual([`'timeline' holds one list and nothing else.`]);
  });

  test('the old plans holds plan blocks and nothing else, and a plan goes anywhere', () => {
    expect(said(`{% plans %}\n${tuneUp}\n{% /plans %}`)).toEqual([]);
    expect(said(`{% plans %}\n${tuneUp}\n\n- A list\n{% /plans %}`)).toEqual([`'plans' holds 'plan' blocks and nothing else.`]);
    for (const holder of ['', 'grid', 'stack', 'section', 'carousel label="Prices"']) expect(said(inside(holder, tuneUp)), holder).toEqual([]);
  });

  test('a plan needs a name and a price, and words for its button when it has a link', () => {
    expect(said('{% plan name="Safety check" price="Free" /%}')).toEqual([]);
    expect(said('{% plan name="Safety check" /%}')).toHaveLength(1);
    expect(said('{% plan name="Tune-up" price="$60" href="/contact/" /%}')).toEqual([`'plan' has a link with no words for its button.`]);
    expect(said('{% plan name="Tune-up" price="$60" href="javascript:alert(1)" action="Book" /%}')).toHaveLength(1);
  });

  test('logos holds Markdown images and nothing else, each with a name', () => {
    expect(said('{% logos %}\n![Shimano](./shimano.png)\n![Brompton](./brompton.png)\n{% /logos %}')).toEqual([]);
    expect(said('{% logos %}\nShimano\n{% /logos %}')).toEqual([`'logos' holds Markdown images and nothing else.`]);
    expect(said('{% logos %}\n![](./shimano.png)\n{% /logos %}')).toEqual(['The image has no alt text.']);
  });
});

describe('a small picture, in the check', () => {
  const root = path.join(import.meta.dirname, 'pictures');
  const find: FindFile = (name) => ({ path: `content/${name}`, exists: true, file: path.join(root, name.replace('./', '')) });
  const warnings = (body: string): string[] => checkPage(page(body), 'content/index.mdoc', settingsFrom(), find).filter(({ level }) => level === 'warn').map(({ message }) => message);

  test('a 600 px photo is enough for a person and for a logo', () => {
    expect(warnings('{% person name="Ana Ruiz" image="./small.jpg" /%}')).toEqual([]);
    expect(warnings('{% logos %}\n![Shimano](./small.jpg)\n{% /logos %}')).toEqual([]);
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('the third batch in a built site', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-third-blocks/site');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');
  const strip = (html: string): string => html.replace(/\/_astro\/[a-z]+\.[\w-]+\.(avif|webp)/g, '$1');

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    for (const name of ['hills.jpg', 'small.jpg']) cpSync(path.join(import.meta.dirname, 'pictures', name), path.join(root, 'content', name));
    writeFileSync(
      path.join(root, 'content/third.mdoc'),
      '---\ntitle: The third batch of blocks\ndescription: A page that draws the people, the timeline, the plans and the logos, to read what the build writes.\n---\n\n# The third batch\n\n' +
        '{% grid columns=2 %}\n{% person name="Ana Ruiz" role="Head mechanic" image="./hills.jpg" %}\nTwenty years of building wheels.\n{% /person %}\n\n{% person name="Priya Nair" %}\nJoined us in 2025.\n{% /person %}\n{% /grid %}\n\n' +
        '{% timeline %}\n- **1987** The shop opens in a converted stable.\n- **2004** We start building wheels to order.\n{% /timeline %}\n\n' +
        `{% grid columns=3 %}\n${tuneUp}\n\n{% plan\n   name="Full service"\n   price="$140"\n   per="per bike"\n   href="/contact/"\n   action="Book a service"\n   featured=true %}\n- Everything in a tune-up\n{% /plan %}\n\n{% plan name="Safety check" price="Free" %}\n- Ten minutes, while you wait\n{% /plan %}\n{% /grid %}\n\n` +
        '{% logos %}\n![Shimano](./hills.jpg)\n![Brompton](./small.jpg)\n{% /logos %}\n',
    );
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The site with the third batch didn't build.\n${stdout}${stderr}`);
    }
  }, 240_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('people sit in a grid, and each person is a name, what they do and a small square picture that says nothing', () => {
    const html = strip(built('third/index.html'));
    const people = html.slice(html.indexOf('<div class="grid grid-2">'), html.indexOf('<div class="timeline">'));
    expect(people.match(/<div class="person">/g)).toHaveLength(2);
    expect(people).toMatch(/<p class="person-name"><strong>Ana Ruiz<\/strong><span>Head mechanic<\/span><\/p>\s*<p>Twenty years of building wheels\.<\/p>/);
    expect(people).toMatch(/<div class="person">\s*<p class="person-name"><strong>Priya Nair<\/strong><\/p>/);
    const pictures = people.match(/<picture>.*?<\/picture>/g) ?? [];
    expect(pictures).toHaveLength(1);
    expect(pictures[0]).toContain('srcset="avif 96w, avif 192w, avif 288w"');
    expect(pictures[0]).toContain(' width="96" height="96"');
    expect(pictures[0]).toContain('class="person-picture pic-1x1 pic-center"');
    expect(pictures[0]).not.toMatch(/ alt="[^"]/);
  });

  test('a timeline is the page’s own list inside one wrapper', () => {
    expect(built('third/index.html')).toMatch(/<div class="timeline"><ul>\s*<li><strong>1987<\/strong> The shop opens in a converted stable\.<\/li>/);
  });

  test('plans sit in a grid: a name, a price, what it holds and a button, and the featured one is marked', () => {
    const html = built('third/index.html');
    const plans = html.slice(html.indexOf('<div class="grid grid-3">'), html.indexOf('<div class="logos">'));
    expect(plans.match(/<div class="plan[ "]/g)).toHaveLength(3);
    expect(plans.match(/<div class="plan plan-featured">/g)).toHaveLength(1);
    expect(plans).toMatch(/<p class="plan-name"><strong>Tune-up<\/strong><\/p>\s*<p class="plan-price"><strong>\$60<\/strong><span>per bike<\/span><\/p>/);
    expect(plans).toContain('<a class="button button-plain" href="/contact/">Book a tune-up</a>');
    expect(plans).toContain('<a class="button button-accent" href="/contact/">Book a service</a>');
    expect(plans.match(/<a /g)).toHaveLength(2);
    expect(plans).toMatch(/<p class="plan-price"><strong>Free<\/strong><\/p>/);
  });

  test('a logo keeps its own shape, is drawn small, and one that is too small is never made bigger', () => {
    const html = strip(built('third/index.html'));
    const pictures = html.slice(html.indexOf('<div class="logos">')).match(/<picture>.*?<\/picture>/g) ?? [];
    expect(pictures).toHaveLength(2);
    expect(pictures[0]).toContain('srcset="avif 160w, avif 320w, avif 480w"');
    expect(pictures[0]).toContain('sizes="160px"');
    expect(pictures[0]).toContain('class="logos-picture"');
    expect(pictures[0]).toContain('alt="Shimano"');
    expect(pictures[0]).not.toContain('pic-');
    expect(html).not.toMatch(/<script(?! type="application\/ld\+json")/);
  });

  test('the Markdown copy holds each person, each date, each plan with its price and link, and each logo’s name', () => {
    const copy = built('third/index.md');
    for (const line of [
      '- **Ana Ruiz**, Head mechanic',
      'Twenty years of building wheels.',
      '- **Priya Nair**',
      '- **1987** The shop opens in a converted stable.',
      '- **Tune-up**: $60 per bike',
      '[Book a tune-up](/contact/)',
      '- **Safety check**: Free',
      '![Shimano](/_astro/hills.',
    ]) expect(copy).toContain(line);
  });
});
