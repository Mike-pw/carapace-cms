import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'astro/zod';
import { contentFolder } from './folders.js';
import type { FieldType } from './plugin.js';
import { settingsFile } from './settings-file.js';
import { isSafeUrl, urlRule } from './url.js';

/**
 * Lists of things (SPEC.md, "Lists of things"): recipes, menu items, events,
 * people, products. A list is a folder in `content/` with one `.mdoc` file
 * for each entry, and its fields are declared in `carapace.settings.json`
 * under `"lists"`, by the folder's name. An entry is a page's file with more
 * metadata: the check holds each one to its list's fields.
 */

/** One field of a list's entries. It holds one value of a type, several of them, or a group of fields. */
export interface ListField {
  /** The type of the value. Left out when the field is a group, which has `fields`. */
  type?: FieldType;
  /** What it is for, in one line. */
  description?: string;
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
  '"lists": { "recipes": { "pages": true, "fields": { "serves": { "type": "number", "required": true }, "ingredients": { "many": true, "fields": { "amount": { "type": "number" }, "name": { "type": "string", "required": true } } } } } }';

function fieldOf(raw: unknown, where: string, taken: readonly string[], inGroup: boolean): ListField {
  if (!isObject(raw)) throw wrong(`${where} must hold its settings.`, `Write it like "serves": { "type": "number" }.`);
  const odd = Object.keys(raw).find((name) => !['type', 'description', 'required', 'values', 'many', 'fields'].includes(name));
  if (odd !== undefined) throw wrong(`${where} has "${odd}", which isn't a setting of a field.`, 'Use "type", "description", "required", "values", "many" or "fields", or take it out.');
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
  if (!isObject(raw)) throw wrong('"lists" must hold each list by the name of its folder in content/.', `Write it like ${sample}.`);
  return Object.fromEntries(
    Object.entries(raw).map(([name, list]) => {
      if (!/^[a-z][a-z0-9-]*$/.test(name)) throw wrong(`the list "${name}" needs a name that is a folder in content/.`, 'Use small letters, digits and dashes, such as "recipes" for content/recipes/.');
      if (!isObject(list)) throw wrong(`the list "${name}" must hold its settings.`, `Write it like ${sample}.`);
      const odd = Object.keys(list).find((key) => key !== 'pages' && key !== 'fields');
      if (odd !== undefined) throw wrong(`the list "${name}" has "${odd}", which isn't a setting of a list.`, 'Use "pages" and "fields", or take it out.');
      if (typeof list.pages !== 'boolean') {
        throw wrong(`the list "${name}" needs "pages".`, 'Write "pages": true when each entry gets a page of its own, or "pages": false when entries are only shown in a list.');
      }
      if (list.fields !== undefined && !isObject(list.fields)) throw wrong(`the "fields" of the list "${name}" must hold each field by its name.`, `Write it like ${sample}.`);
      return [name, { pages: list.pages, fields: fieldsOf((list.fields ?? {}) as Record<string, unknown>, `the list "${name}"`, taken, false) }];
    }),
  );
}

/**
 * The list a content file is an entry of, by its name, or undefined when it
 * is a page like any other. `file` is from the site's root or from
 * `content/`, with or without `.mdoc`. The folder's own `index` is the page
 * that shows the list, and never an entry.
 */
export function listOf(file: string, lists: Lists): string | undefined {
  const [folder, ...rest] = file.replace(new RegExp(`^${contentFolder}/`), '').replace(/\.mdoc$/, '').split('/');
  if (folder === undefined || rest.length === 0 || !Object.hasOwn(lists, folder)) return undefined;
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
    const lists = isObject(raw) ? raw.lists : undefined;
    return isObject(lists) ? (Object.fromEntries(Object.entries(lists).filter(([, list]) => isObject(list))) as Record<string, { pages?: unknown; fields?: unknown }>) : {};
  } catch {
    return {};
  }
}

const quoted = (text: string): string => `\`${text.replaceAll('`', "'")}\``;
const fieldNames = (list: { fields?: unknown }): string[] => (isObject(list.fields) ? Object.keys(list.fields) : []);

/** What a change does to the site's lists, as lines for the statement on the pull request. */
export function listChanges(before: ReturnType<typeof listsIn>, after: ReturnType<typeof listsIn>): string[] {
  const lines: string[] = [];
  const paged = (list: { pages?: unknown }): string => (list.pages === true ? 'Each entry gets a page of its own' : 'Its entries are only shown where a page shows the list');
  for (const [name, list] of Object.entries(after)) {
    const was = Object.hasOwn(before, name) ? before[name] : undefined;
    const folder = quoted(`${contentFolder}/${name}/`);
    if (!was) {
      const fields = fieldNames(list);
      lines.push(`- **The list ${quoted(name)} is new.** Every file in ${folder} is one entry. ${paged(list)}.${fields.length > 0 ? ` Its fields: ${fields.map(quoted).join(', ')}.` : ''}`);
      continue;
    }
    if (was.pages !== list.pages) lines.push(`- **The list ${quoted(name)} changed whether its entries have pages.** ${paged(list)} now, so addresses under \`/${name}/\` ${list.pages === true ? 'appear' : 'stop working'}.`);
    const [old, now] = [fieldNames(was), fieldNames(list)];
    const added = now.filter((field) => !old.includes(field));
    const gone = old.filter((field) => !now.includes(field));
    if (added.length > 0) lines.push(`- The list ${quoted(name)} gained ${added.length === 1 ? 'the field' : 'the fields'} ${added.map(quoted).join(', ')}.`);
    if (gone.length > 0) lines.push(`- The list ${quoted(name)} lost ${gone.length === 1 ? 'the field' : 'the fields'} ${gone.map(quoted).join(', ')}. An entry that still sets ${gone.length === 1 ? 'it' : 'one'} fails the check.`);
  }
  for (const name of Object.keys(before)) {
    if (!Object.hasOwn(after, name)) lines.push(`- **The list ${quoted(name)} is gone.** The files in ${quoted(`${contentFolder}/${name}/`)} are pages like any other now.`);
  }
  return lines;
}
