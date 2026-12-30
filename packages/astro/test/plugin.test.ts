import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { check, checkBuilt, checkPage, withoutRepeats } from '../src/check/index.js';
import { pages } from '../src/content.js';
import carapace, { registry, type Block, type CarapacePlugin, type Site } from '../src/index.js';
import carapaceMarkdoc from '../src/markdoc/index.js';
import { settingsFrom } from '../src/settings.js';
import { packageVersion, versionFile } from '../src/version.js';

const pullquote: Block = {
  description: 'A line someone said, set apart from the text.',
  useWhen: 'One sentence from a named person should stand out.',
  attributes: {
    by: { type: 'string', description: 'Who said it.', required: true },
    size: { type: 'string', description: 'How big it is set.', required: false, values: ['normal', 'large'], default: 'normal' },
  },
  children: 'flow',
  example: '{% pullquote by="Dana" %}\nIt builds in a second.\n{% /pullquote %}',
  markdown: ({ by }, children) => `${children.join('\n\n')}\n\n${String(by)}`,
  behaviour: null,
  component: './src/blocks/Pullquote.astro',
};

/** A plugin with one of each: a metadata field, a block and a check. */
const reviews = (level: 'error' | 'warn' = 'warn'): CarapacePlugin => ({
  name: 'reviews',
  schema: { owner: { type: 'string', description: 'Who keeps the page up to date.', example: 'owner: Dana' } },
  components: { pullquote },
  check: (site) =>
    site.built
      ? []
      : site.pages
          .filter(({ data }) => data.owner === undefined)
          .map(({ file }) => ({
            level,
            file,
            line: 1,
            message: 'The page has no owner.',
            fix: 'Add a line between the --- lines, like this: owner: Dana',
          })),
});

// In canonical form, as carapace format writes it, so the format check has nothing to say.
const page = (frontmatter: string, body = ''): string =>
  `---\ntitle: Opening hours\ndescription: When the shop is open.\n${frontmatter}---\n\n# Opening hours\n${body && `\n${body}`}`;
const found = (source: string, plugin: CarapacePlugin): string[] =>
  checkPage(source, 'content/index.mdoc', settingsFrom({ plugins: [plugin] })).map(({ line, message }) => `${line}: ${message}`);

/** A site on disk, with these pages in content/, and the version file every site has. */
function site(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-'));
  for (const [file, source] of Object.entries({ [versionFile]: `${packageVersion}\n`, ...files })) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), source);
  }
  return root;
}

// The integration shares its settings with the other two config files. Each test leaves the defaults behind.
afterEach(() => void carapace());

