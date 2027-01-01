import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { dataProblems, fileProblems, largestServed, redirectProblems, repoFiles, robotsProblems, saysWhere, stylesheetProblems } from '../src/check/files.js';
import { check } from '../src/check/index.js';

/** What the files that can't run code hold (step L5, points 1 and 2). Each finding is a refusal (Mike, 2026-12-29). */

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

  test('that doesn’t is refused with what the reader said', () => {
    const [json] = dataProblems('src/data/hours.json', '{\n  "monday": "9 to 5",\n}');
    expect(json).toMatchObject({ level: 'error', file: 'src/data/hours.json', message: 'This data file can’t be read.' });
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

  test('each kind is found on its own file, and the check reports them as errors', () => {
    const root = site({
      'src/styles/custom.css': '@import url(https://fonts.example.com/inter.css);\n',
      'src/data/hours.json': '{',
      'public/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
      '.gitmodules': '[submodule "theme"]\n\tpath = theme\n\turl = https://example.com/theme.git\n',
      'astro.config.mjs': 'export default {};\n',
    });
    symlinkSync('../astro.config.mjs', path.join(root, 'src/config-link.css'));
    expect(said(root)).toEqual([
      'error src/config-link.css:1 This is a link to another file or folder (a symlink), not a file of its own.',
      'error .gitmodules:1 This site holds another repository inside it (a git submodule).',
      'error public/logo.svg:1 <svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"> The onload attribute runs code.',
      'error src/data/hours.json:1 This data file can’t be read.',
      'error src/styles/custom.css:1 This stylesheet loads from another site, fonts.example.com.',
    ]);
    const found = checked(root);
    expect(found).toHaveLength(5);
    expect(found.every(({ level, fix }) => level === 'error' && fix.length > 0)).toBe(true);
  });

  test('a link is never followed, and one in content/ is left to the check that already refuses it', () => {
    const root = site({ 'src/real/a.json': '{' });
    symlinkSync('real', path.join(root, 'src/again'));
    symlinkSync('../src/real/a.json', path.join(root, 'content/a.json'));
    expect(said(root)).toEqual(['error src/again:1 This is a link to another file or folder (a symlink), not a file of its own.', 'error src/real/a.json:1 This data file can’t be read.']);
    expect(check(root).problems.filter(({ message }) => message.includes('symlink')).map(({ level, file }) => `${level} ${file}`)).toEqual(['error content/a.json', 'error src/again']);
  });

  test('code and Carapace’s own files are not this check’s to read', () => {
    const root = site({ 'package.json': '{', 'tsconfig.json': '{ // a comment\n}', 'src/blocks.mjs': 'export const blocks = {', 'wrangler.jsonc': '{ // a comment\n}' });
    expect(said(root)).toEqual([]);
  });
});

/** Harm an owner wouldn't notice (step L5, point 3). Each can be what was meant, so each is a warning that says what it does. */
describe('harm an owner wouldn’t notice', () => {
  test('robots.txt that shuts every search engine out of the whole site', () => {
    const shut = (text: string): number[] => robotsProblems('public/robots.txt', text).map(({ line }) => line);
    expect(shut('User-agent: *\nDisallow: /\n')).toEqual([2]);
    expect(shut('# Keep out\nuser-agent: GPTBot\nUser-Agent: *\ndisallow: / # all of it\n')).toEqual([4]);
    // One engine alone, one folder, an empty Disallow (which allows everything), and a later group for everyone that allows.
    expect(shut('User-agent: GPTBot\nDisallow: /\n')).toEqual([]);
    expect(shut('User-agent: *\nDisallow: /drafts/\n')).toEqual([]);
    expect(shut('User-agent: *\nDisallow:\n')).toEqual([]);
    expect(shut('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n')).toEqual([]);
    expect(shut('User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n')).toEqual([]);
  });

  test('a redirect that leaves the site is named with where it goes', () => {
    const text = '# Old shop\n/shop/* https://shop.example.com/:splat 301\n/old /new 301\n/feed  //feeds.example.org/riverside\n';
    expect(redirectProblems('public/_redirects', text).map(({ line, message }) => `${line} ${message}`)).toEqual([
      '2 This sends a visitor from /shop/* to another site, shop.example.com.',
      '4 This sends a visitor from /feed to another site, feeds.example.org.',
    ]);
  });

  test('a hidden home page and a large picture in public/ are said, and the same in content/ are not', () => {
    const hiddenPage = '---\ntitle: Home\nnoindex: true\ndescription: The home page of a site made to read what the check says about the files beside its pages.\n---\n\n# Home\n';
    const big = 'x'.repeat(largestServed + 1);
    const root = site({ 'content/index.mdoc': hiddenPage, 'content/about.mdoc': hiddenPage, 'public/hill.jpg': big, 'public/small.png': 'x', 'content/hill.jpg': big, 'public/big.pdf': big });
    expect(said(root)).toEqual([
      'warn content/index.mdoc:3 The home page is hidden from search engines.',
      'warn public/hill.jpg:1 This picture is 500 KB, and a file in public/ is sent to every visitor exactly as it is.',
    ]);
  });
});

