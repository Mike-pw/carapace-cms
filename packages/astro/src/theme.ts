import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closest, isNear } from './closest.js';
import { siteStylesFile, siteThemeFile } from './folders.js';
import type { Problem } from './check/page.js';

/**
 * The theme: the names in the top block of Carapace's stylesheet, which a site
 * sets again in `src/styles/theme.css` (or `custom.css`, where they still work). The check reads the files as text,
 * with no browser, and holds the site's values to what a visitor can read.
 */

/** One `--name: value` in a `:root` block. `dark` is the block for a device set to dark. */
export interface Token {
  name: string;
  value: string;
  line: number;
  dark: boolean;
}

/** The text with every comment blanked, so a line number still counts the same lines. */
const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));

interface Block {
  /** What comes before the `{`, as written. */
  prelude: string;
  /** The preludes of the blocks this one is in, outermost first. */
  within: string[];
  body: string;
  /** Where the body starts in the text. */
  start: number;
}

/** Every block that holds declarations and no block of its own, with the at-rules it sits in. */
function blocks(css: string): Block[] {
  const found: Block[] = [];
  const open: { prelude: string; start: number; nested: boolean }[] = [];
  let since = 0;
  for (let at = 0; at < css.length; at += 1) {
    const char = css[at];
    if (char === '{') {
      const parent = open.at(-1);
      if (parent) parent.nested = true;
      open.push({ prelude: css.slice(since, at).trim(), start: at + 1, nested: false });
      since = at + 1;
    } else if (char === '}') {
      const closed = open.pop();
      if (closed && !closed.nested) {
        found.push({ prelude: closed.prelude, within: open.map(({ prelude }) => prelude), body: css.slice(closed.start, at), start: closed.start });
      }
      since = at + 1;
    } else if (char === ';') {
      since = at + 1;
    }
  }
  return found;
}

const isDark = (prelude: string): boolean => /^@media\b[^{]*prefers-color-scheme\s*:\s*dark/.test(prelude);

/** The tokens a stylesheet sets on `:root`, for every visitor and for a device set to dark. Any other block is no part of the theme. */
export function tokensOf(source: string): Token[] {
  const css = withoutComments(source);
  return blocks(css).flatMap(({ prelude, within, body, start }) => {
    const root = prelude.split(',').some((selector) => selector.trim() === ':root');
    const dark = within.length === 1 && isDark(within[0] ?? '');
    if (!root || (within.length > 0 && !dark)) return [];
    return [...body.matchAll(/(?:^|;)\s*(--[\w-]+)\s*:\s*([^;]+)/g)].map((match) => ({
      name: match[1] ?? '',
      value: (match[2] ?? '').trim(),
      line: css.slice(0, start + (match.index ?? 0) + match[0].indexOf('--')).split('\n').length,
      dark,
    }));
  });
}

/** How many font files a stylesheet names in its `@font-face` rules, each with the line of its rule. */
export function fontFiles(source: string): { file: string; line: number }[] {
  const css = withoutComments(source);
  const seen = new Set<string>();
  return blocks(css)
    .filter(({ prelude }) => prelude === '@font-face')
    .flatMap(({ body, start }) =>
      [...body.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)].map((match) => ({ file: match[2] ?? '', line: css.slice(0, start).split('\n').length })),
    )
    .filter(({ file }) => (seen.has(file) ? false : (seen.add(file), true)));
}

type Rgb = readonly [number, number, number];

const channel = (text: string, whole: number): number => (text.endsWith('%') ? (Number.parseFloat(text) / 100) * whole : Number.parseFloat(text));