describe('a metadata field from a plugin', () => {
  test('is accepted, where without the plugin it is refused', () => {
    const source = page('owner: Dana\n');
    expect(found(source, reviews())).toEqual([]);
    expect(checkPage(source, 'content/index.mdoc').map(({ message }) => message)).toEqual(["The metadata has no field 'owner'."]);
  });

  test('has its type checked, and the fix is the plugin’s own example', () => {
    expect(checkPage(page('owner: 3\n'), 'content/index.mdoc', settingsFrom({ plugins: [reviews()] }))).toEqual([
      {
        level: 'error',
        file: 'content/index.mdoc',
        line: 4,
        message: "Metadata field 'owner' must be text.",
        fix: 'Write it like this: owner: Dana',
      },
    ]);
  });

  test('can be required, be one of a list, be a date, a number, true or false, or a link', () => {
    const plugin: CarapacePlugin = {
      name: 'fields',
      schema: {
        owner: { type: 'string', description: 'Who keeps the page up to date.', required: true, example: 'owner: Dana' },
        status: { type: 'string', description: 'Where the page is.', values: ['new', 'reviewed'], example: 'status: reviewed' },
        reviewed: { type: 'date', description: 'When it was last read through.', example: 'reviewed: 2026-12-23' },
        weight: { type: 'number', description: 'Where it sits in a list.', example: 'weight: 2' },
        pinned: { type: 'boolean', description: 'Kept at the top of a list.', example: 'pinned: true' },
        canonical: { type: 'url', description: 'The address of the original.', example: 'canonical: https://example.com/original/' },
      },
    };
    const all = 'owner: Dana\nstatus: reviewed\nreviewed: 2026-12-23\nweight: 2\npinned: true\ncanonical: https://example.com/original/\n';
    expect(found(page(all), plugin)).toEqual([]);
    expect(found(page(''), plugin)).toEqual(["1: The metadata needs 'owner'."]);
    expect(
      found(page('owner: Dana\nstatus: done\nreviewed: soon\nweight: heavy\npinned: maybe\ncanonical: javascript:alert(1)\n'), plugin),
    ).toEqual([
      "5: Metadata field 'status' must be one of: new, reviewed.",
      "6: Metadata field 'reviewed' must be a date.",
      "7: Metadata field 'weight' must be a number.",
      "8: Metadata field 'pinned' must be true or false.",
      "9: Metadata field 'canonical' must be a site path (/about/), a relative path (./photo.jpg) or an http(s) address.",
    ]);
  });

  test('is in the list a wrong field name is answered with', () => {
    expect(checkPage(page('ownr: Dana\n'), 'content/index.mdoc', settingsFrom({ plugins: [reviews()] }))[0]?.fix).toBe(
      "Did you mean 'owner'? Remove it. The fields are: title, description, seoTitle, image, date, updated, draft, noindex, shape, order, sectionLinks, owner.",
    );
  });

  test('reaches the pages collection, which reads the list from carapace({ plugins })', () => {
    // pages() is called in src/content.config.ts, a different file from the one that lists the plugins.
    const shape = (): string[] => {
      const { schema } = pages() as unknown as { schema: (context: { image: () => unknown }) => { shape: object } };
      return Object.keys(schema({ image: () => ({ optional: () => undefined }) }).shape);
    };
    expect(shape()).not.toContain('owner');
    carapace({ plugins: [reviews()] });
    expect(shape()).toContain('owner');
  });
});

describe('a block from a plugin', () => {
  test('is a tag, checked like Carapace’s own: its attributes, its values, and what it needs', () => {
    const body = (tag: string): string => page('', `{% ${tag} %}\nIt builds in a second.\n{% /pullquote %}\n`);
    expect(found(body('pullquote by="Dana" size="large"'), reviews())).toEqual([]);
    expect(checkPage(body('pullquote'), 'content/index.mdoc', settingsFrom({ plugins: [reviews()] }))).toMatchObject([
      { line: 8, message: "'pullquote' needs the attribute 'by'.", fix: 'Add by="..." to the opening tag. Who said it.' },
    ]);
    expect(checkPage(body('pullquote by="Dana" size="huge"'), 'content/index.mdoc', settingsFrom({ plugins: [reviews()] }))).toMatchObject([
      { line: 8, fix: 'Set size to one of: "normal", "large".' },
    ]);
    expect(checkPage(body('pullquote by="Dana" colour="red"'), 'content/index.mdoc', settingsFrom({ plugins: [reviews()] }))).toMatchObject([
      { message: "'pullquote' has no attribute 'colour'.", fix: 'Remove it, or use one of: by, size.' },
    ]);
  });

  test('is not a tag without the plugin, and is in the list of tags with it', () => {
    const source = page('', '{% pullquote by="Dana" %}\nText.\n{% /pullquote %}\n\n{% pulquote %}\nText.\n{% /pulquote %}\n');
    expect(checkPage(source, 'content/index.mdoc').map(({ message }) => message)).toEqual([
      "'pullquote' is not a tag in the registry.",
      "'pulquote' is not a tag in the registry.",
    ]);
    expect(checkPage(source, 'content/index.mdoc', settingsFrom({ plugins: [reviews()] }))).toMatchObject([
      {
        line: 12,
        fix:
          "Did you mean 'pullquote'? Use one of: section, grid, stack, card, embed, callout, button, icon, form, input, figure, details, tab, aside, hero, steps, stat, calc, output, collection, business, quote, badge, gallery, carousel, person, timeline, plan, logos, table, pullquote. " +
          'Or write it as plain Markdown.',
      },
    ]);
  });

  test('reaches the Markdoc preset, with the plugin’s own component', () => {
    // carapaceMarkdoc() is called in markdoc.config.mjs, a different file from the one that lists the plugins.
    expect(carapaceMarkdoc().tags).not.toHaveProperty('pullquote');
    carapace({ plugins: [reviews()] });
    const tags = carapaceMarkdoc().tags ?? {};
    // `body` is a template's, and no block.
    expect(Object.keys(tags)).toEqual([...Object.keys(registry), 'pullquote', 'body']);
    expect(tags.pullquote?.render).toMatchObject({ type: 'local', path: './src/blocks/Pullquote.astro' });
    expect(tags.pullquote?.attributes).toHaveProperty('by');
    // Carapace's own are untouched.
    expect(tags.card?.render).toMatchObject({ type: 'package', path: '@carapace-cms/astro/components/Card.astro' });
  });

  test('a component that is a file of the site has to be there', async () => {
    const integration = carapace({ plugins: [reviews()] });
    const setup = integration.hooks['astro:config:setup'] as unknown as (options: object) => Promise<void>;
    await expect(
     
      setup({ command: 'build', config: { root: new URL(`file://${site({})}/`), security: {} }, injectRoute() {}, updateConfig() {}, addWatchFile() {} }),
    ).rejects.toThrow("The tag 'pullquote' names the component './src/blocks/Pullquote.astro', and there is no file at src/blocks/Pullquote.astro.");
  });
});

