import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { checkHtml, reportBuilt, withoutPolicy, type HtmlOptions } from '../src/check/html.js';
import { defaultEmbeds } from '../src/embeds.js';

const options: HtmlOptions = { embeds: defaultEmbeds };
const page = (body: string, head = ''): string =>
  `<!DOCTYPE html><html lang="en"><head><title>A page</title>${head}</head><body>${body}</body></html>`;
/** What the check says about a page, as `element message`. */
const found = (html: string, using = options): string[] =>
  checkHtml(html, using).map(({ element, message }) => `${element} ${message}`);

const sha = (text: string, name = 'sha256'): string => `'${name}-${createHash(name).update(text).digest('base64')}'`;
const policy = (...sources: string[]): string =>
  `<meta http-equiv="content-security-policy" content="object-src 'none'; script-src 'self' ${sources.join(' ')} 'strict-dynamic'; style-src 'self';">`;

test('a plain page has no problems', () => {
  expect(
    found(page('<main><h1 id="a-page">A page</h1><p><a href="/about/">About</a> <img src="/a.png" alt="A"></p></main>')),
  ).toEqual([]);
});

describe('always refused', () => {
  test('an attribute that runs code, however it is written', () => {
    expect(found(page('<button onclick="go()">Go</button><img src="/a.png" alt ONERROR="go()">'))).toEqual([
      '<button onclick="go()"> The onclick attribute runs code.',
      '<img src="/a.png" alt onerror="go()"> The onerror attribute runs code.',
    ]);
  });

  test('an inline style attribute', () => {
    expect(found(page('<p style="color: red">Red.</p>'))).toEqual(['<p style="color: red"> An inline style attribute.']);
  });

  test('a style element, in the page or in a drawing', () => {
    expect(found(page('<style>p { color: red }</style><svg><style>path { fill: red }</style></svg>'))).toEqual([
      '<style> A <style> element is in the page.',
      '<style> A <style> element is in the page.',
    ]);
  });

  test.each([
    ['a link', '<a href="javascript:alert(1)">Run</a>', 'href', 'javascript'],
    // A browser drops the spaces before an address and the tabs and line breaks inside it.
    ['a link in disguise', '<a href="  JaVa&#9;ScRiPt:alert(1)">Run</a>', 'href', 'javascript'],
    ['a form', '<form action="javascript:alert(1)"></form>', 'action', 'javascript'],
    ['a button', '<button formaction="javascript:alert(1)">Go</button>', 'formaction', 'javascript'],
    ['a link in a drawing', '<svg><a xlink:href="javascript:alert(1)"><path d="M0 0"/></a></svg>', 'href', 'javascript'],
    ['an image', '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">', 'src', 'data'],
    ['one of several images', '<img srcset="/a.png 1x, data:image/gif;base64,AAAA 2x" alt="">', 'srcset', 'data'],
    ['a link to a page made on the spot', '<a href="data:text/html,<p>Hi</p>">Open</a>', 'href', 'data'],
  ])('a %s that holds a javascript: or data: address', (_, body, name, scheme) => {
    expect(checkHtml(page(body), options).map(({ message }) => message)).toEqual([
      `The ${name} attribute holds a ${scheme}: address.`,
    ]);
  });

  test('text that only looks like an address is left alone', () => {
    expect(found(page('<p title="data: the numbers">javascript:alert(1) is how an attack starts.</p>'))).toEqual([]);
  });

  test('a link an animation in a drawing would set', () => {
    const set = '<set attributeName="href" to="javascript:alert(1)"/>';
    const animate = '<animate attributeName="href" values="#;javascript:alert(1)"/>';
    expect(checkHtml(page(`<svg><a>${set}${animate}<text>Run</text></a></svg>`), options).map(({ message }) => message)).toEqual([
      'The to attribute holds a javascript: address.',
      'The values attribute holds a javascript: address.',
    ]);
  });

  test('something inside <noscript>, which is live when scripts are off', () => {
    expect(found(page('<noscript><p style="color: red">Turn scripts on.</p></noscript>'))).toEqual([
      '<p style="color: red"> An inline style attribute.',
    ]);
  });

  test('something only a browser with scripts on would see', () => {
    // With scripts off, the comment runs to its end. With scripts on, <noscript> ends at the first </noscript>.
    expect(found(page('<noscript><!-- </noscript><button onclick="go()">Go</button> --></noscript>'))).toEqual([
      '<button onclick="go()"> The onclick attribute runs code.',
    ]);
  });

  test('the same thing twice is two problems, and one thing read both ways is one', () => {
    expect(found(page('<p style="color: red">One.</p><p style="color: red">Two.</p>'))).toHaveLength(2);
  });

  test('something inside a <template>', () => {
    expect(found(page('<template><button onclick="go()">Go</button></template>'))).toEqual([
      '<button onclick="go()"> The onclick attribute runs code.',
    ]);
  });
});

