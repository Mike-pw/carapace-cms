import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterEach, describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { exampleProblems } from '../src/check/examples.js';
import carapace, { registry, type Block, type CarapacePlugin } from '../src/index.js';
import { settingsFrom } from '../src/settings.js';

const fixture = (name: string): string => path.join(import.meta.dirname, 'fixtures', name);

const pullquote: Block = {
  description: 'A line someone said, set apart from the text.',
  useWhen: 'One sentence from a named person should stand out.',
  attributes: { by: { type: 'string', description: 'Who said it.', required: true } },
  children: 'flow',
  example: '{% pullquote by="Dana" %}\nIt builds in a second.\n{% /pullquote %}',
  markdown: ({ by }, children) => `${children.join('\n\n')}\n\n${String(by)}`,
  behaviour: null,
  component: './src/blocks/Pullquote.astro',
};
const withExample = (example: string): CarapacePlugin => ({ name: 'reviews', components: { pullquote: { ...pullquote, example } } });
const withField = (field: object): CarapacePlugin => ({ name: 'reviews', schema: { weight: field } } as CarapacePlugin);

// The integration shares its settings with the other two config files. Each test leaves the defaults behind.
afterEach(() => void carapace());

// An example is what the generated docs teach an agent, so a broken one teaches broken pages.
describe('every example works', () => {
  test('each of Carapace’s own blocks has an example that passes the check, and each field one the field takes', () => {
    expect(exampleProblems(settingsFrom(), true)).toEqual([]);
    // All 12 blocks were looked at: a registry with one broken example says so.
    const broken = { ...settingsFrom(), registry: { ...registry, card: { ...registry.card!, example: '{% card tone="loud" %}\nText.\n{% /card %}' } } };
    expect(exampleProblems(broken, true)).toEqual([
      `The example of the tag 'card' from Carapace doesn't pass the check. Attribute 'tone' must match one of ["plain","accent"]. Got 'loud' instead. ` +
        'An example is what the docs teach, so it has to be a block that works.',
    ]);
  });

  test('the test plugin’s block and field pass too, held to the same check', async () => {
    const file = path.join(fixture('plugin'), 'plugin.mjs');
    const { default: reviews } = (await import(file)) as { default: () => CarapacePlugin };
    const settings = settingsFrom({ plugins: [reviews()] });
    expect(Object.keys(settings.registry)).toContain('pullquote');
    expect(Object.keys(settings.fields)).toEqual(['owner']);
    expect(exampleProblems(settings)).toEqual([]);
  });

  test('an example may name a form: which forms a site has is the site’s to say', () => {
    const nested = withExample('{% pullquote by="Dana" %}\n{% form name="feedback" type="contact" /%}\n{% /pullquote %}');
    expect(exampleProblems(settingsFrom({ plugins: [nested] }))).toEqual([]);
  });
});

describe('a plugin whose example doesn’t work is a config error', () => {
  test('a block’s example that the check refuses', () => {
    expect(() => carapace({ plugins: [withExample('{% pullquote %}\nIt builds in a second.\n{% /pullquote %}')] })).toThrow(
      `The example of the tag 'pullquote' from plugin 'reviews' doesn't pass the check. 'pullquote' needs the attribute 'by'. ` +
        'An example is what the docs teach, so it has to be a block that works.',
    );
    // On one line it would put a block inside a paragraph.
    expect(() => carapace({ plugins: [withExample('{% pullquote by="Dana" %}It builds.{% /pullquote %}')] })).toThrow(
      "'pullquote' must have its opening and closing tags on their own lines.",
    );
    expect(() => carapace({ plugins: [withExample('{% callout type="tip" %}\nNot the block itself.\n{% /callout %}')] })).toThrow(
      "The example of the tag 'pullquote' from plugin 'reviews' doesn't pass the check. It doesn't use 'pullquote'.",
    );
  });

  test('a field’s example that the field itself refuses', () => {
    const number = { type: 'number', description: 'Where it sits in a list.' };
    expect(() => carapace({ plugins: [withField({ ...number, example: 'weight: heavy' })] })).toThrow(
      "The example of the metadata field 'weight' from plugin 'reviews' is 'weight: heavy', and the field must be a number. An example has to be a line the field takes.",
    );
    const listed = { type: 'string', description: 'How heavy it is.', values: ['light', 'heavy'] };
    expect(() => carapace({ plugins: [withField({ ...listed, example: 'weight: medium' })] })).toThrow(
      "is 'weight: medium', and the field must be one of: light, heavy.",
    );
    expect(() => carapace({ plugins: [withField({ type: 'url', description: 'Where it is.', example: 'weight: javascript:alert(1)' })] })).toThrow(
      'the field must be a site path (/about/), a relative path (./photo.jpg) or an http(s) address.',
    );
    for (const example of ['weight: 2', 'weight: 2.5']) {
      expect(() => carapace({ plugins: [withField({ ...number, example })] })).not.toThrow();
    }
    expect(() => carapace({ plugins: [withField({ ...listed, example: 'weight: heavy' })] })).not.toThrow();
  });

  test('every broken example is named, not only the first, with what to do', () => {
    const both: CarapacePlugin = {
      ...withExample('{% pullquote %}\nText.\n{% /pullquote %}'),
      schema: { weight: { type: 'number', description: 'Where it sits in a list.', example: 'weight: heavy' } },
    };
    expect(() => carapace({ plugins: [both] })).toThrow(/tag 'pullquote'[^\n]*\n[^\n]*metadata field 'weight'/);
    // And what to do about it.
    expect(() => carapace({ plugins: [both] })).toThrow(
      'Fix the example in the plugin, or take the plugin out of carapace({ plugins: [...] }).',
    );
  });
});

test('carapace check fails on two plugins that register the same tag, and names both', async () => {
  const bin = path.join(import.meta.dirname, '../bin/carapace.js');
  const result = await promisify(execFile)(process.execPath, [bin, 'check', '--no-build', '--root', fixture('plugin-clash')]).then(
    () => ({ code: 0, stderr: '' }),
    (error: { code?: number; stderr?: string }) => ({ code: error.code ?? 1, stderr: error.stderr ?? '' }),
  );
  expect(result.code).toBe(1);
  expect(result.stderr).toBe(
    "carapace check couldn't read astro.config.mjs: Plugins 'labels' and 'stickers' both register the tag 'badge'. " +
      'A tag comes from one plugin: remove one of them, or rename its tag.\n',
  );
});
