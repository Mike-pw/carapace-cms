import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, test } from 'vitest';
import { check, formattedFiles, pageFiles } from '../src/check/index.js';
import { checkPage } from '../src/check/page.js';
import { levelOf } from '../src/levels.js';
import { withSettingsFile } from '../src/settings-file.js';
import { settingsFrom } from '../src/settings.js';
import { headingsThrough, isTemplate, isUnderscore, namesFor, templateFacts, templateFor, templateChanges, templateOf, templatesIn, underscoreFilesIn, wordsOf } from '../src/template.js';

/** A template for a collection (SPEC.md): the blocks every entry's page is drawn with, written once. */

const root = path.join(import.meta.dirname, 'fixtures/template');
const settings = settingsFrom(withSettingsFile(root, {}));
const file = 'content/recipes/_template.mdoc';
const source = readFileSync(path.join(root, file), 'utf8');
const messages = (text: string, at = file, facts?: Parameters<typeof checkPage>[4]): string[] => checkPage(text, at, settings, undefined, facts).map(({ line, message }) => `${line} ${message}`);

describe('which file is a template', () => {
  test('a file whose name starts with _ is no page, and _template.mdoc in a collection’s folder is its template', () => {
    expect(isUnderscore('content/recipes/_template.mdoc')).toBe(true);
    expect(isUnderscore('recipes/_notes')).toBe(true);
    expect(isUnderscore('content/recipes/shakshuka.mdoc')).toBe(false);
    expect(isUnderscore('content/_drafts/idea.mdoc')).toBe(false);
    expect(isTemplate('recipes/_template')).toBe(true);
    expect(isTemplate('recipes/_notes')).toBe(false);
    expect(templateFor(file, settings.lists)).toBe('recipes');
    expect(templateFor('content/about/_template.mdoc', settings.lists)).toBeUndefined();
    expect(templateFor('content/recipes/soups/_template.mdoc', settings.lists)).toBeUndefined();
  });

  test('an entry is drawn with its collection’s template, and the page that shows the collection is not', () => {
    expect(templateOf('recipes/shakshuka', settings.lists)).toBe('recipes/_template');
    expect(templateOf('content/recipes/index.mdoc', settings.lists)).toBeUndefined();
    expect(templateOf('index', settings.lists)).toBeUndefined();
    expect(templateOf('recipes/_template', settings.lists)).toBeUndefined();
  });

  test('a collection whose entries have no page takes no template', () => {
    const lists = { team: { pages: false, fields: {} } };
    expect(templateFor('content/team/_template.mdoc', lists)).toBeUndefined();
    expect(templateOf('team/dana', lists)).toBeUndefined();
  });

  test('the pages leave it out, and the formatter still writes it', () => {
    expect(pageFiles(root)).toEqual(['content/index.mdoc', 'content/recipes/index.mdoc', 'content/recipes/porridge.mdoc', 'content/recipes/shakshuka.mdoc']);
    expect(underscoreFilesIn(root)).toEqual([file]);
    expect(formattedFiles(root)).toContain(file);
    expect(templatesIn(root, settings.lists)).toEqual({ recipes: { file, title: true, bodies: 1, headingsBefore: 1, shows: ['image', 'title', 'description', 'serves', 'minutes', 'date', 'tags'] } });
  });

  test('it is content: level 1', () => {
    expect(levelOf(file)).toBe(1);
  });
});

describe('what a template is handed', () => {
  const list = settings.lists.recipes;

  test('the names are the page’s own and the collection’s', () => {
    expect(namesFor(list)).toEqual(['title', 'description', 'date', 'updated', 'serves', 'minutes', 'tags']);
  });

  test('each field is already words: a date in the site’s language, several values with commas, nothing for one left out', () => {
    const data = { title: 'Shakshuka', description: 'Eggs.', date: new Date('2026-12-24T00:00:00Z'), serves: 4, tags: ['eggs', 'one pan'] };
    expect(wordsOf(list, data, 'en-GB')).toEqual({ title: 'Shakshuka', description: 'Eggs.', date: '24 December 2026', updated: '', serves: '4', minutes: '', tags: 'eggs, one pan' });
    expect(wordsOf(list, data, 'fr').date).toBe('24 décembre 2026');
  });

  test('the contents list holds the template’s headings around the entry’s own', () => {
    const facts = templateFacts(source);
    expect(facts).toEqual({ title: true, bodies: 1, headingsBefore: 1, shows: ['image', 'title', 'description', 'serves', 'minutes', 'date', 'tags'] });
    const h = (depth: number, text: string): { depth: number; text: string } => ({ depth, text });
    // A heading that prints a field has no words until the page is drawn, so the title's is empty here.
    expect(headingsThrough([h(1, ''), h(2, 'Before you start'), h(2, 'Made it?')], [h(2, 'Method')], facts).map(({ text }) => text)).toEqual(['Before you start', 'Method', 'Made it?']);
  });
});

