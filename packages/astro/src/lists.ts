import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import Markdoc from '@markdoc/markdoc';
import { z } from 'astro/zod';
import { parse as parseYaml } from 'yaml';
import { contentFolder } from './folders.js';
import type { FieldType } from './plugin.js';
import { settingsFile } from './settings-file.js';
import { isSafeUrl, urlRule } from './url.js';

/**
 * Collections (SPEC.md, "Collections"): recipes, menu items, events,
 * people, products. A collection is a folder in `content/` with one `.mdoc` file
 * for each entry, and its fields are declared in `carapace.settings.json`
 * under `"collections"`, by the folder's name. An entry is a page's file with more
 * metadata: the check holds each one to its collection's fields.
 *
 * Until 2026-12-29 a collection was called a list. The names in the code still say
 * so. Everything printed or documented says collection.
 */

/** One field of a list's entries. It holds one value of a type, several of them, or a group of fields. */
export interface ListField {
  /** The type of the value. Left out when the field is a group, which has `fields`. */
  type?: FieldType;
  /** What it is for, in one line. */
  description?: string;
  /** The word a visitor reads before its value where a page shows the field, such as "Serves". With none, the name with a capital. */
  label?: string;
  /** True when every entry has to set it. */
  required?: boolean;
  /** The only values accepted. */
  values?: readonly (string | number)[];
  /** True when the field holds several: a YAML list. */
  many?: boolean;
  /** A group: an ingredient has an amount, a unit and a name. A group holds no group. */
  fields?: Readonly<Record<string, ListField>>;
}

export interface List {
  /** True when each entry gets a page of its own, at the address its file gives it. With false it is only shown where a block shows the list. */
  pages: boolean;
  fields: Readonly<Record<string, ListField>>;
}

export type Lists = Readonly<Record<string, List>>;

const fieldTypes: readonly string[] = ['string', 'number', 'boolean', 'date', 'url'];
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const wrong = (what: string, fix: string): Error => new Error(`${settingsFile}: ${what}\n  fix: ${fix}`);

const sample =
  '"collections": { "recipes": { "pages": true, "fields": { "serves": { "type": "number", "required": true }, "ingredients": { "many": true, "fields": { "amount": { "type": "number" }, "name": { "type": "string", "required": true } } } } } }';

function fieldOf(raw: unknown, where: string, taken: readonly string[], inGroup: boolean): ListField {
  if (!isObject(raw)) throw wrong(`${where} must hold its settings.`, `Write it like "serves": { "type": "number" }.`);
  const odd = Object.keys(raw).find((name) => !['type', 'description', 'label', 'required', 'values', 'many', 'fields'].includes(name));
  if (odd !== undefined) throw wrong(`${where} has "${odd}", which isn't a setting of a field.`, 'Use "type", "description", "label", "required", "values", "many" or "fields", or take it out.');
  if (raw.fields !== undefined) {
    if (inGroup) throw wrong(`${where} is a group inside a group.`, 'A group holds plain fields. Give the inner fields names of their own in the outer group.');
    if (raw.type !== undefined || raw.values !== undefined) throw wrong(`${where} has "fields" and also a "type" or "values".`, 'A group has only "fields". Take the other out.');
    if (!isObject(raw.fields) || Object.keys(raw.fields).length === 0) throw wrong(`the "fields" of ${where} must hold at least one field.`, `Write it like ${sample}.`);
  } else if (typeof raw.type !== 'string' || !fieldTypes.includes(raw.type)) {
    throw wrong(`${where} needs a "type".`, `Use one of: ${fieldTypes.join(', ')}. For a group of fields, give it "fields".`);
  }
  for (const flag of ['required', 'many'] as const) {
    if (raw[flag] !== undefined && typeof raw[flag] !== 'boolean') throw wrong(`"${flag}" of ${where} must be true or false.`, `Write "${flag}": true, or take it out.`);
  }
  if (raw.description !== undefined && typeof raw.description !== 'string') throw wrong(`the "description" of ${where} must be text.`, 'Say what the field is for in one line.');
  if (raw.label !== undefined && (typeof raw.label !== 'string' || raw.label.trim() === '')) throw wrong(`the "label" of ${where} must be text.`, 'Write the word a visitor reads before the value, such as "label": "Serves".');
  if (raw.values !== undefined && (!Array.isArray(raw.values) || raw.values.length === 0 || raw.values.some((value) => typeof value !== 'string' && typeof value !== 'number'))) {
    throw wrong(`the "values" of ${where} must be a list of text or numbers, with at least one.`, 'Write it like "values": ["ml", "g"].');
  }
  const fields = raw.fields === undefined ? undefined : fieldsOf(raw.fields as Record<string, unknown>, where, taken, true);
  return { ...(raw as ListField), ...(fields ? { fields } : {}) };
}

