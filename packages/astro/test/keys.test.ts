import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { check } from '../src/check/index.js';
import { builtKeyProblems, keyProblems } from '../src/check/keys.js';
import { findSoftKeys } from '../src/secrets.js';

/** Secrets, in the check (step L5, point 4). A key in a known format and a secret file are refused (Mike, 2026-12-29). A test key and a Google key are warnings. */

// Made-up keys, each in its service's own format, put together here so no file in this repository holds text shaped like a key.
const made = {
  github: `ghp_${'a1B2c3D4e5F6'.repeat(3)}`,
  stripe: `sk_live_${'4eC39HqLyjWDarjtT1zdp7dc'}`,
  stripeTest: `sk_test_${'4eC39HqLyjWDarjtT1zdp7dc'}`,
  google: `AIza${'SyA1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q'}`,
  googleExample: `AIzaSyDaGmWKa4JsXZ${'-HjGw7ISLn_3namBGewQe'}`,
  privateKey: `-----BEGIN ${'RSA PRIVATE'} KEY-----\n${'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7'.repeat(2)}\n`,
};

const folder = (files: Record<string, string>): string => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'carapace-keys-')));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
};
const page = '---\ntitle: Home\ndescription: The home page of a site made to read what the check says about a key left in one of its files.\n---\n\n# Home\n\nWords.\n';
const said = (problems: ReturnType<typeof keyProblems>): string[] => problems.map(({ level, file, line, message }) => `${level} ${file}:${line} ${message}`);

describe('before the build', () => {
  test('a key in a source file and in a page is named by kind, file and line', () => {
    const root = folder({
      'content/index.mdoc': `${page}\nOur token is ${made.github}.\n`,
      'src/layouts/Page.astro': `---\nconst stripe = "${made.stripe}";\n---\n<slot />\n`,
      'keys/note.txt': made.privateKey,
    });
    expect(said(keyProblems(root))).toEqual([
      'error content/index.mdoc:10 This line holds a GitHub token.',
      'error keys/note.txt:1 This line holds a private key.',
      'error src/layouts/Page.astro:2 This line holds a Stripe live key.',
    ]);
  });

  test('the fix says the key is exposed and has to be replaced, not only deleted', () => {
    const [found] = keyProblems(folder({ 'src/a.ts': `const t = "${made.github}";\n` }));
    expect(found?.fix).toContain('already exposed');
    expect(found?.fix).toContain('replace the key at the service');
    expect(found?.fix).toContain('build secret at the host');
  });

  test('an .env file and a key file are named by their names alone, and never read', () => {
    const root = folder({ '.env': `STRIPE=${made.stripe}\n`, '.env.production': 'A=1\n', 'certs/site.pem': 'x', 'deploy.key': 'x', '.env.example': 'STRIPE=\n' });
    expect(said(keyProblems(root))).toEqual([
      'error .env:1 This file is a secret by its name: an .env file or a key file.',
      'error .env.production:1 This file is a secret by its name: an .env file or a key file.',
      'error certs/site.pem:1 This file is a secret by its name: an .env file or a key file.',
      'error deploy.key:1 This file is a secret by its name: an .env file or a key file.',
    ]);
  });

  test('an example .env is read like any file, so a real key in it is said', () => {
    expect(said(keyProblems(folder({ '.env.example': `STRIPE=${made.stripe}\n` })))).toEqual(['error .env.example:1 This line holds a Stripe live key.']);
  });

  test('a file git is told to leave out is not the check’s to read', () => {
    const root = folder({ '.gitignore': '.env*\nnotes/\n', '.env': `STRIPE=${made.stripe}\n`, 'notes/keys.txt': made.github, 'src/a.ts': 'const a = 1;\n' });
    execFileSync('git', ['init', '-q'], { cwd: root });
    expect(keyProblems(root)).toEqual([]);
  });

  test('a test key and a Google key are warnings with words of their own, and the key in Google’s docs passes', () => {
    const root = folder({ 'src/a.ts': `const a = "${made.stripeTest}";\nconst map = "${made.google}";\nconst doc = "${made.googleExample}";\n` });
    const found = keyProblems(root);
    expect(said(found)).toEqual(['warn src/a.ts:1 This line holds a Stripe test key.', 'warn src/a.ts:2 This line holds a Google API key.']);
    expect(found[0]?.fix).toContain('opens nothing real');
    expect(found[1]?.fix).toContain('restricts it');
    expect(findSoftKeys('sk_test_123 and sk_live_...')).toEqual([]);
  });

  test('a picture, a very large file and an ordinary site say nothing', () => {
    const root = folder({ 'public/a.png': `\0\0${made.github}`, 'big.txt': `${made.github}\n${'a'.repeat(2_000_001)}`, 'src/a.ts': 'const key = "not-a-key";\n' });
    expect(keyProblems(root)).toEqual([]);
  });
});

describe('after the build', () => {
  test('a key in a built page or script is said, with who can read it', () => {
    const dist = folder({ 'index.html': `<!doctype html>\n<p data-k="${made.stripe}">Hello</p>\n`, '_astro/app.js': `fetch("/x",{headers:{a:"${made.github}"}})`, 'about/index.html': '<p>Plain</p>' });
    const found = builtKeyProblems(dist);
    expect(said(found)).toEqual([
      'error _astro/app.js:1 This built file holds a GitHub token, so every visitor to the site can read it.',
      'error index.html:2 This built file holds a Stripe live key, so every visitor to the site can read it.',
    ]);
    expect(found[0]?.fix).toContain('replace the key at the service');
  });
});

describe('the whole check', () => {
  test('says the key’s kind and never the key', () => {
    const root = folder({ 'content/index.mdoc': page, 'src/a.ts': `const a = "${made.github}";\nconst b = "${made.stripeTest}";\n`, '.env': made.stripe });
    const out = JSON.stringify(check(root).problems);
    expect(out).toContain('a GitHub token');
    expect(out).toContain('secret by its name');
    for (const key of [made.github, made.stripeTest, made.stripe]) expect(out).not.toContain(key);
  });
});