/** A colour as red, green and blue from 0 to 255: a hex colour, `rgb()`, `hsl()`, `white` or `black`. Anything else, or anything see-through, is undefined. */
export function colourOf(value: string): Rgb | undefined {
  const text = value.trim().toLowerCase();
  if (text === 'white') return [255, 255, 255];
  if (text === 'black') return [0, 0, 0];
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1];
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const pairs = hex.length <= 4 ? [...hex].map((digit) => digit + digit) : (hex.match(/../g) ?? []);
    const [r = 0, g = 0, b = 0, a = 255] = pairs.map((pair) => Number.parseInt(pair, 16));
    return a === 255 ? [r, g, b] : undefined;
  }
  const call = /^(rgba?|hsla?)\(([^()]+)\)$/.exec(text);
  if (!call) return undefined;
  const parts = (call[2] ?? '').split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4 || parts.some((part) => !/^-?[\d.]+(%|deg)?$/.test(part))) return undefined;
  if (parts[3] !== undefined && channel(parts[3], 1) < 1) return undefined;
  if (call[1]?.startsWith('rgb')) {
    return [channel(parts[0] ?? '', 255), channel(parts[1] ?? '', 255), channel(parts[2] ?? '', 255)];
  }
  const h = ((Number.parseFloat(parts[0] ?? '') % 360) + 360) % 360;
  const s = Number.parseFloat(parts[1] ?? '') / 100;
  const l = Number.parseFloat(parts[2] ?? '') / 100;
  const part = (n: number): number => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [part(0), part(8), part(4)];
}

