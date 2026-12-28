import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, test } from 'vitest';
import { checkPage } from '../src/check/page.js';
import { isShownOnly, listChanges, listOf, listsFrom, listsIn } from '../src/lists.js';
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
    ['a name that is no folder', { 'My Drinks': { pages: true } }, 'the list "My Drinks" needs a name that is a folder in content/.'],
    ['no word on pages', { drinks: { fields: {} } }, 'the list "drinks" needs "pages".'],
    ['a setting it doesn’t have', { drinks: { pages: true, sort: 'title' } }, 'the list "drinks" has "sort", which isn\'t a setting of a list.'],
    ['a field with no type', { drinks: { pages: true, fields: { serves: {} } } }, 'the field "serves" of the list "drinks" needs a "type".'],
    ['a field every page has', { drinks: { pages: true, fields: { title: { type: 'string' } } } }, 'the list "drinks" has a field named "title", which every page already has.'],
    ['a group inside a group', { drinks: { pages: true, fields: { parts: { fields: { inner: { fields: { deep: { type: 'string' } } } } } } } }, 'the field "inner" of the field "parts" of the list "drinks" is a group inside a group.'],
    ['values that are no list', { drinks: { pages: true, fields: { kind: { type: 'string', values: 'hot' } } } }, 'the "values" of the field "kind" of the list "drinks" must be a list of text or numbers, with at least one.'],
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
    expect(checkPage(person('# Dana Okafor\n\nDana tests each recipe.'), 'content/team/dana.mdoc', settings).map(({ line, message }) => `${line} ${message}`)).toEqual(["7 This entry is shown inside a list, and has a '# ' heading."]);
  });
});

describe('a change to the lists, in the statement', () => {
  const before = { drinks: { pages: true, fields: { serves: {}, kind: {} } } };

  test('a new list is named, with its folder, its fields and whether its entries have pages', () => {
    expect(listChanges({}, listsIn(root))).toEqual([
      '- **The list `drinks` is new.** Every file in `content/drinks/` is one entry. Each entry gets a page of its own. Its fields: `serves`, `minutes`, `kind`, `tags`, `ingredients`.',
      '- **The list `team` is new.** Every file in `content/team/` is one entry. Its entries are only shown where a page shows the list. Its fields: `role`.',
    ]);
  });

  test('a field that comes or goes, pages turned off, and a list taken away are each said', () => {
    expect(listChanges(before, { drinks: { pages: false, fields: { serves: {}, minutes: {} } } })).toEqual([
      '- **The list `drinks` changed whether its entries have pages.** Its entries are only shown where a page shows the list now, so addresses under `/drinks/` stop working.',
      '- The list `drinks` gained the field `minutes`.',
      '- The list `drinks` lost the field `kind`. An entry that still sets it fails the check.',
    ]);
    expect(listChanges(before, {})).toEqual(['- **The list `drinks` is gone.** The files in `content/drinks/` are pages like any other now.']);
    expect(listChanges(before, before)).toEqual([]);
  });

  test('the lines are in the statement under a heading of their own', () => {
    const said = statement({ changed: ['carapace.settings.json'], pages: 3, errors: 0, warnings: 0, problems: [], lists: listChanges({}, { team: { pages: false } }) });
    expect(said).toContain('### The site’s lists of things\n\n- **The list `team` is new.**');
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
});