describe('a script', () => {
  const code = 'document.title = "Changed";';
  const refused = "This script is not in the page's Content Security Policy, so a browser would refuse to run it.";

  test('passes when the page’s policy holds its hash, which is what Astro writes for a script it bundles', () => {
    expect(found(page(`<script type="module">${code}</script>`, policy(sha(code))))).toEqual([]);
    expect(found(page(`<script>${code}</script>`, policy(sha('other'), sha(code, 'sha512'))))).toEqual([]);
  });

  test('fails when the policy holds other hashes, or there is no policy', () => {
    expect(found(page(`<script>${code}</script>`, policy(sha('other'))))).toEqual([`<script> ${refused}`]);
    expect(found(page(`<script>${code}</script>`))).toEqual([`<script> ${refused}`]);
  });

  test('with a type a browser doesn’t run still needs a hash, unless it is a data block', () => {
    expect(found(page('<script type="text/plain">{}</script>', policy(sha(code))))).toEqual([
      `<script type="text/plain"> ${refused}`,
    ]);
  });

  test('a script file passes when the policy holds the hash of the file', () => {
    const read = (src: string): Uint8Array | undefined => (src === '/_astro/menu.js' ? Buffer.from(code) : undefined);
    const html = page('<script type="module" src="/_astro/menu.js"></script>', policy(sha(code)));
    expect(found(html, { ...options, read })).toEqual([]);
    expect(found(html.replace('menu.js', 'other.js'), { ...options, read })).toEqual([
      `<script type="module" src="/_astro/other.js"> ${refused}`,
    ]);
  });

  test('a script from another site fails', () => {
    expect(found(page('<script src="https://cdn.example.com/widget.js"></script>', policy(sha(code))))).toEqual([
      `<script src="https://cdn.example.com/widget.js"> ${refused}`,
    ]);
  });

  test('a second policy in the page can’t let a script in: every policy has to hold the hash', () => {
    const own = `<meta http-equiv="Content-Security-Policy" content="script-src ${sha(code)}">`;
    expect(found(page(`<script>${code}</script>`, policy(sha('other')) + own))).toEqual([`<script> ${refused}`]);
  });
});