const light = ([r, g, b]: Rgb): number => {
  const linear = (value: number): number => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

/** The contrast of two colours, as WCAG counts it: from 1 (the same) to 21 (black on white). */
export function contrast(a: Rgb, b: Rgb): number {
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/**
 * Text and what it sits on, as Carapace's stylesheet draws them. Each pair needs
 * 4.5:1 for every visitor and for a device set to dark.
 */
export const pairs: readonly (readonly [text: string, on: string])[] = [
  ['--text', '--paper'],
  ['--text', '--paper-2'],
  ['--muted', '--paper'],
  ['--muted', '--paper-2'],
  ['--ink', '--paper'],
  ['--ink', '--paper-2'],
  ['--ink', '--accent-soft'],
  ['--text', '--accent-soft'],
  ['--accent-ink', '--paper'],
  ['--accent-ink', '--paper-2'],
  ['--accent-ink', '--accent-soft'],
  ['--ink', '--field'],
  ['--text', '--field'],
  ['--on-accent', '--accent'],
  ['--on-ink', '--band'],
  ['--on-cover', '--cover'],
  ['--on-ink-soft', '--band'],
  ['--on-ink-muted', '--band'],
  ['--on-ink-faint', '--band'],
  ['--code-text', '--band'],
  ['--code-keyword', '--band'],
  ['--code-string', '--band'],
  ['--code-number', '--band'],
  ['--code-name', '--band'],
  ['--code-attribute', '--band'],
  ['--code-comment', '--band'],
  ['--code-mark', '--band'],
  ['--text', '--note-soft'],
  ['--text', '--tip-soft'],
  ['--text', '--warn-soft'],
  ['--text', '--error-soft'],
];

/** The colour of one kind of piece in a code block: every `--code-` name but the block's own text. */
const codeKind = /^--code-(?!text$)/;

/** How much of `--cover` the layer over a cover's picture is. The stylesheet draws it at the same share. */
export const coverShare = 0.6;
/** The layer over a picture that is all of one colour. */
const over = (layer: Rgb, picture: number): Rgb => layer.map((part) => part * coverShare + picture * (1 - coverShare)) as unknown as Rgb;
/** Words on what they sit on. On a cover that is a picture nobody has seen, so it is the worse of an all-white and an all-black one. */
const contrastOn = (front: Rgb, back: Rgb, on: string): number => (on === '--cover' ? Math.min(contrast(front, over(back, 255)), contrast(front, over(back, 0))) : contrast(front, back));

/** The least contrast text may have against what it sits on. */
export const leastContrast = 4.5;
/** The most font files a site's stylesheet may name before the check warns. */
export const fontBudget = 2;

const ownSheet = fileURLToPath(new URL('../styles/carapace.css', import.meta.url));
let own: Token[] | undefined;
/** The tokens of Carapace's own stylesheet: every name a theme can set. */
export const ownTokens = (): Token[] => (own ??= tokensOf(readFileSync(ownSheet, 'utf8')));

/** What each name holds once both files are read, in the order a browser reads them: a later line wins. */
function values(sheets: readonly Token[][], dark: boolean): Map<string, string> {
  const held = new Map<string, string>();
  for (const sheet of sheets) for (const token of sheet) if (dark || !token.dark) held.set(token.name, token.value);
  return held;
}

/** A share of a mix as written, `40%`, from 0 to 1. */
const share = /^(.*?)\s+([\d.]+)%$|^([\d.]+)%\s+(.*)$/;

/**
 * The colour a value ends at: a colour, a `var()` of one, or two of them mixed with
 * `color-mix(in srgb, ...)`, which is how Carapace's own pale wash follows the accent.
 */
function colourIn(value: string, held: ReadonlyMap<string, string>, depth = 0): Rgb | undefined {
  if (depth > 8) return undefined;
  const text = value.trim();
  const through = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(text);
  if (through) {
    const next = held.get(through[1] ?? '');
    return next !== undefined ? colourIn(next, held, depth + 1) : through[2] ? colourIn(through[2], held, depth + 1) : undefined;
  }
  const mix = /^color-mix\(\s*in\s+srgb\s*,(.+)\)$/i.exec(text);
  if (!mix) return colourOf(text);
  const parts = (mix[1] ?? '').split(/,(?![^(]*\))/).map((part) => part.trim());
  if (parts.length !== 2) return undefined;
  const read = parts.map((part) => {
    const match = share.exec(part);
    const colour = colourIn(match ? (match[1] ?? match[4] ?? '') : part, held, depth + 1);
    return { colour, share: match ? Number.parseFloat(match[2] ?? match[3] ?? '') / 100 : undefined };
  });
  const [a, b] = read;
  if (!a?.colour || !b?.colour) return undefined;
  const first = a.share ?? (b.share === undefined ? 0.5 : 1 - b.share);
  const second = b.share ?? 1 - first;
  const whole = first + second;
  // Shares that come to under the whole leave the mix see-through, and nothing here reads through a colour.
  if (whole < 1 || first < 0 || second < 0) return undefined;
  return a.colour.map((part, at) => (part * first + (b.colour?.[at] ?? 0) * second) / whole) as unknown as Rgb;
}

/** The colour a name ends at, through any `var()` or mix it holds. */
const resolved = (name: string, held: ReadonlyMap<string, string>): Rgb | undefined => {
  const value = held.get(name);
  return value === undefined ? undefined : colourIn(value, held);
};

/** Properties that move the page around when they change: a browser lays the page out again for each frame. */
const layoutProperty = /^(width|height|block-size|inline-size|(min|max)-(width|height|block-size|inline-size)|top|right|bottom|left|inset(-[\w-]+)?|margin(-[\w-]+)?|padding(-[\w-]+)?)$/;

/**
 * The three warnings on motion a site writes for itself. None fails the check: the motion is the site's
 * to have, and each line says what a visitor loses and the smaller change that keeps the motion.
 */
export function motionProblemsIn(source: string, file: string = siteStylesFile): Problem[] {
  const css = withoutComments(source);
  const found: Problem[] = [];
  const lineAt = (at: number): number => css.slice(0, at).split('\n').length;
  const lessMotion = /@media\b[^{]*prefers-reduced-motion/i.test(css);
  let unguarded = false;
  let moved = false;

  const look = (text: string, at: number, within: readonly string[]): void => {
    const match = /^(\s*)([\w-]+)\s*:\s*([\s\S]+)$/.exec(text);
    if (!match) return;
    const [name, value] = [(match[2] ?? '').toLowerCase(), (match[3] ?? '').trim().replace(/\s*!important$/i, '')];
    const line = lineAt(at + (match[1] ?? '').length);
    const rule = (within.at(-1) ?? '').replace(/\s+/g, ' ');
    const frames = within.some((each) => /^@(-\w+-)?keyframes\b/i.test(each));
    const words = value.toLowerCase().split(/[\s,]+/);

    // A time written as a number never becomes 0 for a visitor who asks for less. var(--speed) does.
    if (!lessMotion && !unguarded && numberedTime(name, value)) {
      unguarded = true;
      found.push({
        level: 'warn',
        file,
        line,
        message: 'This motion runs for a visitor who has asked their device for less motion, which can make some people ill.',
        fix: 'Write the time as var(--speed), which is 0 for them. Or put the rule inside @media (prefers-reduced-motion: no-preference) { }.',
      });
    }

    const sized = frames ? layoutProperty.test(name) : /^transition(-property)?$/.test(name) && words.some((word) => word === 'all' || layoutProperty.test(word));
    if (sized && !moved) {
      moved = true;
      const what = frames ? `'${name}'` : words.includes('all') ? "'all', which takes in every size and position" : 'a size or a position';
      found.push({
        level: 'warn',
        file,
        line,
        message: `This animates ${what}, so the browser lays the page out again many times a second and what is around it can jump.`,
        fix: 'Animate transform (translate or scale) or opacity, which move nothing else, and name them in the transition.',
      });
    }

    if (/^animation(-iteration-count)?$/.test(name) && words.includes('infinite')) {
      found.push({
        level: 'warn',
        file,
        line,
        message: `This animation never stops${rule ? ` ('${rule}')` : ''}. Something that keeps moving pulls the eye from the words, and a visitor has no way to pause it.`,
        fix: 'Give it a count, such as 1 or 2, or run it only on hover or focus.',
      });
    }
  };

  // Every declaration, whether its rule holds rules of its own or not: a site may nest them.
  const within: string[] = [];
  let since = 0;
  let depth = 0;
  for (let at = 0; at < css.length; at += 1) {
    const char = css[at];
    if (char === '(') depth += 1;
    else if (char === ')') depth = Math.max(0, depth - 1);
    if (depth > 0) continue;
    if (char === '{') {
      within.push(css.slice(since, at).trim());
      since = at + 1;
    } else if (char === ';' || char === '}') {
      look(css.slice(since, at), since, within);
      if (char === '}') within.pop();
      since = at + 1;
    }
  }
  return found;
}

const time = /^(\d*\.?\d+)m?s$/;
const nonZero = (word: string): boolean => Number(time.exec(word)?.[1] ?? 0) > 0;
/** What stands where a time can: a number, or a var() or calc() that may hold one. */
const timeLike = (word: string): boolean => time.test(word) || /^(var|calc)\(/.test(word);

/** Whether a declaration sets how long motion takes with a number that isn't 0. A delay is not a length. */
function numberedTime(name: string, value: string): boolean {
  // A speed of the site's own, set as a name: `--slow: 400ms`. Carapace's `--speed` is 0 for those who ask.
  if (name.startsWith('--')) return name !== '--speed' && time.test(value) && nonZero(value);
  if (/^(transition|animation)-duration$/.test(name)) return value.split(/[\s,]+/).some(nonZero);
  if (name !== 'transition' && name !== 'animation') return false;
  // One part for each thing that moves. In each, the first time is how long it takes and the second is the delay.
  const parts = value.split(/,(?![^(]*\))/);
  return parts.some((part) => {
    const first = (part.trim().match(/(?:[^\s(]+\([^)]*\)|[^\s]+)/g) ?? []).find(timeLike);
    return first !== undefined && nonZero(first);
  });
}

/** What an `@font-face` in the theme file may say. */
const fontFacts = new Set(['font-family', 'font-style', 'font-weight', 'font-stretch', 'font-display', 'src', 'unicode-range']);

/** The size of every heading, times this: under the first a heading can't be read, and over the second it fills a phone. */
export const headingScale = [0.5, 3] as const;

/**
 * What a theme file holds that isn't a named value or a font. The file passes with no approval, so it may hold only
 * what can't hide, move or cover anything: names set on `:root`, the same inside the dark block, and `@font-face`.
 * A rule belongs in the site's own stylesheet, which the owner approves. The text is read strictly, so nothing in
 * it can mean one thing here and another in a browser: no backslash, and no brace, semicolon or comment mark inside quotes.
 */
export function namesOnlyProblems(source: string, file: string = siteThemeFile): Problem[] {
  const found: Problem[] = [];
  const lineOf = (at: number): number => source.slice(0, at).split('\n').length;
  const refuse = (at: number, message: string, fix: string): void => void found.push({ level: 'error', file, line: lineOf(at), message, fix });
  const toRules = `Move it to ${siteStylesFile}. A change there waits for the owner, since a rule can hide or move anything on a page.`;

  // Read a character at a time, as a browser does: a comment mark inside quotes is no comment, and a quote inside a comment is no quote.
  let css = '';
  const quoted: { at: number; text: string }[] = [];
  for (let at = 0; at < source.length; ) {
    const char = source[at] ?? '';
    if (char === '/' && source[at + 1] === '*') {
      const end = source.indexOf('*/', at + 2);
      const stop = end < 0 ? source.length : end + 2;
      css += source.slice(at, stop).replace(/[^\n]/g, ' ');
      at = stop;
    } else if (char === '"' || char === "'") {
      let stop = at + 1;
      while (stop < source.length && source[stop] !== char && source[stop] !== '\n') stop += 1;
      quoted.push({ at, text: source.slice(at + 1, stop) });
      css += source.slice(at, stop + 1);
      at = stop + 1;
    } else {
      css += char;
      at += 1;
    }
  }
  const slash = css.indexOf('\\');
  if (slash >= 0) refuse(slash, 'The theme file holds a backslash.', 'Write the value without one. A font’s name goes in quotes as it is.');
  for (const { at, text } of quoted) {
    if (/[{};]|\/\*|\*\//.test(text)) refuse(at, 'The theme file holds a brace, a semicolon or a comment mark inside quotes.', 'Take it out of the quotes. Quotes here are for a font’s name and a font file’s address.');
  }
  const loads = /@import\b/i.exec(css);
  if (loads) refuse(loads.index, 'The theme file loads another stylesheet.', `The theme holds named values and fonts. ${toRules}`);

  for (const { prelude, within, body, start } of blocks(css)) {
    const dark = within.length === 1 && isDark(within[0] ?? '');
    if (prelude === '@font-face' && within.length === 0) {
      // A font is a file and how to pick it. What changes the size its letters are drawn at could draw them at no size.
      const odd = body.split(';').map((piece) => piece.split(':')[0]?.trim().toLowerCase() ?? '').find((name) => name && !fontFacts.has(name));
      if (odd) refuse(start, `A font in the theme file sets '${odd.slice(0, 40)}'.`, `A font here takes ${[...fontFacts].join(', ')}.`);
      continue;
    }
    if (prelude !== ':root' || (within.length > 0 && !dark)) {
      refuse(start, `The theme file holds a rule, '${[...within, prelude].join(' { ').replace(/\s+/g, ' ').slice(0, 80)}'.`, `The theme holds named values on :root, the same inside @media (prefers-color-scheme: dark), and @font-face. ${toRules}`);
      continue;
    }
    let at = start;
    for (const piece of body.split(';')) {
      const written = piece.trim();
      const where = at + piece.indexOf(written);
      at += piece.length + 1;
      if (!written) continue;
      const named = /^(--[\w-]+)\s*:\s*([\s\S]*)$/.exec(written);
      if (!named) {
        refuse(where, `The theme file sets '${written.split(':')[0]?.trim().slice(0, 40)}' on the whole page, which is a rule and not a named value.`, `A named value starts with two hyphens, such as --accent. ${toRules}`);
        continue;
      }
      const [, name = '', value = ''] = named;
      if (/\b(url|image-set|image)\(/i.test(value)) {
        refuse(where, `'${name}' loads a file.`, `A named value is a colour, a font’s name, a size or a number. A picture behind something is a rule. ${toRules}`);
      }
      if (name === '--heading-scale') {
        const scale = Number(value);
        if (!(scale >= headingScale[0] && scale <= headingScale[1])) {
          refuse(where, `'--heading-scale' is ${value.slice(0, 20)}. It is a plain number from ${headingScale[0]} to ${headingScale[1]}.`, 'Write a number such as 1.2, which draws every heading a fifth bigger.');
        }
      }
    }
  }
  return found.sort((a, b) => a.line - b.line);
}

/**
 * What is wrong with the theme in one of a site's stylesheets, as text. `file` is its name in the site.
 * `under` is the stylesheet that loads before this one, whose values this one's are laid over. `beside` is
 * the other stylesheet whichever way round, since a name of the site's own may be set in one and read in the other.
 */
export function themeProblemsIn(source: string, file: string = siteStylesFile, { under, beside }: { under?: string; beside?: string } = {}): Problem[] {
  const site = tokensOf(source);
  const known = [...new Set(ownTokens().map(({ name }) => name))];
  const found: Problem[] = [];

  // A name Carapace doesn't have, close to one it has, that nothing in the file reads: a typo, which
  // would change nothing and say nothing. A name the file reads with var() is the site's own.
  const read = new Set([...withoutComments(`${source}\n${beside ?? under ?? ''}`).matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1]));
  for (const { name, line } of site) {
    if (known.includes(name) || read.has(name)) continue;
    const near = closest(name.slice(2), known.map((each) => each.slice(2)));
    if (isNear(name.slice(2), near)) {
      found.push({ level: 'error', file, line, message: `Carapace has no '${name}', so this line changes nothing.`, fix: `Did you mean '--${near}'? The names are at the top of node_modules/@carapace-cms/astro/styles/carapace.css.` });
    }
  }

  const set = new Set(site.map(({ name }) => name));
  const said = new Set<string>();
  for (const dark of [false, true]) {
    const held = values([ownTokens(), ...(under === undefined ? [] : [tokensOf(under)]), site], dark);
    // The line to point at: where the site sets the name for this look, or where it sets it at all.
    const lineOf = (name: string): number | undefined =>
      (site.filter((token) => token.name === name && token.dark === dark).at(-1) ?? site.filter((token) => token.name === name).at(-1))?.line;
    for (const [text, on] of pairs) {
      // A pair the site left alone is Carapace's own, and its tests hold it.
      if (!set.has(text) && !set.has(on)) continue;
      const [front, back] = [resolved(text, held), resolved(on, held)];
      if (!front || !back) {
        for (const name of [text, on]) {
          if (!set.has(name) || resolved(name, held) || said.has(name)) continue;
          said.add(name);
          found.push({
            level: 'warn',
            file,
            line: lineOf(name) ?? 1,
            message: `The check can't work out the colour of '${name}' (${held.get(name)}), so nobody has checked that text on it can be read.`,
            fix: `Write it as a hex colour, rgb() or hsl(). Or check it yourself: '${text}' on '${on}' needs ${leastContrast}:1, in light and in dark.`,
          });
        }
        continue;
      }
      // Rounded down where it is shown, so 4.48 never reads as the 4.5 it falls short of.
      const ratio = contrastOn(front, back, on);
      if (ratio >= leastContrast) continue;
      const look = dark ? 'dark' : 'light';
      // The one to change: the text when the site set it, or else what it sits on.
      const change = set.has(text) ? text : on;
      const inDark = site.some((token) => token.name === change && token.dark);
      const page = resolved('--paper', held);
      found.push({
        // The colour of a kind of code that the site left alone, on a band the site changed: a site with no
        // code on it has nothing to fix, so this is said and doesn't stop the build.
        level: codeKind.test(text) && !set.has(text) ? 'warn' : 'error',
        file,
        line: lineOf(change) ?? 1,
        message: `'${text}' on '${on}' is ${(Math.floor(ratio * 10) / 10).toFixed(1)}:1 in ${look}. Text needs ${leastContrast}:1 to be read.`,
        fix:
          // The site's text reads on its page, and fails only on a surface the site left as Carapace's own,
          // which was made for Carapace's own text. So the surface is the one to set.
          set.has(text) && !set.has(on) && on !== '--paper' && page !== undefined && contrast(front, page) >= leastContrast
            ? `'${on}' is Carapace's own colour here, made for its own '${text}'. Set '${on}' in the ${look} block of this file to a colour that '${text}' reads on.`
            : dark && !inDark
            ? `'${change}' has no dark value in this file, so a device set to dark gets the light one. Set it again inside @media (prefers-color-scheme: dark) { :root { } }, with a value that reads on '${change === text ? on : text}' there.`
            : `Change '${change}' in the ${look} block until it reads on '${change === text ? on : text}'.`,
      });
    }
  }

  const fonts = fontFiles(source);
  const extra = fonts[fontBudget];
  if (extra) {
    found.push({
      level: 'warn',
      file,
      line: extra.line,
      message: `This stylesheet names ${fonts.length} font files, and a page waits for each one it uses. ${fontBudget} is the budget.`,
      fix: 'Use one variable font file for headings and at most one for text, or leave the text in the visitor\'s own font.',
    });
  }
  return [...found, ...motionProblemsIn(source, file)].sort((a, b) => a.line - b.line);
}

/**
 * What is wrong with the theme of the site at `root`: its theme file, then its own stylesheet, which loads after it
 * and may set a name too. A site with neither has Carapace's theme, which passes.
 */
export function themeProblems(root: string): Problem[] {
  const text = (name: string): string | undefined => (existsSync(path.join(root, name)) ? readFileSync(path.join(root, name), 'utf8') : undefined);
  const [theme, styles] = [text(siteThemeFile), text(siteStylesFile)];
  return [
    ...(theme === undefined ? [] : [...namesOnlyProblems(theme), ...themeProblemsIn(theme, siteThemeFile, styles === undefined ? {} : { beside: styles })]),
    ...(styles === undefined ? [] : themeProblemsIn(styles, siteStylesFile, theme === undefined ? {} : { under: theme, beside: theme })),
  ];
}