function fieldsOf(raw: Record<string, unknown>, where: string, taken: readonly string[], inGroup: boolean): Record<string, ListField> {
  return Object.fromEntries(
    Object.entries(raw).map(([name, field]) => {
      if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(name)) throw wrong(`${where} has a field named "${name}".`, "A field's name is letters and digits, and starts with a letter, such as \"cookTime\".");
      if (!inGroup && taken.includes(name)) throw wrong(`${where} has a field named "${name}", which every page already has.`, 'Give it another name. An entry sets the page fields as any page does.');
      return [name, fieldOf(field, `the field "${name}" of ${where}`, taken, inGroup)];
    }),
  );
}

/**
 * The site's lists, checked. `taken` is the names of the fields every page
 * has, Carapace's own and the plugins', which a list can't use again.
 */
export function listsFrom(raw: unknown, taken: readonly string[]): Lists {
  if (raw === undefined) return {};
  if (!isObject(raw)) throw wrong('"collections" must hold each collection by the name of its folder in content/.', `Write it like ${sample}.`);
  return Object.fromEntries(
    Object.entries(raw).map(([name, list]) => {
      if (!/^[a-z][a-z0-9-]*$/.test(name)) throw wrong(`the collection "${name}" needs a name that is a folder in content/.`, 'Use small letters, digits and dashes, such as "recipes" for content/recipes/.');
      if (!isObject(list)) throw wrong(`the collection "${name}" must hold its settings.`, `Write it like ${sample}.`);
      const odd = Object.keys(list).find((key) => key !== 'pages' && key !== 'fields');
      if (odd !== undefined) throw wrong(`the collection "${name}" has "${odd}", which isn't a setting of a collection.`, 'Use "pages" and "fields", or take it out.');
      if (typeof list.pages !== 'boolean') {
        throw wrong(`the collection "${name}" needs "pages".`, 'Write "pages": true when each entry gets a page of its own, or "pages": false when entries are only shown where a page shows the collection.');
      }
      if (list.fields !== undefined && !isObject(list.fields)) throw wrong(`the "fields" of the collection "${name}" must hold each field by its name.`, `Write it like ${sample}.`);
      return [name, { pages: list.pages, fields: fieldsOf((list.fields ?? {}) as Record<string, unknown>, `the collection "${name}"`, taken, false) }];
    }),
  );
}

/**
 * The list a content file is an entry of, by its name, or undefined when it
 * is a page like any other. `file` is from the site's root or from
 * `content/`, with or without `.mdoc`. The folder's own `index` is the page
 * that shows the list, and never an entry. Nor is a file whose name starts
 * with `_`, which is never a page (SPEC.md, "A template for a collection").
 */
export function listOf(file: string, lists: Lists): string | undefined {
  const [folder, ...rest] = file.replace(new RegExp(`^${contentFolder}/`), '').replace(/\.mdoc$/, '').split('/');
  if (folder === undefined || rest.length === 0 || !Object.hasOwn(lists, folder)) return undefined;
  if (rest.at(-1)?.startsWith('_')) return undefined;
  return rest.length === 1 && rest[0] === 'index' ? undefined : folder;
}

/** True when the file is an entry of a list whose entries get no page of their own. */
export function isShownOnly(file: string, lists: Lists): boolean {
  const name = listOf(file, lists);
  return name !== undefined && lists[name]?.pages === false;
}

const kinds: Record<FieldType, string> = { string: 'text', number: 'a number', boolean: 'true or false', date: 'a date', url: urlRule };
const samples: Record<FieldType, string> = { string: 'Text', number: '4', boolean: 'true', date: '2026-07-10', url: 'https://example.com/' };

/** What one value of a field must be, finishing the sentence "must be ...". */
export const kindOf = ({ type = 'string', values }: ListField): string => (values ? `one of: ${values.join(', ')}` : kinds[type]);
const valueOf = ({ type = 'string', values }: ListField): string => (values ? String(values[0]) : samples[type]);

