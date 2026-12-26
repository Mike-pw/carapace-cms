import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { contentFolder } from '../folders.js';
import { addresses, refusedSchemes, schemes } from './html.js';
import type { Problem } from './page.js';

type Found = Omit<Problem, 'file'>;

/**
 * An SVG image is a document. Opened at its own address, a browser runs the
 * scripts in it with the site's own origin (measured in Chrome, 2026-12-25),
 * and the build copies it out of `content/` byte for byte. So it is read here
 * with the rules a drawing inside a page has: no script, no attribute that
 * runs code, no `javascript:` or `data:` address.
 *
 * A browser reads the file as XML, and so does this, tag by tag. Reading it as
 * HTML would miss what only XML does: a prefix on a name (`<x:script>`), an
 * entity that holds markup, and tags inside what HTML treats as text.
 * Anything this can't read is refused, so nothing is passed by not being seen.
 */

const name = String.raw`[^\s<>/=!?"']+`;
const attribute = new RegExp(String.raw`\s+(${name})\s*=\s*(?:"([^"<]*)"|'([^'<]*)')`, 'y');
const opening = new RegExp(String.raw`<(${name})`, 'y');
const closing = new RegExp(String.raw`</${name}\s*>`, 'y');
const tagEnd = /\s*\/?>/y;

/** The part of a name after its prefix, in lower case: `xlink:href` is `href`. */
const local = (text: string): string => text.slice(text.lastIndexOf(':') + 1).toLowerCase();

