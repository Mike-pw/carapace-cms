import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { dataProblems, fileProblems, repoFiles, stylesheetProblems } from '../src/check/files.js';
import { check } from '../src/check/index.js';

/** What the files that can't run code hold (step L5, points 1 and 2). Each finding is a warning, since each is new. */

const site = (files: Record<string, string> = {}): string => {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-files-'));
  const page = '---\ntitle: Home\ndescription: The home page of a site made to read what the check says about the files beside its pages.\n---\n\n# Home\n\nWords.\n';
  for (const [file, text] of Object.entries({ 'content/index.mdoc': page, ...files })) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
};
/** What the whole check says about a file outside content/, with the other checks' own findings about the made-up site left out. */
const checked = (root: string) => check(root).problems.filter(({ file }) => file !== '.carapace-version' && !file.startsWith('content/'));
const said = (root: string): string[] => fileProblems(root).map(({ level, file, line, message }) => `${level} ${file}:${line} ${message}`);

describe('a stylesheet', () => {
  test('that loads from another site is named with its line and the host, however it is written', () => {
    const css = [
      '@import url("https://fonts.example.com/css?family=Inter");',
      "@import '//cdn.example.org/reset.css';",
      '.hero { background: url(http://pictures.example.net/hill.jpg); }',
      '@font-face { src: url( "HTTPS://Fonts.Example.com/inter.woff2" ) format("woff2"); }',
    ].join('\n');
    expect(stylesheetProblems('src/styles/custom.css', css).map(({ line, message }) => `${line} ${message}`)).toEqual([
      '1 This stylesheet loads from another site, fonts.example.com.',
      '2 This stylesheet loads from another site, cdn.example.org.',
      '3 This stylesheet loads from another site, pictures.example.net.',
      '4 This stylesheet loads from another site, Fonts.Example.com.',
    ]);
  });

  test('that loads its own files, a data: picture, or names a site only in a comment, passes', () => {
    const css = [
      '@import "./reset.css";',
      '@font-face { src: url("../assets/inter.woff2"); }',
      '.a { background: url(/pictures/hill.jpg); }',
      '.b { background: url("data:image/png;base64,AAAA"); }',
      '/* From https://fonts.example.com',
      '   @import url(https://fonts.example.com/x.css); */',
      '.c { color: red; }',
    ].join('\n');
    expect(stylesheetProblems('src/styles/custom.css', css)).toEqual([]);
  });

  test('a line keeps its number after a comment of several lines', () => {
    expect(stylesheetProblems('a.css', '/* one\ntwo\nthree */\n@import "https://a.example/x.css";')[0]?.line).toBe(4);
  });
});

describe('a data file', () => {
  test('that parses passes, as JSON, a web manifest or YAML', () => {
    expect(dataProblems('src/data/hours.json', '{"monday": "9 to 5"}')).toEqual([]);
    expect(dataProblems('public/site.webmanifest', '{"name": "Riverside Bikes"}')).toEqual([]);
    expect(dataProblems('src/data/hours.yaml', 'monday: 9 to 5\n')).toEqual([]);
  });

  test('that doesn’t is a warning with what the reader said', () => {
    const [json] = dataProblems('src/data/hours.json', '{\n  "monday": "9 to 5",\n}');
    expect(json).toMatchObject({ level: 'warn', file: 'src/data/hours.json', message: 'This data file can’t be read.' });
    expect(json?.fix).toMatch(/^Fix it so it parses: /);
    expect(dataProblems('src/data/hours.yml', 'monday: [9, 5\n')).toHaveLength(1);
  });
});

describe('the files beside the pages, in one site', () => {
  test('a site with nothing odd has nothing said, and folders nobody wrote are not read', () => {
    const root = site({
      'src/styles/custom.css': '.note { margin: 0; }\n',
      'public/robots.txt': 'User-agent: *\n',
      'node_modules/thing/broken.json': '{',
      'dist/broken.json': '{',
      '.astro/broken.json': '{',
    });
    expect(said(root)).toEqual([]);
    expect(repoFiles(root).map(({ file }) => file)).toEqual(['content/index.mdoc', 'public/robots.txt', 'src/styles/custom.css']);
    expect(checked(root)).toEqual([]);
  });

  test('each kind is found on its own file, and the check reports them as warnings', () => {
    const root = site({
      'src/styles/custom.css': '@import url(https://fonts.example.com/inter.css);\n',
      'src/data/hours.json': '{',
      'public/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
      '.gitmodules': '[submodule "theme"]\n\tpath = theme\n\turl = https://example.com/theme.git\n',
      'astro.config.mjs': 'export default {};\n',
    });
    symlinkSync('../astro.config.mjs', path.join(root, 'src/config-link.css'));
    expect(said(root)).toEqual([
      'warn src/config-link.css:1 This is a link to another file or folder (a symlink), not a file of its own.',
      'warn .gitmodules:1 This site holds another repository inside it (a git submodule).',
      'warn public/logo.svg:1 <svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"> The onload attribute runs code.',
      'warn src/data/hours.json:1 This data file can’t be read.',
      'warn src/styles/custom.css:1 This stylesheet loads from another site, fonts.example.com.',
    ]);
    const found = checked(root);
    expect(found).toHaveLength(5);
    expect(found.every(({ level, fix }) => level === 'warn' && fix.length > 0)).toBe(true);
  });

  test('a link is never followed, and one in content/ is left to the check that already refuses it', () => {
    const root = site({ 'src/real/a.json': '{' });
    symlinkSync('real', path.join(root, 'src/again'));
    symlinkSync('../src/real/a.json', path.join(root, 'content/a.json'));
    expect(said(root)).toEqual(['warn src/again:1 This is a link to another file or folder (a symlink), not a file of its own.', 'warn src/real/a.json:1 This data file can’t be read.']);
    expect(check(root).problems.filter(({ message }) => message.includes('symlink')).map(({ level, file }) => `${level} ${file}`)).toEqual(['error content/a.json', 'warn src/again']);
  });

  test('code and Carapace’s own files are not this check’s to read', () => {
    const root = site({ 'package.json': '{', 'tsconfig.json': '{ // a comment\n}', 'src/blocks.mjs': 'export const blocks = {', 'wrangler.jsonc': '{ // a comment\n}' });
    expect(said(root)).toEqual([]);
  });
});
