import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import Markdoc, { type Node } from '@markdoc/markdoc';
import { parse as parseYaml } from 'yaml';
import { contentFolder } from './folders.js';
import { listOf, shown, type List, type Lists } from './lists.js';

/**
 * A template for a collection (SPEC.md, "A template for a collection"): the
 * blocks every entry's page is drawn with, written once in
 * `content/<collection>/_template.mdoc`. It is Markdoc like any page. A `$`
 * name in it is a field of the entry, and `{% body /%}` is where the entry's
 * own words go.
 */

/** The file's name, without `.mdoc`. */
export const templateName = '_template';

/** The one tag only a template takes. */
export const bodyTag = 'body';

/** The values a template's Content is handed for the entry's words: the entry's Content, and what to hand it in turn. */
export const bodyVariable = 'carapaceBody';
export const bodyPropsVariable = 'carapaceBodyProps';

/** The fields every page has that a template can print. A collection's own fields come on top. */
export const pageFieldsShown: readonly string[] = ['title', 'description', 'date', 'updated'];

/**
 * The one field a template takes that is no words: the entry's picture. It goes
 * in a block's `image` option, `{% hero image=$image %}`, and nowhere else.
 */
export const pictureField = 'image';

/** The metadata a template takes, and what each is for. Everything else belongs to an entry. */
export const templateFields: readonly string[] = ['shape', 'sectionLinks'];

const bare = (file: string): string => file.replace(new RegExp(`^${contentFolder}/`), '').replace(/\.mdoc$/, '');

/** True for a file whose name starts with `_`: never a page and never an entry. `file` is from the site's root or from `content/`, with or without `.mdoc`. */
export const isUnderscore = (file: string): boolean => (bare(file).split('/').at(-1) ?? '').startsWith('_');

/** True for a file named `_template.mdoc`, wherever it is. */
export const isTemplate = (file: string): boolean => bare(file).split('/').at(-1) === templateName;

/** The collection a template is for: `content/drinks/_template.mdoc` is for `drinks`. Undefined when it sits anywhere else, or the collection's entries have no pages. */
export function templateFor(file: string, lists: Lists): string | undefined {
  const parts = bare(file).split('/');
  const [folder] = parts;
  if (!isTemplate(file) || parts.length !== 2 || folder === undefined || !Object.hasOwn(lists, folder)) return undefined;
  return lists[folder]?.pages === false ? undefined : folder;
}

/** The id of the template an entry is drawn with, `drinks/_template`, whether or not the file is there. Undefined for a page that is no entry, and for an entry with no page of its own. */
export function templateOf(file: string, lists: Lists): string | undefined {
  if (isUnderscore(file)) return undefined;
  const name = listOf(file, lists);
  return name === undefined || lists[name]?.pages === false ? undefined : `${name}/${templateName}`;
}

/** The files in `content/` whose name starts with `_`, from the site's root, with forward slashes, in order. None when there is no `content/`. */
export function underscoreFilesIn(root: string): string[] {
  const folder = path.join(root, contentFolder);
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.mdoc'))
    .map((file) => `${contentFolder}/${file.split(path.sep).join('/')}`)
    .filter(isUnderscore)
    .sort();
}

/** What the template of each collection holds, by the collection's name. A collection with no template file is left out. */
export function templatesIn(root: string, lists: Lists): Record<string, TemplateFacts & { file: string }> {
  const found: Record<string, TemplateFacts & { file: string }> = {};
  for (const file of underscoreFilesIn(root)) {
    const name = templateFor(file, lists);
    if (name !== undefined) found[name] = { file, ...templateFacts(readFileSync(path.join(root, file), 'utf8')) };
  }
  return found;
}

/** Every name a template of this collection can print. */
export const namesFor = (list: List | undefined): string[] => [...pageFieldsShown, ...Object.keys(list?.fields ?? {}).filter((name) => !pageFieldsShown.includes(name))];

const day = (value: Date, lang: string): string => {
  try {
    return new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(value);
  } catch {
    return value.toISOString().slice(0, 10);
  }
};

/**
 * An entry's fields as a template prints them: already words. A date is in
 * the site's language, several values are one line with commas, a group that
 * holds several is one line too, and a field the entry leaves out is empty,
 * so it prints nothing.
 */
export function wordsOf(list: List | undefined, data: Readonly<Record<string, unknown>>, lang: string): Record<string, string> {
  const words: Record<string, string> = {};
  for (const name of namesFor(list)) {
    const value = data[name];
    const field = list?.fields[name];
    if (value instanceof Date) words[name] = day(value, lang);
    else if (field) {
      const said = shown(field, value);
      words[name] = Array.isArray(said) ? said.join(', ') : said;
    } else words[name] = value === undefined || value === null ? '' : String(value);
  }
  return words;
}

/** What a check and the page route read of a template's source. */
export interface TemplateFacts {
  /** True when it has a `# ` heading, so it draws the title and an entry needs none. */
  title: boolean;
  /** How many `{% body /%}` it holds. One is right. */
  bodies: number;
  /** How many of its headings below `# ` come before the entry's words. */
  headingsBefore: number;
  /** The fields it shows, each `$` name once, in the order they first appear. */
  shows: string[];
}

