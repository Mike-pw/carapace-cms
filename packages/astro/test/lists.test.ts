import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, test } from 'vitest';
import { checkPage } from '../src/check/page.js';
import { blockPageSource } from '../src/block-page.js';
import { check } from '../src/check/index.js';
import { entriesMarkdown, inOrder, isShownOnly, labelOf, listChanges, listOf, listsFrom, listsIn, pagedBlock, partAddress, partsOf, readEntries, shown, showNames } from '../src/lists.js';
import { registry } from '../src/registry/index.js';
import { withSettingsFile } from '../src/settings-file.js';
import { settingsFrom } from '../src/settings.js';
import { statement } from '../src/statement.js';

/** Lists of things (step 18): a folder of entries, held to the fields the settings give the list. */

const root = path.join(import.meta.dirname, 'fixtures/lists');
const settings = settingsFrom(withSettingsFile(root, {}));
const taken = ['title', 'description'];

describe('a list in the settings', () => {
  test('is read with its fields: one value, several, and a group', () => {
    expect(Object.keys(settings.lists)).toEqual(['drinks', 'team']);
    expect(settings.lists.drinks?.pages).toBe(true);
    expect(settings.lists.team?.pages).toBe(false);
    expect(Object.keys(settings.lists.drinks?.fields ?? {})).toEqual(['serves', 'minutes', 'kind', 'tags', 'ingredients']);
    expect(Object.keys(settings.lists.drinks?.fields.ingredients?.fields ?? {})).toEqual(['amount', 'unit', 'name']);
  });

  test('a site with none has none', () => {
    expect(settingsFrom().lists).toEqual({});
    expect(listsFrom(undefined, taken)).toEqual({});
  });

  const refused = (lists: unknown): string => {
    try {
      listsFrom(lists, taken);
      return '';
    } catch (error) {
      return (error as Error).message;
    }
  };

  test.each([
    ['a name that is no folder', { 'My Drinks': { pages: true } }, 'the collection "My Drinks" needs a name that is a folder in content/.'],
    ['no word on pages', { drinks: { fields: {} } }, 'the collection "drinks" needs "pages".'],
    ['a setting it doesn’t have', { drinks: { pages: true, sort: 'title' } }, 'the collection "drinks" has "sort", which isn\'t a setting of a collection.'],
    ['a field with no type', { drinks: { pages: true, fields: { serves: {} } } }, 'the field "serves" of the collection "drinks" needs a "type".'],
    ['a field every page has', { drinks: { pages: true, fields: { title: { type: 'string' } } } }, 'the collection "drinks" has a field named "title", which every page already has.'],
    ['a group inside a group', { drinks: { pages: true, fields: { parts: { fields: { inner: { fields: { deep: { type: 'string' } } } } } } } }, 'the field "inner" of the field "parts" of the collection "drinks" is a group inside a group.'],
    ['values that are no list', { drinks: { pages: true, fields: { kind: { type: 'string', values: 'hot' } } } }, 'the "values" of the field "kind" of the collection "drinks" must be a list of text or numbers, with at least one.'],
  ])('%s is refused, with the file and a fix', (_, lists, message) => {
    expect(refused(lists)).toMatch(new RegExp(`^carapace\\.settings\\.json: ${message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n  fix: \\S`));
  });
});

describe('which files are entries', () => {
  test('every file in the list’s folder but its own index', () => {
    expect(listOf('content/drinks/hot-toddy.mdoc', settings.lists)).toBe('drinks');
    expect(listOf('drinks/hot-toddy', settings.lists)).toBe('drinks');
    expect(listOf('content/drinks/index.mdoc', settings.lists)).toBeUndefined();
    expect(listOf('content/about.mdoc', settings.lists)).toBeUndefined();
    expect(listOf('content/guides/brakes.mdoc', settings.lists)).toBeUndefined();
  });

  test('an entry has no page of its own only when its list says so', () => {
    expect(isShownOnly('team/dana', settings.lists)).toBe(true);
    expect(isShownOnly('drinks/hot-toddy', settings.lists)).toBe(false);
    expect(isShownOnly('team/index', settings.lists)).toBe(false);
  });
});

