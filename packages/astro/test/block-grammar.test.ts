import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { check, checkPage, report } from '../src/check/index.js';
import type { FindFile } from '../src/check/page.js';
import { sourceKind } from '../src/embeds.js';
import { listsIn } from '../src/lists.js';
import { currentBlocks, registry } from '../src/registry/index.js';
import { readSettingsFile, settingsFile, withSettingsFile } from '../src/settings-file.js';
import { settingsFrom } from '../src/settings.js';

/** The block grammar, simplified (2026-12-29): the new names, and the old ones, which work and warn until 1.0. */

const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n# A page\n\n${body}\n`;
const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
const settings = settingsFrom({ collections: { drinks: { pages: true, fields: {} } } });
const said = (body: string) => checkPage(page(body), 'content/index.mdoc', settings, there).map(({ level, line, message, fix }) => ({ level, line, message, fix }));

describe('an old name, in the check', () => {
  test.each([
    ['entries', '{% entries from="drinks" /%}', "'entries' is now 'collection'. The old name stops working in 1.0.", '{% collection from="..." /%}'],
    ['media', '{% media src="./a.jpg" alt="A door" /%}', "'media' is an old block. It stops working in 1.0.", 'For a picture write ![alt](./file.jpg), and for one that was decorative write ![](./file.jpg){% decorative=true %} on a line of its own. For a video, audio or an embedded page use embed'],
    ['stats', '{% stats %}\n- **38** years on Mill Lane\n{% /stats %}', "'stats' is an old block. It stops working in 1.0.", '{% stat value="38" label="years on Mill Lane" /%}'],
    ['people', '{% people %}\n{% person name="Ana Ruiz" /%}\n{% /people %}', "'people' is an old block. It stops working in 1.0.", 'Write {% grid columns=3 %} in place of {% people %}'],
    ['plans', '{% plans %}\n{% plan name="Safety check" price="Free" /%}\n{% /plans %}', "'plans' is an old block. It stops working in 1.0.", 'Write {% grid columns=3 %} in place of {% plans %}'],
    ['tabs', '{% tabs %}\n{% tab label="By phone" %}\nCall.\n{% /tab %}\n\n{% tab label="Online" %}\nPick a day.\n{% /tab %}\n{% /tabs %}', "'tabs' is an old block. It stops working in 1.0.", 'Take {% tabs %} and {% /tabs %} out.'],
  ])('%s is a warning on each use, with what to write', (tag, body, message, fix) => {
    const found = said(`${body}\n\n${body}`);
    expect(found).toEqual([
      { level: 'warn', line: 8, message, fix: registry[tag]?.replacedBy },
      { level: 'warn', line: 9 + body.split('\n').length, message, fix: registry[tag]?.replacedBy },
    ]);
    expect(found[0]?.fix).toContain(fix);
  });

  test('is never offered to someone who writes an unknown tag', () => {
    const [problem] = said('{% entrys from="drinks" /%}');
    expect(problem?.fix).not.toMatch(/entries|media|stats|people|plans|tabs/);
    expect(Object.keys(currentBlocks(registry))).toHaveLength(30);
  });

  test('what each old name is told to write passes with nothing said', () => {
    for (const body of [
      '{% collection from="drinks" /%}',
      '![alt](./file.jpg)',
      '{% embed src="./tour.mp4" alt="A tour of the workshop" /%}',
      '{% grid columns=3 %}\n{% stat value="38" label="years on Mill Lane" count=true /%}\n{% /grid %}',
      '{% grid columns=3 %}\n{% person name="Ana Ruiz" /%}\n{% /grid %}',
      '{% grid columns=3 %}\n{% plan name="Safety check" price="Free" /%}\n{% /grid %}',
      '{% tab label="By phone" %}\nCall.\n{% /tab %}\n\n{% tab label="Online" %}\nPick a day.\n{% /tab %}',
    ]) expect(said(body), body).toEqual([]);
  });
});