describe('a check from a plugin', () => {
  const about = page('owner: Dana\n', 'Text.\n\n## Hours {% #hours %}\n');
  const files = { 'content/index.mdoc': page(''), 'content/about.mdoc': about };

  test('is reported with everything else, in one list, by file and then by line', () => {
    const result = check(site(files), settingsFrom({ plugins: [reviews()] }));
    expect(result.pages).toBe(2);
    expect(result.problems.map(({ level, file, line, message }) => `${file}:${line} ${level} ${message}`)).toEqual([
      "content/about.mdoc:11 error A class or an id can't be set on Markdown.",
      'content/index.mdoc:1 warn The page has no owner.',
    ]);
  });

  test('gets every page, with its metadata as data, and the whole registry', () => {
    let seen: Site | undefined;
    const root = site(files);
    check(root, settingsFrom({ plugins: [reviews(), { name: 'look', check: (given) => ((seen = given), []) }] }));
    expect(seen?.root).toBe(root);
    expect(seen?.built).toBeUndefined();
    expect(seen?.pages.map(({ file, data }) => [file, data.owner])).toEqual([
      ['content/about.mdoc', 'Dana'],
      ['content/index.mdoc', undefined],
    ]);
    expect(seen?.pages[0]?.source).toBe(about);
    expect(Object.keys(seen?.registry ?? {})).toEqual([...Object.keys(registry), 'pullquote']);
  });

  test('runs in config order, after Carapace’s own', () => {
    const order: string[] = [];
    const named = (name: string): CarapacePlugin => ({ name, check: () => (order.push(name), []) });
    // A preset is a plugin list, so a list can sit in the list.
    check(site(files), settingsFrom({ plugins: [named('first'), [named('second'), [named('third')]], named('fourth')] }));
    expect(order).toEqual(['first', 'second', 'third', 'fourth']);
  });

  test('runs again on the built pages, and what it said before isn’t said twice', () => {
    const root = site(files);
    const dir = site({
      'index.html': '<!doctype html><html lang="en"><head><title>Home</title><meta name="description" content="The home page of a site that is here for a test to read."></head><body><h1>Home</h1><a href="/about/">About</a></body></html>',
      'about/index.html': '<!doctype html><html lang="en"><head><title>About</title><meta name="description" content="The about page of a site that is here for a test to read."></head>\n<body>\n<p onclick="go()">About</p><h1 id="top">About</h1></body></html>',
      'old/index.html': '<!doctype html><html><head><title>Old</title></head><body><p style="color: red">Old</p></body></html>',
    });
    let seen: Site | undefined;
    const budget: CarapacePlugin = {
      name: 'budget',
      check: (given) => {
        seen = given;
        // A check that never looks at `built` says the same thing both times.
        const always = [{ level: 'warn' as const, file: 'content/index.mdoc', line: 1, message: 'Said both times.', fix: 'Nothing.' }];
        if (!given.built) return always;
        return [
          ...always,
          ...given.built.pages
            .filter(({ html }) => html.includes('<h1>'))
            .map(({ file }) => ({ level: 'warn' as const, file, line: 1, message: 'The built page has a heading.', fix: 'Nothing.' })),
        ];
      },
    };
    const settings = settingsFrom({ plugins: [budget] });
    const before = check(root, settings);
    const built = checkBuilt(root, dir, settings, { base: '/', legacy: new Set(['old/index.html']) });

    // A page on the legacy list is outside the rules, so no check is given it.
    expect(seen?.built).toMatchObject({ dir, base: '/', pages: [{ file: 'index.html', address: '/' }, { file: 'about/index.html', address: '/about/' }] });
    expect(seen?.pages).toHaveLength(2);
    expect(built).toMatchObject({ pages: 2, legacy: ['/old/'] });
    // Carapace's own check on the built pages comes through the same hook, in the same shape.
    expect(withoutRepeats(built, before.problems).problems).toEqual([
      {
        level: 'error',
        file: 'about/index.html',
        line: 3,
        message: '<p onclick="go()"> The onclick attribute runs code.',
        fix: 'Remove onclick. Add the behaviour in a <script> in the component, with addEventListener.',
      },
      { level: 'warn', file: 'index.html', line: 1, message: 'The built page has a heading.', fix: 'Nothing.' },
    ]);
    expect(built.problems).toHaveLength(3);
  });

  test('that throws, or returns a problem with no fix, stops the run and names the plugin', () => {
    const root = site(files);
    const broken = (check: CarapacePlugin['check']): (() => unknown) => () =>
      check_(root, { name: 'broken', check });
    const check_ = (at: string, plugin: CarapacePlugin): unknown => check(at, settingsFrom({ plugins: [plugin] }));
    expect(broken(() => { throw new Error('No network.'); })).toThrow("The check of plugin 'broken' failed: No network.");
    expect(broken((() => undefined) as unknown as CarapacePlugin['check'])).toThrow(
      "The check of plugin 'broken' must return a list of problems. Return an empty list when nothing is wrong.",
    );
    expect(
      broken(() => [{ level: 'error', file: 'content/index.mdoc', line: 1, message: 'Too long.', fix: '' }]),
    ).toThrow("The check of plugin 'broken' returned a problem that isn't whole. Every problem has a level ('error' or 'warn'), a file, a line (counted from 1), a message and a fix.");
  });
});

