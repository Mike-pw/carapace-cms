import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { askProblems, placeProblems, textProblems } from '../src/check/places.js';

/** Out of place (step L5, point 5). A program, an archive and a direction mark in code are refused (Mike, 2026-12-29). The rest are warnings. */

const folder = (files: Record<string, string>): string => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'carapace-places-')));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
};
const said = (problems: ReturnType<typeof placeProblems>): string[] => problems.map(({ level, file, line, message }) => `${level} ${file}:${line} ${message}`);
// The marks are written by number, so this file holds none.
const override = String.fromCodePoint(0x202e);
const isolate = String.fromCodePoint(0x2066);

describe('a program or an archive', () => {
  test('is named by its name, wherever it is', () => {
    const root = folder({ 'public/setup.exe': 'x', 'public/files/menu.ZIP': 'x', 'tools/run.dmg': 'x', 'public/menu.pdf': 'x', 'src/a.ts': 'const a = 1;\n' });
    expect(said(placeProblems(root))).toEqual([
      'error public/files/menu.ZIP:1 This is a program or an archive. A check can’t read what is inside it, and neither can a person looking at the change.',
      'error public/setup.exe:1 This is a program or an archive. A check can’t read what is inside it, and neither can a person looking at the change.',
      'error tools/run.dmg:1 This is a program or an archive. A check can’t read what is inside it, and neither can a person looking at the change.',
    ]);
  });
});

describe('a direction mark', () => {
  test('in code is said as code that reads differently from how it runs', () => {
    const [found, ...rest] = textProblems('src/blocks.mjs', `const a = 1;\nif (level != "user${override}") {\n`);
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ level: 'error', line: 2 });
    expect(found?.message).toContain('U+202E');
    expect(found?.message).toContain('reads differently from how it runs');
  });

  test('in a page is a softer warning, since Arabic and Hebrew can use one', () => {
    const [found] = textProblems('content/index.mdoc', `Words ${isolate}here.\n`);
    expect(found?.message).toBe('This line holds a character that changes the direction text is drawn in (U+2066).');
    expect(found?.fix).toContain('Arabic and Hebrew');
  });

  test('the marks ordinary right-to-left text uses pass', () => {
    expect(textProblems('src/a.ts', `const a = "${String.fromCodePoint(0x200e)}${String.fromCodePoint(0x200f)}${String.fromCodePoint(0x61c)}";\n`)).toEqual([]);
  });
});

describe('a line nobody could read', () => {
  test('is said once for a file, with its length', () => {
    const long = `const a = "${'a'.repeat(5000)}";`;
    expect(said(textProblems('src/a.js', `ok\n${long}\n${long}\n`))).toEqual(['warn src/a.js:2 This line is 5,013 characters long. Nobody can read it in a pull request.']);
  });

  test('a lockfile, a source map and a drawing are long by nature, and 5,000 exactly passes', () => {
    const long = 'a'.repeat(6000);
    for (const file of ['package-lock.json', 'pnpm-lock.yaml', 'public/app.js.map', 'public/logo.svg']) expect(textProblems(file, long)).toEqual([]);
    expect(textProblems('src/a.js', 'a'.repeat(5000))).toEqual([]);
  });
});

describe('a page that asks for what a site has nowhere to keep', () => {
  test('a password field and a card field are each said once, with the line', () => {
    const html = '<!doctype html>\n<form>\n<input type="password" name="p">\n<input type=password>\n<input autocomplete="section-pay cc-number">\n</form>';
    expect(said(askProblems([{ file: 'pay/index.html', html }]))).toEqual([
      'warn pay/index.html:3 This page asks the visitor for a password.',
      'warn pay/index.html:5 This page asks the visitor for a card number.',
    ]);
  });

  test('an ordinary form, and a page that only writes about passwords, pass', () => {
    const html = '<form><input type="email" name="email" autocomplete="email"><input type="text" name="discard-number"></form><p>Use type="password" for a password.</p><pre>&lt;input type="password"&gt;</pre>';
    expect(askProblems([{ file: 'index.html', html }])).toEqual([]);
  });
});