describe('what an embed is, from its address', () => {
  test.each([
    ['./tour.mp4', 'video'],
    ['/tour.WEBM', 'video'],
    ['https://videos.example/a.mp4?v=2#t=10', 'video'],
    ['./bell.mp3', 'audio'],
    ['./bell.m4a', 'audio'],
    ['./bell.ogg', 'audio'],
    ['./bell.wav', 'audio'],
    ['./photo.jpg', 'image'],
    ['https://images.example/photo.webp', 'image'],
    ['https://player.vimeo.com/video/76979871', 'page'],
    ['https://maps.example/embed?file=a.mp4', 'page'],
    // The host is not a file, whatever it ends in.
    ['https://example.mp4', 'page'],
    ['./notes.pdf', 'page'],
  ])('%s is %s', (src, kind) => {
    expect(sourceKind(src)).toBe(kind);
  });

  test('a picture is refused, with the Markdown to write', () => {
    expect(said('{% embed src="./photo.jpg" alt="A red door" /%}')).toEqual([
      { level: 'error', line: 8, message: "'embed' takes no picture. Got './photo.jpg'.", fix: 'Write it as Markdown, ![A red door](./photo.jpg). For a caption, put that line inside a figure.' },
    ]);
  });

  test('a file it can’t play is refused, with the files it can', () => {
    for (const src of ['./notes.pdf', '/embed/1']) {
      expect(said(`{% embed src="${src}" alt="Notes" /%}`)).toEqual([
        {
          level: 'error',
          line: 8,
          message: `'embed' takes a video, an audio file or a page of another site. Got '${src}'.`,
          fix: 'Name a mp4, webm, mp3, m4a, ogg or wav file, or the https address of a page on www.youtube-nocookie.com and player.vimeo.com.',
        },
      ]);
    }
  });

  test('a shape or a height is for an embedded page only, one of the two, and a height a screen can show', () => {
    const film = 'src="https://player.vimeo.com/video/76979871" alt="A tour"';
    const messages = (body: string): string[] => said(body).map(({ message }) => message);
    expect(messages(`{% embed ${film} ratio="9:16" /%}`)).toEqual([]);
    expect(messages(`{% embed ${film} height=700 /%}`)).toEqual([]);
    expect(messages(`{% embed ${film} ratio="3:2" /%}`)).toHaveLength(1);
    expect(messages(`{% embed ${film} ratio="4:3" height=700 /%}`)).toEqual(["'embed' has both 'ratio' and 'height'."]);
    expect(messages(`{% embed ${film} height=40 /%}`)).toEqual(["'embed' takes a height from 120 to 2000, in whole pixels. Got 40."]);
    expect(messages(`{% embed ${film} height=700.5 /%}`)).toEqual(["'embed' takes a height from 120 to 2000, in whole pixels. Got 700.5."]);
    expect(messages('{% embed src="./tour.mp4" alt="A tour" height=700 /%}')).toEqual(["'embed' has height, and only an embedded page takes one."]);
    expect(messages('{% embed src="./bell.mp3" alt="A bell" ratio="1:1" /%}')).toEqual(["'embed' has ratio, and only an embedded page takes one."]);
  });

  test('a poster and captions are for a video only', () => {
    expect(said('{% embed src="./tour.mp4" alt="A tour" poster="./a.jpg" captions="./a.vtt" /%}')).toEqual([]);
    expect(said('{% embed src="https://player.vimeo.com/video/76979871" alt="A tour" poster="./a.jpg" /%}').map(({ message }) => message)).toEqual(["'embed' has poster, and only a video takes one."]);
  });

  test('it takes no type', () => {
    expect(said('{% embed src="./tour.mp4" type="video" alt="A tour" /%}').map(({ message }) => message)).toEqual(["'embed' has no attribute 'type'."]);
  });
});