describe('an entry, in the check', () => {
  const entry = (metadata: string): string => `---\ntitle: Hot toddy\ndescription: Whisky, honey and lemon in hot water, for a cold night or a sore throat.\n${metadata}\n---\n\n# Hot toddy\n\nWarm the glass.\n`;
  const good = 'serves: 1\nkind: hot\ningredients:\n  - amount: 50\n    unit: ml\n    name: whisky';
  const said = (metadata: string, file = 'content/drinks/hot-toddy.mdoc') => checkPage(entry(metadata), file, settings).map(({ file: where, line, message, fix }) => ({ where, line, message, fix }));

  test('the ten drinks and the two people of the fixture pass', () => {
    for (const folder of ['drinks', 'team']) {
      for (const name of readdirSync(path.join(root, 'content', folder))) {
        const file = `content/${folder}/${name}`;
        expect(checkPage(readFileSync(path.join(root, file), 'utf8'), file, settings), file).toEqual([]);
      }
    }
    expect(readdirSync(path.join(root, 'content/drinks')).filter((name) => name !== 'index.mdoc')).toHaveLength(10);
  });

  test('a wrong type, a missing field and a field outside the list are three problems, each with its file, line and fix', () => {
    // serves is text, kind is missing, and glass is not a field of the list.
    expect(said('serves: one\nglass: tall\ningredients:\n  - name: whisky')).toEqual([
      { where: 'content/drinks/hot-toddy.mdoc', line: 1, message: "The metadata needs 'kind'.", fix: 'Add a line between the --- lines, like this: kind: hot' },
      { where: 'content/drinks/hot-toddy.mdoc', line: 4, message: "Metadata field 'serves' must be a number.", fix: 'Write it like this: serves: 4' },
      { where: 'content/drinks/hot-toddy.mdoc', line: 5, message: "The metadata has no field 'glass'.", fix: expect.stringContaining('Remove it. The fields are: ') },
    ]);
  });

  test('a problem inside a group names the item and has the item’s line', () => {
    expect(said('serves: 1\nkind: hot\ningredients:\n  - amount: 50\n    unit: ml\n    name: whisky\n  - amount: 2\n    unit: cups\n    name: honey')).toEqual([
      { where: 'content/drinks/hot-toddy.mdoc', line: 11, message: "'ingredients', item 2: 'unit' must be one of: ml, g, tsp, whole.", fix: 'Write it like this: unit: ml' },
    ]);
    expect(said('serves: 1\nkind: hot\ningredients:\n  - amount: 50\n    unit: ml')).toEqual([
      { where: 'content/drinks/hot-toddy.mdoc', line: 7, message: "'ingredients', item 1 needs 'name'.", fix: 'Add it to that item, like this: name: Text' },
    ]);
    expect(said('serves: 1\nkind: hot\ningredients:\n  - amount: 50\n    nmae: whisky\n    name: whisky')).toEqual([
      { where: 'content/drinks/hot-toddy.mdoc', line: 8, message: "'ingredients', item 1 has no field 'nmae'.", fix: 'Remove it. The fields are: amount, unit, name.' },
    ]);
  });

  test('a field that takes several is a list, and each one is held to the type', () => {
    expect(said(`${good}\ntags:\n  - quick\n  - 5`)).toEqual([{ where: 'content/drinks/hot-toddy.mdoc', line: 12, message: "'tags', item 2 must be text.", fix: 'Write the field like this:\ntags:\n  - Text' }]);
    expect(said(`${good}\ntags: quick`).map(({ line, message }) => `${line} ${message}`)).toEqual(["10 Metadata field 'tags' must be a list, each text."]);
  });

  test('a page that is not an entry can’t use a list’s fields', () => {
    expect(said(good, 'content/about.mdoc').map(({ message }) => message)).toEqual(["The metadata has no field 'serves'.", "The metadata has no field 'kind'.", "The metadata has no field 'ingredients'."]);
  });

  test('an entry with no page of its own needs no top heading, and may not have one', () => {
    const person = (body: string): string => `---\ntitle: Dana Okafor\ndescription: Dana is the founder and has made every drink on the site at least twice.\nrole: Founder\n---\n\n${body}\n`;
    expect(checkPage(person('Dana tests each recipe at home.'), 'content/team/dana.mdoc', settings)).toEqual([]);
    expect(checkPage(person('# Dana Okafor\n\nDana tests each recipe.'), 'content/team/dana.mdoc', settings).map(({ line, message }) => `${line} ${message}`)).toEqual(['7 This entry is shown inside a collection, and has a heading.']);
  });

  test('an entry with no page of its own holds words only: a heading of any level or a block is an error', () => {
    const person = (body: string): string => `---\ntitle: Dana Okafor\ndescription: Dana is the founder and has made every drink on the site at least twice.\nrole: Founder\n---\n\n${body}\n`;
    const said = (body: string): string[] => checkPage(person(body), 'content/team/dana.mdoc', settings).map(({ line, level, message }) => `${line} ${level} ${message}`);
    // Two entries with the same heading would put one id on the page twice.
    expect(said('Dana tests each recipe.\n\n## Contact\n\nBy post.')).toEqual(['9 error This entry is shown inside a collection, and has a heading.']);
    // A list inside its own entry would never end, and a media block would look for its file beside the wrong page.
    expect(said('{% collection from="team" /%}')).toEqual(["7 error This entry is shown inside a collection, and holds the block 'collection'."]);
    expect(said('{% callout %}\nAway in July.\n{% /callout %}')).toEqual(["7 error This entry is shown inside a collection, and holds the block 'callout'."]);
    expect(said('Dana **tests** each recipe, [at home](https://example.com/).\n\n- One\n- Two')).toEqual([]);
    // The same in an entry with a page is fine.
    expect(checkPage(`---\ntitle: Hot toddy\ndescription: Whisky, honey and lemon in hot water, for a cold night or a sore throat.\nserves: 1\nkind: hot\ningredients:\n  - name: whisky\n---\n\n# Hot toddy\n\n## Method\n\n{% callout %}\nHot.\n{% /callout %}\n`, 'content/drinks/hot-toddy.mdoc', settings)).toEqual([]);
  });
});

