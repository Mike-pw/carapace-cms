import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import { isEmbed, listed } from '../embeds.js';
import type { Problem } from './page.js';
import { count } from '../small.js';

type Element = DefaultTreeAdapterTypes.Element;
type Node = DefaultTreeAdapterTypes.Node;

/** One thing in a built page that the allow-list refuses. */
export interface Found {
  /** The element's opening tag, as it is in the page. */
  element: string;
  message: string;
  /** What to change, written for an agent to act on. */
  fix: string;
}

export interface HtmlOptions {
  /** The embed list: the exact hosts an iframe may come from. */
  embeds: readonly string[];
  /** The bytes of a file in the built site, by the address a script names, or undefined. */
  read?: (src: string) => Uint8Array | undefined;
}

/**
 * Attributes that hold an address. `xlink:href` arrives as `href`. The last
 * three are how an animation in a drawing sets one: `<set attributeName="href" to="...">`.
 */
export const addresses = new Set([
  ...['href', 'src', 'srcset', 'action', 'formaction', 'poster', 'data'],
  ...['ping', 'cite', 'background', 'manifest'],
  ...['to', 'from', 'values'],
]);
/** Attributes that hold several addresses, and what sits between them. */
const lists: Record<string, RegExp> = { srcset: /[\s,]+/, values: /;/ };
export const refusedSchemes = ['javascript', 'data'];

/**
 * The schemes in an attribute, read the way a browser reads them: spaces and
 * control characters before the address are dropped, and so are tabs and line
 * breaks inside it. So `JaVa\tScRiPt:` is `javascript`.
 */
export function schemes(name: string, value: string): string[] {
  const parts = lists[name] ? value.split(lists[name]) : [value];
  return parts.flatMap((part) => {
    const found = /^([a-z][a-z0-9+.-]*):/i.exec(part.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+/, ''));
    return found?.[1] ? [found[1].toLowerCase()] : [];
  });
}

export const short = (value: string): string => (value.length > 60 ? `${value.slice(0, 57)}...` : value);

/** The opening tag, to find the element by. */
function written(element: Element): string {
  const attributes = element.attrs.map(({ name, value }) => (value === '' ? ` ${name}` : ` ${name}="${short(value)}"`));
  const tag = `<${element.tagName}${attributes.join('')}>`;
  return tag.length > 160 ? `${tag.slice(0, 157)}...` : tag;
}

/** An attribute's value, or nothing when the element doesn't have it. */
export const attribute = (element: Element, name: string): string | undefined =>
  element.attrs.find((each) => each.name === name)?.value;

const text = (element: Element): string =>
  element.childNodes.map((child) => (child.nodeName === '#text' ? (child as DefaultTreeAdapterTypes.TextNode).value : '')).join('');

function* elements(node: Node): Generator<Element> {
  if ('tagName' in node) yield node;
  // A <template> keeps its children to one side.
  if ('content' in node) yield* elements(node.content);
  if ('childNodes' in node) for (const child of node.childNodes) yield* elements(child);
}

const hashNames = ['sha256', 'sha384', 'sha512'] as const;

/**
 * The script hashes in each Content Security Policy the page carries. A
 * browser runs a script only when every policy allows it, so the check asks
 * the same.
 */