/** A field as an author writes it in an entry's metadata, for the check's fix line. */
export function exampleOf(name: string, field: ListField): string {
  const group = field.fields ? Object.entries(field.fields).map(([inner, each]) => `${inner}: ${valueOf(each)}`) : undefined;
  if (field.many) return group ? `${name}:\n  - ${group.join('\n    ')}` : `${name}:\n  - ${valueOf(field)}`;
  return group ? `${name}:\n  ${group.join('\n  ')}` : `${name}: ${valueOf(field)}`;
}

/** A list's fields as the check names them: what each must be, and how it is written. */
export function listFields(list: List): Record<string, { kind: string; example: string }> {
  return Object.fromEntries(
    Object.entries(list.fields).map(([name, field]) => {
      const one = field.fields ? `a group with ${Object.keys(field.fields).join(', ')}` : kindOf(field);
      return [name, { kind: field.many ? `a list, each ${one}` : one, example: exampleOf(name, field) }];
    }),
  );
}

function typeOfValue(field: ListField): z.ZodType {
  if (field.fields) return z.strictObject(Object.fromEntries(Object.entries(field.fields).map(([name, each]) => [name, typeOf(each)])));
  if (field.values) return z.literal([...field.values]);
  const types: Record<FieldType, () => z.ZodType> = {
    string: () => z.string(),
    number: () => z.number(),
    boolean: () => z.boolean(),
    date: () => z.coerce.date(),
    url: () => z.string().refine(isSafeUrl),
  };
  return types[field.type ?? 'string']();
}

function typeOf(field: ListField): z.ZodType {
  const value = field.many ? z.array(typeOfValue(field)) : typeOfValue(field);
  return field.required ? value : value.optional();
}

/** A list's fields as the schema's types, for the check: strict, so a field outside the list is refused. */
export const listShape = (list: List): Record<string, z.ZodType> => Object.fromEntries(Object.entries(list.fields).map(([name, field]) => [name, typeOf(field)]));

/**
 * Every list's fields for the build's one collection, which can't tell which
 * folder a file is in. Each is optional and takes anything: the check, which
 * runs first and knows the folder, is the one that holds an entry to its list.
 */
export const looseShape = (lists: Lists): Record<string, z.ZodType> =>
  Object.fromEntries(Object.values(lists).flatMap((list) => Object.keys(list.fields).map((name) => [name, z.any().optional()])));

/** The lists a settings file holds, as written, for comparing two copies of a site. Nothing when there is no file or it can't be read. */
export function listsIn(root: string): Record<string, { pages?: unknown; fields?: unknown }> {
  try {
    const raw: unknown = JSON.parse(readFileSync(path.join(root, settingsFile), 'utf8').replace(/^\uFEFF/, ''));
    // `lists` is the setting's old name.
    const lists = isObject(raw) ? (raw.collections ?? raw.lists) : undefined;
    return isObject(lists) ? (Object.fromEntries(Object.entries(lists).filter(([, list]) => isObject(list))) as Record<string, { pages?: unknown; fields?: unknown }>) : {};
  } catch {
    return {};
  }
}

const quoted = (text: string): string => `\`${text.replaceAll('`', "'")}\``;
const fieldNames = (list: { fields?: unknown }): string[] => (isObject(list.fields) ? Object.keys(list.fields) : []);

/** What a change does to the site's collections, as lines for the statement on the pull request. */
export function listChanges(before: ReturnType<typeof listsIn>, after: ReturnType<typeof listsIn>): string[] {
  const lines: string[] = [];
  const paged = (list: { pages?: unknown }): string => (list.pages === true ? 'Each entry gets a page of its own' : 'Its entries are only shown where a page shows the collection');
  for (const [name, list] of Object.entries(after)) {
    const was = Object.hasOwn(before, name) ? before[name] : undefined;
    const folder = quoted(`${contentFolder}/${name}/`);
    if (!was) {
      const fields = fieldNames(list);
      lines.push(`- **The collection ${quoted(name)} is new.** Every file in ${folder} is one entry. ${paged(list)}.${fields.length > 0 ? ` Its fields: ${fields.map(quoted).join(', ')}.` : ''}`);
      continue;
    }
    if (was.pages !== list.pages) lines.push(`- **The collection ${quoted(name)} changed whether its entries have pages.** ${paged(list)} now, so addresses under \`/${name}/\` ${list.pages === true ? 'appear' : 'stop working'}.`);
    const [old, now] = [fieldNames(was), fieldNames(list)];
    const added = now.filter((field) => !old.includes(field));
    const gone = old.filter((field) => !now.includes(field));
    if (added.length > 0) lines.push(`- The collection ${quoted(name)} gained ${added.length === 1 ? 'the field' : 'the fields'} ${added.map(quoted).join(', ')}.`);
    if (gone.length > 0) lines.push(`- The collection ${quoted(name)} lost ${gone.length === 1 ? 'the field' : 'the fields'} ${gone.map(quoted).join(', ')}. An entry that still sets ${gone.length === 1 ? 'it' : 'one'} fails the check.`);
  }
  for (const name of Object.keys(before)) {
    if (!Object.hasOwn(after, name)) lines.push(`- **The collection ${quoted(name)} is gone.** The files in ${quoted(`${contentFolder}/${name}/`)} are pages like any other now.`);
  }
  return lines;
}

