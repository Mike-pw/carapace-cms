import { existsSync } from 'node:fs';
import Markdoc, { type Node } from '@markdoc/markdoc';
import { describe, expect, test } from 'vitest';
import { inlineTags } from '../src/markdoc/schema.js';
import { blockGroups, currentBlocks, grouped, registry, type RegistryAttribute, type RegistryEntry } from '../src/registry/index.js';

const coreSet = [
  'section', 'grid', 'stack', 'card', 'embed', 'callout', 'button', 'icon', 'form',
  'figure', 'details', 'aside', 'table',
  // The first batch of the core's own blocks (step C7).
  'hero', 'steps', 'stat', 'collection', 'business',
  // The second batch (step C8).
  'quote', 'badge', 'gallery', 'carousel',
  'person', 'timeline', 'plan', 'logos',
  // Step 19: sections of which a visitor wants one.
  'tab',
  // Step 19: sums.
  'input', 'calc', 'output',
];
/** The names from before 2026-12-29, which still work and warn (block-grammar.test.ts). */
const oldNames = ['media', 'stats', 'people', 'plans', 'tabs', 'entries'];

const entry = (name: string): RegistryEntry => {
  const found = registry[name];
  if (!found) throw new Error(`No registry entry for "${name}"`);
  return found;
};

const jsType = (attribute: RegistryAttribute): 'string' | 'number' | 'boolean' =>
  attribute.type === 'url' || attribute.type === 'link' ? 'string' : attribute.type;

const tagsIn = (source: string): Node[] =>
  [...Markdoc.parse(source).walk()].filter((node) => node.type === 'tag');

test('the registry is exactly the core set and the old names', () => {
  expect(Object.keys(registry).sort()).toEqual([...coreSet, ...oldNames].sort());
  expect(Object.keys(currentBlocks(registry)).sort()).toEqual([...coreSet].sort());
});

test('the groups list every block of today once, and no old name', () => {
  expect(blockGroups.flatMap(({ blocks }) => blocks).sort()).toEqual([...coreSet].sort());
  expect(grouped(registry).flatMap(({ names }) => names)).toEqual(blockGroups.flatMap(({ blocks }) => blocks));
});

describe.each([...coreSet, ...oldNames])('%s', (name) => {
  test('has every field', () => {
    const block = entry(name);
    expect(Object.keys(block).sort()).toEqual([
      'attributes', 'behaviour', 'children', 'description', 'example', 'group', 'markdown', ...(oldNames.includes(name) ? ['replacedBy'] : []), 'useWhen',
    ]);
    // Every block of Carapace's is in one of the groups, so the lists made from them leave none out.
    expect(blockGroups.map(({ id }) => id)).toContain(block.group);
    expect(block.description.trim()).not.toBe('');
    expect(block.useWhen.trim()).not.toBe('');
    expect(['flow', 'none']).toContain(block.children);
    expect(block.markdown).toBeTypeOf('function');
    // The script every use of the block brings is a file in the package's src/, and the block's component draws it.
    if (block.behaviour !== null) expect(existsSync(new URL(`../src/${block.behaviour}.ts`, import.meta.url)), block.behaviour).toBe(true);
  });

  test('declares its attributes fully', () => {
    for (const [key, attribute] of Object.entries(entry(name).attributes)) {
      expect(['string', 'number', 'boolean', 'url', 'link'], key).toContain(attribute.type);
      expect(attribute.required, key).toBeTypeOf('boolean');
      expect(attribute.description.trim(), key).not.toBe('');
      for (const value of attribute.values ?? []) expect(value, key).toBeTypeOf(jsType(attribute));
      if (attribute.default !== undefined) {
        expect(attribute.required, `${key} has a default, so it can't be required`).toBe(false);
        expect(attribute.default, key).toBeTypeOf(jsType(attribute));
        if (attribute.values) expect(attribute.values, key).toContain(attribute.default);
      }
    }
  });

  test('has an example that uses only declared tags, attributes and values', () => {
    const tags = tagsIn(entry(name).example);
    // An item that goes inside another block shows itself inside one.
    expect(tags[0]?.tag).toBe({ person: 'grid', plan: 'grid', stat: 'grid' }[name] ?? name);
    expect(tags.some(({ tag }) => tag === name)).toBe(true);

    for (const tag of tags) {
      expect(tag.errors, tag.tag).toEqual([]);
      const { attributes, children } = entry(tag.tag ?? '');
      for (const [key, value] of Object.entries(tag.attributes)) {
        const attribute = attributes[key];
        if (!attribute) throw new Error(`${tag.tag} example uses undeclared attribute "${key}"`);
        expect(value, key).toBeTypeOf(jsType(attribute));
        if (attribute.values) expect(attribute.values, key).toContain(value);
      }
      for (const [key, attribute] of Object.entries(attributes)) {
        if (attribute.required) expect(tag.attributes, tag.tag).toHaveProperty(key);
      }
      if (children === 'none') expect(tag.children).toEqual([]);
      // `{% card %}text{% /card %}` on one line parses as inline text in a
      // paragraph, which would put a block element inside a <p>.
      // A block that sits inside a line, as icon and badge do, may be shown inside one.
      if (!inlineTags.includes(tag.tag ?? '')) expect(tag.inline, `${tag.tag} must be on its own lines`).toBe(false);
    }
  });

  test('has an example in canonical Markdoc form', () => {
    const { example } = entry(name);
    expect(Markdoc.format(Markdoc.parse(example))).toBe(example);
  });
});

