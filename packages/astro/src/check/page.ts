import Markdoc, { type Config, type Node, type ValidationError } from '@markdoc/markdoc';
import { z } from 'astro/zod';
import { LineCounter, parse as parseYaml, parseDocument, YAMLParseError } from 'yaml';
import { ownFolder } from '../block-page.js';
import { columnWidth, wideWidths } from '../pictures.js';
import { pictureFile } from './picture-file.js';
import { closest, isNear } from '../closest.js';
import { isEmbed, listed, mediaFiles, sourceKind } from '../embeds.js';
import { contentFolder } from '../folders.js';
import { allFields, frontmatterFields, frontmatterShape } from '../frontmatter.js';
import { iconSetName } from '../icons.js';
import { exampleOf, isShownOnly, kindOf, listFields, listOf, listShape, showNames } from '../lists.js';
import { tagSchemas } from '../markdoc/schema.js';
import { pageSums } from '../sums.js';
import { bodyTag, isTemplate, namesFor, pictureField, templateFields, templateFor, templateName } from '../template.js';
import { tabAlone } from '../tab-sets.js';
import { currentBlocks, namedBlocks, renamedTags, type Registry } from '../registry/index.js';
import { settingsFrom, type Settings } from '../settings.js';
import { isSafeUrl, linkRule, urlRule } from '../url.js';

/** One thing wrong with a page. The shape every check returns (SPEC.md, "Plugin interface"). */
export interface Problem {
  level: 'error' | 'warn';
  /** The file, from the site's root, with forward slashes. */
  file: string;
  /** The line in the file, counted from 1. */
  line: number;
  message: string;
  /** What to change, written for an agent to act on. */
  fix: string;
  /** Which row of the default checks the finding belongs to, for the statement's first lines. Only Carapace's own checks set it. */
  about?: Row;
}

/** The rows of the default checks that a finding can belong to (SPEC.md, "The default checks"). Packages are read before the check runs. */
export type Row = 'secrets' | 'outside' | 'code' | 'place' | 'harm';

/** The same findings, marked with their row. */
export const aboutRow = (about: Row, problems: readonly Problem[]): Problem[] => problems.map((problem) => ({ ...problem, about }));

type Found = Omit<Problem, 'file'>;

/** A file a page names, such as `./photo.jpg`: where that is from the site's root, and whether it is there. */
export type FindFile = (src: string) => { path: string; exists: boolean; /** Where the file is on disk, for a check that reads it. */ file?: string };

/** True for a file next to the page. A site path (/logo.png) and an address (https://...) are not. */
const isLocal = (src: string): boolean => !/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(src);

/** Past these a picture file is more than any screen is drawn from: 5120 px across, or 4 MB. */
const tooWide = 5120;
const tooHeavy = 4_000_000;
/** A PNG with no see-through part, past this size, is most likely a photo. */
const heavyPng = 500_000;

/** An HTML tag written into prose, such as `<div class="box">` or `</script>`. Not `1 < 2`, and not an address in angle brackets. */
const htmlTag = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/i;
const short = (text: string): string => (text.length > 60 ? `${text.slice(0, 57)}...` : text);

const list = (names: readonly string[]): string => names.join(', ');
const reference = 'See the block reference for an example.';

/** The tags Markdoc adds on its own. The registry is the whole grammar, so they are refused. */
const refused: Record<string, { why: string; fix: string }> = {
  if: {
    why: 'Content never holds logic.',
    fix: 'Remove the {% if %} and {% /if %} lines, and keep only the content that should always show.',
  },
  else: {
    why: 'Content never holds logic.',
    fix: 'Remove the {% else /%} line, and keep only the content that should always show.',
  },
  partial: {
    why: 'A page holds all of its own content.',
    fix: 'Remove the tag, and write the content into this page.',
  },
  slot: {
    why: 'No block has slots.',
    fix: 'Remove the {% slot %} and {% /slot %} lines, and keep the content inside the block.',
  },
};

/** What Markdoc validates against: its own Markdown nodes, and the registry's tags and nothing else. A code block also takes a `title`, the line in the bar above it, and a line of pictures takes `decorative`. */
const configs = new WeakMap<Registry, Config>();
function configFor(registry: Registry): Config {
  let config = configs.get(registry);
  if (!config) configs.set(registry, (config = { nodes: { ...Markdoc.nodes, fence: { ...Markdoc.nodes.fence, attributes: { ...Markdoc.nodes.fence.attributes, title: { type: String } } }, paragraph: { ...Markdoc.nodes.paragraph, attributes: { ...Markdoc.nodes.paragraph.attributes, decorative: { type: Boolean, render: false } } } }, tags: tagSchemas(registry) }));
  return config;
}

const quote = (value: unknown): string => (typeof value === 'string' ? `"${value}"` : String(value));

/** How to write a value of each type, for a fix line. */
function written(registry: Registry, tag: string, name: string): string {
  const attribute = registry[tag]?.attributes[name];
  if (!attribute) return `${name}="..."`;
  if (attribute.values) return `${name}=${quote(attribute.default ?? attribute.values[0])}`;
  if (attribute.type === 'number') return `${name}=2`;
  if (attribute.type === 'boolean') return `${name}=true`;
  if (attribute.type === 'url' || attribute.type === 'link') return `${name}="/a-page/"`;
  return `${name}="..."`;
}

const didYouMean = (name: string, candidates: readonly string[]): string => {
  const nearest = closest(name, candidates);
  return nearest && isNear(name, nearest) ? `Did you mean '${nearest}'? ` : '';
};

/** What other tools call a block, and the block here that does that job. Asked only when no name is a near miss. */
const otherNames: Readonly<Record<string, string>> = {
  pricing: 'plan', price: 'plan', prices: 'plan', tier: 'plan',
  testimonial: 'quote', testimonials: 'quote', review: 'quote', blockquote: 'quote',
  faq: 'details', accordion: 'details', collapse: 'details', toggle: 'details',
  cta: 'section', banner: 'section', band: 'section',
  features: 'grid', columns: 'grid', column: 'grid', cards: 'grid', row: 'grid',
  team: 'person', member: 'person', author: 'person', profile: 'person',
  slider: 'carousel', slideshow: 'carousel',
  alert: 'callout', note: 'callout', warning: 'callout', tip: 'callout', info: 'callout',
  video: 'embed', youtube: 'embed', vimeo: 'embed', map: 'embed', iframe: 'embed',
  image: 'figure', img: 'figure', picture: 'figure', photo: 'figure',
  stats: 'stat', metric: 'stat', metrics: 'stat', number: 'stat',
  contact: 'form', newsletter: 'form', signup: 'form',
  logo: 'logos', clients: 'logos', partners: 'logos',
  lightbox: 'gallery', images: 'gallery', photos: 'gallery',
  tabs: 'tab', header: 'hero', masthead: 'hero', jumbotron: 'hero',
  sidebar: 'aside', link: 'button', label: 'badge', tag: 'badge', pill: 'badge',
  blog: 'collection', posts: 'collection', list: 'collection', feed: 'collection',
  hours: 'business', address: 'business', location: 'business',
  roadmap: 'timeline', history: 'timeline', process: 'steps', howto: 'steps',
  calculator: 'calc', field: 'input', comparison: 'table',
};