describe('the check reads a template like a page, with its own rules', () => {
  test('the fixture’s template has no problems', () => {
    expect(messages(source)).toEqual([]);
    expect(check(root, settings).problems.filter(({ level }) => level === 'error')).toEqual([]);
    expect(check(root, settings).pages).toBe(4);
  });

  test('a $ name the collection doesn’t have is an error with the nearest name', () => {
    const found = checkPage(source.replace('value=$serves', 'value=$serve'), file, settings);
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toBe(`$serve is not a field of the collection 'recipes'.`);
    expect(found[0]?.fix).toBe(`Did you mean 'serves'? The fields are: $title, $description, $date, $updated, $serves, $minutes, $tags. The entry's picture is $image, in a block's image option.`);
    expect(found[0]?.line).toBe(12);
  });

  test('a $ name reaches no further than a field', () => {
    expect(messages(source.replace('{% $tags %}', '{% $tags.first %}'))).toEqual(['26 $tags.first reaches inside a field. A template prints a whole field.']);
  });

  test('the entry’s picture goes in a block’s image option, and nowhere else', () => {
    expect(messages(source)).toEqual([]);
    expect(messages(source.replace('{% $description %}', '{% $image %}'))).toEqual(['8 $image is the entry’s picture, and a picture goes in a block’s image option.'.replaceAll('’', "'")]);
    expect(messages(source.replace('value=$serves', 'value=$image'))).toEqual(['12 $image is the entry’s picture, and a picture goes in a block’s image option.'.replaceAll('’', "'")]);
    expect(messages(source.replace('image=$image', 'image=$image.src'))).toEqual(['5 $image.src reaches inside a field. A template prints a whole field.']);
    expect(messages('# Hello\n\n{% hero image=$image alt="A pan" /%}\n', 'content/about.mdoc').join(' ')).toContain('Variables are not allowed. Found $image.');
  });

  test('a function is still refused', () => {
    expect(messages(source.replace('{% $tags %}', '{% upper($tags) %}'))).toContain('26 Functions are not allowed. Found upper().');
  });

  test('a missing body, a second one, and one that holds something', () => {
    expect(messages(source.replace('{% body /%}\n', ''))).toEqual([expect.stringContaining('The template has no {% body /%}')]);
    expect(messages(source.replace('{% body /%}', '{% body /%}\n\n{% body /%}'))).toEqual(['23 The template has more than one {% body /%}.']);
    expect(messages(source.replace('{% body /%}', '{% body %}\nWords.\n{% /body %}'))).toEqual([`21 'body' takes no options and holds nothing.`]);
  });

  test('a second # heading', () => {
    expect(messages(source.replace('## Made it?', '# Made it?'))).toEqual([`23 The template has more than one '# ' heading.`]);
  });

  test('its metadata takes a shape and section links, and nothing of one page', () => {
    expect(messages(source.replace('shape: article', 'shape: article\ntitle: Recipes'))).toEqual([`3 A template's metadata takes only shape, sectionLinks. Found 'title'.`]);
    expect(messages(source.replace('shape: article', 'shape: wide'))).toEqual([`2 Metadata field 'shape' must be one of: landing, article, docs.`]);
    expect(messages(source.replace('---\nshape: article\n---\n\n', ''))).toEqual([]);
  });

  test('a template in a folder that is no collection', () => {
    const found = checkPage(source, 'content/about/_template.mdoc', settings);
    expect(found[0]?.message).toBe(`A template belongs to a collection whose entries have pages, and this folder isn't one.`);
    expect(found[0]?.fix).toBe('Move it to content/recipes/_template.mdoc, or remove it.');
  });

  test('every other block is checked as on a page', () => {
    expect(messages(source.replace('{% callout %}', '{% callout type="loud" %}'))[0]).toContain('25 ');
    expect(messages(source.replace('{% grid columns=2 %}', '{% grid columns=9 %}'))).toHaveLength(1);
  });
});