describe('a data block', () => {
  const block = (body: string, attributes = ''): string => `<script type="application/ld+json"${attributes}>${body}</script>`;
  const article = '{"@context":"https://schema.org","@type":"Article","headline":"Opening hours"}';

  test('of JSON passes with no hash, and with no policy at all: a browser never runs it', () => {
    expect(found(page(block(article)))).toEqual([]);
    expect(found(page('', block(article)))).toEqual([]);
    expect(found(page(block(`\n  ${article}\n`), policy(sha('other'))))).toEqual([]);
  });

  test('has to hold JSON', () => {
    for (const body of ['', 'document.title = "Changed";', '{"headline": "Opening hours",}', "{'a': 1}"]) {
      expect(found(page(block(body))), body).toEqual([
        '<script type="application/ld+json"> This data block does not hold valid JSON.',
      ]);
    }
  });

  test('can’t have a src', () => {
    expect(found(page(block('{}', ' src="/data.json"')))).toEqual([
      '<script type="application/ld+json" src="/data.json"> This data block has a src, so it would load a file.',
    ]);
  });

  test('can’t hold what ends a script early or keeps it open', () => {
    // After <!--<script>, the first </script> doesn't close the block, so it is still inside it.
    const open = '{"a":"<!--<script>"}</script><script>alert(1)</script>';
    for (const body of ['{"a":"<!-- a note"}', '{"a":"</scriptx"}', open]) {
      expect(found(page(block(body))), body).toContain(
        `<script type="application/ld+json"> This data block holds '</script' or '<!--'.`,
      );
    }
    // Written as JSON writes it, the same text passes.
    expect(found(page(block('{"a":"\\u003c!-- a note \\u003c/script>"}')))).toEqual([]);
  });

  test('the type has to match exactly: anything else is a script, and needs a hash', () => {
    for (const type of ['Application/LD+JSON', 'application/ld+json ', 'application/ld+json; charset=utf-8', 'application/json']) {
      expect(found(page(`<script type="${type}">${article}</script>`)), type).toHaveLength(1);
    }
  });

  test('an attribute that runs code is still refused on it', () => {
    expect(found(page(block(article, ' onload="go()"')))).toEqual([
      '<script type="application/ld+json" onload="go()"> The onload attribute runs code.',
    ]);
  });
});

describe('a page on the legacy list', () => {
  const ours = (content: string): boolean => content.includes("base-uri 'none'");
  const built = `<meta http-equiv="content-security-policy" content="object-src 'none';base-uri 'none';frame-src 'none'; script-src 'self';">`;

  test('loses the policy the build wrote, and nothing else', () => {
    const html = page('<p style="color: red">Red.</p>', `<meta charset="utf-8">${built}<meta name="robots" content="noindex">`);
    expect(withoutPolicy(html, ours)).toBe(
      page('<p style="color: red">Red.</p>', '<meta charset="utf-8"><meta name="robots" content="noindex">'),
    );
  });

  test('keeps a policy it wrote itself', () => {
    const own = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'">`;
    expect(withoutPolicy(page('', own + built), ours)).toBe(page('', own));
  });
});

describe('an iframe', () => {
  const attributes = 'title="A tour of the workshop" loading="lazy" sandbox="allow-scripts allow-same-origin"';
  const frame = (src: string, rest = attributes): string => page(`<iframe src="${src}" ${rest}></iframe>`);
  const needs = (html: string, using = options): string[] => checkHtml(html, using).map(({ message }) => message);
  const list = 'an https address on the embed list (www.youtube-nocookie.com and player.vimeo.com)';

  test.each(['https://www.youtube-nocookie.com/embed/M7lc1UVf-VE', 'https://player.vimeo.com/video/76979871'])(
    'from %s passes',
    (src) => expect(needs(frame(src))).toEqual([]),
  );

  test.each([
    // An entry is an exact host. It never covers a subdomain or a parent.
    'https://evil.player.vimeo.com/video/1',
    'https://youtube-nocookie.com/embed/M7lc1UVf-VE',
    'https://www.youtube.com/embed/M7lc1UVf-VE',
    'https://player.vimeo.com.example.com/video/1',
    // Only https, and only a whole address.
    'http://player.vimeo.com/video/1',
    'https://player.vimeo.com:8443/video/1',
    '/embed/1',
  ])('from %s fails', (src) => expect(needs(frame(src))).toEqual([`This iframe needs ${list}.`]));

  const src = 'https://player.vimeo.com/video/76979871';
  test.each([
    ['sandbox', 'title="A video" loading="lazy"', 'a sandbox attribute'],
    ['title', 'loading="lazy" sandbox', 'a title'],
    ['a title that says something', 'title=" " loading="lazy" sandbox', 'a title'],
    ['loading="lazy"', 'title="A video" sandbox', 'loading="lazy"'],
    ['loading="lazy" (eager is not lazy)', 'title="A video" loading="eager" sandbox', 'loading="lazy"'],
  ])('without %s fails', (_, rest, missing) => {
    expect(needs(frame(src, rest))).toEqual([`This iframe needs ${missing}.`]);
  });

  test('with nothing right says all of it, once', () => {
    expect(needs(page('<iframe></iframe>'))).toEqual([
      `This iframe needs ${list}, a sandbox attribute, a title, loading="lazy".`,
    ]);
  });

  test('with srcdoc fails, because srcdoc wins over src', () => {
    expect(needs(frame(src, `${attributes} srcdoc="<p>Hi</p>"`))).toEqual(['An iframe may not have srcdoc.']);
  });

  test('follows the site’s own embed list', () => {
    const own = { embeds: ['www.loom.com'] };
    expect(needs(frame('https://www.loom.com/embed/1', attributes), own)).toEqual([]);
    expect(needs(frame(src), own)).toEqual(['This iframe needs an https address on the embed list (www.loom.com).']);
    expect(needs(frame(src), { embeds: [] })).toEqual(['This iframe needs an https address on the embed list (no host).']);
  });
});

