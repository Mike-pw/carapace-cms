import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { codeProblems, codeReach, codeTools, reachLines, scanned } from '../src/check/code.js';
import { statement } from '../src/statement.js';

/** A scan of code that runs while the site is built (step L6). Each kind has code that should be caught and code that shouldn't. */

// The parser and the compiler come from Astro, which this package has installed for its own tests.
const tools = codeTools(path.join(import.meta.dirname, '..'));
if (!tools) throw new Error('Astro is not installed, so the scan has no parser.');
const listed = new Set(['astro', '@carapace-cms/astro', 'left-pad', '@scope/kit']);
const found = (source: string, file = 'src/lib/a.ts'): string[] => codeReach(file, source, tools, listed).map(({ kind, line, what }) => `${line} ${kind} ${what}`);

describe('what a file of code can reach', () => {
  test.each([
    ['the environment', 'const a = 1;\nconst key = process.env.SECRET;\nconst mode = import.meta.env.MODE;\nconst b = process["env"].X;', ['2 env process.env', '3 env import.meta.env', '4 env process.env']],
    ['the network', 'await fetch("https://x.example/");\nimport http from "node:https";\nnew WebSocket("wss://x.example");\nnew XMLHttpRequest();', ['1 network fetch', '2 network node:https', '3 network WebSocket', '4 network XMLHttpRequest']],
    ['the file system', 'import fs from "node:fs";\nimport { readFile } from "fs/promises";\nconst more = require("fs");', ['1 files node:fs', '2 files fs/promises', '3 files fs']],
    ['another program', 'import { exec } from "node:child_process";\nconst { spawn } = await import("child_process");', ['1 program node:child_process', '2 program child_process']],
    ['code made from text', 'eval("1 + 1");\nconst f = new Function("a", "return a");\nconst g = Function("return 1");\nimport vm from "node:vm";', ['1 eval eval', '2 eval new Function', '3 eval new Function', '4 eval node:vm']],
    ['an import whose address is worked out', 'const name = "x";\nawait import("./" + name + ".js");\nawait import(`./${name}.js`);\nrequire(name);', ['2 import import()', '3 import import()', '4 import require()']],
    ['a package the site does not list', 'import pad from "right-pad";\nimport kit from "@other/kit/sub/path.js";\nexport * from "lodash/merge";', ['1 package right-pad', '2 package @other/kit', '3 package lodash']],
  ])('finds %s, by line', (_, source, expected) => expect(found(source)).toEqual(expected));

  test.each([
    ['words that only look like it', 'const text = "process.env.SECRET and fetch(x) and eval(y)";\n// import fs from "node:fs"\nconst process2 = { env: 1 }; process2.env;\nconst o = { fetch() {} }; o.fetch();\nconst t = { eval: 1 }.eval;'],
    ['a plain import of a file of the site, a listed package, a virtual module and a type', 'import a from "./a.js";\nimport b from "../b/index.ts";\nimport pad from "left-pad";\nimport kit from "@scope/kit/deep";\nimport site from "virtual:carapace/site";\nimport { getCollection } from "astro:content";\nimport type { X } from "not-installed";\nawait import("./charts.js");\nawait import(`./charts.js`);\nimport path from "node:path";\nimport c from "@/lib/c.ts";'],
    ['TypeScript of its own', 'interface P { env: string }\nconst a: P = { env: "x" };\nexport type Q = typeof a;\nenum E { A }\nconst n = a!.env as string;'],
  ])('passes %s', (_, source) => expect(found(source)).toEqual([]));

  test('an .astro file is read as the code the build makes of it: the top and the template count, a script for the browser does not', () => {
    const source = [
      '---',
      'import Layout from "./Layout.astro";',
      'import fs from "node:fs";',
      'const posts = await fetch("https://x.example/posts");',
      'interface Props { title: string }',
      '---',
      '<Layout>',
      '  <p>{import.meta.env.MODE}</p>',
      '  <p>{process.env.SECRET}</p>',
      '</Layout>',
      '<script>fetch("/in-the-browser"); eval("1");</script>',
    ].join('\n');
    expect(found(source, 'src/layouts/Site.astro')).toEqual(['3 files node:fs', '4 network fetch', '8 env import.meta.env', '9 env process.env']);
    expect(found('---\nconst { title } = Astro.props;\n---\n<h1>{title}</h1>\n', 'src/blocks/Title.astro')).toEqual([]);
  });

  test('only code in the three folders is read, and never a file of types alone', () => {
    expect(['src/layouts/Site.astro', 'src/blocks.mjs', 'plugins/a.ts', 'behaviours/b.js'].every(scanned)).toBe(true);
    expect(['content/index.mdoc', 'src/styles/custom.css', 'src/env.d.ts', 'astro.config.mjs', 'scripts/a.mjs', 'public/a.js'].some(scanned)).toBe(false);
  });
});

describe('in the check and on the statement', () => {
  const site = (files: Record<string, string>): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-code-'));
    for (const [file, text] of Object.entries({ 'package.json': '{ "dependencies": { "astro": "*", "left-pad": "1" } }', ...files })) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), text);
    }
    return root;
  };

  test('each thing is a warning with what it does and a fix, and a file that can’t be read is said', () => {
    const root = site({ 'src/lib/a.ts': 'export const key = process.env.SECRET;\nimport x from "right-pad";\n', 'src/lib/broken.ts': 'const = ;\n', 'src/lib/fine.ts': 'export const a = 1;\n' });
    expect(codeProblems(root, tools).map(({ level, file, line, message }) => `${level} ${file}:${line} ${message}`)).toEqual([
      'warn src/lib/a.ts:1 This code reads the build’s environment (process.env), and it runs while the site is built.',
      'warn src/lib/a.ts:2 This code uses a package the site doesn’t list (right-pad), and it runs while the site is built.',
      'warn src/lib/broken.ts:1 This code couldn’t be read, so nothing is known about what it reaches.',
    ]);
  });

  test('the statement says what the changed code can reach in the owner’s words, what the scan is, and never the word safe', () => {
    const root = site({ 'src/layouts/Site.astro': '---\nconst a = process.env.A;\nawait fetch("https://x.example");\n---\n<slot />\n', 'src/lib/quiet.ts': 'export const a = 1;\n', 'src/lib/other.ts': 'eval("1");\n' });
    const lines = reachLines(root, ['src/layouts/Site.astro', 'src/lib/quiet.ts', 'content/index.mdoc'], tools);
    expect(lines).toEqual(['- `src/layouts/Site.astro` can read the secrets the host gives the build, and can send and fetch from another site.']);
    const text = statement({ changed: ['src/layouts/Site.astro'], pages: 1, errors: 0, warnings: 0, problems: [], reach: lines });
    expect(text).toContain('### What the changed code can reach while the site is built\n\n- `src/layouts/Site.astro` can read the secrets');
    expect(text).toContain('can miss code written to hide what it does');
    expect(text).not.toMatch(/\bsafe\b/i);
    expect(statement({ changed: ['content/index.mdoc'], pages: 1, errors: 0, warnings: 0, problems: [] })).not.toContain('can reach while the site is built');

    // With no Astro to borrow a parser from, it says so once, and only when there is code to read.
    expect(codeProblems(root, null).map(({ message }) => message)).toEqual(['The site’s code wasn’t read for what it can reach, because Astro isn’t installed here.']);
    expect(codeProblems(site({ 'content/index.mdoc': 'x' }), null)).toEqual([]);
  });
});