describe('a page that is not a template', () => {
  const page = '---\ntitle: About us\ndescription: Who we are, where we cook and how to reach us on a Sunday.\n---\n\n# About us\n\nWords.\n';

  test('takes no $ name and no body', () => {
    expect(messages(page.replace('Words.', 'By {% $title %}.'), 'content/about.mdoc')).toEqual(['8 Variables are not allowed. Found $title.']);
    expect(messages(`${page}\n{% body /%}\n`, 'content/about.mdoc')).toEqual([`10 'body' is only for a collection's template.`]);
  });
});

describe('an entry of a collection with a template', () => {
  const entry = 'content/recipes/shakshuka.mdoc';
  const words = readFileSync(path.join(root, entry), 'utf8');

  test('is warned of each field the template shows and it leaves out', () => {
    const found = check(root, settings).problems;
    expect(found.map(({ level, file: at, line, message }) => `${level} ${at}:${line} ${message}`)).toEqual(
      ['image', 'minutes', 'date', 'tags'].map((name) => `warn content/recipes/porridge.mdoc:1 The collection's template shows '${name}', and this entry doesn't set it, so that place is empty on its page.`),
    );
    expect(found[0]?.fix).toBe('Add image: to the metadata. Or take $image out of content/recipes/_template.mdoc.');
  });

  test('needs no # heading when the template draws the title', () => {
    expect(messages(words, entry, { business: false, template: { title: true } })).toEqual([]);
  });

  test('and a # heading of its own is a second one', () => {
    const found = checkPage(words.replace('Soften an onion', '# Shakshuka\n\nSoften an onion'), entry, settings, undefined, { business: false, template: { title: true } });
    expect(found.map(({ line, message }) => `${line} ${message}`)).toEqual([`13 The collection's template draws this page's title, so this is a second '# ' heading.`]);
    expect(found[0]?.fix).toContain(`The title comes from 'title' in the metadata.`);
  });

  test('still needs one when the template draws no title, or there is no template', () => {
    expect(messages(words, entry, { business: false, template: { title: false } })).toEqual([`12 The page has no '# ' heading.`]);
    expect(messages(words, entry)).toEqual([`12 The page has no '# ' heading.`]);
  });

  test('a problem in its own words is at its own file and line', () => {
    const found = checkPage(`${words}\n{% nope /%}\n`, entry, settings, undefined, { business: false, template: { title: true } });
    expect(found.map(({ file: at, line }) => `${at}:${line}`)).toEqual([`${entry}:21`]);
  });
});

describe('the statement names a template that changed, with how many pages it redraws', () => {
  test('changed, added and removed', () => {
    const site = mkdtempSync(path.join(tmpdir(), 'carapace-template-'));
    try {
      cpSync(path.join(root, 'content'), path.join(site, 'now/content'), { recursive: true });
      cpSync(path.join(root, 'content'), path.join(site, 'main/content'), { recursive: true });
      const now = path.join(site, 'now');
      const main = path.join(site, 'main');
      expect(templateChanges(now, [file, 'content/recipes/porridge.mdoc'], settings.lists)).toEqual(['The template for recipes changed. 2 pages are drawn with it.']);
      expect(templateChanges(now, [file], settings.lists, main)).toEqual(['The template for recipes changed. 2 pages are drawn with it.']);
      rmSync(path.join(main, file));
      expect(templateChanges(now, [file], settings.lists, main)).toEqual(['The collection recipes has a template now. 2 pages are drawn with it.']);
      rmSync(path.join(now, file));
      rmSync(path.join(now, 'content/recipes/porridge.mdoc'));
      expect(templateChanges(now, [file], settings.lists, main)).toEqual(['The template for recipes was removed. 1 page is drawn from its own file again.']);
      expect(templateChanges(now, ['content/_template.mdoc', 'content/index.mdoc'], settings.lists)).toEqual([]);
    } finally {
      rmSync(site, { recursive: true, force: true });
    }
  });
});

