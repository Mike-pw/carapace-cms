import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { check } from '../src/check/index.js';
import { checkSvg } from '../src/check/svg.js';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const svg = (inside: string, attributes = ''): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"${attributes}>${inside}</svg>`;
/** What the check says about a drawing, as `line: message`. */
const found = (text: string): string[] => checkSvg(bytes(text)).map(({ line, message }) => `${line}: ${message}`);

describe('an SVG image that only draws', () => {
  test.each([
    ['shapes', svg('<rect width="10" height="10" fill="red"/><circle r="4"/>')],
    ['a declaration, a plain DOCTYPE and a comment', `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<!-- <script> -->\n${svg('<path d="M0 0h10"/>')}`],
    ['a byte order mark for UTF-8', `\ufeff${svg('<rect/>')}`],
    ['its own styles', svg('<style>rect { fill: blue }</style><rect style="opacity: 0.5"/>')],
    ['a link to a page and to a part of itself', svg('<a href="https://example.com/?a=1&amp;b=2"><use xlink:href="#a"/></a>')],
    ['text that talks about scripts', svg('<text>onload="x" and &lt;script&gt; <![CDATA[<script>]]></text>')],
    ['a prefix on every name', '<s:svg xmlns:s="http://www.w3.org/2000/svg"><s:rect width="1" height="1"/></s:svg>'],
  ])('%s', (_, text) => {
    expect(found(text)).toEqual([]);
  });
});

describe('an SVG image that would run code', () => {
  test('a script, with its line', () => {
    expect(checkSvg(bytes(svg('\n<script>alert(1)</script>')))).toEqual([
      {
        level: 'error',
        line: 2,
        message: '<script> A script in an image runs when the image is opened at its own address.',
        fix: 'Remove it. An image holds shapes, text and colours, and nothing that runs.',
      },
    ]);
  });

  test.each([
    ['a script with a prefix, which only XML reads as a script', svg('<x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script>'), 'A script in an image'],
    ['a script that loads a file', svg('<script href="/x.js"/>'), 'A script in an image'],
    ['a script inside what HTML reads as text', svg('<foreignObject><textarea><script>alert(1)</script></textarea></foreignObject>'), 'A script in an image'],
    ['a script after a style', svg('<style>a{}</style><script>alert(1)</script>'), 'A script in an image'],
    ['an attribute that runs code', svg('', ' onload="alert(1)"'), 'The onload attribute runs code.'],
    ['one in single quotes, across lines', svg(`<rect\n  onclick\n  =\n  'alert(1)'/>`), 'The onclick attribute runs code.'],
    ['a link that runs code', svg('<a href="javascript:alert(1)"><text>Go</text></a>'), 'The href attribute holds a javascript: address.'],
    ['one with a prefix', svg('<a xlink:href="javascript:alert(1)"/>'), 'The href attribute holds a javascript: address.'],
    ['one with a prefix of its own', svg('<a q:href="javascript:alert(1)" xmlns:q="http://www.w3.org/1999/xlink"/>'), 'The href attribute holds a javascript: address.'],
    ['one written with character references', svg('<a href="&#106;ava&#x73;cript&#58;alert(1)"/>'), 'The href attribute holds a javascript: address.'],
    ['one with a tab inside', svg('<a href="java&#9;script:alert(1)"/>'), 'The href attribute holds a javascript: address.'],
    ['an animation that sets one', svg('<a><set attributeName="href" to="javascript:alert(1)"/></a>'), 'The to attribute holds a javascript: address.'],
    ['a data: address', svg('<use href="data:image/svg+xml,%3Csvg/%3E#a"/>'), 'The href attribute holds a data: address.'],
    ['an iframe', svg('<foreignObject><iframe src="https://example.com/"/></foreignObject>'), 'An image may not hold an iframe.'],
    ['a stylesheet that can rewrite it', `<?xml-stylesheet type="text/xsl" href="/x.xsl"?>${svg('')}`, 'loads a stylesheet'],
    ['an entity, which can hold markup', `<!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>">]>${svg('&x;')}`, 'declares something of its own'],
  ])('%s', (_, text, message) => {
    expect(found(text).join('\n')).toContain(message);
  });
});

describe('an SVG file the check can’t read is refused, not passed', () => {
  const utf16 = (text: string): Uint8Array => {
    const out = new Uint8Array(2 + text.length * 2);
    out.set([0xff, 0xfe]);
    for (let i = 0; i < text.length; i++) out[2 + i * 2] = text.charCodeAt(i);
    return out;
  };
  test.each([
    ['saved as UTF-16', utf16(svg('<script>alert(1)</script>')), 'not saved as UTF-8'],
    ['UTF-16 with no byte order mark', utf16(svg('<script>alert(1)</script>')).slice(2), 'not saved as UTF-8'],
    ['says it is in another encoding', bytes(`<?xml version="1.0" encoding="UTF-7"?>${svg('')}`), 'not saved as UTF-8'],
    ['a tag that isn’t whole', bytes(svg('<rect width=10/>')), 'can’t read this SVG file from here: <rect width=10/>'],
    ['a loose <', bytes(svg('<text>1 < 2</text>')), 'can’t read this SVG file from here'],
    ['not an SVG at all', bytes('<html><script>alert(1)</script></html>'), 'starts with <html>, not <svg>'],
    ['no element', bytes('just text'), 'holds no <svg> element'],
  ])('%s', (_, file, message) => {
    const problems = checkSvg(file);
    expect(problems.map(({ message: said }) => said).join('\n')).toContain(message);
    expect(problems.every(({ level, fix }) => level === 'error' && fix !== '')).toBe(true);
  });
});

describe('carapace check, on a site', () => {
  const frontmatter = '---\ntitle: Home\ndescription: The home page.\n---\n\n# Home\n';
  const site = (): string => {
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-'));
    mkdirSync(path.join(root, 'content/blog'), { recursive: true });
    writeFileSync(path.join(root, 'content/index.mdoc'), frontmatter);
    writeFileSync(path.join(root, '.carapace-version'), '0.1.0\n');
    return root;
  };

  test('reads every .svg under content/, used by a page or not', () => {
    const root = site();
    writeFileSync(path.join(root, 'content/fine.svg'), svg('<rect/>'));
    writeFileSync(path.join(root, 'content/blog/Loose.SVG'), svg('', ' onload="alert(1)"'));
    expect(check(root).problems).toEqual([
      {
        level: 'error',
        file: 'content/blog/Loose.SVG',
        line: 1,
        message: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"> The onload attribute runs code.',
        fix: 'Remove onload. Remove it. An image holds shapes, text and colours, and nothing that runs.',
      },
    ]);
  });

  test('refuses a link file under content/, to a file or to a folder', () => {
    const root = site();
    writeFileSync(path.join(root, 'astro.config.mjs'), 'export default {};\n');
    mkdirSync(path.join(root, 'src'));
    symlinkSync('../astro.config.mjs', path.join(root, 'content/notes.mdoc'));
    symlinkSync('../../src', path.join(root, 'content/blog/code'));
    const problems = check(root).problems.filter(({ message }) => message.includes('symlink'));
    expect(problems).toEqual(
      // A problem in a page file comes first.
      ['content/notes.mdoc', 'content/blog/code'].map((file) => ({
        level: 'error',
        file,
        line: 1,
        message: 'This is a link to another file or folder (a symlink), not a file of its own.',
        fix: 'Delete the link. If the page needs the file it points at, put a real copy in content/.',
      })),
    );
  });

  test('a site with neither has no problems', () => {
    expect(check(site()).problems).toEqual([]);
  });
});