export function templateFacts(source: string): TemplateFacts {
  let title = false;
  let bodies = 0;
  let headingsBefore = 0;
  const shows = new Set<string>();
  for (const node of Markdoc.parse(source).walk()) {
    const values = node.type === 'text' ? [node.attributes.content] : Object.values(node.attributes);
    for (const value of values.flatMap((each) => [...Markdoc.Ast.getAstValues(each)])) {
      if (Markdoc.Ast.isVariable(value) && value.path[0] !== undefined) shows.add(String(value.path[0]));
    }
    if (node.type === 'tag' && node.tag === bodyTag) bodies += 1;
    else if (node.type === 'heading') {
      if (node.attributes.level === 1) title = true;
      else if (bodies === 0) headingsBefore += 1;
    }
  }
  return { title, bodies, headingsBefore, shows: [...shows] };
}

/**
 * The headings of an entry's page, for a contents list: the template's that
 * come before the entry's words, the entry's own, then the rest of the
 * template's. A template's heading that prints a field has no words until the
 * page is drawn, so it is left out.
 */
export function headingsThrough<Heading extends { depth: number; text: string }>(template: readonly Heading[], own: readonly Heading[], facts: TemplateFacts): Heading[] {
  const below = template.filter(({ depth }) => depth > 1);
  const named = (headings: readonly Heading[]): Heading[] => headings.filter(({ text }) => text.trim() !== '');
  return [...named(below.slice(0, facts.headingsBefore)), ...own.filter(({ depth }) => !(facts.title && depth === 1)), ...named(below.slice(facts.headingsBefore))];
}

const metadata = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

/**
 * An entry's page as one Markdoc source, for its Markdown copy: the
 * template with each `$` name written out and the entry's own words where
 * `{% body /%}` is. An entry of a collection with no template is its own
 * source. `file` is the entry, from the site's root.
 */
export function drawnSource(root: string, file: string, lists: Lists, lang: string): string {
  const own = readFileSync(path.join(root, file), 'utf8');
  const name = listOf(file, lists);
  const template = name === undefined ? undefined : path.join(root, contentFolder, name, `${templateName}.mdoc`);
  if (name === undefined || template === undefined || lists[name]?.pages === false || !existsSync(template)) return own;
  let data: unknown;
  try {
    // Read as Astro reads it, so a date is the same day here as on the page.
    data = parseYaml((Markdoc.parse(own).attributes.frontmatter as string | undefined) ?? '', { customTags: ['timestamp'] });
  } catch {
    return own;
  }
  const set = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  const words = wordsOf(lists[name], set, lang);
  // The entry's picture is the file its metadata names. With none, the block has no picture.
  const picture = typeof set[pictureField] === 'string' ? set[pictureField] : undefined;
  const said = (value: unknown): unknown => {
    if (!Markdoc.Ast.isVariable(value)) return value;
    const field = String(value.path[0] ?? '');
    return field === pictureField ? picture : (words[field] ?? '');
  };
  const mark = 'carapace-entry-words-go-here';
  const tree = Markdoc.parse(readFileSync(template, 'utf8').replace(metadata, ''));
  const filled = (node: Node): Node => {
    if (node.type === 'tag' && node.tag === bodyTag) {
      return new Markdoc.Ast.Node('paragraph', {}, [new Markdoc.Ast.Node('inline', {}, [new Markdoc.Ast.Node('text', { content: mark })])]);
    }
    const copy = new Markdoc.Ast.Node(node.type, Object.fromEntries(Object.entries(node.attributes).map(([key, value]) => [key, said(value)] as const).filter(([, value]) => value !== undefined)), node.children.map(filled), node.tag);
    copy.inline = node.inline;
    copy.annotations = [];
    return copy;
  };
  const [before = '', after = ''] = Markdoc.format(filled(tree)).split(mark);
  return `${before}${own.replace(metadata, '').trim()}\n${after}`;
}

/**
 * What a change does to the templates of the site's collections, a line for
 * each, for the statement: which one, and how many pages it redraws.
 * `changed` is every file the change touches, from the site's root. `main`
 * is a folder that holds the site as it is on the default branch, when the
 * check was told where that is.
 */
export function templateChanges(root: string, changed: readonly string[], lists: Lists, main?: string): string[] {
  const pages = (n: number): string => `${n} ${n === 1 ? 'page is' : 'pages are'}`;
  return changed
    .filter(isTemplate)
    .sort()
    .flatMap((file) => {
      const name = templateFor(file, lists);
      if (name === undefined) return [];
      const folder = path.join(root, contentFolder, name);
      const entries = !existsSync(folder)
        ? 0
        : readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((each) => each.endsWith('.mdoc') && listOf(`${name}/${each.split(path.sep).join('/')}`, lists) === name).length;
      if (!existsSync(path.join(root, file))) return [`The template for ${name} was removed. ${pages(entries)} drawn from ${entries === 1 ? 'its' : 'their'} own ${entries === 1 ? 'file' : 'files'} again.`];
      if (main !== undefined && !existsSync(path.join(main, file))) return [`The collection ${name} has a template now. ${pages(entries)} drawn with it.`];
      return [`The template for ${name} changed. ${pages(entries)} drawn with it.`];
    });
}