/** The orders a page can show a list in. */
export const sorts = ['title', 'newest', 'order'] as const;
export type Sort = (typeof sorts)[number];

/** What the block needs of an entry to put a list in order. */
interface Orderable {
  /** The entry's file, which settles the order of two that are otherwise the same. */
  id?: string;
  title: string;
  date?: Date | undefined;
  order?: number | undefined;
}

/**
 * The entries in the order a page asked for, and no more of them than it
 * asked for. By title is A to Z. Newest first puts an entry with no date
 * last. By `order` is low numbers first, then those with none, by title.
 */
export function inOrder<Entry extends Orderable>(entries: readonly Entry[], sort: Sort = 'title', limit?: number): Entry[] {
  // Two with the same title go by file, so the page and its Markdown copy never differ.
  const byFile = (a: Entry, b: Entry): number => ((a.id ?? '') < (b.id ?? '') ? -1 : (a.id ?? '') > (b.id ?? '') ? 1 : 0);
  const byTitle = (a: Entry, b: Entry): number => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) || byFile(a, b);
  const rules: Record<Sort, (a: Entry, b: Entry) => number> = {
    title: byTitle,
    newest: (a, b) => (b.date?.getTime() ?? -Infinity) - (a.date?.getTime() ?? -Infinity) || byTitle(a, b),
    order: (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || byTitle(a, b),
  };
  const sorted = [...entries].sort(rules[sort]);
  return limit === undefined ? sorted : sorted.slice(0, Math.max(0, limit));
}

/** A list split over pages: which page this is, how many there are, and the address of the first. */
export interface Part {
  number: number;
  count: number;
  /** The address of the first page, ending in a slash: `/drinks/`. Page 3 is `/drinks/3/`. */
  first: string;
}

/**
 * The `collection` block of a page that splits its entries over pages, with
 * `perPage`, or undefined when the page has none. The check holds a page to
 * one such block.
 */
export function pagedBlock(source: string): { from: string; perPage: number; line: number } | undefined {
  for (const node of Markdoc.parse(source).walk()) {
    const { from, perPage } = node.attributes as { from?: unknown; perPage?: unknown };
    if (node.type === 'tag' && (node.tag === 'collection' || node.tag === 'entries') && typeof from === 'string' && typeof perPage === 'number' && Number.isInteger(perPage) && perPage >= 1) {
      return { from, perPage, line: (node.location?.start.line ?? 0) + 1 };
    }
  }
  return undefined;
}

/** How many pages a list of `count` entries takes, `perPage` to a page. At least one. */
export const partsOf = (count: number, perPage: number): number => Math.max(1, Math.ceil(count / perPage));

/** The address of one page of a split list: the first is the page's own, and the rest add their number. */
export const partAddress = (first: string, number: number): string => (number <= 1 ? first : `${first.replace(/\/?$/, '/')}${number}/`);

/** The word a visitor reads before a field's value: its `label`, or its name with a capital and its words apart. */
export const labelOf = (name: string, field: ListField): string => field.label ?? name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (first) => first.toUpperCase()).replace(/ (.)/g, (_, next: string) => ` ${next.toLowerCase()}`);

const said = (value: unknown): string => (value instanceof Date ? value.toISOString().slice(0, 10) : value === true ? '✓' : value === false || value === undefined || value === null ? '' : String(value));

/**
 * A field's value as a page shows it. One line of text for a value or for
 * several plain ones ("quick, party"), and a line for each item of a group
 * that holds several ("50 ml whisky"). Empty when the entry leaves it out.
 */