test('a stat needs its figure and its label', () => {
  expect(said('{% stat value="38" /%}').map(({ message }) => message)).toEqual(["'stat' needs the attribute 'label'."]);
  expect(said('{% stat label="years" /%}').map(({ message }) => message)).toEqual(["'stat' needs the attribute 'value'."]);
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('a site written with the old names, and one page with the new', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-block-grammar/site');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');
  const write = (file: string, text: string): void => writeFileSync(path.join(root, file), text);
  const lists = (JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures/lists', settingsFile), 'utf8')) as { collections: Record<string, unknown> }).collections;

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    cpSync(path.join(import.meta.dirname, 'fixtures/lists/content/drinks'), path.join(root, 'content/drinks'), { recursive: true });
    write(settingsFile, JSON.stringify({ embeds: ['player.vimeo.com'], lists: { drinks: lists.drinks } }, null, 2));
    // Three steps: a button sets the input, and each section shows for one value of it.
    write(
      'content/steps.mdoc',
      page(
        '{% input name="step" label="Step" value=1 min=1 max=3 /%}\n\n' +
          [1, 2, 3].map((at) => `{% section visible="step = ${at}" %}\nStep ${at} of three.\n{% /section %}`).join('\n\n') +
          '\n\n{% button label="Back" set="step" to="step - 1" tone="plain" /%}\n\n{% button label="Next" set="step" to="step + 1" /%}\n\n{% button href="/new/" label="The new names" /%}',
      ).replace('# A page', '# Three steps'),
    );
    write('content/tour.mp4', 'not a real film, and the build never opens it');
    // A hero whose heading is written out. The page's `# ` heading is inside it.
    write(
      'content/typed.mdoc',
      '---\ntitle: Written out\ndescription: A page whose hero writes its heading out a letter at a time, to see what the build draws for it.\n---\n\n{% hero typed=true %}\n# Bikes fixed while you wait\n\nRepairs and honest advice.\n{% /hero %}\n',
    );
    write(
      'content/old.mdoc',
      page(
        '{% media src="/divider.svg" decorative=true /%}\n\n{% media src="https://videos.example/stream" type="video" alt="A stream" /%}\n\n{% media src="./tour.mp4" type="video" alt="A tour" /%}\n\n' +
          '{% media\n   type="embed"\n   src="https://player.vimeo.com/video/76979871"\n   alt="A film" /%}\n\n{% entries from="drinks" limit=2 /%}\n\n' +
          '{% plans %}\n{% plan name="Safety check" price="Free" /%}\n{% /plans %}\n\n{% people %}\n{% person name="Ana Ruiz" /%}\n{% /people %}\n\n{% stats %}\n- **38** years on Mill Lane\n{% /stats %}',
      ).replace('# A page', '# The old names'),
    );
    write(
      'content/new.mdoc',
      page(
        '{% embed src="./tour.mp4" alt="A tour" /%}\n\n{% grid columns=2 %}\n{% stat value="1,200" label="bikes repaired a year" count=true /%}\n\n{% stat value="38" label="years on Mill Lane" /%}\n{% /grid %}\n\n' +
          '{% collection from="drinks" limit=2 /%}\n\n{% plan name="Safety check" price="Free" /%}',
      ).replace('# A page', '# The new names'),
    );
    // `reveal` by each of its names, and the bare `true` it had before them.
    write(
      'content/moves.mdoc',
      page(
        ['true', '"up"', '"fade"', '"left"', '"right"', '"zoom"', 'false'].map((way) => `{% section reveal=${way} %}\nWords that come in.\n{% /section %}`).join('\n\n') +
          '\n\n{% grid columns=2 reveal="left" %}\n{% card %}\nOne.\n{% /card %}\n\n{% card %}\nTwo.\n{% /card %}\n{% /grid %}\n\n' +
          '{% figure caption="The workshop on Mill Lane." reveal="zoom" %}\nA picture goes here.\n{% /figure %}',
      ).replace('# A page', '# What moves'),
    );
    // The choices the layout blocks take: a section's tones, its picture and its middle, a card's border, steps in a row.
    write('content/back.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><rect width="16" height="9" fill="#345"/></svg>');
    write(
      'content/choices.mdoc',
      page(
        ['tone="soft"', 'tone="dark" width="full" align="center"', 'tone="solid"', 'image="./back.svg" focus="top"'].map((choice) => `{% section ${choice} %}\nWords in a band.\n{% /section %}`).join('\n\n') +
          '\n\n{% grid columns=2 align="center" %}\n{% card border="top" %}\nOne.\n{% /card %}\n\n{% card border="none" %}\nTwo.\n{% /card %}\n\n{% card tone="accent" %}\nThree.\n{% /card %}\n{% /grid %}\n\n' +
          '{% steps direction="row" %}\n1. Book.\n1. Ride.\n{% /steps %}\n\n{% steps %}\n1. Book.\n1. Ride.\n{% /steps %}\n\n{% input name="level" label="Level" type="range" value=2 min=1 max=10 /%}',
      ).replace('# A page', '# The choices'),
    );
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The site with the old names didn't build.\n${stdout}${stderr}`);
    }
  }, 240_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('reveal is drawn by its name, and true is up', () => {
    const html = built('moves/index.html');
    const sections = [...html.matchAll(/<section class="(section[^"]*)"/g)].map((found) => found[1]);
    expect(sections).toEqual([
      'section section-plain reveal',
      'section section-plain reveal',
      'section section-plain reveal reveal-fade',
      'section section-plain reveal reveal-left',
      'section section-plain reveal reveal-right',
      'section section-plain reveal reveal-zoom',
      'section section-plain',
    ]);
    expect(html).toContain('<div class="grid grid-2 reveal reveal-each reveal-left">');
    expect(html).toContain('<figure class="reveal reveal-zoom">');
  });

  test('a section, a card, a grid and steps draw the choice each was given', () => {
    const html = built('choices/index.html');
    expect([...html.matchAll(/<section class="(section[^"]*)"/g)].map((found) => found[1])).toEqual([
      'section section-soft',
      'section section-dark section-full section-center',
      'section section-solid',
      'section section-plain section-cover',
    ]);
    // The picture behind a section's words is decoration: it is the band's first child, with an empty alt.
    expect(html).toMatch(/<section class="section section-plain section-cover"><img (?=[^>]*class="section-picture pic-16x9 pic-top")(?=[^>]*\balt(?:=""|[ >]))/);
    expect(html).toContain('<div class="grid grid-2 grid-center">');
    expect([...html.matchAll(/<div class="(card[^"]*)"/g)].map((found) => found[1])).toEqual(['card card-plain card-border-top card-span-1', 'card card-plain card-border-none card-span-1', 'card card-dark card-accent card-span-1']);
    expect([...html.matchAll(/<div class="(steps[^"]*)"/g)].map((found) => found[1])).toEqual(['steps steps-row', 'steps']);
    // A slider says where it stands, to a visitor who sees it. A screen reader hears the slider's own value.
    expect(html).toContain('<input type="range" value="2" min="1" max="10" step="1" data-sum="level" disabled><output class="input-value" aria-hidden="true">2</output></label></p>');
  });

  test('an old name is still drawn', () => {
    const html = built('old/index.html');
    expect(html).toContain('<img class="media media-image" src="/divider.svg" alt loading="eager" decoding="async" fetchpriority="high">');
    // The old type wins over how the address ends.
    expect(html).toContain('<video class="media media-video" src="https://videos.example/stream" controls aria-label="A stream" preload="metadata"></video>');
    expect(html).toMatch(/<video class="media media-video" src="\/_astro\/tour\.[\w-]+\.mp4"/);
    expect(html).toContain('<iframe class="media media-embed" src="https://player.vimeo.com/video/76979871" title="A film"');
    // Each was a list, and a screen reader is still told so.
    expect(html).toContain('<div class="plans" role="list"><div role="listitem" class="plan">');
    expect(html).toContain('<div class="people" role="list"><div role="listitem" class="person">');
    expect(html).toMatch(/<div class="stats"><ul>\s*<li><strong>38<\/strong> years on Mill Lane<\/li>/);
    const cards = (page: string): string[] => [...built(page).matchAll(/<a class="card card-plain card-span-1 entry" href="[^"]+">/g)].map(([card]) => card);
    expect(cards('old/index.html')).toHaveLength(2);
    // The new name draws the same.
    expect(cards('new/index.html')).toEqual(cards('old/index.html'));
  });

  test('a stat is a paragraph with its figure in bold, and only one that counts brings the script', () => {
    const html = built('new/index.html');
    expect(html).toContain('<p class="stat stat-count"><strong>1,200</strong> <span>bikes repaired a year</span></p>');
    expect(html).toContain('<p class="stat"><strong>38</strong> <span>years on Mill Lane</span></p>');
    expect(html.match(/<script(?! type="application\/ld\+json")[^>]*>/g)).toHaveLength(1);
    expect(built('new/index.md')).toContain('- **1,200** bikes repaired a year\n- **38** years on Mill Lane');
    expect(html).toMatch(/<video class="media media-video" src="\/_astro\/tour\.[\w-]+\.mp4" controls aria-label="A tour"/);
  });

  test('a hero with typed is drawn whole, with the script that writes it out, and no other page has that script', () => {
    const html = built('typed/index.html');
    expect(html).toContain('<div class="hero hero-split hero-plain hero-typed">');
    // The whole heading is in the page from the build, and nothing in it is hidden.
    expect(html).toContain('<h1 id="bikes-fixed-while-you-wait">Bikes fixed while you wait</h1>');
    expect(html).not.toContain('class="typed-rest"');
    expect(html).toContain('.hero-typed');
    expect(built('new/index.html')).not.toContain('.hero-typed');
  });

  test('the old setting is read, with a warning on its line that names the new one', () => {
    const result = check(root, settingsFrom(withSettingsFile(root, {})));
    expect(result.problems.filter(({ level }) => level === 'error')).toEqual([]);
    expect(result.problems.filter(({ file }) => file === settingsFile)).toEqual([
      { level: 'warn', file: settingsFile, line: 5, message: "The setting 'lists' is now 'collections'. The old name stops working in 1.0.", fix: 'Rename "lists" to "collections". What it holds stays as it is.' },
    ]);
    expect(report(result)).toContain('9 warnings in 2 files.');
    // So a pull request that only renames it says nothing about the collections.
    expect(Object.keys(listsIn(root))).toEqual(['drinks']);
  });

  test('a button that sets a value is a real button, drawn off, with its formula as steps', () => {
    const html = built('steps/index.html');
    expect(html).toContain('<button class="button button-plain" type="button" data-set="step" data-to="step 1 -" disabled>Back</button>');
    expect(html).toContain('<button class="button button-accent" type="button" data-set="step" data-to="step 1 +" disabled>Next</button>');
    // One that goes somewhere is the link it always was.
    expect(html).toContain('<a class="button button-accent" href="/new/">The new names</a>');
    // The first step shows from the build, and the others wait.
    expect([...html.matchAll(/<section class="section section-plain" data-visible="[^"]+"( hidden)?>/g)].map((each) => each[1] ?? '')).toEqual(['', ' hidden', ' hidden']);
  });

  test('the new setting has nothing said about it, and both at once is an error', () => {
    const copy = path.join(path.dirname(root), 'both');
    mkdirSync(copy, { recursive: true });
    const put = (value: unknown): void => writeFileSync(path.join(copy, settingsFile), JSON.stringify(value));
    put({ collections: lists });
    expect(settingsFrom(withSettingsFile(copy, {})).oldListsName).toBe(false);
    expect(Object.keys(listsIn(copy))).toEqual(['drinks', 'team']);
    put({ collections: lists, lists });
    expect(() => settingsFrom(withSettingsFile(copy, {}))).toThrow('"collections" and "lists" are both set');
    put({ lists: [] });
    expect(() => readSettingsFile(copy)).toThrow('"collections" must hold each collection by the name of its folder');
  });
});

describe('a card’s dark tone', () => {
  test('dark is a value, and accent, its old name, still passes', () => {
    expect(registry.card?.attributes.tone?.values).toEqual(['plain', 'dark', 'accent']);
  });
});