describe('a config error', () => {
  const tag = (name: string, tagName = 'pullquote'): CarapacePlugin => ({ name, components: { [tagName]: pullquote } });
  const field = (name: string, fieldName = 'owner'): CarapacePlugin => ({
    name,
    schema: { [fieldName]: { type: 'string', description: 'Who keeps the page up to date.', example: `${fieldName}: Dana` } },
  });
  const config = (...plugins: unknown[]): (() => unknown) => () => carapace({ plugins: plugins as CarapacePlugin[] });

  test('two plugins that register the same tag', () => {
    expect(config(tag('quotes'), tag('reviews'))).toThrow(
      "Plugins 'quotes' and 'reviews' both register the tag 'pullquote'. A tag comes from one plugin: remove one of them, or rename its tag.",
    );
    // Inside a preset too.
    expect(config([tag('quotes')], [[tag('reviews')]])).toThrow("both register the tag 'pullquote'");
  });

  test('a plugin that registers one of Carapace’s own tags, or one Markdoc keeps', () => {
    expect(config(tag('cards', 'card'))).toThrow("Plugin 'cards' registers the tag 'card', which Carapace already has. Give it another name.");
    expect(config(tag('tables', 'table'))).toThrow("which Carapace already has");
    expect(config(tag('bodies', 'body'))).toThrow("Plugin 'bodies' registers the tag 'body', which Carapace already has. Give it another name.");
    expect(config(tag('logic', 'if'))).toThrow("Plugin 'logic' registers the tag 'if', which Markdoc keeps for itself. Give it another name.");
    expect(config(tag('shouting', 'PullQuote'))).toThrow("A tag's name is lower case letters, digits and hyphens, and starts with a letter.");
  });

  test('a tag in a group that isn’t one', () => {
    expect(config({ name: 'quotes', components: { pullquote: { ...pullquote, group: 'quotes' } } })).toThrow(
      "The tag 'pullquote' of plugin 'quotes' names the group 'quotes', which is not one. Leave group out, or make it one of: layout, input, text, media, data, social.",
    );
    expect(config({ name: 'quotes', components: { pullquote: { ...pullquote, group: 'social' } } })).not.toThrow();
  });

  test('a tag without a component, or that isn’t a whole registry entry', () => {
    const { component: _, ...entry } = pullquote;
    expect(config({ name: 'quotes', components: { pullquote: entry } })).toThrow(
      "The tag 'pullquote' of plugin 'quotes' needs a component: an .astro file, as a path from the site's root (./src/blocks/Tabs.astro) or a file in a package (my-plugin/Tabs.astro).",
    );
    expect(config({ name: 'quotes', components: { pullquote: { component: './Pullquote.astro' } } })).toThrow(
      "The tag 'pullquote' of plugin 'quotes' is not a whole registry entry.",
    );
  });

  test('two plugins that add the same metadata field, or one Carapace has', () => {
    expect(config(field('reviews'), field('people'))).toThrow(
      "Plugins 'reviews' and 'people' both add the metadata field 'owner'. A field comes from one plugin: remove one of them, or rename its field.",
    );
    expect(config(field('seo', 'title'))).toThrow("Plugin 'seo' adds the metadata field 'title', which Carapace already has. Give it another name.");
  });

  test('a field with no type, or no line showing how to write it', () => {
    expect(config({ name: 'reviews', schema: { owner: { type: 'person', example: 'owner: Dana' } } })).toThrow(
      "The metadata field 'owner' of plugin 'reviews' needs a type: string, number, boolean, date, url.",
    );
    expect(config({ name: 'reviews', schema: { owner: { type: 'string', example: 'Dana' } } })).toThrow(
      "The metadata field 'owner' of plugin 'reviews' needs an example: the line as an author writes it, starting with 'owner:'.",
    );
  });

  test('a plugin with no name, a name twice, or one of Carapace’s own names', () => {
    expect(config({ check: () => [] })).toThrow('Every plugin in carapace({ plugins: [...] }) is an object with a name. Got one without a name.');
    // The usual slip: the function, not what it returns.
    expect(config(() => reviews())).toThrow('A plugin that takes options is a function: call it, as in plugins: [shop()].');
    expect(config(reviews(), reviews())).toThrow("Two plugins are named 'reviews'. Give each plugin its own name.");
    expect(config({ name: 'carapace:content' })).toThrow("A plugin can't be named 'carapace:content'. Names that start with 'carapace:' are Carapace's own.");
    expect(config({ name: 'reviews', check: 'yes' })).toThrow("The check of plugin 'reviews' must be a function that returns a list of problems.");
  });

  test('a site with no plugins has Carapace’s own blocks and fields, and nothing else', () => {
    const settings = carapace().settings;
    expect(settings.plugins).toEqual([]);
    expect(settings.fields).toEqual({});
    expect(Object.keys(settings.registry)).toEqual(Object.keys(registry));
    expect(Object.keys(settings.components)).toEqual(Object.keys(registry).filter((name) => name !== 'table'));
  });
});
