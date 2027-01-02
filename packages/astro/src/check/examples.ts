import { z } from 'astro/zod';
import { parse as parseYaml } from 'yaml';
import { allFields, frontmatterFields, frontmatterShape } from '../frontmatter.js';
import { currentBlocks, registry as ownRegistry, type RegistryEntry } from '../registry/index.js';
import type { Settings } from '../settings.js';
import { checkPage } from './page.js';

/**
 * An example names a form, and which forms a site has is the site's to say.
 * So here every name is a form the site has.
 */
const anyForm: Settings['forms'] = new Proxy(
  {},
  {
    getOwnPropertyDescriptor: () => ({
      value: { endpoint: 'https://forms.example.com/', fields: [{ name: 'email', label: 'Email', type: 'email' }] },
      configurable: true,
      enumerable: true,
      writable: false,
    }),
  },
);

/** The same for a collection: every name is one the site has, with the fields the `collection` example shows. */
const exampleList = { pages: true, fields: { serves: { type: 'number' }, minutes: { type: 'number' } } } as const;
const anyList: Settings['lists'] = new Proxy({}, { getOwnPropertyDescriptor: () => ({ value: exampleList, configurable: true, enumerable: true, writable: false }), get: () => exampleList });

/** What the check says about a page that holds a block's example and nothing else, or undefined when it passes. */
function blockProblem(tag: string, { example }: RegistryEntry, settings: Settings): string | undefined {
  if (!new RegExp(`\\{%\\s*${tag}[\\s/%]`).test(example)) return `It doesn't use '${tag}'.`;
  // An example that holds the page's heading, as hero's does, is the whole page.
  const page = `---\ntitle: Example\ndescription: An example.\n---\n\n${/^# /m.test(example) ? '' : '# Example\n\n'}${example}\n`;
  return checkPage(page, 'example', { ...settings, forms: anyForm, lists: anyList }).find(({ level }) => level === 'error')?.message;
}

/** Whether a field takes its own example: the line parses, sets that field and nothing else, and the value is of the field's type. */
function fieldPasses(name: string, example: string, type: z.ZodType | undefined): boolean {
  let data: unknown;
  try {
    data = parseYaml(example);
  } catch {
    return false;
  }
  if (typeof data !== 'object' || data === null || Object.keys(data).join() !== name) return false;
  return type?.safeParse((data as Record<string, unknown>)[name]).success ?? false;
}

/**
 * What is wrong with the examples of a site's plugins, as sentences. An
 * example is what the generated docs teach an agent, so a broken one teaches
 * broken pages: every block's example has to pass the check, and every
 * field's example has to be a line the field takes. With `own`, Carapace's
 * own examples are held to the same, which is how its tests check them. An old
 * name has no example to hold: the check refuses it.
 */
export function exampleProblems(settings: Settings, own = false): string[] {
  const shape: Record<string, z.ZodType> = frontmatterShape(() => z.string(), settings.fields);
  const kinds = allFields(settings.fields);
  const sources = [
    ...(own ? [{ from: 'Carapace', tags: Object.keys(currentBlocks(ownRegistry)), fields: Object.keys(frontmatterFields) }] : []),
    ...settings.plugins.map(({ name, components = {}, schema = {} }) => ({
      from: `plugin '${name}'`,
      tags: Object.keys(components),
      fields: Object.keys(schema),
    })),
  ];

  return sources.flatMap(({ from, tags, fields }) => [
    ...tags.flatMap((tag) => {
      const entry = settings.registry[tag];
      const wrong = entry && blockProblem(tag, entry, settings);
      return wrong
        ? [
            `The example of the tag '${tag}' from ${from} doesn't pass the check. ${wrong} ` +
              'An example is what the docs teach, so it has to be a block that works.',
          ]
        : [];
    }),
    ...fields.flatMap((field) => {
      const example = kinds[field]?.example ?? '';
      return fieldPasses(field, example, shape[field])
        ? []
        : [
            `The example of the metadata field '${field}' from ${from} is '${example}', and the field must be ${kinds[field]?.kind}. ` +
              'An example has to be a line the field takes.',
          ];
    }),
  ]);
}