export function shown(field: ListField, value: unknown): string | string[] {
  if (value === undefined || value === null) return '';
  const group = (item: unknown): string =>
    Object.keys(field.fields ?? {})
      .map((name) => said((item as Record<string, unknown> | null)?.[name]))
      .filter(Boolean)
      .join(' ');
  if (field.fields) return field.many ? (Array.isArray(value) ? value.map(group).filter(Boolean) : []) : group(value);
  return field.many ? (Array.isArray(value) ? value.map(said).filter(Boolean).join(', ') : '') : said(value);
}

/** The names in a block's `show`, as written: "serves, minutes". */
export const showNames = (show: unknown): string[] => (typeof show === 'string' ? show.split(',').map((name) => name.trim()).filter(Boolean) : []);

/** One entry as it is read from disk, for the Markdown copy of a page that shows its list. */
export interface ReadEntry extends Orderable {
  /** `drinks/hot-toddy`: the file from `content/`, without `.mdoc`. */
  id: string;
  description: string;
  /** Every field of its metadata. */
  data: Readonly<Record<string, unknown>>;
  /** The file as written, for an entry whose words are drawn where the list is shown. */
  source: string;
}

/** Every entry of a list, read from disk. A draft is left out, as it is from a built site. */
export function readEntries(root: string, name: string, lists: Lists): ReadEntry[] {
  const folder = path.join(root, contentFolder, name);
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.mdoc'))
    .map((file) => `${name}/${file.split(path.sep).join('/').replace(/\.mdoc$/, '')}`)
    .filter((id) => listOf(id, lists) === name)
    .sort()
    .flatMap((id) => {
      const source = readFileSync(path.join(root, contentFolder, `${id}.mdoc`), 'utf8');
      let data: unknown;
      try {
        // Read as Astro reads it, so a date is the same day here as on the page.
        data = parseYaml((Markdoc.parse(source).attributes.frontmatter as string | undefined) ?? '', { customTags: ['timestamp'] });
      } catch {
        return [];
      }
      if (!isObject(data) || data.draft === true) return [];
      const date = data.date instanceof Date ? data.date : undefined;
      return [
        {
          // A folder's `index` is at the folder's address, as it is for any page.
          id: id.replace(/\/index$/, ''),
          title: String(data.title ?? ''),
          description: String(data.description ?? ''),
          date,
          order: typeof data.order === 'number' ? data.order : undefined,
          data,
          source,
        },
      ];
    });
}

/** A list of things as a page shows it: its fields, and every entry that isn't a draft. */
export interface DrawnList {
  fields: Readonly<Record<string, ListField>>;
  entries: readonly DrawnEntry[];
}

export interface DrawnEntry extends Orderable {
  description: string;
  /** The address of the entry's own page, when its list gives it one. */
  href?: string;
  /** Every field of its metadata. */
  data: Readonly<Record<string, unknown>>;
  /** The entry's own words as Markdown, when they are drawn where the list is shown. */
  body?: string;
}

/** Plain text in Markdown: the characters that would mean something are escaped. */
const plain = (value: unknown): string => String(value ?? '').replace(/[\\`*_[\]<>]/g, '\\$&');

/**
 * What a `collection` block reads as in the Markdown copy of a page: each entry
 * under its title, with the same words, in the same order, as the page draws.
 */
export function entriesMarkdown(lists: Readonly<Record<string, DrawnList>>, lang: string, attributes: Readonly<Record<string, unknown>>): string {
  const { from, show, sort, limit, heading } = attributes;
  const list = lists[String(from)];
  if (!list) return '';
  const day = (value: Date): string => {
    try {
      return new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(value);
    } catch {
      return value.toISOString().slice(0, 10);
    }
  };
  const names = showNames(show).filter((name) => list.fields[name]);
  return inOrder(list.entries, sorts.includes(sort as Sort) ? (sort as Sort) : 'title', typeof limit === 'number' ? limit : undefined)
    .map((entry) =>
      [
        `${'#'.repeat(heading === 3 ? 3 : 2)} ${entry.href ? `[${plain(entry.title)}](${entry.href})` : plain(entry.title)}`,
        entry.date ? day(entry.date) : '',
        plain(entry.description),
        names
          .flatMap((name) => {
            const field = list.fields[name] as ListField;
            const value = shown(field, entry.data[name]);
            if (value.length === 0) return [];
            return Array.isArray(value) ? [`- ${plain(labelOf(name, field))}:`, ...value.map((line) => `  - ${plain(line)}`)] : [`- ${plain(labelOf(name, field))}: ${plain(value)}`];
          })
          .join('\n'),
        entry.body ?? '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    )
    .join('\n\n');
}