describe('as Markdown', () => {
  test('a grid is a list, one item per child, with later lines indented', () => {
    expect(entry('grid').markdown({ columns: 2 }, ['**One.**\n\nMore.', 'Two'])).toBe(
      '- **One.**\n\n  More.\n- Two',
    );
  });

  test('a card keeps its content and adds its link', () => {
    expect(entry('card').markdown({ href: '/pricing/' }, ['### Pricing', 'Plans.'])).toBe(
      '### Pricing\n\nPlans.\n\n[/pricing/](/pricing/)',
    );
    expect(entry('card').markdown({}, ['Plans.'])).toBe('Plans.');
  });

  test('a callout is a quote that says what kind it is', () => {
    expect(entry('callout').markdown({ type: 'warning' }, ['One.', 'Two.'])).toBe(
      '> **Warning**\n>\n> One.\n>\n> Two.',
    );
  });

  test('an embed is a link, and a stat is its figure in bold and its label', () => {
    expect(entry('embed').markdown({ src: './tour.mp4', alt: 'A tour' }, [])).toBe('[A tour](./tour.mp4)');
    expect(entry('stat').markdown({ value: '1,200', label: 'bikes repaired a year' }, [])).toBe('**1,200** bikes repaired a year');
  });

  test('the old media is an image or a link, and nothing when decorative', () => {
    const { markdown } = entry('media');
    expect(markdown({ src: './a.jpg', type: 'image', alt: 'A [red] door' }, [])).toBe(
      '![A \\[red\\] door](./a.jpg)',
    );
    expect(markdown({ src: './a (1).jpg', type: 'image', alt: 'A door' }, [])).toBe(
      '![A door](<./a (1).jpg>)',
    );
    expect(markdown({ src: 'https://example.com/v', type: 'video', alt: 'A tour' }, [])).toBe(
      '[A tour](https://example.com/v)',
    );
    expect(markdown({ src: './a.jpg', type: 'image', decorative: true }, [])).toBe('');
  });

  test('a table is a pipe table, from one row per child and one line per cell', () => {
    expect(entry('table').markdown({}, ['Day\nHours', 'Monday to Friday\n9 to 5', 'A | B\n10 to 2'])).toBe(
      '| Day | Hours |\n| --- | --- |\n| Monday to Friday | 9 to 5 |\n| A \\| B | 10 to 2 |',
    );
  });

  test('the rest keep their content and their words', () => {
    expect(entry('section').markdown({}, ['One.', 'Two.'])).toBe('One.\n\nTwo.');
    expect(entry('stack').markdown({}, ['One.', 'Two.'])).toBe('One.\n\nTwo.');
    expect(entry('aside').markdown({}, ['One.'])).toBe('One.');
    expect(entry('icon').markdown({ name: 'check', label: 'Included' }, [])).toBe('Included');
    expect(entry('icon').markdown({ name: 'check' }, [])).toBe('');
    expect(entry('figure').markdown({ caption: 'In 2026.' }, ['Quote.'])).toBe('Quote.\n\n*In 2026.*');
    expect(entry('details').markdown({ summary: 'Why?' }, ['Because.'])).toBe('**Why?**\n\nBecause.');
    const forms = { news: { action: 'https://f.example', fields: [{ name: 'email', label: 'Email', type: 'email' as const, required: true, options: [], value: '' }] } };
    expect(entry('form').markdown({ name: 'news' }, ['Join us.'], { forms })).toBe(
      'Join us.\n\n*A form on this page asks for:*\n\n- Email (required)\n\n*Its button says “Send”.*',
    );
  });
});

describe('button', () => {
  test('reads as a plain link in Markdown', () => {
    expect(entry('button').markdown({ href: '/pricing/', label: 'See the plans', tone: 'accent' }, [])).toBe(
      '[See the plans](/pricing/)',
    );
  });

  test('needs words, an address or a value to set, and has two tones', () => {
    const { href, label, tone, set, to } = entry('button').attributes;
    // The check holds that a button has href, or set and to (test/button-set.test.ts).
    expect([href?.required, label?.required, tone?.required, set?.required, to?.required]).toEqual([false, true, false, false, false]);
    expect(href?.type).toBe('link');
    expect(tone?.values).toEqual(['accent', 'plain']);
    expect(tone?.default).toBe('accent');
  });
});