describe('a file whose name starts with _ and is no template', () => {
  test('is not a page, and the check says so once', () => {
    const site = mkdtempSync(path.join(tmpdir(), 'carapace-template-'));
    try {
      cpSync(path.join(root, 'content'), path.join(site, 'content'), { recursive: true });
      cpSync(path.join(root, 'carapace.settings.json'), path.join(site, 'carapace.settings.json'));
      cpSync(path.join(root, '.carapace-version'), path.join(site, '.carapace-version'));
      writeFileSync(path.join(site, 'content/_notes.mdoc'), 'Not a page.\n');
      const result = check(site, settingsFrom(withSettingsFile(site, {})));
      expect(result.pages).toBe(4);
      expect(result.problems.filter(({ file: at }) => at.includes('_')).map(({ level, file: at, message }) => `${level} ${at} ${message}`)).toEqual(['warn content/_notes.mdoc A file whose name starts with _ is never a page, so this one is not built.']);
    } finally {
      rmSync(site, { recursive: true, force: true });
    }
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('the template fixture, built', () => {
  beforeAll(async () => {
    rmSync(path.join(root, 'dist'), { recursive: true, force: true });
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The template fixture didn't build.\n${stdout}${stderr}`);
    }
  }, 240_000);

  const built = (address: string): string => readFileSync(path.join(root, 'dist', address), 'utf8');
  const main = (html: string): string => html.slice(html.indexOf('<main'), html.indexOf('</main>'));

  test('an entry is drawn through the template: its title, its fields, its own words, then the rest', () => {
    const html = main(built('recipes/shakshuka/index.html'));
    expect(html).toContain('<h1 id="shakshuka">Shakshuka</h1>');
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('<p>Eggs poached in a spiced tomato sauce, made in one pan and carried to the table.</p>');
    expect(html).toContain('<strong>4</strong> <span>Serves</span>');
    expect(html).toContain('<strong>35</strong> <span>Minutes</span>');
    expect(html).toContain('Published December 24, 2026.');
    expect(html).toContain('Tagged eggs, one pan.');
    // The entry's picture, in the template's hero, with the entry's title as its words.
    expect(html).toMatch(/<img[^>]*class="[^"]*hero-picture[^"]*"[^>]*>|<picture[^>]*class="[^"]*hero-picture/);
    expect(html).toMatch(/src="[^"]*shakshuka\.[^"]*\.webp"/);
    expect(html).toContain('alt="Shakshuka"');
    const order = ['Before you start', 'Soften an onion', 'id="method"', 'Cover until the whites are set', 'Made it?', 'Tell us how it went'].map((text) => html.indexOf(text));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test('a field the entry leaves out prints nothing', () => {
    const html = main(built('recipes/porridge/index.html'));
    expect(html).toContain('<h1 id="overnight-porridge">Overnight porridge</h1>');
    expect(html).toContain('Published .');
    expect(html).toContain('<strong></strong> <span>Minutes</span>');
    // With no picture of its own the hero has none, and says so in its class.
    expect(html).toContain('hero-plain');
    expect(html).not.toContain('hero-picture');
    expect(html).toContain('Stir the oats into the milk');
  });

  test('the template’s shape reaches every entry', () => {
    expect(built('recipes/shakshuka/index.html')).toContain('shape-article');
    expect(built('recipes/porridge/index.html')).toContain('shape-article');
  });

  test('an entry’s Markdown copy is the page as drawn: the template filled in, around its own words', () => {
    const copy = built('recipes/shakshuka/index.md');
    expect(copy.startsWith('# Shakshuka\n\nEggs poached in a spiced tomato sauce')).toBe(true);
    expect(copy).toMatch(/!\[Shakshuka\]\(\/_astro\/shakshuka\.[\w-]+\.webp\)/);
    expect(built('recipes/porridge/index.md')).not.toContain('![');
    expect(copy).toContain('- **4** Serves');
    expect(copy).toContain('Published December 24, 2026.');
    expect(copy.indexOf('## Before you start')).toBeLessThan(copy.indexOf('Soften an onion'));
    expect(copy.indexOf('## Method')).toBeLessThan(copy.indexOf('## Made it?'));
    expect(copy).toContain('Tagged eggs, one pan.');
    expect(copy).not.toContain('{%');
  });

  test('the template is no page: no address, no place in the sitemap or in llms.txt', () => {
    expect(existsSync(path.join(root, 'dist/recipes/_template'))).toBe(false);
    expect(built('sitemap.xml')).not.toContain('_template');
    expect(built('sitemap.xml')).toContain('/recipes/shakshuka/');
    expect(built('llms.txt')).not.toContain('_template');
  });

  test('a page that is no entry is drawn as before', () => {
    expect(main(built('recipes/index.html'))).toContain('<h1 id="recipes">Recipes</h1>');
    expect(main(built('recipes/index.html'))).toContain('Shakshuka');
    expect(main(built('index.html'))).not.toContain('Made it?');
  });
});
