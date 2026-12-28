import Markdoc, { type Node } from '@markdoc/markdoc';
import { parse as parseYaml } from 'yaml';

/** What `carapace format` would do with one page. */
export type Formatted =
  /** The page is already in canonical form. */
  | { status: 'formatted' }
  /** The page can be rewritten. `line` is the first line that changes, counted from 1. */
  | { status: 'changed'; text: string; line: number }
  /**
   * Formatting would change what the page says, so the page is left alone.
   * `checked` is true when the content check already refuses the same line, so
   * `check` needn't say it twice.
   */
  | { status: 'refused'; line: number; message: string; fix: string; checked?: true }
  /** Markdoc can't read the page. The content check names each error. `line` is the first. */
  | { status: 'unreadable'; line: number };

/** A node as data, without where it sits in the file. Two pages that say the same thing give the same text. */
const meaning = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(meaning);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'lines' && key !== 'location' && key !== 'errors')
      .map(([key, each]) => [key, meaning(each)]),
  );
};

/** The parts of one node that say what it holds, its children aside, to find where two trees part. */
const shallow = (node: Node): string =>
  JSON.stringify([node.type, node.tag, node.attributes, node.annotations, node.children.length, node.inline]);

/** The first node of `a`, in reading order, that `b` doesn't match. */
function firstDifference(a: Node, b: Node): Node | undefined {
  if (shallow(a) !== shallow(b)) return a;
  for (let index = 0; index < a.children.length; index++) {
    const found = firstDifference(a.children[index] as Node, b.children[index] as Node);
    if (found) return found;
  }
  return undefined;
}

/** The first line, counted from 1, of a node Markdoc couldn't read. */
function firstError(document: Node): number | undefined {
  const node = [document, ...document.walk()].find(({ errors }) => errors.length > 0);
  return node && (node.location?.start.line ?? node.lines[0] ?? 0) + 1;
}

/** The first line, counted from 1, where two texts differ. */
function firstChangedLine(before: string, after: string): number {
  const [a, b] = [before.split('\n'), after.split('\n')];
  let index = 0;
  while (index < a.length && a[index] === b[index]) index++;
  return index + 1;
}

/**
 * Why formatting would change a node, said for the line it is on. The
 * formatter drops the backslash that keeps a character from being Markdown or
 * a tag, so that is the case to name.
 */
function refusal(node: Node, lines: readonly string[]): Extract<Formatted, { status: 'refused' }> {
  const first = node.location?.start.line ?? node.lines[0] ?? 0;
  const last = Math.max(node.lines.at(-1) ?? first + 1, first + 1);
  for (let index = first; index < last; index++) {
    const text = lines[index] ?? '';
    if (text.includes('\\{%')) {
      return {
        status: 'refused',
        line: index + 1,
        message: 'A tag is shown as text with a backslash (\\{%), and carapace format would turn it into a real tag, so the page is left unformatted.',
        fix: 'Put the tag in backticks to show it as code, like `{% card %}`, and take the backslash out.',
        // The content check refuses any {% left in the text.
        checked: true,
      };
    }
    const escape = /\\[!-/:-@[-`{-~]/.exec(text);
    if (escape) {
      return {
        status: 'refused',
        line: index + 1,
        message: `The backslash in '${escape[0]}' keeps it from being Markdown, and carapace format would drop it and change the page, so the page is left unformatted.`,
        fix: `Write it without the backslash: put it in backticks to show it as code, or reword the line so '${escape[0].slice(1)}' isn't read as Markdown.`,
      };
    }
  }
  return {
    status: 'refused',
    line: first + 1,
    message: 'carapace format would change what this part of the page says, so the page is left unformatted.',
    fix: 'Write this part another way, in plain Markdown or a block from the registry, then run carapace format.',
  };
}

const metadata = /^---\r?\n([\s\S]*?)\r?\n---(?=\r?\n|$)/;
/** One field on one line, with a plain value: no quote, list, map, block or anchor starts it. */
const plainField = /^([A-Za-z_][\w-]*):[ \t]+([^\s"'[{|>&*!#%@`-].*?)[ \t]*$/;

/**
 * Puts double quotes round a metadata value that holds a colon YAML can't
 * read, such as `title: Sessions: family`. Only when the metadata doesn't
 * parse as it is, parses once those values are quoted, and each quoted value
 * comes back as the very text that was written. Anything else is left for the
 * check to name. A value YAML does read is never touched, so its meaning can't change.
 */
export function quoteColons(source: string): string {
  const found = metadata.exec(source);
  if (!found) return source;
  const raw = found[1] ?? '';
  try {
    parseYaml(raw);
    return source;
  } catch {
    // Not valid as it is. Below, see whether quoting is the whole fix.
  }
  const wanted = new Map<string, string>();
  const lines = raw.split(/\r?\n/).map((line) => {
    const [, key, value] = plainField.exec(line) ?? [];
    if (key === undefined || value === undefined || !/:(\s|$)/.test(value)) return line;
    wanted.set(key, value);
    return `${key}: "${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
  });
  if (wanted.size === 0) return source;
  let data: unknown;
  try {
    data = parseYaml(lines.join('\n'));
  } catch {
    return source;
  }
  if (typeof data !== 'object' || data === null) return source;
  for (const [key, value] of wanted) if ((data as Record<string, unknown>)[key] !== value) return source;
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  return source.replace(raw, () => lines.join(eol));
}

/**
 * Formats one page with `Markdoc.format` and its default options, behind a
 * guard: the page is rewritten only when Markdoc reads it without errors, the
 * formatted text reads as the same tree, and formatting it again gives the
 * same bytes. The formatter drops some backslashes and closes tags that were
 * never closed, and either would change the page. A metadata value with a
 * colon YAML can't read is put in double quotes first (`quoteColons`).
 */
export function formatPage(written: string): Formatted {
  // The metadata first: Markdoc's formatter keeps it as it is, so its one fix is made here.
  const source = quoteColons(written);
  const quoted = source !== written;
  const document = Markdoc.parse(source);
  const error = firstError(document);
  if (error !== undefined) return { status: 'unreadable', line: error };
  const text = Markdoc.format(document);
  if (text === source) return quoted ? { status: 'changed', text, line: firstChangedLine(written, text) } : { status: 'formatted' };

  const lines = source.split('\n');
  const again = Markdoc.parse(text);
  if (JSON.stringify(meaning(document)) !== JSON.stringify(meaning(again))) {
    return refusal(firstDifference(document, again) ?? document, lines);
  }
  if (Markdoc.format(Markdoc.parse(text)) !== text) {
    const line = firstChangedLine(source, text);
    return {
      status: 'refused',
      line,
      message: 'carapace format gives a different result each time it runs on this page, so the page is left unformatted.',
      fix: 'Write the lines from here on another way, in plain Markdown or a block from the registry, then run carapace format.',
    };
  }
  return { status: 'changed', text, line: firstChangedLine(written, text) };
}