describe('a hidden home page, however the line is written', () => {
  test.each([
    ['a comment after it', '---\ntitle: Home\nnoindex: true # for now\n---\n\n# Home\n'],
    ['Windows line ends', '---\r\ntitle: Home\r\nnoindex: true\r\n---\r\n\r\n# Home\r\n'],
  ])('%s', (_, page) => {
    expect(said(site({ 'content/index.mdoc': page }))).toEqual(['warn content/index.mdoc:3 The home page is hidden from search engines.']);
  });

  test('a page that is listed says nothing', () => {
    expect(said(site({ 'content/index.mdoc': '---\ntitle: Home\nnoindex: false\n---\n\n# Home\n' }))).toEqual([]);
  });
});

describe('a photo in public/ that says where it was taken', () => {
  /** A JPEG's first bytes with an Exif block whose first folder holds these tags. Made here, so no real photo is in the repository. */
  const jpeg = (...tags: number[]): Buffer => {
    const folder = Buffer.alloc(2 + tags.length * 12 + 4);
    folder.writeUInt16LE(tags.length, 0);
    tags.forEach((tag, n) => {
      folder.writeUInt16LE(tag, 2 + n * 12);
      folder.writeUInt16LE(4, 4 + n * 12);
      folder.writeUInt32LE(1, 6 + n * 12);
    });
    const tiff = Buffer.concat([Buffer.from('II*\0', 'latin1'), Buffer.from([8, 0, 0, 0]), folder]);
    return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, tiff.length + 8]), Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from([0xff, 0xd9])]);
  };

  test('a GPS entry is found, and a photo with a camera name alone or no Exif at all passes', () => {
    expect(saysWhere(jpeg(0x010f, 0x8825))).toBe(true);
    expect(saysWhere(jpeg(0x010f, 0x0110))).toBe(false);
    expect(saysWhere(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))).toBe(false);
    expect(saysWhere(Buffer.from('Exif\0\0II', 'latin1'))).toBe(false);
  });

  test('the check says it for a JPEG in public/, and not for one in content/, which the build strips', () => {
    const root = site();
    mkdirSync(path.join(root, 'public'), { recursive: true });
    writeFileSync(path.join(root, 'public/shop.jpg'), jpeg(0x8825));
    writeFileSync(path.join(root, 'public/plain.jpeg'), jpeg(0x010f));
    writeFileSync(path.join(root, 'content/shop.jpg'), jpeg(0x8825));
    expect(said(root)).toEqual(['warn public/shop.jpg:1 This photo still says where it was taken, and a file in public/ is sent to every visitor exactly as it is.']);
  });
});

describe('a link named as a folder nobody wrote', () => {
  test('a node_modules that is a link to a shared one is left alone, as the folder itself is', () => {
    const root = site();
    const shared = mkdtempSync(path.join(tmpdir(), 'carapace-shared-'));
    symlinkSync(shared, path.join(root, 'node_modules'));
    expect(said(root)).toEqual([]);
    expect(repoFiles(root).some(({ link }) => link)).toBe(false);
  });
});
