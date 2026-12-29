import { createCssVariablesTheme, createHighlighterCoreSync, type HighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import astro from 'shiki/langs/astro.mjs';
import css from 'shiki/langs/css.mjs';
import html from 'shiki/langs/html.mjs';
import javascript from 'shiki/langs/javascript.mjs';
import json from 'shiki/langs/json.mjs';
import jsonc from 'shiki/langs/jsonc.mjs';
import markdown from 'shiki/langs/markdown.mjs';
import shell from 'shiki/langs/shellscript.mjs';
import typescript from 'shiki/langs/typescript.mjs';
import yaml from 'shiki/langs/yaml.mjs';

/**
 * Colour for a code block, worked out at build. Every piece of the code gets one of a few kinds,
 * and the page gets a class for each: no style is written into the page, so the page's security
 * policy stays as it is, and the colours are the theme's. No script reaches the browser for this.
 *
 * Shiki reads the languages, since Astro installs it anyway. Markdoc is read here: Shiki has no
 * grammar for it, and it is the language a Carapace site's own docs show most.
 */

/** What a piece of code is. A theme has one colour for each, and `plain` is the code block's own. */
export const kinds = ['keyword', 'string', 'number', 'name', 'attribute', 'comment', 'mark', 'plain'] as const;
export type Kind = (typeof kinds)[number];
export interface Piece {
  text: string;
  kind: Kind;
}

/** Shiki's names for what it finds, as ours. */
const shikiKinds: Readonly<Record<string, Kind>> = {
  'token-keyword': 'keyword',
  'token-string': 'string',
  'token-string-expression': 'string',
  'token-constant': 'number',
  'token-function': 'name',
  'token-parameter': 'attribute',
  'token-comment': 'comment',
  'token-punctuation': 'mark',
  'token-link': 'string',
};

/** The names a fence may give each language. One that isn't here is drawn plain, which is never wrong. */
const names: Readonly<Record<string, string>> = {
  astro: 'astro',
  css: 'css',
  html: 'html',
  js: 'javascript',
  javascript: 'javascript',
  mjs: 'javascript',
  json: 'json',
  jsonc: 'jsonc',
  md: 'markdown',
  markdown: 'markdown',
  sh: 'shellscript',
  bash: 'shellscript',
  shell: 'shellscript',
  zsh: 'shellscript',
  ts: 'typescript',
  typescript: 'typescript',
  yaml: 'yaml',
  yml: 'yaml',
};

const themeName = 'carapace';
let made: HighlighterCore | undefined;
/** Made at the first code block, and once: a site with no code pays nothing. */
const highlighter = (): HighlighterCore =>
  (made ??= createHighlighterCoreSync({
    themes: [createCssVariablesTheme({ name: themeName, variablePrefix: '--', fontStyle: false })],
    langs: [astro, css, html, javascript, json, jsonc, markdown, shell, typescript, yaml],
    // The engine written in JavaScript: it needs no WebAssembly file, and it can be made without waiting.
    engine: createJavaScriptRegexEngine(),
  }));

/** Pieces next to each other of one kind, as one piece: fewer elements in the page. */
const joined = (pieces: readonly Piece[]): Piece[] => {
  const out: Piece[] = [];
  for (const piece of pieces) {
    if (piece.text === '') continue;
    const last = out.at(-1);
    // Space has no colour, so it joins whatever is before it.
    if (last && (last.kind === piece.kind || piece.text.trim() === '')) last.text += piece.text;
    else out.push({ ...piece });
  }
  return out;
};

/** A value in a Markdoc tag: a string, a number, true, false or null, or a variable. */
const value = /^(?:"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?\b|true\b|false\b|null\b|\$[\w.]+)/;

/** The inside of one Markdoc tag, between `{%` and `%}`. */
function tagPieces(inside: string): Piece[] {
  const pieces: Piece[] = [];
  let rest = inside;
  let named = false;
  while (rest !== '') {
    const space = /^\s+/.exec(rest);
    const found = value.exec(rest);
    const word = /^[\w-]+/.exec(rest);
    let text: string;
    let kind: Kind;
    if (space) [text, kind] = [space[0], 'plain'];
    else if (found) [text, kind] = [found[0], found[0].startsWith('"') ? 'string' : 'number'];
    else if (word) {
      text = word[0];
      // The first word is the tag's name. A word after it is an attribute's name, when `=` follows it.
      kind = named ? (rest.slice(text.length).startsWith('=') ? 'attribute' : 'plain') : 'name';
      named = true;
    } else [text, kind] = [rest[0] ?? '', 'mark'];
    pieces.push({ text, kind });
    rest = rest.slice(text.length);
  }
  return pieces;
}

/** One line of Markdoc: its tags, and a heading's line as a whole. */
function markdocLine(line: string): Piece[] {
  const pieces: Piece[] = [];
  const heading = /^#{1,6} /.test(line);
  let at = 0;
  // A `%}` inside a quoted value doesn't end the tag.
  for (const tag of line.matchAll(/\{%((?:"(?:[^"\\]|\\.)*"|[^"])*?)%\}/g)) {
    pieces.push({ text: line.slice(at, tag.index), kind: heading ? 'keyword' : 'plain' }, { text: '{%', kind: 'mark' }, ...tagPieces(tag[1] ?? ''), { text: '%}', kind: 'mark' });
    at = tag.index + tag[0].length;
  }
  pieces.push({ text: line.slice(at), kind: heading ? 'keyword' : 'plain' });
  return pieces;
}

/**
 * A code block as its lines, each a list of pieces. The pieces of a line, put together, are the line
 * as it was written: nothing is added, dropped or changed, but a line's end, which is always read as
 * one new line however the file wrote it. A language that isn't known comes back plain.
 */
export function highlight(written: string, language: string | undefined): Piece[][] {
  const code = written.replace(/\r\n?/g, '\n');
  const lines = code.split('\n');
  const asked = (language ?? '').toLowerCase();
  if (asked === 'markdoc' || asked === 'mdoc') return lines.map((line) => joined(markdocLine(line)));
  const known = Object.hasOwn(names, asked) ? names[asked] : undefined;
  if (!known) return lines.map((line) => joined([{ text: line, kind: 'plain' }]));
  try {
    return highlighter()
      .codeToTokensBase(code, { lang: known, theme: themeName })
      .map((line) => joined(line.map(({ content, color }) => ({ text: content, kind: shikiKinds[/^var\(--(.+)\)$/.exec(color ?? '')?.[1] ?? ''] ?? 'plain' }))));
  } catch {
    // Colour is a help and never the point: code that a grammar can't read is still shown, plain.
    return lines.map((line) => joined([{ text: line, kind: 'plain' }]));
  }
}