describe('a change to the lists, in the statement', () => {
  const before = { drinks: { pages: true, fields: { serves: {}, kind: {} } } };

  test('a new list is named, with its folder, its fields and whether its entries have pages', () => {
    expect(listChanges({}, listsIn(root))).toEqual([
      '- **The collection `drinks` is new.** Every file in `content/drinks/` is one entry. Each entry gets a page of its own. Its fields: `serves`, `minutes`, `kind`, `tags`, `ingredients`.',
      '- **The collection `team` is new.** Every file in `content/team/` is one entry. Its entries are only shown where a page shows the collection. Its fields: `role`.',
    ]);
  });

  test('a field that comes or goes, pages turned off, and a list taken away are each said', () => {
    expect(listChanges(before, { drinks: { pages: false, fields: { serves: {}, minutes: {} } } })).toEqual([
      '- **The collection `drinks` changed whether its entries have pages.** Its entries are only shown where a page shows the collection now, so addresses under `/drinks/` stop working.',
      '- The collection `drinks` gained the field `minutes`.',
      '- The collection `drinks` lost the field `kind`. An entry that still sets it fails the check.',
    ]);
    expect(listChanges(before, {})).toEqual(['- **The collection `drinks` is gone.** The files in `content/drinks/` are pages like any other now.']);
    expect(listChanges(before, before)).toEqual([]);
  });

  test('the lines are in the statement under a heading of their own', () => {
    const said = statement({ changed: ['carapace.settings.json'], pages: 3, errors: 0, warnings: 0, problems: [], lists: listChanges({}, { team: { pages: false } }) });
    expect(said).toContain('### The site’s collections\n\n- **The collection `team` is new.**');
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('the lists fixture, built', () => {
  beforeAll(async () => {
    rmSync(path.join(root, 'dist'), { recursive: true, force: true });
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The lists fixture didn't build.\n${stdout}${stderr}`);
    }
  }, 240_000);

  test('each entry of a list with pages has a page at the address its file gives it', () => {
    for (const name of ['hot-toddy', 'mulled-wine', 'hot-buttered-rum']) expect(existsSync(path.join(root, 'dist/drinks', name, 'index.html')), name).toBe(true);
    expect(readFileSync(path.join(root, 'dist/drinks/hot-toddy/index.html'), 'utf8')).toContain('<h1 id="hot-toddy">Hot toddy</h1>');
  });

  test('an entry of a list with no pages has none, and the folder’s own page is still a page', () => {
    expect(existsSync(path.join(root, 'dist/team'))).toBe(false);
    expect(existsSync(path.join(root, 'dist/drinks/index.html'))).toBe(true);
  });

  const page = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');

  test('a page that shows a list has every entry in its HTML, by title, each a link to the entry’s page', () => {
    const html = page('drinks/index.html');
    const links = [...html.matchAll(/<a class="card card-plain card-span-1 entry" href="([^"]+)">\s*<h2[^>]*>([^<]+)<\/h2>/g)].map(([, href, title]) => `${href} ${title}`);
    expect(links).toHaveLength(10);
    expect(links.slice(0, 3)).toEqual(['/drinks/cranberry-spritz/ Cranberry spritz', '/drinks/eggnog/ Eggnog', '/drinks/hot-buttered-rum/ Hot buttered rum']);
    // By title, not by file name: chai.mdoc is 'Masala chai'.
    expect(links[6]).toBe('/drinks/chai/ Masala chai');
    expect(html).toContain('<div class="grid grid-3 entries">');
    // No script draws it, and none is sent.
    expect(html).not.toMatch(/<script(?![^>]*application\/ld\+json)/);
  });

  test('the fields it was asked to show are there, under the list’s own labels, and a date when the entry has one', () => {
    const html = page('drinks/index.html').replace(/\s+/g, ' ');
    expect(html).toContain('<dt>Serves</dt>');
    expect(html).toContain('<dt>Takes (minutes)</dt>');
    expect(html).toMatch(/<dt>Ingredients<\/dt> ?<dd> ?<ul> ?<li>100 ml cranberry juice<\/li>/);
    // Not asked for, so not shown.
    expect(html).not.toContain('<dt>Kind</dt>');
    expect(html.match(/<time /g)).toHaveLength(1);
    expect(html).toContain('<time datetime="2026-12-01">December 1, 2026</time>');
  });

  test('an entry with no page of its own is drawn whole where its list is shown, and links nowhere', () => {
    const html = page('index.html').replace(/\s+/g, ' ');
    expect(html).toContain('<div class="grid grid-2 entries">');
    expect(html).toMatch(/<div class="card card-plain card-span-1 entry"> ?<h3[^>]*>Dana Okafor<\/h3>/);
    expect(html).toContain('<dt>Role</dt>');
    expect(html).toContain('Dana Okafor tests each recipe at home.');
    expect(html).not.toContain('href="/team/');
  });

  describe('a list split over pages', () => {
    const cards = (file: string): string[] => [...page(file).matchAll(/<a class="card card-plain card-span-1 entry" href="\/drinks\/([^"]+)\/">/g)].map(([, name]) => name ?? '');

    test('is a real page for each share of it, at the page’s address and then by number', () => {
      expect(cards('menu/index.html')).toEqual(['cranberry-spritz', 'eggnog', 'hot-buttered-rum', 'hot-chocolate']);
      expect(cards('menu/2/index.html')).toEqual(['hot-toddy', 'irish-coffee', 'chai', 'mulled-cider']);
      expect(cards('menu/3/index.html')).toEqual(['mulled-wine', 'snowball']);
      expect(existsSync(path.join(root, 'dist/menu/4'))).toBe(false);
    });

    test('has a row of links under it: the page before, each page by number, the page after, and no script', () => {
      const row = (file: string): string => /<nav class="pages".*?<\/nav>/s.exec(page(file))?.[0] ?? '';
      expect(row('menu/2/index.html')).toBe(
        '<nav class="pages" aria-label="Pages"><a class="pages-step" rel="prev" href="/menu/">Previous</a><ol><li><a href="/menu/" aria-label="Page 1">1</a></li><li><a href="/menu/2/" aria-current="page" aria-label="Page 2">2</a></li><li><a href="/menu/3/" aria-label="Page 3">3</a></li></ol><a class="pages-step" rel="next" href="/menu/3/">Next</a></nav>',
      );
      // The first has no page before it, and the last none after.
      expect(row('menu/index.html')).not.toContain('rel="prev"');
      expect(row('menu/3/index.html')).not.toContain('rel="next"');
      expect(page('menu/2/index.html')).not.toMatch(/<script(?![^>]*application\/ld\+json)/);
      // A list on one page has no row.
      expect(page('drinks/index.html')).not.toContain('class="pages"');
    });

    test('a later page says which it is in its title and description, and is its own address to a search engine', () => {
      const second = page('menu/2/index.html');
      expect(second).toContain('<title>The menu (Page 2) | Winter Drinks</title>');
      expect(second).toContain('for a visitor who pages through them. (Page 2)">');
      expect(second).toContain('<link rel="canonical" href="https://drinks.example/menu/2/">');
      expect(page('menu/index.html')).toContain('<title>The menu | Winter Drinks</title>');
      expect(page('sitemap.xml')).toContain('<loc>https://drinks.example/menu/3/</loc>');
    });

    test('the Markdown copy is one file with every entry, and each page points to it', () => {
      expect(page('menu/index.md').match(/^## \[/gm)).toHaveLength(10);
      expect(existsSync(path.join(root, 'dist/menu/2/index.md'))).toBe(false);
      expect(page('menu/2/index.html')).toContain('<link rel="alternate" type="text/markdown" href="/menu/index.md">');
      // The list for AI tools names the page once.
      expect(page('llms.txt').match(/\/menu\//g)).toHaveLength(1);
    });
  });

  test('the Markdown copy of the page has the same entries, in the same order, with the same words', () => {
    const copy = page('drinks/index.md');
    expect([...copy.matchAll(/^## \[([^\]]+)\]\(([^)]+)\)$/gm)].map(([, title, href]) => `${title} ${href}`).slice(0, 2)).toEqual(['Cranberry spritz /drinks/cranberry-spritz/', 'Eggnog /drinks/eggnog/']);
    expect(copy.match(/^## \[/gm)).toHaveLength(10);
    expect(copy).toContain('- Takes (minutes): 3');
    expect(copy).toContain('- Ingredients:\n  - 100 ml cranberry juice');
    expect(copy).toContain('December 1, 2026');
    expect(page('index.md')).toContain('### Dana Okafor\n\nDana Okafor is the site\'s founder, and has made every drink on it at least twice.\n\n- Role: Founder\n\nDana Okafor tests each recipe at home.');
  });
});

describe('the order of a list, and how many', () => {
  const day = (text: string): Date => new Date(text);
  const entries = [
    { title: 'Mulled wine', date: day('2026-11-02'), order: 2 },
    { title: 'chai', date: day('2026-12-01') },
    { title: 'Eggnog', order: 1 },
    { title: 'Drink 10' },
    { title: 'Drink 2', date: day('2026-12-01'), order: 2 },
  ];
  const titles = (sort?: 'title' | 'newest' | 'order', limit?: number): string[] => inOrder(entries, sort, limit).map(({ title }) => title);

  test('by title is A to Z, whatever the capitals, with 2 before 10', () => {
    expect(titles()).toEqual(['chai', 'Drink 2', 'Drink 10', 'Eggnog', 'Mulled wine']);
  });

  test('newest first puts one with no date last, and the same day goes by title', () => {
    expect(titles('newest')).toEqual(['chai', 'Drink 2', 'Mulled wine', 'Drink 10', 'Eggnog']);
  });

  test('by order is low numbers first, then those with none', () => {
    expect(titles('order')).toEqual(['Eggnog', 'Drink 2', 'Mulled wine', 'chai', 'Drink 10']);
  });

  test('two with the same title go by file, whatever order they came in', () => {
    const pair = [{ id: 'drinks/punch-b', title: 'Punch' }, { id: 'drinks/punch-a', title: 'punch' }];
    expect(inOrder(pair).map(({ id }) => id)).toEqual(['drinks/punch-a', 'drinks/punch-b']);
    expect(inOrder([...pair].reverse(), 'newest').map(({ id }) => id)).toEqual(['drinks/punch-a', 'drinks/punch-b']);
  });

  test('a limit keeps that many from the top, and the list given is left as it was', () => {
    expect(titles('newest', 2)).toEqual(['chai', 'Drink 2']);
    expect(titles('title', 0)).toEqual([]);
    expect(entries[0]?.title).toBe('Mulled wine');
  });
});

describe('a field, as a page shows it', () => {
  const fields = settings.lists.drinks?.fields ?? {};

  test('its label is the one the list gives it, or its name made readable', () => {
    expect(labelOf('minutes', fields.minutes ?? {})).toBe('Takes (minutes)');
    expect(labelOf('serves', fields.serves ?? {})).toBe('Serves');
    expect(labelOf('cookTime', { type: 'number' })).toBe('Cook time');
  });

  test('one value is text, several are joined, and a group of several is a line each', () => {
    expect(shown({ type: 'number' }, 4)).toBe('4');
    expect(shown({ type: 'string', many: true }, ['quick', 'party'])).toBe('quick, party');
    expect(shown(fields.ingredients ?? {}, [{ amount: 50, unit: 'ml', name: 'whisky' }, { name: 'honey' }])).toEqual(['50 ml whisky', 'honey']);
    expect(shown({ type: 'date' }, new Date('2026-12-01'))).toBe('2026-12-01');
    expect(shown({ type: 'boolean' }, true)).toBe('✓');
  });

  test('a value the entry leaves out shows nothing', () => {
    expect(shown({ type: 'number' }, undefined)).toBe('');
    expect(shown({ type: 'boolean' }, false)).toBe('');
    expect(shown(fields.ingredients ?? {}, undefined)).toBe('');
  });

  test('the names to show are split at the commas', () => {
    expect(showNames('serves, minutes ,kind')).toEqual(['serves', 'minutes', 'kind']);
    expect(showNames(undefined)).toEqual([]);
  });
});

describe('the collection block, in the check', () => {
  const page = (block: string): string => `---\ntitle: Drinks\ndescription: Every drink on the site, hot and cold, with how many it serves and how long it takes.\n---\n\n# Drinks\n\n${block}\n`;
  const said = (block: string, with_ = settings) => checkPage(page(block), 'content/all.mdoc', with_).map(({ line, level, message, fix }) => ({ line, level, message, fix }));

  test('a list the site has, with fields it has, passes', () => {
    expect(said('{% collection from="drinks" show="serves, minutes" sort="newest" limit=3 columns=2 /%}')).toEqual([]);
  });

  test('a list the site doesn’t have is an error that names the ones it has', () => {
    expect(said('{% collection from="drink" /%}')).toEqual([
      { line: 8, level: 'error', message: "The site has no collection named 'drink'. Its collections are: drinks, team.", fix: expect.stringMatching(/^Did you mean 'drinks'\? Use one of those names\. To make a new collection, add it to carapace\.settings\.json/) },
    ]);
  });

  test('on a site with no lists, the fix says how to make one', () => {
    expect(said('{% collection from="drinks" /%}', settingsFrom())).toEqual([{ line: 8, level: 'error', message: "The site has no collection named 'drinks'.", fix: expect.stringMatching(/^The site has no collections yet\. To make one, add it to carapace\.settings\.json: "collections": \{ "drinks"/) }]);
  });

  test('a field to show that the list lacks is an error that names the list’s fields', () => {
    expect(said('{% collection from="drinks" show="serves, minuts, title" /%}')).toEqual([
      { line: 8, level: 'error', message: "The collection 'drinks' has no field 'minuts' to show.", fix: expect.stringMatching(/^Did you mean 'minutes'\? Its fields are: serves, minutes, kind, tags, ingredients\. The title/) },
      { line: 8, level: 'error', message: "The collection 'drinks' has no field 'title' to show.", fix: expect.stringContaining('are always shown, so leave those out.') },
    ]);
  });

  test('a limit below 1, or one that is no whole number, is an error', () => {
    expect(said('{% collection from="drinks" limit=0 /%}')).toEqual([{ line: 8, level: 'error', message: "'limit' must be a whole number, 1 or more.", fix: 'Write it like limit=3, or take it out to show every entry.' }]);
    expect(said('{% collection from="drinks" limit=2.5 /%}').map(({ message }) => message)).toEqual(["'limit' must be a whole number, 1 or more."]);
  });

  test('a list split over pages: the number is 1 or more, never with a limit, and one such list to a page', () => {
    expect(said('{% collection from="drinks" perPage=4 /%}')).toEqual([]);
    expect(said('{% collection from="drinks" perPage=0 /%}').map(({ message }) => message)).toEqual(["'perPage' must be a whole number, 1 or more."]);
    expect(said('{% collection from="drinks" perPage=4 limit=8 /%}').map(({ message }) => message)).toEqual(["'collection' has both 'limit' and 'perPage'."]);
    expect(said('{% collection from="drinks" perPage=4 /%}\n\n{% collection from="team" perPage=1 /%}')).toEqual([
      { line: 10, level: 'error', message: "This page splits two collections over pages, and a page's address can count only one.", fix: "Take 'perPage' off one of them, or show it on a page of its own." },
    ]);
    // A second list that is whole is fine.
    expect(said('{% collection from="drinks" perPage=4 /%}\n\n{% collection from="team" /%}')).toEqual([]);
  });

  test('a sort, a column count or a heading level outside the block’s own is refused', () => {
    expect(said('{% collection from="drinks" sort="random" columns=5 heading=4 /%}').map(({ level }) => level)).toEqual(['error', 'error', 'error']);
  });
});

describe('a list, read for the Markdown copy', () => {
  test('every entry is read from disk with its fields, and the folder’s own page is not one', () => {
    const drinks = readEntries(root, 'drinks', settings.lists);
    expect(drinks).toHaveLength(10);
    expect(drinks[0]).toMatchObject({ id: 'drinks/chai', title: 'Masala chai' });
    expect(drinks.find(({ id }) => id === 'drinks/hot-toddy')?.date?.toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(readEntries(root, 'cakes', settings.lists)).toEqual([]);
  });

  test('a draft is left out, a folder’s index is at the folder’s address, and a date is the day Astro reads', () => {
    const site = mkdtempSync(path.join(tmpdir(), 'carapace-lists-'));
    try {
      const entry = (file: string, metadata: string): void => {
        mkdirSync(path.dirname(path.join(site, 'content', file)), { recursive: true });
        writeFileSync(path.join(site, 'content', file), `---\ntitle: ${file}\ndescription: An entry.\n${metadata}\n---\n\n# ${file}\n`);
      };
      entry('events/index.mdoc', '');
      entry('events/fair.mdoc', 'date: 2026-07-10 20:00:00\nends: 2026-07-11');
      entry('events/later/index.mdoc', 'date: 2026-08-01');
      entry('events/hidden.mdoc', 'draft: true');
      const events = readEntries(site, 'events', { events: { pages: true, fields: { ends: { type: 'date' } } } });
      expect(events.map(({ id }) => id)).toEqual(['events/fair', 'events/later']);
      // With no zone it is UTC, as in Astro, whatever the clock of the machine that builds.
      expect(events[0]?.date?.toISOString()).toBe('2026-07-10T20:00:00.000Z');
      expect(events[0]?.data.ends).toBeInstanceOf(Date);
    } finally {
      rmSync(site, { recursive: true, force: true });
    }
  });

  const lists = {
    drinks: {
      fields: settings.lists.drinks?.fields ?? {},
      entries: [
        { title: 'Hot *toddy*', description: 'Whisky and honey.', href: '/drinks/hot-toddy/', date: new Date('2026-12-01'), data: { serves: 1, tags: ['quick'] } },
        { title: 'Chai', description: 'Spiced tea.', href: '/drinks/chai/', data: { serves: 2 } },
      ],
    },
  };

  test('each entry is under its title, with its date, description and the fields asked for', () => {
    expect(entriesMarkdown(lists, 'en', { from: 'drinks', show: 'serves, tags', sort: 'title', heading: 2 })).toBe(
      '## [Chai](/drinks/chai/)\n\nSpiced tea.\n\n- Serves: 2\n\n## [Hot \\*toddy\\*](/drinks/hot-toddy/)\n\nDecember 1, 2026\n\nWhisky and honey.\n\n- Serves: 1\n- Tags: quick',
    );
  });

  test('the limit, the order and the heading level are the block’s', () => {
    expect(entriesMarkdown(lists, 'en', { from: 'drinks', sort: 'newest', limit: 1, heading: 3 })).toBe('### [Hot \\*toddy\\*](/drinks/hot-toddy/)\n\nDecember 1, 2026\n\nWhisky and honey.');
    expect(entriesMarkdown(lists, 'en', { from: 'cakes' })).toBe('');
    // A language tag the check lets through and the runtime refuses: the date is written plainly.
    expect(entriesMarkdown(lists, 'en-a1', { from: 'drinks', sort: 'newest', limit: 1, heading: 3 })).toContain('\n\n2026-12-01\n\n');
  });
});

describe('the page of every block', () => {
  test('shows the site’s first list in place of the example’s, or says the site has none', () => {
    expect(blockPageSource(registry, [], ['team', 'drinks'])).toContain('## collection\n\n' + registry.collection?.description + '\n\n{% collection from="team" /%}\n');
    expect(blockPageSource(registry, [])).toContain('*This site has no collection yet. Add one under `collections` in `carapace.settings.json` and it shows here.*');
    expect(blockPageSource(registry, [])).not.toContain('{% entries');
  });
});

describe('a list split over pages, in numbers', () => {
  test('the block that splits a page is found in its source, and one in a code sample is not', () => {
    expect(pagedBlock('# Drinks\n\n{% collection from="drinks" perPage=4 /%}\n')).toEqual({ from: 'drinks', perPage: 4, line: 3 });
    expect(pagedBlock('# Drinks\n\n{% collection from="drinks" /%}\n')).toBeUndefined();
    expect(pagedBlock('# Drinks\n\n```markdoc {% process=false %}\n{% collection from="drinks" perPage=4 /%}\n```\n')).toBeUndefined();
  });

  test('ten entries, four to a page, is three pages, and none is still one', () => {
    expect(partsOf(10, 4)).toBe(3);
    expect(partsOf(8, 4)).toBe(2);
    expect(partsOf(0, 4)).toBe(1);
  });

  test('the first page is the page’s own address, and the rest add their number', () => {
    expect(partAddress('/drinks/', 1)).toBe('/drinks/');
    expect(partAddress('/drinks/', 3)).toBe('/drinks/3/');
    expect(partAddress('/', 2)).toBe('/2/');
  });

  test('a page whose address is a number beside a split list is an error, since the list uses that address', () => {
    const site = mkdtempSync(path.join(tmpdir(), 'carapace-parts-'));
    try {
      const write = (file: string, text: string): void => {
        mkdirSync(path.dirname(path.join(site, file)), { recursive: true });
        writeFileSync(path.join(site, file), text);
      };
      const body = (title: string, rest: string): string => `---\ntitle: ${title}\ndescription: A page of the site that is here for the test of a list split over pages.\n---\n\n# ${title}\n\n${rest}\n`;
      write('content/site.json', JSON.stringify({ name: 'Events', setup: false }));
      write('carapace.settings.json', JSON.stringify({ collections: { events: { pages: true } } }));
      write('content/events/index.mdoc', body('Events', '{% collection from="events" perPage=2 /%}'));
      write('content/events/fair.mdoc', body('Fair', 'In July.'));
      write('content/events/2.mdoc', body('Second', 'In August.'));
      write('content/about/2.mdoc', body('About two', 'Not beside a list.'));
      const found = check(site, settingsFrom(withSettingsFile(site, {}))).problems.filter(({ message }) => message.includes('later page'));
      expect(found).toEqual([
        { level: 'error', file: 'content/events/2.mdoc', line: 1, message: "This page's address is one that content/events/index.mdoc uses for a later page of its collection.", fix: 'Give the file a name that is not only a number.' },
      ]);
    } finally {
      rmSync(site, { recursive: true, force: true });
    }
  });
});