const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** An attribute's value as a browser has it, with `&#106;` and `&amp;` read. */
const decoded = (value: string): string =>
  value.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z]+));/gi, (whole, hex?: string, dec?: string, word?: string) => {
    if (word) return named[word] ?? whole;
    const code = hex ? Number.parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

const short = (text: string): string => (text.length > 80 ? `${text.slice(0, 77)}...` : text);

const draw = 'Remove it. An image holds shapes, text and colours, and nothing that runs.';
const unreadable = 'Export the image again as a plain SVG file, saved as UTF-8, or use a PNG or a JPG.';

/** What is wrong with one SVG file, given its bytes. An empty list when it only draws. */
export function checkSvg(bytes: Uint8Array): Found[] {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return [{ level: 'error', line: 1, message: 'This SVG file is not saved as UTF-8, so the check can’t read what a browser would.', fix: unreadable }];
  }
  const declared = /^\s*<\?xml[^>]*\sencoding\s*=\s*["']([^"']*)["']/.exec(text)?.[1];
  if (text.includes('\u0000') || (declared !== undefined && declared.toLowerCase() !== 'utf-8')) {
    return [{ level: 'error', line: 1, message: 'This SVG file is not saved as UTF-8, so the check can’t read what a browser would.', fix: unreadable }];
  }

  const found: Found[] = [];
  const lineAt = (at: number): number => text.slice(0, at).split('\n').length;
  const say = (at: number, message: string, fix: string): void => {
    found.push({ level: 'error', line: lineAt(at), message, fix });
  };
  const broken = (at: number): Found[] => [
    ...found,
    { level: 'error', line: lineAt(at), message: `The check can’t read this SVG file from here: ${short(text.slice(at, at + 40).trim())}`, fix: unreadable },
  ];

  let first = true;
  let at = text.indexOf('<');
  for (; at !== -1; at = text.indexOf('<', at)) {
    const skip = (start: string, end: string): boolean => {
      if (!text.startsWith(start, at)) return false;
      const stop = text.indexOf(end, at + start.length);
      at = stop === -1 ? text.length : stop + end.length;
      return true;
    };
    if (skip('<!--', '-->') || skip('<![CDATA[', ']]>')) continue;
    if (text.startsWith('<?', at)) {
      if (/^<\?xml-stylesheet[\s?]/i.test(text.slice(at, at + 20))) {
        say(at, 'This SVG file loads a stylesheet with <?xml-stylesheet ?>, which can rewrite the whole image.', 'Remove the <?xml-stylesheet ?> line.');
      }
      skip('<?', '?>');
      continue;
    }
    if (text.startsWith('<!', at)) {
      const stop = text.indexOf('>', at);
      const doctype = text.slice(at, stop === -1 ? text.length : stop + 1);
      // An entity can hold markup, which a browser reads and this can't see.
      if (!/^<!DOCTYPE\s/.test(doctype) || doctype.includes('[') || text.indexOf('<!ENTITY', at) !== -1) {
        say(at, 'This SVG file declares something of its own (<!ENTITY or a DOCTYPE with [ ]), which can hide markup from the check.', 'Remove the declaration. A plain <!DOCTYPE svg ...> line is fine, and so is none.');
      }
      at += doctype.length;
      continue;
    }
    closing.lastIndex = at;
    if (closing.test(text)) {
      at = closing.lastIndex;
      continue;
    }

    opening.lastIndex = at;
    const tag = opening.exec(text);
    if (!tag?.[1]) return broken(at);
    const start = at;
    at = opening.lastIndex;
    const element = local(tag[1]);
    if (first && element !== 'svg') {
      return [{ level: 'error', line: lineAt(start), message: `This file is named .svg and starts with <${short(tag[1])}>, not <svg>.`, fix: unreadable }];
    }
    first = false;

    const attributes: [string, string][] = [];
    for (;;) {
      attribute.lastIndex = at;
      const each = attribute.exec(text);
      if (!each?.[1]) break;
      attributes.push([local(each[1]), decoded(each[2] ?? each[3] ?? '')]);
      at = attribute.lastIndex;
    }
    tagEnd.lastIndex = at;
    if (!tagEnd.test(text)) return broken(start);
    at = tagEnd.lastIndex;

    const written = short(text.slice(start, at).replace(/\s+/g, ' '));
    if (element === 'script') say(start, `${written} A script in an image runs when the image is opened at its own address.`, draw);
    if (element === 'iframe') say(start, `${written} An image may not hold an iframe.`, draw);
    for (const [attributeName, value] of attributes) {
      if (attributeName.startsWith('on')) say(start, `${written} The ${attributeName} attribute runs code.`, `Remove ${attributeName}. ${draw}`);
      if (!addresses.has(attributeName)) continue;
      for (const scheme of schemes(attributeName, value)) {
        if (!refusedSchemes.includes(scheme)) continue;
        say(
          start,
          `${written} The ${attributeName} attribute holds a ${scheme}: address.`,
          scheme === 'data' ? 'Save the picture inside it as a file of its own, in content/, and use it in the page instead.' : `Remove it, or use an http(s) address.`,
        );
      }
    }
  }
  if (first) return [{ level: 'error', line: 1, message: 'This file is named .svg and holds no <svg> element.', fix: unreadable }];
  return found;
}

const forward = (file: string): string => file.split(path.sep).join('/');

/** Every `.svg` file under a folder, checked. `shown` is how a file is named in the result, from its path inside the folder. */
export function svgProblems(folder: string, shown: (file: string) => string): Problem[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.toLowerCase().endsWith('.svg'))
    .map(forward)
    .sort()
    .flatMap((file) => {
      const whole = path.join(folder, file);
      // A link is said by `linkProblems`, and a folder can be named anything.
      if (!lstatSync(whole).isFile()) return [];
      return checkSvg(readFileSync(whole)).map((problem) => ({ ...problem, file: shown(file) }));
    });
}

/**
 * Every link file (symlink) under `content/`. GitHub's list of changed files
 * shows a link as an ordinary file, so a link that points at code looks like
 * content to anything that reads only paths. Here is where it can be caught.
 */
export function linkProblems(root: string): Problem[] {
  return readdirSync(path.join(root, contentFolder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isSymbolicLink())
    .map((entry) => `${contentFolder}/${forward(path.relative(path.join(root, contentFolder), path.join(entry.parentPath, entry.name)))}`)
    .sort()
    .map((file) => ({
      level: 'error',
      file,
      line: 1,
      message: 'This is a link to another file or folder (a symlink), not a file of its own.',
      fix: 'Delete the link. If the page needs the file it points at, put a real copy in content/.',
    }));
}