function scriptPolicies(all: Element[]): Set<string>[] {
  return all
    .filter(
      (element) =>
        element.tagName === 'meta' && attribute(element, 'http-equiv')?.toLowerCase() === 'content-security-policy',
    )
    .map((meta) => (attribute(meta, 'content') ?? '').split(';').map((directive) => directive.trim().split(/\s+/)))
    .map((directives) => directives.filter(([name]) => name === 'script-src' || name === 'script-src-elem'))
    .filter((directives) => directives.length > 0)
    .map((directives) => new Set(directives.flat().filter((source) => /^'sha(256|384|512)-/.test(source))));
}

/** True when the page's own policy holds the hash of this script: Astro bundled it and hashed it. */
function hashed(script: Element, policies: Set<string>[], read: HtmlOptions['read']): boolean {
  if (policies.length === 0) return false;
  const src = attribute(script, 'src');
  const body = src === undefined ? text(script) : read?.(src);
  if (body === undefined) return false;
  return policies.every((policy) =>
    hashNames.some((name) => policy.has(`'${name}-${createHash(name).update(body).digest('base64')}'`)),
  );
}

/** The one script that needs no hash: a data block. A browser reads it and never runs it. */
const dataType = 'application/ld+json';

/** What is wrong with a data block, or undefined when it is only data. */
function dataProblem(script: Element): string | undefined {
  if (attribute(script, 'src') !== undefined) return 'has a src, so it would load a file';
  const body = text(script);
  // Either one can end the block early, or keep it open past its closing tag.
  if (/<\/script|<!--/i.test(body)) return `holds '</script' or '<!--'`;
  try {
    JSON.parse(body);
  } catch {
    return 'does not hold valid JSON';
  }
  return undefined;
}

/**
 * Checks one built page against the allow-list (SPEC.md, "Allow-list,
 * enforced twice"). This is the second look, at what a browser will get: it
 * catches what a layout or a component adds, which the content check can't see.
 */
export function checkHtml(html: string, options: HtmlOptions): Found[] {
  return findInHtml(html, options).map(({ element, message, fix }) => ({ element, message, fix }));
}

/** Where a finding is: `at` is where the element starts in the page, and `line` is its line, counted from 1. */
type Placed = Found & { at: number; line: number };

function findInHtml(html: string, options: HtmlOptions): Placed[] {
  // Read the page twice: as a browser with scripts on reads it, and as one with scripts off,
  // where what is inside <noscript> is live. Each reading can hold what the other hides.
  const seen = new Set<string>();
  return [true, false]
    .flatMap((scriptingEnabled) => checkTree(parse(html, { scriptingEnabled, sourceCodeLocationInfo: true }), options))
    .filter(({ at, message }) => {
      const key = `${at} ${message}`;
      return !seen.has(key) && seen.add(key);
    });
}

/**
 * The allow-list's findings in one built page, in the shape every check
 * returns. The element goes in the message: it is how to find the problem,
 * and a built page is often one long line.
 */
export function htmlProblems(html: string, file: string, options: HtmlOptions): Problem[] {
  return findInHtml(html, options).map(({ element, line, message, fix }) => ({
    level: 'error',
    file,
    line,
    message: `${element} ${message}`,
    fix,
  }));
}

/** One reading of a page. `at` tells two readings of one element apart from two elements. */
function checkTree(document: Node, options: HtmlOptions): Placed[] {
  const found: Placed[] = [];
  const all = [...elements(document)];
  const policies = scriptPolicies(all);

  for (const element of all) {
    const say = (message: string, fix: string): void => {
      found.push({
        at: element.sourceCodeLocation?.startOffset ?? -1,
        line: element.sourceCodeLocation?.startLine ?? 1,
        element: written(element),
        message,
        fix,
      });
    };

    // The type has to be exactly this. Anything else is a script, and needs a hash.
    if (element.tagName === 'script' && attribute(element, 'type') === dataType) {
      const wrong = dataProblem(element);
      if (wrong) {
        say(
          `This data block ${wrong}.`,
          `A data block is <script type="${dataType}"> with JSON inside and no src. Write a < in the JSON as \\u003c.`,
        );
      }
    } else if (element.tagName === 'script' && !hashed(element, policies, options.read)) {
      say(
        `This script is not in the page's Content Security Policy, so a browser would refuse to run it.`,
        'Write it as a plain <script> in an Astro component, with no attributes, so Astro bundles it and adds its hash. ' +
          `Don't use is:inline, and don't load a script from another site.`,
      );
    }
    if (element.tagName === 'style') {
      say(
        'A <style> element is in the page.',
        `Keep CSS in a stylesheet. A plain <style> in an Astro component ends up in one. Don't use is:inline.`,
      );
    }

    for (const { name, value } of element.attrs) {
      if (/^on/i.test(name)) {
        say(
          `The ${name} attribute runs code.`,
          `Remove ${name}. Add the behaviour in a <script> in the component, with addEventListener.`,
        );
      }
      if (name === 'style') {
        say('An inline style attribute.', 'Remove the style attribute. Use a class, and put the CSS in a stylesheet.');
      }
      if (!addresses.has(name)) continue;
      for (const scheme of schemes(name, value)) {
        if (!refusedSchemes.includes(scheme)) continue;
        say(
          `The ${name} attribute holds a ${scheme}: address.`,
          scheme === 'data'
            ? 'Put the file in the site and use its path.'
            : 'Use a site path (/about/) or an http(s) address.',
        );
      }
    }

    if (element.tagName === 'iframe') {
      const missing: string[] = [];
      const src = attribute(element, 'src');
      if (src === undefined || !isEmbed(src, options.embeds)) {
        missing.push(`an https address on the embed list (${listed(options.embeds)})`);
      }
      if (attribute(element, 'sandbox') === undefined) missing.push('a sandbox attribute');
      if (!attribute(element, 'title')?.trim()) missing.push('a title');
      if (attribute(element, 'loading')?.toLowerCase() !== 'lazy') missing.push('loading="lazy"');
      const srcdoc = attribute(element, 'srcdoc') !== undefined;
      if (missing.length > 0 || srcdoc) {
        say(
          [
            missing.length > 0 ? `This iframe needs ${missing.join(', ')}.` : '',
            // srcdoc wins over src, and its page runs as part of this site.
            srcdoc ? 'An iframe may not have srcdoc.' : '',
          ]
            .filter(Boolean)
            .join(' '),
          'Embed it from content with {% embed src="..." alt="..." /%}, which sets all of these. ' +
            `To allow another host, add it to the embed list in carapace.settings.json: "embeds": ["..."].`,
        );
      }
    }
  }
  return found;
}

export interface BuiltResult {
  /** How many built pages were read. */
  pages: number;
  /** What the checks found in the built pages. `file` is the built file, from the output folder. */
  problems: Problem[];
  /** The addresses of the built pages on the legacy list, which were not read. */
  legacy: string[];
  /** The address of every built page, as a visitor types it. The 404 page isn't one. */
  addresses: string[];
}

/**
 * A page without the Content Security Policy the build wrote into it, for a
 * page on the legacy list. `ours` says whether a policy is the build's: a
 * policy the page wrote itself stays.
 */
export function withoutPolicy(html: string, ours: (policy: string) => boolean): string {
  const metas = [...elements(parse(html, { sourceCodeLocationInfo: true }))].filter(
    (element) =>
      element.tagName === 'meta' &&
      attribute(element, 'http-equiv')?.toLowerCase() === 'content-security-policy' &&
      ours(attribute(element, 'content') ?? '') &&
      element.sourceCodeLocation,
  );
  // From the end, so the places of the earlier ones don't move.
  return metas.reduceRight((page, meta) => {
    const { startOffset, endOffset } = meta.sourceCodeLocation ?? { startOffset: 0, endOffset: 0 };
    return page.slice(0, startOffset) + page.slice(endOffset);
  }, html);
}

/** `about/index.html` is the page at `/about/`. */
export const address = (file: string): string => `/${file.replace(/(^|\/)index\.html$/, '$1')}`;

/** Every HTML file in a built site, from the output folder, with forward slashes, in the order of their addresses. */
export function builtPages(dir: string): string[] {
  return (
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.html'))
      .map((file) => file.split(path.sep).join('/'))
      // By address, so the home page comes first.
      .sort((a, b) => (address(a) < address(b) ? -1 : 1))
  );
}

/**
 * Reads a file of the built site by the address a page names it with, such as
 * `/_astro/x.js`. `base` is the site's base path, ending in a slash.
 */
export function fileReader(dir: string, base: string): (src: string) => Uint8Array | undefined {
  return (src) => {
    // Only a file of this site can be hashed: /_astro/x.js, not https://... and not //host/x.js.
    if (!src.startsWith(base) || src.startsWith('//')) return undefined;
    const file = path.join(dir, decodeURIComponent(src.slice(base.length).replace(/[?#].*$/, '')));
    if (path.relative(dir, file).startsWith('..') || !existsSync(file)) return undefined;
    return readFileSync(file);
  };
}


/** The pages the legacy list keeps out of the rules, named every time. */
export const legacyNote = (legacy: readonly string[]): string =>
  `${count(legacy.length, 'built page')} on the legacy list ${legacy.length === 1 ? 'was' : 'were'} not checked ` +
  `and ${legacy.length === 1 ? 'has' : 'have'} no Content Security Policy: ${legacy.join(', ')}`;

/** A problem in a built page is named by the page's address. Any other file is named as it is. */
const where = ({ file, line }: Problem): string => (file.endsWith('.html') ? address(file) : `${file}:${line}`);

/**
 * The result as text. A layout puts the same element on every page, so one
 * problem is printed once, with the pages it is on.
 */
export function reportBuilt({ pages, problems, legacy }: Pick<BuiltResult, 'pages' | 'problems' | 'legacy'>): string {
  const groups = new Map<string, Problem[]>();
  for (const problem of problems) {
    const key = `${problem.level}\n${problem.message}\n${problem.fix}`;
    groups.set(key, [...(groups.get(key) ?? []), problem]);
  }
  const lines = [...groups.values()].flatMap((group) => {
    const [first, ...rest] = group;
    if (!first) return [];
    const shown = rest.slice(0, 3).map(where);
    const more = rest.length - shown.length;
    return [
      `${where(first)}  ${first.level === 'error' ? 'error' : 'warning'}  ${first.message}`,
      `  fix: ${first.fix}`,
      ...(rest.length > 0
        ? [`  also on: ${shown.join(', ')}${more > 0 ? ` and ${count(more, 'more page')}` : ''}`]
        : []),
      '',
    ];
  });
  const errors = [...groups.values()].filter(([first]) => first?.level === 'error').length;
  const warnings = groups.size - errors;
  const found = [errors && count(errors, 'error'), warnings && count(warnings, 'warning')].filter(Boolean).join(' and ');
  const withProblems = new Set(problems.map(where)).size;
  lines.push(
    found
      ? `${found} in ${count(withProblems, problems.every(({ file }) => file.endsWith('.html')) ? 'built page' : 'place')}. ${count(pages, 'built page')} checked.`
      : `No problems in ${count(pages, 'built page')}.`,
  );
  if (legacy.length > 0) lines.push(legacyNote(legacy));
  return `${lines.join('\n')}\n`;
}

/** Where each link in a page leads: the `href` of every `<a>` and `<area>`, as written, in order. */
export function links(html: string): string[] {
  return [...elements(parse(html))]
    .filter(({ tagName }) => tagName === 'a' || tagName === 'area')
    .flatMap((element) => attribute(element, 'href') ?? []);
}
