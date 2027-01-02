import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { folderMenu, sections } from '../src/frame.js';
import { siteDetails } from '../src/site.js';
import { settingsFrom } from '../src/settings.js';

/** The frame round a page (step C10): a menu for a phone, a notice, a breadcrumb, page shapes and links to sections. */

const page = (body: string, more = ''): string => `---\ntitle: A page\ndescription: A page that is here to read what the check says about its metadata.\n${more}---\n\n# A page\n\n${body}\n`;
const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
const said = (more: string): string[] => checkPage(page('Some words.', more), 'content/index.mdoc', settingsFrom(), there).filter(({ level }) => level === 'error').map(({ message }) => message);

describe('the settings of the frame, in content/site.json', () => {
  test('a notice is one line of text, or text with a link', () => {
    expect(siteDetails({ notice: 'Closed 24 December to 2 January.' }).notice).toEqual({ text: 'Closed 24 December to 2 January.' });
    expect(siteDetails({ notice: { text: 'Closed.', href: '/contact/', label: 'Our hours' } }).notice).toEqual({ text: 'Closed.', href: '/contact/', label: 'Our hours' });
    expect(siteDetails({}).notice).toBeUndefined();
  });

  test('a notice of the wrong kind stops the build, in plain words', () => {
    expect(() => siteDetails({ notice: 3 })).toThrow('"notice" is one line of text');
    expect(() => siteDetails({ notice: { text: 'Closed.', href: '/contact/' } })).toThrow('needs both an "href" and a "label"');
    expect(() => siteDetails({ notice: { text: 'Closed.', href: 'javascript:alert(1)', label: 'Go' } })).toThrow('the "href" of "notice" must be');
    expect(() => siteDetails({ notice: { text: 'Closed.', colour: 'red' } })).toThrow('"notice" has "colour"');
  });

  test('the settings say the same of an email link in a notice', () => {
    expect(() => siteDetails({ notice: { text: 'Closed.', href: 'mailto:hello@example.com?body=Hi', label: 'Write' } })).toThrow(
      "Got \"mailto:hello@example.com?body=Hi\" instead. Take out '?body=Hi'.",
    );
  });

  test('the breadcrumb and the section links are on until the file turns them off', () => {
    expect(siteDetails({})).toMatchObject({ breadcrumb: true, sectionLinks: true });
    expect(siteDetails(undefined)).toMatchObject({ breadcrumb: true, sectionLinks: true });
    expect(siteDetails({ breadcrumb: false, sectionLinks: false })).toMatchObject({ breadcrumb: false, sectionLinks: false });
    expect(() => siteDetails({ breadcrumb: 'no' })).toThrow('"breadcrumb" must be true or false.');
    expect(() => siteDetails({ sectionLinks: 0 })).toThrow('"sectionLinks" must be true or false.');
    // The switch between light and dark colours is off unless the site asks for it.
    expect(siteDetails({})).not.toHaveProperty('colourSwitch');
    expect(siteDetails({ colourSwitch: true })).toMatchObject({ colourSwitch: true });
    expect(() => siteDetails({ colourSwitch: 'yes' })).toThrow('"colourSwitch" must be true or false.');
  });
});

describe('a page’s shape and order, in the check', () => {
  test('a shape is one of three, and an order is a number', () => {
    for (const shape of ['landing', 'article', 'docs']) expect(said(`shape: ${shape}\n`)).toEqual([]);
    expect(said('order: 2\n')).toEqual([]);
    expect(said('shape: wide\n')).toHaveLength(1);
    expect(said('shape: wide\n')[0]).toContain('one of: landing, article, docs');
    expect(said('order: first\n')).toHaveLength(1);
  });
});

describe('the list of a page’s sections', () => {
  const headings = [
    { depth: 1, slug: 'a-page', text: 'A page' },
    { depth: 2, slug: 'first', text: 'First' },
    { depth: 3, slug: 'a-point', text: 'A point' },
    { depth: 2, slug: 'second', text: 'Second' },
  ];

  test('is the page’s ## headings, in order', () => {
    expect(sections(headings)).toEqual([{ href: '#first', text: 'First' }, { href: '#second', text: 'Second' }]);
  });

  test('is nothing with fewer than two', () => {
    expect(sections(headings.slice(0, 3))).toEqual([]);
    expect(sections()).toEqual([]);
  });
});