describe('the report', () => {
  const problem = {
    level: 'error' as const,
    line: 12,
    message: '<button onclick="go()"> The onclick attribute runs code.',
    fix: 'Remove onclick.',
  };

  test('prints a problem once, with the pages it is on', () => {
    const files = ['index.html', 'about/index.html', 'blog/index.html', 'contact/index.html', 'pricing/index.html', 'team/index.html'];
    expect(reportBuilt({ pages: 6, problems: files.map((file) => ({ file, ...problem })), legacy: [] })).toBe(
      [
        '/  error  <button onclick="go()"> The onclick attribute runs code.',
        '  fix: Remove onclick.',
        '  also on: /about/, /blog/, /contact/ and 2 more pages',
        '',
        '1 error in 6 built pages. 6 built pages checked.',
        '',
      ].join('\n'),
    );
  });

  test('prints a warning from a plugin as a warning, and a file that isn’t a page by its name and line', () => {
    const warning = { level: 'warn' as const, line: 1, message: 'The page is over its size budget.', fix: 'Make it smaller.' };
    expect(
      reportBuilt({
        pages: 2,
        problems: [
          { file: 'index.html', ...problem },
          { file: 'about/index.html', ...warning },
          { file: 'robots.txt', ...warning, line: 3, message: 'The file names no sitemap.' },
        ],
        legacy: [],
      }),
    ).toBe(
      [
        '/  error  <button onclick="go()"> The onclick attribute runs code.',
        '  fix: Remove onclick.',
        '',
        '/about/  warning  The page is over its size budget.',
        '  fix: Make it smaller.',
        '',
        'robots.txt:3  warning  The file names no sitemap.',
        '  fix: Make it smaller.',
        '',
        '1 error and 2 warnings in 3 built pages. 2 built pages checked.',
        '',
      ].join('\n'),
    );
  });

  test('says so when there is nothing wrong', () => {
    expect(reportBuilt({ pages: 1, problems: [], legacy: [] })).toBe('No problems in 1 built page.\n');
  });

  test('names the pages on the legacy list every time, problems or not', () => {
    expect(reportBuilt({ pages: 3, problems: [], legacy: ['/old/', '/old/about/'] })).toBe(
      'No problems in 3 built pages.\n' +
        '2 built pages on the legacy list were not checked and have no Content Security Policy: /old/, /old/about/\n',
    );
    expect(reportBuilt({ pages: 3, problems: [], legacy: ['/old/'] })).toContain(
      '1 built page on the legacy list was not checked and has no Content Security Policy: /old/\n',
    );
  });
});