/** The block to use for a tag that isn't one: a near miss first, then what the name means elsewhere. Empty when neither. */
const blockFor = (name: string, candidates: readonly string[]): string => {
  const nearest = closest(name, candidates);
  if (nearest && isNear(name, nearest)) return nearest;
  const meant = [name, ...name.split('-')].map((word) => otherNames[word]).find((block) => block !== undefined && candidates.includes(block));
  return meant ?? '';
};

/** Markdoc's finding, as a message and a fix. Markdoc says what is wrong; this adds what to do. */
function explain(registry: Registry, error: ValidationError, node: Node): Pick<Found, 'message' | 'fix'> {
  // An old name still works, and is never offered.
  const tagNames = Object.keys(currentBlocks(registry));
  const tag = node.tag ?? '';
  const entry = registry[tag];
  const name = /'([^']+)'/.exec(error.message)?.[1] ?? '';
  const attributes = Object.keys(entry?.attributes ?? {});

  switch (error.id) {
    case 'tag-undefined':
      return {
        message: `'${tag}' is not a tag in the registry.`,
        // With a block to point at, the fix is short. With none, it lists them all.
        fix: blockFor(tag, tagNames)
          ? `Did you mean '${blockFor(tag, tagNames)}'? blocks.md lists every block. Or write it as plain Markdown.`
          : `Use one of: ${list(tagNames)}. Or write it as plain Markdown.`,
      };

    case 'attribute-undefined':
      if (node.type !== 'tag') {
        return {
          message: `Markdown takes no attribute '${name}' here.`,
          fix: `Remove ${name} from the {% ... %} at the end of the line.`,
        };
      }
      if (name === 'class' || name === 'id') {
        return {
          message: `${name === 'id' ? 'An id' : 'A class'} can't be set on '${tag}'.`,
          fix:
            `Remove it. Styling comes from the block's own attributes` +
            (attributes.length ? `: ${list(attributes)}.` : ', and this block has none.') +
            (name === 'class' ? ` A name for the site's own styles goes on the block that holds this one: ${list(namedBlocks)}.` : ''),
        };
      }
      return {
        message: `'${tag}' has no attribute '${name}'.`,
        fix: attributes.length
          ? `${didYouMean(name, attributes)}Remove it, or use one of: ${list(attributes)}.`
          : `Remove it. '${tag}' takes no attributes.`,
      };

    case 'attribute-value-invalid': {
      // A block's own name, written with a dot. The message says what is wrong with it.
      if (node.attributes.class !== undefined && /name/.test(error.message) && !Object.hasOwn(entry?.attributes ?? {}, 'class')) {
        return { message: error.message, fix: `Write a name of the site’s own after a dot, such as {% ${tag} .intro %}, and style it as .intro in src/styles/custom.css.` };
      }
      const attribute = entry?.attributes[name];
      if (attribute?.values) {
        return {
          message: attribute.alsoTrue === undefined ? error.message : `Attribute '${name}' of '${tag}' must be one of ${attribute.values.map(quote).join(', ')}. Got '${String(node.attributes[name])}' instead.`,
          fix: `Set ${name} to one of: ${attribute.values.map(quote).join(', ')}.${attribute.alsoTrue === undefined ? '' : ` ${name}=true is ${quote(attribute.alsoTrue)}.`}`,
        };
      }
      if (attribute?.type === 'url') return { message: error.message, fix: `Use ${urlRule}.` };
      if (attribute?.type === 'link') return { message: error.message, fix: `Use ${linkRule}.` };
      if (tag === 'icon') {
        const nearest = /Did you mean '([^']+)'/.exec(error.message)?.[1] ?? 'check';
        return { message: error.message, fix: `Write name="${nearest}", or the name of another ${iconSetName} icon.` };
      }
      return { message: error.message, fix: `Change the value of ${name}. ${reference}` };
    }

    case 'attribute-type-invalid': {
      const type = entry?.attributes[name]?.type;
      const named = entry?.attributes[name];
      if (named?.alsoTrue !== undefined && named.values) {
        return {
          message: `Attribute '${name}' of '${tag}' must be one of ${named.values.map(quote).join(', ')}.`,
          fix: `Write it in double quotes: ${name}=${quote(named.alsoTrue)}. ${name}=true is ${quote(named.alsoTrue)} too.`,
        };
      }
      const bare = type === 'number' || type === 'boolean';
      return {
        message: `Attribute '${name}' of '${tag}' must be ${type === 'number' ? 'a number' : type === 'boolean' ? 'true or false' : 'text'}.`,
        fix: `Write it ${bare ? 'without quotes' : 'in double quotes'}: ${written(registry, tag, name)}.`,
      };
    }

    case 'attribute-missing-required':
      return {
        message: `'${tag}' needs the attribute '${name}'.`,
        fix: `Add ${written(registry, tag, name)} to the opening tag. ${entry?.attributes[name]?.description ?? ''}`.trim(),
      };

    case 'tag-placement-invalid':
      return {
        message: `'${tag}' must have its opening and closing tags on their own lines.`,
        fix:
          entry?.children === 'none'
            ? `Put {% ${tag} ... /%} on a line of its own, with a blank line before and after.`
            : `Put {% ${tag} %} on one line, the content on the next lines, and {% /${tag} %} on its own line.`,
      };

    case 'tag-selfclosing-has-children':
      return {
        message: `'${tag}' takes no content.`,
        fix: `Write it as {% ${tag} ... /%}, and remove {% /${tag} %} and what is between them.`,
      };

    case 'missing-closing':
      if (node.type !== 'tag') break;
      return entry?.children === 'none'
        ? {
            message: `'${tag}' is not closed.`,
            fix: `'${tag}' takes no content. End the tag with a slash: {% ${tag} ... /%}.`,
          }
        : {
            message: `'${tag}' is not closed.`,
            fix: `Add {% /${tag} %} on its own line after the content.`,
          };

    case 'missing-opening':
      return {
        message: `'${tag}' is closed here, but it was never opened.`,
        fix: `Remove {% /${tag} %}, or add {% ${tag} %} on its own line before the content.`,
      };

    case 'parse-error':
      return {
        message: `A tag here is not written correctly. ${error.message}`,
        fix: 'Write a tag as {% name attribute="value" %}, with {% and %} on the same line, and a closing tag for every opening one.',
      };

    case 'child-invalid':
      return {
        message: error.message,
        fix: `Move it out of '${tag || node.type}', or write it another way. ${reference}`,
      };

    case 'table-syntax':
      return {
        message: 'A table holds only lists and --- lines.',
        fix: 'Write each row as a list with one item per cell, and put --- on a line between rows.',
      };
  }

  return { message: error.message, fix: `Fix the Markdoc on this line. ${reference}` };
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** The embed address to use in place of a watch page's, for the hosts people paste most. */
function embedHint(src: string, embeds: readonly string[]): string | undefined {
  let host = '';
  try {
    host = new URL(src).host;
  } catch {
    return undefined;
  }
  if (/^(www\.|m\.)?youtube\.com$|^youtu\.be$/.test(host) && embeds.includes('www.youtube-nocookie.com')) {
    return `Use YouTube's embed address: https://www.youtube-nocookie.com/embed/ and then the video's id.`;
  }
  if (/^(www\.)?vimeo\.com$/.test(host) && embeds.includes('player.vimeo.com')) {
    return `Use Vimeo's embed address: https://player.vimeo.com/video/ and then the video's id.`;
  }
  return undefined;
}