describe('the menu of a folder', () => {
  const pages = [
    { id: 'index', title: 'Home' },
    { id: 'about', title: 'About' },
    { id: 'guides/index', title: 'Guides' },
    { id: 'guides/wheels/index', title: 'Wheels', order: 3 },
    { id: 'guides/wheels/puncture', title: 'Fix a puncture' },
    { id: 'guides/brakes', title: 'Adjust the brakes', order: 2 },
    { id: 'guides/chain', title: 'Clean a chain', order: 1 },
    { id: 'guides/zebra', title: 'A page with no order' },
  ];

  test('is the folder’s own page, then its pages by order and then by title, with a folder’s pages under it', () => {
    expect(folderMenu('guides/chain', pages)).toEqual([
      { href: '/guides/', title: 'Guides', depth: 1 },
      { href: '/guides/chain/', title: 'Clean a chain', depth: 1 },
      { href: '/guides/brakes/', title: 'Adjust the brakes', depth: 1 },
      { href: '/guides/wheels/', title: 'Wheels', depth: 1 },
      { href: '/guides/wheels/puncture/', title: 'Fix a puncture', depth: 2 },
      { href: '/guides/zebra/', title: 'A page with no order', depth: 1 },
    ]);
  });

  test('is the same from any page of the folder', () => {
    expect(folderMenu('guides/index', pages)).toEqual(folderMenu('guides/wheels/puncture', pages));
  });

  test('is nothing for a page that is in no folder', () => {
    expect(folderMenu('about', pages)).toEqual([]);
    expect(folderMenu('index', pages)).toEqual([]);
  });

  test('shows the pages of a folder that has no page of its own', () => {
    const loose = [{ id: 'guides/index', title: 'Guides' }, { id: 'guides/wheels/puncture', title: 'Fix a puncture' }];
    expect(folderMenu('guides/index', loose)).toEqual([
      { href: '/guides/', title: 'Guides', depth: 1 },
      { href: '/guides/wheels/puncture/', title: 'Fix a puncture', depth: 2 },
    ]);
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('the frame in a built site', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-frame/site');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');
  const sectionsOf = (names: string[]): string => names.map((name) => `## ${name}\n\nWords about it.\n\n### A smaller point\n\nMore words.`).join('\n\n');
  const write = (file: string, title: string, more: string, body: string): void => {
    mkdirSync(path.dirname(path.join(root, 'content', file)), { recursive: true });
    writeFileSync(path.join(root, 'content', file), `---\ntitle: ${title}\ndescription: A page that is here to read what the build writes round it, in a test.\n${more}---\n\n# ${title}\n\n${body}\n`);
  };

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    const site = JSON.parse(readFileSync(path.join(root, 'content/site.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(path.join(root, 'content/site.json'), JSON.stringify({ ...site, notice: { text: 'Closed 24 December to 2 January.', href: '/contact/', label: 'Our hours', until: '2999-12-31' } }, null, 2));
    write('guides/index.mdoc', 'Guides', 'shape: docs\n', sectionsOf(['Start here', 'What you need']));
    write('guides/chain.mdoc', 'Clean a chain', 'shape: docs\norder: 1\n', sectionsOf(['Clean it', 'Oil it']));
    write('guides/brakes.mdoc', 'Adjust the brakes', 'order: 2\n', 'One paragraph, and no sections.');
    write('story.mdoc', 'Forty years', 'shape: article\ndate: 2026-07-10\nupdated: 2026-08-01\n', `${sectionsOf(['The stable', 'The move'])}\n\n{% card %}\n### Inside a card\n\nWords.\n{% /card %}`);
    write('welcome.mdoc', 'Welcome', 'shape: landing\n', 'Some words.');
    write('note.mdoc', 'A short note', 'shape: article\ndate: 2026-07-10\n', 'One paragraph, and no sections.');
    write('dated.mdoc', 'A dated page', 'date: 2026-07-10\n', 'Not an article.');
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The site with the frame didn't build.\n${stdout}${stderr}`);
    }
  }, 240_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('the notice is a named region at the top of every page, with its link', () => {
    for (const file of ['index.html', 'about/index.html', 'guides/chain/index.html']) {
      const html = built(file);
      expect(html).toContain('<div class="site-notice" role="region" aria-label="Notice" data-until="2999-12-31"><p class="wrap">Closed 24 December to 2 January. <a href="/contact/">Our hours</a></p></div>');
      expect(html.indexOf('class="site-notice"')).toBeLessThan(html.indexOf('<header'));
      // Its last day is in the page, and the script that reads it comes straight after.
      expect(html.slice(html.indexOf('class="site-notice"'), html.indexOf('<header'))).toMatch(/<script type="module"/);
    }
  });

  test('a menu of five links is in the page twice: a row, and the same links behind a button, with no script', () => {
    const html = built('about/index.html');
    expect(html).toContain('<nav class="site-nav site-nav-folds" aria-label="Main">');
    expect(html).toMatch(/<details class="site-menu"><summary>Menu<\/summary><nav aria-label="Main"><ul>/);
    const menu = html.slice(html.indexOf('<details class="site-menu">'), html.indexOf('</details>'));
    expect(menu.match(/<li>/g)).toHaveLength(5);
    expect(menu).toContain('<a href="/about/" aria-current="page">About</a>');
    // The one script in the page is the notice's, which has a last day here. The menu has none.
    expect(html.match(/<script(?! type="application\/ld\+json")/g)).toHaveLength(1);
    expect(html.slice(html.indexOf('<header')).replace(/<script type="application\/ld\+json">/g, '')).not.toContain('<script');
  });

  test('a page inside a folder shows the way back up, and a page that is not shows none', () => {
    const html = built('guides/brakes/index.html');
    expect(html).toContain('<nav class="wrap trail trail-alone" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/guides/">Guides</a></li><li><span aria-current="page">Adjust the brakes</span></li></ol></nav>');
    // Before main, so main holds the page's own words and nothing else.
    expect(html.indexOf('trail-alone')).toBeLessThan(html.indexOf('<main id="content" class="wrap prose">'));
    expect(html.indexOf('trail-alone')).toBeGreaterThan(html.indexOf('</header>'));
    expect(built('about/index.html')).not.toContain('aria-label="Breadcrumb"');
    expect(built('guides/index.html')).not.toContain('aria-label="Breadcrumb"');
  });

  test('an article lists its sections beside the text', () => {
    const html = built('story/index.html');
    expect(html).toMatch(/<body class="page-story shape-article">/);
    expect(html).toContain('<nav class="frame-sections" aria-label="On this page"><p>On this page</p><ul><li><a href="#the-stable">The stable</a></li><li><a href="#the-move">The move</a></li></ul></nav>');
    expect(html).toContain('<main id="content" class="prose">');
    expect(html).not.toContain('class="frame-menu"');
  });

  test('a docs page lists its sections and the pages of its folder, in order, with the page it is on marked', () => {
    const html = built('guides/chain/index.html');
    expect(html).toMatch(/<body class="page-guides shape-docs">/);
    expect(html).toContain('<nav class="frame-sections" aria-label="On this page">');
    expect(html).toContain(
      '<nav class="frame-menu" aria-label="In this section"><p>In this section</p><ul><li><a href="/guides/">Guides</a></li><li><a href="/guides/chain/" aria-current="page">Clean a chain</a></li><li><a href="/guides/brakes/">Adjust the brakes</a></li></ul></nav>',
    );
    // The way back up comes first, then the sections, the text, and the folder's menu.
    const order = ['<nav class="trail"', 'class="frame-sections"', '<main id="content"', 'class="frame-menu"'].map((part) => html.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(0);
  });

  test('a landing page is marked as one, and a page with no shape is the column of text it always was', () => {
    expect(built('welcome/index.html')).toMatch(/<body class="page-welcome shape-landing">/);
    expect(built('about/index.html')).toMatch(/<body class="page-about">/);
    expect(built('about/index.html')).toContain('<main id="content" class="wrap prose">');
  });

  test('a section’s heading has a link to itself, and a heading inside a block has none', () => {
    const html = built('story/index.html');
    expect(html).toContain('<h2 id="the-stable">The stable<a class="heading-link" href="#the-stable" aria-label="Link to this section"></a></h2>');
    expect(html).toContain('<h3 id="a-smaller-point">A smaller point<a class="heading-link" href="#a-smaller-point" aria-label="Link to this section"></a></h3>');
    expect(html).toMatch(/<h1 id="forty-years">Forty years<\/h1>/);
    expect(html).toMatch(/<h3 id="inside-a-card">Inside a card<\/h3>/);
  });

  test('a page with those links has the line that says one was copied and its script, and no other page has either', () => {
    const story = built('story/index.html');
    expect(story).toContain('<p class="heading-link-status" role="status" data-copied="Link copied"></p>');
    expect(story).toContain('heading-link-status');
    for (const file of ['about/index.html', 'welcome/index.html']) {
      expect(built(file), file).not.toContain('heading-link');
    }
    // The script is on the page with the links, and on no other.
    const scripts = (html: string): number => (html.match(/<script type="module"/g) ?? []).length;
    expect(scripts(story)).toBeGreaterThan(scripts(built('about/index.html')));
  });

  test('the Markdown copy of a page holds no mark, no notice and no menu', () => {
    const copy = built('story/index.md');
    expect(copy).toContain('## The stable\n');
    expect(copy).not.toContain('Link to this section');
    expect(copy).not.toContain('On this page');
    expect(copy).not.toContain('Closed 24 December');
  });

  test('an article says the day it was published and the day it changed, under its words and outside main', () => {
    const html = built('story/index.html');
    expect(html).toContain('</main><p class="page-dates"><span>Published <time datetime="2026-07-10">July 10, 2026</time></span><span>Updated <time datetime="2026-08-01">August 1, 2026</time></span></p>');
    // An article with no sections has no side column, and still says its day.
    expect(built('note/index.html')).toContain('</main><p class="wrap page-dates page-dates-alone"><span>Published <time datetime="2026-07-10">July 10, 2026</time></span></p>');
  });

  test('a page that isn’t an article shows no day', () => {
    expect(built('dated/index.html')).not.toContain('page-dates');
    expect(built('guides/chain/index.html')).not.toContain('page-dates');
  });
});