/** The widest a picture is drawn inside a gallery or a carousel, and beside a quote's name, in CSS pixels. */
const thumbWidth = 352;
const portraitWidth = 48;
const personWidth = 96;
const logoWidth = 160;

/** What a page's check reads of `content/site.json`. Left out, nothing about the file is checked. */
export interface SiteFacts {
  /** True when the file holds something the `business` block can draw. */
  business: boolean;
  /** For an entry whose collection has a template: whether the template draws the title. Left out when there is no template. */
  template?: { title: boolean; shows?: readonly string[] };
}

/**
 * Finds every problem in one page. `file` is only the label in the result.
 * `settings` are the site's, from its Astro config, with the blocks and the
 * metadata fields its plugins add. `find` looks for a file
 * the page names. Without it, the files a page names aren't looked for.
 * `site` is what `content/site.json` holds that a block draws from.
 */
/** The problems of one page in line order, each with its file. */
const sorted = (found: Found[], file: string): Problem[] =>
  found
    .sort((a, b) => a.line - b.line)
    .map((problem) => ({ level: problem.level, file, line: problem.line, message: problem.message, fix: problem.fix }));

export function checkPage(
  source: string,
  file: string,
  settings: Settings = settingsFrom(),
  find?: FindFile,
  site?: SiteFacts,
): Problem[] {
  const lines = source.split('\n');
  const { registry } = settings;
  const config = configFor(registry);
  const found: Found[] = [];
  const error = (line: number, message: string, fix: string): void => {
    found.push({ level: 'error', line, message, fix });
  };

  // The one folder a site can't have: in dev, the page that shows every block is served from it.
  if (file.startsWith(`${contentFolder}${ownFolder}/`)) {
    error(1, `The folder ${contentFolder}${ownFolder}/ is Carapace's own. In dev it holds the page that shows every block.`, 'Move the page to a folder with another name.');
  }

  // A collection's template is read like a page, with its own rules: a `$` name is a field of the entry, and one `{% body /%}`.
  const template = isTemplate(file);
  const collection = template ? templateFor(file, settings.lists) : undefined;
  const names = collection === undefined ? [] : namesFor(settings.lists[collection]);
  const bodies: number[] = [];
  if (template && collection === undefined) {
    const made = Object.entries(settings.lists).filter(([, { pages }]) => pages).map(([name]) => name);
    error(
      1,
      `A template belongs to a collection whose entries have pages, and this folder isn't one.`,
      made.length > 0
        ? `Move it to ${made.map((name) => `${contentFolder}/${name}/${templateName}.mdoc`).join(' or ')}, or remove it.`
        : `Remove it, or add the collection to "collections" in carapace.settings.json with "pages": true.`,
    );
  }

  let heroes = 0;
  let paged = 0;
  /** True for a list item whose first words are bold: `- **38** years`. */
  const startsBold = (item: Node): boolean => {
    let first: Node | undefined = item.children[0];
    while (first && ['paragraph', 'inline'].includes(first.type)) first = first.children[0];
    return first?.type === 'strong';
  };

  const warn = (line: number, message: string, fix: string): void => {
    found.push({ level: 'warn', line, message, fix });
  };

  /**
   * A picture a page draws, as a file. None of these stops a build: each is a picture that will look
   * worse than it could, or cost more than it should.
   */
  const picture = (line: number, src: string, shown: number = columnWidth): void => {
    if (!isSafeUrl(src)) return;
    if (src.startsWith('/') && !src.startsWith('//') && !/\.svg$/i.test(src)) {
      warn(line, `'${src}' is a picture in public/, so it is sent as it is: one size for every screen, and the page jumps as it loads.`, `Put the file next to the page and name it './${src.split('/').pop()}'. Then it is sent in the size and format each screen needs.`);
      return;
    }
    const at = find && isLocal(src) ? find(src) : undefined;
    const facts = at?.exists && at.file ? pictureFile(at.file) : undefined;
    if (!facts) return;
    const megabytes = `${(facts.bytes / 1_000_000).toFixed(1)} MB`;
    if (facts.width > tooWide || facts.bytes > tooHeavy) {
      warn(line, `'${src}' is ${facts.width} px wide and ${megabytes}. No screen is drawn more than ${wideWidths.at(-1)} px across, so the rest only slows each build and each copy of the repo.`, `Save it ${wideWidths.at(-1)} px wide and name that file.`);
    } else if (facts.format === 'png' && facts.opaque && facts.bytes > heavyPng) {
      warn(line, `'${src}' is a PNG of ${megabytes} with no see-through part, which is what a photo saved as a PNG looks like.`, 'Save a photo as a JPEG. A PNG is for a drawing, a screenshot or a picture with a see-through part.');
    }
    if (facts.format !== 'gif' && facts.format !== 'png' && facts.width < shown) {
      const where = shown === columnWidth ? 'A picture in a column of text' : 'A picture here';
      warn(line, `'${src}' is ${facts.width} px wide. ${where} is drawn ${shown} px wide, and from ${shown * 2} px of file on a sharp screen, so this one is drawn smaller and looks soft there.`, `Use a file at least ${shown * 2} px wide if there is one.${shown === columnWidth ? ' A small logo is fine as it is.' : ''}`);
    }
  };

  /** A file next to the page that isn't there. The build would stop at the first one. */
  const missing = (line: number, what: string, src: string): boolean => {
    if (!find || !isLocal(src)) return false;
    const { path: at, exists } = find(src);
    if (exists) return false;
    error(line, `${what} names '${src}', and there is no file at ${at}.`, 'Put the file there, next to the page, or fix the name.');
    return true;
  };

  const document = Markdoc.parse(source);

  /** Markdoc counts lines from 0 and a file counts from 1. */
  const lineOf = (node: Node): number => (node.location?.start.line ?? node.lines[0] ?? 0) + 1;

  /**
   * The line that holds `text`, inside the lines a node covers. Markdoc gives
   * a piece of a paragraph the paragraph's first line, which can be lines away.
   */
  const lineWith = (node: Node, text: string): number => {
    const first = node.lines[0] ?? 0;
    const last = node.lines.at(-1) ?? first + 1;
    for (let index = first; index < last; index++) {
      if (lines[index]?.includes(text)) return index + 1;
    }
    return lineOf(node);
  };

  // Metadata.
  const raw = document.attributes.frontmatter as string | undefined;
  if (template) {
    // A template's metadata is for every entry: how the page is laid out, and nothing about one page.
    let data: unknown;
    try {
      data = raw === undefined ? {} : (parseYaml(raw) ?? {});
    } catch (problem) {
      const at = problem instanceof YAMLParseError ? (problem.linePos?.[0].line ?? 1) : 1;
      error(at + 1, `The metadata is not valid YAML: ${problem instanceof Error ? (problem.message.split('\n')[0] ?? '') : String(problem)}`, 'Write each field as name: value on its own line, between the two --- lines.');
    }
    if (typeof data === 'object' && data !== null && !Array.isArray(data) && raw !== undefined) {
      const rawLines = raw.split('\n');
      const keyLine = (key: string): number => {
        const index = rawLines.findIndex((line) => line.startsWith(`${key}:`) || line.startsWith(`${key} `));
        return index === -1 ? 1 : index + 2;
      };
      const shape = frontmatterShape(() => z.string(), settings.fields) as Record<string, z.ZodType>;
      for (const [key, value] of Object.entries(data)) {
        const field = frontmatterFields[key as keyof typeof frontmatterFields];
        if (!templateFields.includes(key)) {
          error(keyLine(key), `A template's metadata takes only ${list(templateFields)}. Found '${key}'.`, `Remove it. '${key}' goes in each entry's own metadata.`);
        } else if (shape[key] && !shape[key].safeParse(value).success) {
          error(keyLine(key), `Metadata field '${key}' must be ${field.kind}.`, `Write it like this: ${field.example}`);
        }
      }
    }
  } else if (raw === undefined) {
    error(
      1,
      'The page has no metadata.',
      `Start the file with three lines: ---, then ${frontmatterFields.title.example}, then ---. Add ${frontmatterFields.description.example} too.`,
    );
  } else {
    // The metadata starts on line 2, after the opening ---.
    const keyLine = (key: string): number => {
      const index = raw.split('\n').findIndex((line) => new RegExp(`^${key}\\s*:`).test(line));
      return index === -1 ? 1 : index + 2;
    };
    let data: unknown;
    try {
      data = parseYaml(raw) ?? {};
    } catch (problem) {
      const at = problem instanceof YAMLParseError ? (problem.linePos?.[0].line ?? 1) : 1;
      error(
        at + 1,
        `The metadata is not valid YAML: ${problem instanceof Error ? (problem.message.split('\n')[0] ?? '') : String(problem)}`,
        'Write each field as name: value on its own line, between the two --- lines. A value that holds a colon goes in double quotes, and carapace format adds them.',
      );
    }
    if (data !== undefined) {
      // An entry of a collection has the page's fields and its collection's.
      const listName = listOf(file, settings.lists);
      const ofList = listName === undefined ? undefined : settings.lists[listName];
      const all = { ...allFields(settings.fields), ...(ofList ? listFields(ofList) : {}) };
      const fields = Object.keys(all);
      const result = z.strictObject({ ...frontmatterShape(() => z.string(), settings.fields), ...(ofList ? listShape(ofList) : {}) }).safeParse(data);
      // Where something inside a field is: the line of the item of a list, or of a field of a group.
      const counter = new LineCounter();
      const document = parseDocument(raw, { lineCounter: counter });
      const lineIn = (at: readonly PropertyKey[]): number | undefined => {
        for (let depth = at.length; depth > 0; depth -= 1) {
          const node: unknown = document.getIn(at.slice(0, depth), true);
          const start = (node as { range?: [number, number, number] } | undefined)?.range?.[0];
          if (start !== undefined) return counter.linePos(start).line + 1;
        }
        return undefined;
      };
      for (const issue of result.success ? [] : result.error.issues) {
        // Inside a list field: which item, and which field of its group.
        if (issue.path.length > 1 || (issue.code === 'unrecognized_keys' && issue.path.length === 1)) {
          const [top, ...rest] = issue.path;
          const key = String(top);
          const field = ofList?.fields[key];
          const item = typeof rest[0] === 'number' ? rest[0] : undefined;
          const inner = rest.find((part) => typeof part === 'string') as string | undefined;
          const where = `'${key}'${item === undefined ? '' : `, item ${item + 1}`}`;
          const group = Object.keys(field?.fields ?? {});
          if (issue.code === 'unrecognized_keys') {
            for (const odd of issue.keys) {
              const pair = (document.getIn(issue.path, true) as { items?: { key?: { value?: unknown; range?: [number, number, number] } }[] } | undefined)?.items?.find((each) => each.key?.value === odd);
              const start = pair?.key?.range?.[0];
              error(start === undefined ? (lineIn(issue.path) ?? keyLine(key)) : counter.linePos(start).line + 1, `${where} has no field '${odd}'.`, `${didYouMean(odd, group)}Remove it. The fields are: ${list(group)}.`);
            }
          } else if (inner !== undefined && field?.fields?.[inner]) {
            const each = field.fields[inner];
            const there = document.hasIn(issue.path);
            if (there) error(lineIn(issue.path) ?? keyLine(key), `${where}: '${inner}' must be ${kindOf(each)}.`, `Write it like this: ${exampleOf(inner, each)}`);
            else error(lineIn(issue.path.slice(0, -1)) ?? keyLine(key), `${where} needs '${inner}'.`, `Add it to that item, like this: ${exampleOf(inner, each)}`);
          } else if (field) {
            error(lineIn(issue.path) ?? keyLine(key), `${where} must be ${field.fields ? `a group with ${group.join(', ')}` : kindOf(field)}.`, `Write the field like this:\n${exampleOf(key, field)}`);
          } else {
            error(keyLine(key), `Metadata field '${key}' must be ${all[key]?.kind ?? 'one value'}.`, `Write it like this: ${all[key]?.example ?? `${key}: value`}`);
          }
          continue;
        }
        if (issue.code === 'unrecognized_keys') {
          for (const key of issue.keys) {
            error(
              keyLine(key),
              `The metadata has no field '${key}'.`,
              `${didYouMean(key, fields)}Remove it. The fields are: ${list(fields)}.`,
            );
          }
          continue;
        }
        const key = String(issue.path[0] ?? '');
        const field = all[key];
        if (!field) {
          error(1, `Metadata: ${issue.message}`, 'Write the metadata as name: value lines.');
        } else if (typeof data === 'object' && data !== null && key in data) {
          error(keyLine(key), `Metadata field '${key}' must be ${field.kind}.`, `Write it like this: ${field.example}`);
        } else {
          error(1, `The metadata needs '${key}'.`, `Add a line between the --- lines, like this: ${field.example}`);
        }
      }
      const image = (data as { image?: unknown } | null)?.image;
      if (typeof image === 'string') missing(keyLine('image'), `Metadata field 'image'`, image);
    }
  }

  // The body.
  const headings: Node[] = [];

  const visit = (node: Node, parents: Node[]): void => {
    const tag = node.type === 'tag' ? (node.tag ?? '') : '';
    let skipMarkdoc = false;

    if (node.type === 'fence') {
      // Markdoc runs tags inside a code block, so an example would render as a real block.
      const holdsTag = [...node.walk()].some((inside) => inside.type === 'tag');
      const unclosed = node.errors.some(({ id }) => id === 'missing-closing');
      if (holdsTag || unclosed) {
        error(
          lineOf(node),
          'This code block holds a Markdoc tag, which would render as a real block.',
          'Add {% process=false %} after the language on the opening line, such as ```markdoc {% process=false %}.',
        );
        return;
      }
    }

    const refusal = refused[tag];
    if (refusal) {
      error(lineOf(node), `The '${tag}' tag is not allowed. ${refusal.why}`, refusal.fix);
      skipMarkdoc = true;
    }

    if (!skipMarkdoc) {
      // Variables and functions, as a value or in the text.
      const values: (readonly [string, unknown])[] = node.type === 'text' ? [['content', node.attributes.content]] : Object.entries(node.attributes);
      for (const [held, value] of values.flatMap(([key, each]) => [...Markdoc.Ast.getAstValues(each)].map((found) => [key, found] as const))) {
        if (Markdoc.Ast.isVariable(value)) {
          const name = `$${value.path.join('.')}`;
          const top = String(value.path[0] ?? '');
          if (!template) {
            error(lineWith(node, name), `Variables are not allowed. Found ${name}.`, `Write the value out in place of ${name}. Only a collection's template takes one.`);
          } else if (collection !== undefined && top === pictureField && value.path.length === 1) {
            // The entry's picture is a file and no words, so it goes where a block takes a picture.
            if (node.type !== 'tag' || held !== 'image') {
              error(lineWith(node, name), `${name} is the entry's picture, and a picture goes in a block's image option.`, `Write it as {% hero image=${name} alt=$title /%}, or as image=${name} on a section.`);
            }
          } else if (collection !== undefined && ((!names.includes(top) && top !== pictureField) || value.path.length > 1)) {
            // In a template a `$` name is a field of the entry, and each is handed over as words.
            error(
              lineWith(node, name),
              names.includes(top) || top === pictureField ? `${name} reaches inside a field. A template prints a whole field.` : `${name} is not a field of the collection '${collection}'.`,
              names.includes(top) || top === pictureField ? `Write $${top}.` : `${didYouMean(top, names)}The fields are: ${list(names.map((each) => `$${each}`))}. The entry's picture is $${pictureField}, in a block's image option.`,
            );
          }
        } else if (Markdoc.Ast.isFunction(value)) {
          const name = `${value.name}(`;
          error(lineWith(node, name), `Functions are not allowed. Found ${name}).`, `Write the result out in place of ${name}...).`);
        }
      }

      // A class or an id on Markdown. On a tag, Markdoc reports it as an unknown attribute.
      const styled = node.annotations.some(({ type, name }) => type === 'class' || name === 'id' || name === 'class');
      if (node.type !== 'tag' && styled) {
        error(
          lineOf(node),
          `A class or an id can't be set on Markdown.`,
          'Remove the {% ... %} at the end of the line. Headings get an id on their own, and styling comes from blocks.',
        );
      }

      if (node.type === 'heading' && node.attributes.level === 1) headings.push(node);

      // A tag that isn't finished stays in the page as text.
      if (node.type === 'text' && typeof node.attributes.content === 'string' && /\{%|%\}/.test(node.attributes.content)) {
        error(
          lineWith(node, node.attributes.content.includes('{%') ? '{%' : '%}'),
          'A tag on this line is not complete, so it would show as text.',
          'Write the whole tag on one line, from {% to %}. To show a tag as an example, put it in backticks.',
        );
      }

      // HTML in a page is never read as HTML. It is shown to the visitor as text, and a script in it never runs.
      const inCode = parents.some((parent) => parent.type === 'fence' || parent.type === 'code');
      const html = node.type === 'text' && !inCode && typeof node.attributes.content === 'string' ? htmlTag.exec(node.attributes.content) : null;
      if (html) {
        const script = /^<\/?script/i.test(html[0]);
        found.push({
          level: 'warn',
          line: lineWith(node, html[0]),
          message: script
            ? `${short(html[0])} is a script written into the page. A page never runs one, so a visitor would see it as text.`
            : `${short(html[0])} is HTML written into the page. A page shows it as text and doesn't read it as HTML.`,
          fix:
            (script
              ? 'Take it out of the page, and tell the site owner that content can’t hold a script. '
              : 'Use a block from the block reference in its place, or plain Markdown. ') +
            'To show these characters on purpose, put them in backticks.',
        });
      }

      // An old name is drawn as it always was until 1.0, and each use says what to write.
      const instead = registry[tag]?.replacedBy;
      if (instead !== undefined) {
        const now = renamedTags[tag];
        warn(lineOf(node), now ? `'${tag}' is now '${now}'. The old name stops working in 1.0.` : `'${tag}' is an old block. It stops working in 1.0.`, instead);
      }

      const { alt, decorative } = node.attributes;
      if (tag === 'media' && !isText(alt) && decorative !== true && !Markdoc.Ast.isAst(alt)) {
        error(
          lineOf(node),
          `'media' needs alt text.`,
          'Add alt="..." saying what it shows. For a picture that adds nothing to the meaning, add decorative=true.',
        );
      }
      if (tag === 'embed' && typeof alt === 'string' && !isText(alt)) {
        error(lineOf(node), `'embed' needs alt text.`, 'Write alt="..." with what it is, such as alt="A tour of the workshop".');
      }
      const { src, type } = node.attributes;
      // What an embed's address points to. One that isn't safe at all is Markdoc's to report.
      const kind = tag === 'embed' && typeof src === 'string' && isSafeUrl(src) ? sourceKind(src) : undefined;
      if (kind === 'image') {
        error(lineOf(node), `'embed' takes no picture. Got '${src}'.`, `Write it as Markdown, ![${isText(alt) ? alt : 'What it shows'}](${src}). For a caption, put that line inside a figure.`);
      }
      // An embedded page from a host that isn't on the list.
      if (((tag === 'media' && type === 'embed') || kind === 'page') && typeof src === 'string' && isSafeUrl(src) && !isEmbed(src, settings.embeds)) {
        if (kind === 'page' && !/^https?:/i.test(src)) {
          error(
            lineOf(node),
            `'embed' takes a video, an audio file or a page of another site. Got '${src}'.`,
            `Name a ${list([...mediaFiles.video, ...mediaFiles.audio]).replace(/, ([^,]+)$/, ' or $1')} file, or the https address of a page on ${listed(settings.embeds)}.`,
          );
        } else {
          error(
            lineOf(node),
            `An embed comes only from ${listed(settings.embeds)}, over https. Got '${src}'.`,
            embedHint(src, settings.embeds) ??
              'Use an address on one of those hosts. To allow another host, the site owner adds it to the embed list ' +
                `in carapace.settings.json: "embeds": ["..."].`,
          );
        }
      }
      if ((kind === 'video' || kind === 'audio') && isLocal(src as string)) missing(lineOf(node), `'embed'`, src as string);
      // A media file next to the page: it has to be there, and be a file its type loads.
      if (tag === 'media' && type !== 'embed' && typeof src === 'string' && isSafeUrl(src) && isLocal(src)) {
        const wanted = typeof type === 'string' && Object.hasOwn(mediaFiles, type) ? (type as keyof typeof mediaFiles) : 'image';
        const actual = sourceKind(src);
        const there = !missing(lineOf(node), `'media'`, src);
        if (there && wanted === 'image' && actual === 'image') picture(lineOf(node), src);
        if (there && find && actual !== wanted) {
          error(
            lineOf(node),
            `'media' with type="${wanted}" loads a ${list(mediaFiles[wanted]).replace(/, ([^,]+)$/, ' or $1')} file. Got '${src}'.`,
            actual === 'page' ? `Name ${wanted === 'image' ? 'an image' : `a ${wanted}`} file.` : `Set type="${actual}", or name ${wanted === 'image' ? 'an image' : `a ${wanted}`} file.`,
          );
        }
      }
      // What a video shows before it plays, and its captions: for a video only, and files that are there.
      for (const [name, files, what] of [['poster', mediaFiles.image, 'an image'], ['captions', ['vtt'], 'a .vtt']] as const) {
        const value = tag === 'media' || (kind !== undefined && kind !== 'image') ? node.attributes[name] : undefined;
        if (typeof value !== 'string') continue;
        if ((kind ?? type) !== 'video') {
          error(lineOf(node), `'${tag}' has ${name}, and only a video takes one.`, tag === 'media' ? `Take ${name} out, or set type="video".` : `Take ${name} out. A video is a src that ends in ${mediaFiles.video.join(' or ')}.`);
        } else if (isSafeUrl(value) && isLocal(value) && !missing(lineOf(node), `'${tag}'`, value) && find && !(files as readonly string[]).includes(/\.([a-z0-9]+)$/i.exec(value)?.[1]?.toLowerCase() ?? '')) {
          error(lineOf(node), `'${tag}' takes ${what} file as its ${name}. Got '${value}'.`, `Name ${what} file next to the page.`);
        } else if (!isLocal(value)) {
          error(lineOf(node), `'${tag}' takes a file next to the page as its ${name}. Got '${value}'.`, `Put the file next to the page and name it, such as ${name}="./${name === 'poster' ? 'poster.jpg' : 'captions.vtt'}".`);
        }
      }
      // The shape or the height of an embedded page: for a page only, one of the two, and a height a screen can show.
      if (tag === 'embed' && kind !== undefined && kind !== 'image') {
        const { ratio, height } = node.attributes as { ratio?: unknown; height?: unknown };
        for (const [name, value] of [['ratio', ratio], ['height', height]] as const) {
          if (value !== undefined && kind !== 'page') error(lineOf(node), `'embed' has ${name}, and only an embedded page takes one.`, `Take ${name} out. A ${kind} is as tall as it is.`);
        }
        if (kind === 'page' && ratio !== undefined && height !== undefined) error(lineOf(node), `'embed' has both 'ratio' and 'height'.`, `Keep 'height' for a page that needs room, such as a booking form, or 'ratio' for a video or a map.`);
        if (kind === 'page' && typeof height === 'number' && (!Number.isInteger(height) || height < 120 || height > 2000)) error(lineOf(node), `'embed' takes a height from 120 to 2000, in whole pixels. Got ${height}.`, 'Set a height in that range, such as height=700.');
      }
      if (tag === 'media' && (type === undefined || type === 'image') && typeof src === 'string' && src.startsWith('/')) picture(lineOf(node), src);
      // A collection the site's settings don't have, or a field the collection doesn't have.
      if ((tag === 'collection' || tag === 'entries') && typeof node.attributes.from === 'string') {
        const { from, show, limit, perPage } = node.attributes as { from: string; show?: unknown; limit?: unknown; perPage?: unknown };
        if (typeof perPage === 'number' && node.attributes.filter !== undefined) error(lineOf(node), `'${tag}' has both 'filter' and 'perPage'.`, `A search box looks through the entries on the page, so it would miss the ones on the other pages. Take 'perPage' out to show and search them all, or take 'filter' out.`);
        if (typeof perPage === 'number') {
          if (!Number.isInteger(perPage) || perPage < 1) error(lineOf(node), `'perPage' must be a whole number, 1 or more.`, 'Write it like perPage=12, or take it out to show every entry on one page.');
          else if (limit !== undefined) error(lineOf(node), `'${tag}' has both 'limit' and 'perPage'.`, `Keep 'limit' to show only the top few, or 'perPage' to show them all over several pages.`);
          else if (++paged > 1) error(lineOf(node), `This page splits two collections over pages, and a page's address can count only one.`, `Take 'perPage' off one of them, or show it on a page of its own.`);
        }
        if (typeof limit === 'number' && (!Number.isInteger(limit) || limit < 1)) {
          error(lineOf(node), `'limit' must be a whole number, 1 or more.`, 'Write it like limit=3, or take it out to show every entry.');
        }
        const names = Object.keys(settings.lists);
        const add = `add it to carapace.settings.json: "collections": { "${from}": { "pages": true, "fields": { } } }, and put its entries in ${contentFolder}/${from}/. The collections.md guide has the steps.`;
        if (!Object.hasOwn(settings.lists, from)) {
          error(
            lineOf(node),
            `The site has no collection named '${from}'.` + (names.length ? ` Its collections are: ${list(names)}.` : ''),
            names.length ? `${didYouMean(from, names)}Use one of those names. To make a new collection, ${add}` : `The site has no collections yet. To make one, ${add}`,
          );
        } else {
          const fields = Object.keys(settings.lists[from]?.fields ?? {});
          for (const name of showNames(show).filter((each) => !fields.includes(each))) {
            error(
              lineOf(node),
              `The collection '${from}' has no field '${name}' to show.`,
              `${didYouMean(name, fields)}${fields.length ? `Its fields are: ${list(fields)}.` : 'It has no fields of its own.'} The title, the description, the picture and the date are always shown, so leave those out.`,
            );
          }
        }
      }
      // A form the site's config doesn't have.
      const { name } = node.attributes;
      if (tag === 'form' && typeof name === 'string' && !Object.hasOwn(settings.forms, name)) {
        const names = Object.keys(settings.forms);
        const add = `the site owner sets it in carapace.settings.json: "forms": { "${name}": { "endpoint": "https://..." } }.`;
        error(
          lineOf(node),
          `The site has no form named '${name}'.` + (names.length ? ` Its forms are: ${list(names)}.` : ''),
          names.length
            ? `${didYouMean(name, names)}Use one of those names. To add a form, ${add}`
            : `The site has no forms yet. To add one, ${add}`,
        );
      }
      // hero: its picture is checked as any picture is, and it opens a page once.
      if (tag === 'hero') {
        const { image } = node.attributes;
        if (image !== undefined && !isText(alt) && decorative !== true && !Markdoc.Ast.isAst(alt)) {
          error(lineOf(node), `'hero' has a picture with no alt text.`, 'Add alt="..." saying what it shows. For a picture that adds nothing to the meaning, add decorative=true.');
        }
        if (typeof image === 'string' && isSafeUrl(image)) {
          if (!/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(image.split(/[?#]/)[0] ?? '')) {
            error(lineOf(node), `'hero' takes a picture as its image. Got '${image}'.`, `Name a ${list(mediaFiles.image).replace(/, ([^,]+)$/, ' or $1')} file next to the page.`);
          } else if (!isLocal(image) || !missing(lineOf(node), `'hero'`, image)) {
            picture(lineOf(node), image);
          }
        }
        if (node.attributes.layout === 'cover' && image === undefined) {
          error(lineOf(node), `'hero' has layout="cover" and no picture to put behind the words.`, 'Add image="./file.jpg" with alt="...", or take layout="cover" out.');
        }
        heroes += 1;
        if (heroes === 2) error(lineOf(node), 'The page has a second hero.', 'A hero opens a page, once. Use a section for the rest.');
      }
      // section: a picture behind its words is decoration, so it is checked as a file and takes no alt.
      if (tag === 'section') {
        const { image } = node.attributes;
        if (typeof image === 'string' && isSafeUrl(image)) {
          if (!/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(image.split(/[?#]/)[0] ?? '')) {
            error(lineOf(node), `'section' takes a picture as its image. Got '${image}'.`, `Name a ${list(mediaFiles.image).replace(/, ([^,]+)$/, ' or $1')} file next to the page.`);
          } else if (!isLocal(image) || !missing(lineOf(node), `'section'`, image)) {
            picture(lineOf(node), image);
          }
        }
      }
      // steps and the old stats each draw one list, which is the page's own Markdown.
      if (tag === 'steps' || tag === 'stats') {
        const lists = node.children.filter((child) => child.type === 'list');
        const ordered = tag === 'steps';
        const sample = ordered ? '1. **Book a time.** Online or by phone.' : '- **38** years on Mill Lane';
        if (lists.length !== 1 || node.children.length !== 1 || (lists[0]?.attributes.ordered === true) !== ordered) {
          error(lineOf(node), `'${tag}' holds one ${ordered ? 'numbered ' : ''}list and nothing else.`, `Write each ${ordered ? 'step' : 'figure'} as a list item between the tags, such as: ${sample}`);
        } else if (!ordered && lists[0]?.children.some((item) => !startsBold(item))) {
          error(lineOf(node), `An item in 'stats' doesn't start with its figure in bold.`, `Write the figure in bold and then its label, such as: ${sample}`);
        }
      }
      // business draws from content/site.json, which has to hold something to draw.
      if (tag === 'business' && site && !site.business) {
        error(lineOf(node), `'business' draws the business's details, and content/site.json has none.`, 'Add them to content/site.json: "business": { "phone": "+1 555 0100", "address": { "street": "12 Harbour Road", "city": "Halifax" } }. Or take the block out.');
      }
      if (node.type === 'image' && typeof node.attributes.src === 'string') {
        // Inside a gallery or a carousel a picture is drawn small, so a smaller file is enough.
        const small = parents.some((parent) => parent.type === 'tag' && (parent.tag === 'gallery' || parent.tag === 'carousel'));
        const logo = parents.some((parent) => parent.type === 'tag' && parent.tag === 'logos');
        if (!missing(lineWith(node, '!['), 'The image', node.attributes.src)) picture(lineWith(node, '!['), node.attributes.src, logo ? logoWidth : small ? thumbWidth : columnWidth);
      }
      // gallery: Markdown images and nothing else, so every item is a picture with alt text.
      if (tag === 'gallery' || tag === 'logos') {
        const leaves = (each: Node): Node[] => (['paragraph', 'inline'].includes(each.type) ? each.children.flatMap(leaves) : [each]);
        const items = node.children.flatMap(leaves).filter((each) => each.type !== 'softbreak' && !(each.type === 'text' && String(each.attributes.content ?? '').trim() === ''));
        if (items.length === 0 || items.some((each) => each.type !== 'image')) {
          error(lineOf(node), `'${tag}' holds Markdown images and nothing else.`, tag === 'gallery' ? 'Write each picture on a line of its own between the tags, such as: ![Two people repairing a bicycle](./workshop.jpg). For a picture with a caption, use figure.' : 'Write each logo on a line of its own between the tags, with the name as its alt text, such as: ![Shimano](./shimano.svg).');
        }
      }
      // The old tabs, people and plans hold only their own item. The item itself goes anywhere.
      for (const [outer, item] of [['people', 'person'], ['plans', 'plan'], ['tabs', 'tab']] as const) {
        if (tag === outer && (node.children.length === 0 || node.children.some((child) => child.type !== 'tag' || child.tag !== item))) {
          error(lineOf(node), `'${outer}' holds '${item}' blocks and nothing else.`, `Write one {% ${item} %} for each, between the tags.`);
        }

      }
      if (tabAlone(node, parents.at(-1))) {
        error(lineOf(node), `This 'tab' has no other tab beside it.`, 'Tabs are a choice of two or more: write another {% tab label="..." %} straight after this one. For one section that opens and closes, use details.');
      }
      if (tag === 'plan' && node.attributes.href !== undefined && !isText(node.attributes.action) && !Markdoc.Ast.isAst(node.attributes.action)) {
        error(lineOf(node), `'plan' has a link with no words for its button.`, 'Add action="..." with the words on the button, such as action="Book a tune-up".');
      }
      // timeline: one list, each item a date or a label in bold and then what happened.
      if (tag === 'timeline') {
        const lists = node.children.filter((child) => child.type === 'list');
        const sample = '- **1987** The shop opens.';
        if (lists.length !== 1 || node.children.length !== 1) {
          error(lineOf(node), `'timeline' holds one list and nothing else.`, `Write each moment as a list item between the tags, such as: ${sample}`);
        } else if (lists[0]?.children.some((item) => !startsBold(item))) {
          error(lineOf(node), `An item in 'timeline' doesn't start with its date in bold.`, `Write the date or a label in bold and then what happened, such as: ${sample}`);
        }
      }
      // quote and person: the picture is a small portrait next to the page. The name beside it is its alt text.
      if (tag === 'quote' || tag === 'person') {
        const { image } = node.attributes;
        if (typeof image === 'string' && isSafeUrl(image)) {
          if (!/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(image.split(/[?#]/)[0] ?? '')) {
            error(lineOf(node), `'${tag}' takes a picture as its image. Got '${image}'.`, `Name a ${list(mediaFiles.image).replace(/, ([^,]+)$/, ' or $1')} file next to the page.`);
          } else if (!isLocal(image) || !missing(lineOf(node), `'${tag}'`, image)) {
            picture(lineOf(node), image, tag === 'person' ? personWidth : portraitWidth);
          }
        }
      }
      // A picture's line that ends {% decorative=true %} is the one way a picture in the page goes without alt text.
      const decorated = parents.at(-2)?.type === 'paragraph' && parents.at(-2)?.attributes.decorative === true;
      if (node.type === 'image' && !isText(node.attributes.alt) && !decorated) {
        error(
          lineWith(node, '!['),
          'The image has no alt text.',
          'Say what it shows between the square brackets: ![Two people repairing a bicycle](./photo.jpg). A picture that adds nothing to the meaning goes on a line of its own that ends {% decorative=true %}.',
        );
      }
      // The rules for that line. Each is a way the word would hide something from a person who can't see the picture.
      if (node.type === 'paragraph' && node.attributes.decorative === true) {
        const held = node.children.flatMap((each) => (each.type === 'inline' ? each.children : [each])).filter((each) => each.type !== 'softbreak' && !(each.type === 'text' && String(each.attributes.content ?? '').trim() === ''));
        const holder = [...parents].reverse().find((parent) => parent.type === 'tag' && ['gallery', 'carousel', 'logos', 'figure'].includes(parent.tag ?? ''));
        if (held.some((each) => each.type === 'link' && each.children.some((inner) => inner.type === 'image'))) {
          error(lineOf(node), `A picture that is a link can't be decorative.`, 'The picture is all the link has to say where it goes. Say that between the square brackets, and remove {% decorative=true %}.');
        } else if (held.length === 0 || held.some((each) => each.type !== 'image')) {
          error(lineOf(node), `'decorative' goes on a line that holds a picture and nothing else.`, 'Put the picture on a line of its own and end that line with {% decorative=true %}. Or remove it and give the picture alt text.');
        } else if (held.some((each) => isText(each.attributes.alt))) {
          error(lineOf(node), 'A decorative picture has alt text.', 'Keep one. Remove the words between the square brackets, or remove {% decorative=true %}.');
        } else if (holder) {
          error(lineOf(node), `A picture in '${holder.tag}' can't be decorative.`, holder.tag === 'figure' ? 'A figure is a picture worth a caption. Say what it shows between the square brackets, or take it out of the figure.' : holder.tag === 'logos' ? 'Write the name between the square brackets, such as ![Acme](./acme.svg).' : 'Each picture there is one a visitor looks at. Say what it shows between the square brackets.');
        }
      }

      // Where an entry's own words go. Only a template takes it, once, and it holds nothing.
      if (tag === bodyTag) {
        if (!template) {
          error(lineOf(node), `'${bodyTag}' is only for a collection's template.`, `Remove it. In ${contentFolder}/<collection>/${templateName}.mdoc it marks where each entry's words go.`);
        } else {
          bodies.push(lineOf(node));
          if (node.children.length > 0 || Object.keys(node.attributes).length > 0 || node.inline) {
            error(lineOf(node), `'${bodyTag}' takes no options and holds nothing.`, `Write it on a line of its own, like this: {% ${bodyTag} /%}`);
          }
        }
      }
      const all = tag === bodyTag ? [] : (Markdoc.validator(node, { ...config, validation: { parents } }) as ValidationError[]);
      const has = (id: string): boolean => all.some((each) => each.id === id);
      const errors = all.filter(
        ({ id }) =>
          // One problem for one mistake: a value of the wrong type is also outside the allowed values,
          // and a tag that isn't closed swallows what follows it.
          !(id === 'attribute-value-invalid' && has('attribute-type-invalid')) &&
          !(id === 'tag-selfclosing-has-children' && has('missing-closing')),
      );
      for (const each of errors) {
        if (each.level !== 'critical' && each.level !== 'error' && each.level !== 'warning') continue;
        // Markdoc's own line when it gives one. A tag inside a paragraph is found by its text.
        const own = each.location?.start.line;
        const line = own !== undefined ? own + 1 : node.inline ? lineWith(node, `{% ${tag}`) : lineOf(node);
        found.push({ level: each.level === 'warning' ? 'warn' : 'error', line, ...explain(registry, each, node) });
      }
    }

    for (const child of [...Object.values(node.slots), ...node.children]) visit(child, [...parents, node]);
  };
  visit(document, []);

  // The page's sums: every name is one the page has, every formula reads, and none goes round in a circle.
  for (const { node, message, fix, find } of pageSums(document).problems) {
    const own = find !== undefined && lines.slice(node.lines[0] ?? 0, node.lines.at(-1) ?? 0).some((line) => line.includes(find));
    error(node.inline ? lineWith(node, own && find !== undefined ? find : `{% ${node.tag ?? ''}`) : lineOf(node), message, fix);
  }

  const [first, ...others] = headings;
  if (template) {
    if (bodies.length === 0) {
      error(lines.length, `The template has no {% ${bodyTag} /%}, so an entry's own words would not be drawn.`, `Add {% ${bodyTag} /%} on a line of its own, where each entry's words go.`);
    }
    for (const line of bodies.slice(1)) {
      error(line, `The template has more than one {% ${bodyTag} /%}.`, `Remove this one. An entry's words are drawn once, on line ${bodies[0]}.`);
    }
    for (const heading of others) {
      error(lineOf(heading), `The template has more than one '# ' heading.`, `Change this one to '## '. A page has one '# ' heading, its title, on line ${first ? lineOf(first) : 1}.`);
    }
    return sorted(found, file);
  }
  // A field the template shows and the entry leaves out prints nothing, which reads as a gap on the page.
  if (site?.template?.shows && raw !== undefined) {
    let set: unknown;
    try {
      set = parseYaml(raw) ?? {};
    } catch {
      // Said above, as an error.
    }
    if (typeof set === 'object' && set !== null && !Array.isArray(set)) {
      const has = (name: string): boolean => {
        const value = (set as Record<string, unknown>)[name];
        return !(value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0));
      };
      for (const name of site.template.shows.filter((each) => !has(each))) {
        warn(
          1,
          `The collection's template shows '${name}', and this entry doesn't set it, so that place is empty on its page.`,
          `Add ${name}: to the metadata. Or take $${name} out of ${contentFolder}/${listOf(file, settings.lists) ?? '<collection>'}/${templateName}.mdoc.`,
        );
      }
    }
  }
  // An entry of a collection with a template that draws the title has none of its own.
  if (site?.template?.title) {
    for (const heading of headings) {
      error(lineOf(heading), `The collection's template draws this page's title, so this is a second '# ' heading.`, `Remove this line. The title comes from 'title' in the metadata. Or change it to '## '.`);
    }
    return sorted(found, file);
  }
  // An entry that is only shown in a collection is drawn inside the page that shows it, under its title from the metadata.
  if (isShownOnly(file, settings.lists)) {
    // Its words go in a card, among the other entries'. A heading or a block there would repeat an id on the page, or look for its files from the wrong folder.
    const pages = `Or give the collection pages of its own, with "pages": true in carapace.settings.json.`;
    for (const node of document.walk()) {
      if (node.type === 'heading') {
        error(lineOf(node), `This entry is shown inside a collection, and has a heading.`, `Take the heading out, or write it as a line of bold text. The entry's title comes from its metadata. ${pages}`);
      } else if (node.type === 'tag') {
        error(lineOf(node), `This entry is shown inside a collection, and holds the block '${node.tag ?? ''}'.`, `An entry with no page of its own holds words only: paragraphs, lists, links and pictures. Take the block out. ${pages}`);
      }
    }
    return sorted(found, file);
  }
  if (!first) {
    error(
      // The line after the closing --- of the metadata.
      raw === undefined ? 1 : raw.split('\n').length + 3,
      `The page has no '# ' heading.`,
      `Add the page's title as a '# ' heading on the first line after the metadata.`,
    );
  }
  for (const heading of others) {
    error(
      lineOf(heading),
      `The page has more than one '# ' heading.`,
      `Change this one to '## '. A page has one '# ' heading, its title, on line ${first ? lineOf(first) : 1}.`,
    );
  }

  return sorted(found, file);
}
