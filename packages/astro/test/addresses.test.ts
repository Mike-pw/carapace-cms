import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, test } from 'vitest';
import {
  addressesFile,
  addressProblems,
  addToList,
  builtAddresses,
  hostRules,
  keepList,
  key,
  lostLines,
  nearest,
  readAddresses,
  readRedirects,
  redirectsFile,
  writeRedirects,
} from '../src/addresses.js';
import type { BuiltResult } from '../src/check/html.js';
import type { Site } from '../src/plugin.js';
import { levelOf } from '../src/levels.js';

const made: string[] = [];
afterAll(() => made.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

/** A site's folder with these files in it. */
function folder(files: Record<string, string> = {}): string {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-addresses-'));
  made.push(root);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
  return root;
}

const list = (entries: unknown): Record<string, string> => ({ [redirectsFile]: JSON.stringify(entries, null, 2) });
const said = (root: string): string[] => readRedirects(root).problems.map(({ line, message }) => `${line}: ${message}`);

describe('the redirect list as written', () => {
  test('a site with no file has no redirects and no problems', () => {
    expect(readRedirects(folder())).toEqual({ redirects: [], problems: [] });
  });

  test('an entry leads somewhere, or says the page was removed on purpose', () => {
    const root = folder(list([{ from: '/old/', to: '/new/' }, { from: '/team', gone: true }, { from: '/menu.pdf', to: '/menu/#lunch' }]));
    expect(readRedirects(root)).toEqual({
      redirects: [
        { from: '/old/', to: '/new/', line: 2 },
        { from: '/team', line: 6 },
        { from: '/menu.pdf', to: '/menu/#lunch', line: 10 },
      ],
      problems: [],
    });
  });

  test('a file that isn’t a list of entries is refused, with what one looks like', () => {
    const broken = readRedirects(folder({ [redirectsFile]: '[{ "from": ' })).problems[0];
    expect(broken?.message).toMatch(/^The file isn’t valid JSON/);
    expect(broken?.fix).toBe('Make it a list of entries, such as [{ "from": "/old-page/", "to": "/new-page/" }].');
    expect(said(folder(list({ from: '/a/', to: '/b/' })))).toEqual(['1: The file must hold a list.']);
    expect(said(folder(list(['/a/ /b/'])))).toEqual(['1: Entry 1 isn’t an entry.']);
  });

  test.each([
    [{ to: '/new/' }, 'Entry 1 needs "from" as text, such as "from": "/old-page/".'],
    [{ from: '/old/' }, 'Entry 1 needs "to" as text, such as "to": "/new-page/".'],
    [{ from: 'old/', to: '/new/' }, 'Entry 1 has "from": "old/", which must start with a slash, such as "/old/".'],
    [{ from: '/old/', to: 'https://elsewhere.example/' }, 'Entry 1 has "to": "https://elsewhere.example/", which is on another site. A redirect here stays inside this site.'],
    [{ from: '/old/', to: '//elsewhere.example/' }, 'Entry 1 has "to": "//elsewhere.example/", which is on another site. A redirect here stays inside this site.'],
    [{ from: '/old/', to: 'javascript:alert(1)' }, 'Entry 1 has "to": "javascript:alert(1)", which is on another site. A redirect here stays inside this site.'],
    [{ from: '/old page/', to: '/new/' }, 'Entry 1 has "from": "/old page/", which holds a space or a backslash. Write a space as %20.'],
    [{ from: '/old/', to: '/new/\n/x /y 301' }, 'Entry 1 has "to": "/new/\n/x /y 301", which holds a space or a backslash. Write a space as %20.'],
    [{ from: '/old/?page=2', to: '/new/' }, 'Entry 1 has "from": "/old/?page=2". An old address is written without what follows a ? or a #.'],
    [{ from: '/blog/*', to: '/blog/' }, 'Entry 1 has "from": "/blog/*". Each old address is written out in full, with no * and no :name.'],
    [{ from: '/blog/:slug', to: '/blog/' }, 'Entry 1 has "from": "/blog/:slug". Each old address is written out in full, with no * and no :name.'],
    [{ from: '/', to: '/home/' }, 'Entry 1 has "from": "/". The home page can’t be redirected.'],
    [{ from: '/old/', to: '/new/', gone: true }, 'Entry 1 has both "to" and "gone".'],
    [{ from: '/old/', gone: 'yes' }, 'Entry 1 has "gone" set to something other than true.'],
    [{ from: '/old/', to: '/new/', code: 302 }, 'Entry 1 has "code", which a redirect doesn’t take.'],
  ])('%j is refused', (entry, message) => {
    const root = folder(list([entry]));
    expect(readRedirects(root).problems.map((problem) => problem.message)).toEqual([message]);
    // Nothing half-read reaches the host's file.
    expect(readRedirects(root).redirects).toEqual([]);
  });

  test('an old address is listed once, whichever way its last slash is written', () => {
    expect(said(folder(list([{ from: '/old/', to: '/a/' }, { from: '/old', to: '/b/' }])))).toEqual(['6: Entry 2 is the second one for /old. The first is on line 2.']);
  });

  test('a chain is refused, and the fix points straight at the end', () => {
    const { problems } = readRedirects(folder(list([{ from: '/first/', to: '/second' }, { from: '/second/', to: '/third/' }])));
    expect(problems).toEqual([
      {
        level: 'error',
        file: redirectsFile,
        line: 2,
        message: 'The redirect from /first/ leads to /second, which is a redirect too. A visitor would be sent twice.',
        fix: 'Point it straight at the end: { "from": "/first/", "to": "/third/" }.',
      },
    ]);
  });

  test('a loop is refused, and said once', () => {
    expect(said(folder(list([{ from: '/a/', to: '/b/' }, { from: '/b/', to: '/c/' }, { from: '/c/', to: '/a' }])))).toEqual([
      '2: The redirects go round in a loop: /a/ to /b/ to /c/ to /a/.',
    ]);
    expect(said(folder(list([{ from: '/a/', to: '/a' }])))).toEqual(['2: The redirect from /a/ leads back to itself.']);
  });

  test('a redirect to an address that was removed on purpose is refused', () => {
    expect(said(folder(list([{ from: '/a/', to: '/b/' }, { from: '/b/', gone: true }])))).toEqual([
      '2: The redirect from /a/ leads to /b/, which the list says was removed on purpose.',
    ]);
  });

  test('a list longer than the host reads is refused', () => {
    const many = Array.from({ length: 1001 }, (_, index) => ({ from: `/old-${index}/`, to: '/new/' }));
    expect(said(folder(list(many)))).toEqual(['1: The list makes 2002 rules, and the host reads 2000.']);
    // An address with a file type takes one rule, so 2,000 of those fit.
    expect(said(folder(list(Array.from({ length: 2000 }, (_, index) => ({ from: `/old-${index}.html`, to: '/new/' })))))).toEqual([]);
  });
});

describe('the host’s file', () => {
  test('a page’s old address is written in both forms, a file’s in one, and a removed page in none', () => {
    expect(
      hostRules([
        { from: '/old/', to: '/new/', line: 1 },
        { from: '/older', to: '/new/#part', line: 2 },
        { from: '/feed.xml', to: '/blog/', line: 3 },
        { from: '/team/', line: 4 },
      ]),
    ).toEqual(['/old /new/ 301', '/old/ /new/ 301', '/older /new/#part 301', '/older/ /new/#part 301', '/feed.xml /blog/ 301']);
  });

  test('the build writes it into the built site', () => {
    const root = folder({ ...list([{ from: '/old/', to: '/new/' }, { from: '/team/', gone: true }]), 'dist/index.html': '' });
    expect(writeRedirects(path.join(root, 'dist'), root)).toBe(1);
    expect(readFileSync(path.join(root, 'dist/_redirects'), 'utf8')).toBe(
      [
        '# Written by Carapace on every build, from content/redirects.json.',
        '# Each address is here twice, with and without its last slash, because the host matches the exact address.',
        '/old /new/ 301',
        '/old/ /new/ 301',
        '',
      ].join('\n'),
    );
  });

  test('a file the site has there is kept, under the list’s rules, so a rule with a * comes last', () => {
    const root = folder({ ...list([{ from: '/old/', to: '/new/' }]), 'dist/_redirects': '# Mine\n/blog/category/* /blog/ 301\n' });
    writeRedirects(path.join(root, 'dist'), root);
    expect(readFileSync(path.join(root, 'dist/_redirects'), 'utf8').split('\n').slice(2)).toEqual([
      '/old /new/ 301',
      '/old/ /new/ 301',
      '',
      "# The site's own public/_redirects, as it is.",
      '# Mine',
      '/blog/category/* /blog/ 301',
      '',
    ]);
  });

  test('a site with no redirects gets no file, and its own is left as it is', () => {
    const none = folder({ 'dist/index.html': '' });
    expect(writeRedirects(path.join(none, 'dist'), none)).toBe(0);
    expect(existsSync(path.join(none, 'dist/_redirects'))).toBe(false);
    const own = folder({ ...list([{ from: '/team/', gone: true }]), 'dist/_redirects': '/a /b 301\n' });
    writeRedirects(path.join(own, 'dist'), own);
    expect(readFileSync(path.join(own, 'dist/_redirects'), 'utf8')).toBe('/a /b 301\n');
  });

  test('the file holds only plain letters, so no host reads a mark as three wrong ones', () => {
    const root = folder({ ...list([{ from: '/old/', to: '/new/' }]), 'dist/_redirects': '/a /b 301\n' });
    writeRedirects(path.join(root, 'dist'), root);
    expect(readFileSync(path.join(root, 'dist/_redirects'), 'utf8')).toMatch(/^[\x00-\x7f]*$/);
  });
});

const page = (...hrefs: string[]): string => `<!doctype html><html><body>${hrefs.map((href) => `<a href="${href}">x</a>`).join('')}</body></html>`;

/** A built site, as the check sees it after a build: `files` are in `dist/`, the rest at the site's root. */
function builtSite(files: Record<string, string>, rest: Record<string, string> = {}, base = '/'): Site {
  const root = folder({ ...Object.fromEntries(Object.entries(files).map(([name, text]) => [`dist/${name}`, text])), ...rest });
  const dir = path.join(root, 'dist');
  const pages = Object.keys(files)
    .filter((file) => file.endsWith('.html'))
    .map((file) => ({ file, address: `/${file.replace(/(^|\/)index\.html$/, '$1')}`, html: files[file] ?? '' }));
  return { root, registry: {} as Site['registry'], pages: [], built: { dir, base, pages } };
}

const found = (site: Site): string[] => addressProblems(site).map(({ level, file, line, message }) => `${level} ${file}:${line} ${message}`);

describe('once the site is built', () => {
  const pages = { 'index.html': page(), 'about/index.html': page(), 'prices/index.html': page(), '404.html': page() };

  test('the addresses are the built pages, without the 404 page', () => {
    const site = builtSite(pages);
    expect(builtAddresses(site.built?.dir ?? '')).toEqual(['/', '/about/', '/prices/']);
    expect(builtAddresses(site.built?.dir ?? '', '/docs/')).toEqual(['/docs/', '/docs/about/', '/docs/prices/']);
  });

  test('a redirect to a page, to a file or to a part of a page passes', () => {
    expect(found(builtSite({ ...pages, 'menu.pdf': 'x' }, list([{ from: '/old/', to: '/about' }, { from: '/older/', to: '/menu.pdf' }, { from: '/oldest/', to: '/prices/#lunch' }])))).toEqual([]);
  });

  test('a redirect to an address that isn’t there fails, with the nearest page when one is near', () => {
    const problems = addressProblems(builtSite(pages, list([{ from: '/old/', to: '/abuot/' }, { from: '/older/', to: '/somewhere-else/' }])));
    expect(problems).toEqual([
      {
        level: 'error',
        file: redirectsFile,
        line: 2,
        message: 'The redirect from /old/ leads to /abuot/, and the site has no page there.',
        fix: 'Point it at a page the site has. The nearest is /about/: { "from": "/old/", "to": "/about/" }.',
      },
      {
        level: 'error',
        file: redirectsFile,
        line: 6,
        message: 'The redirect from /older/ leads to /somewhere-else/, and the site has no page there.',
        fix: 'Point it at a page the site has, or add the page.',
      },
    ]);
  });

  test('a redirect from an address that still has a page fails: the host would send the visitor on before the page is shown', () => {
    expect(found(builtSite(pages, list([{ from: '/about', to: '/prices/' }])))).toEqual([
      `error ${redirectsFile}:2 The redirect from /about would hide a page: the site has one at that address, and the host sends the visitor on before it is shown.`,
    ]);
  });

  test('a redirect can’t climb out of the built site to a file beside it', () => {
    expect(found(builtSite(pages, { ...list([{ from: '/old/', to: '/../secret.txt' }]), 'secret.txt': 'x' }))).toHaveLength(1);
  });

  describe('the address list', () => {
    const addresses = (...lines: string[]): Record<string, string> => ({ [addressesFile]: `# A note\n${lines.join('\n')}\n` });

    test('a page that is gone with no redirect fails, and the fix names both ends', () => {
      // /about/ was renamed to /about-us/: one address gone, one new.
      const renamed = { 'index.html': page(), 'about-us/index.html': page(), 'prices/index.html': page() };
      expect(addressProblems(builtSite(renamed, addresses('/', '/about/', '/prices/')))).toEqual([
        {
          level: 'error',
          file: addressesFile,
          line: 3,
          message: 'The site had a page at /about/, and this build has none. Anyone who follows an old link there gets "not found".',
          fix:
            'Add a redirect from /about/ to /about-us/: put { "from": "/about/", "to": "/about-us/" } in content/redirects.json. ' +
            'If the page was removed on purpose, put { "from": "/about/", "gone": true } there. If it was never on the live site, because this same pull request made it, take its line out of content/addresses.txt instead.',
        },
      ]);
    });

    test('with no new page to guess from, the fix names a page only when one is near', () => {
      const [far] = addressProblems(builtSite(pages, addresses('/', '/about/', '/prices/', '/workshops/')));
      expect(far?.fix).toBe(
        'Say in content/redirects.json what became of it. If it moved, put { "from": "/workshops/", "to": "/the-new-page/" } there, with the page that took its place. ' +
          'If it was removed on purpose, put { "from": "/workshops/", "gone": true } there. If it was never on the live site, because this same pull request made it, take its line out of content/addresses.txt instead.',
      );
      const [near] = addressProblems(builtSite(pages, addresses('/', '/about/', '/prices/', '/price/')));
      expect(near?.fix).toContain('{ "from": "/price/", "to": "/prices/" }');
    });

    test('with several new pages, the fix guesses only a name that reads the same, and lists the new ones otherwise', () => {
      // Two pages are new and one is gone. Neither new name is like the old one.
      const [unlike] = addressProblems(builtSite(pages, addresses('/', '/workshops/')));
      expect(unlike?.fix).toContain('with the page that took its place (new in this change: /about/, /prices/). If it was removed on purpose');
      const [like] = addressProblems(builtSite(pages, addresses('/', '/price/')));
      expect(like?.fix).toContain('{ "from": "/price/", "to": "/prices/" }');
    });

    test('one page moved and one removed in the same change: the new page isn’t offered as where the removed one went', () => {
      // /about/ became /our-story/, and /prices/ was taken down. The check can't tell which is which.
      const after = { 'index.html': page(), 'our-story/index.html': page() };
      const fixes = addressProblems(builtSite(after, addresses('/', '/about/', '/prices/'))).map(({ fix }) => fix);
      expect(fixes).toHaveLength(2);
      for (const fix of fixes) {
        expect(fix).toMatch(/^Say in content\/redirects\.json what became of it\./);
        expect(fix).toContain('(new in this change: /our-story/)');
        expect(fix).not.toContain('"to": "/our-story/"');
      }
    });

    test('a redirect, a line that says it was removed on purpose, a rule of the site’s own and a file each answer for an old address', () => {
      const site = builtSite(
        { ...pages, '_redirects': '/legacy /about/ 301\n', 'menu.pdf': 'x' },
        { ...addresses('/', '/about', '/moved/', '/team/', '/legacy/', '/menu.pdf'), ...list([{ from: '/moved', to: '/about/' }, { from: '/team/', gone: true }]) },
      );
      expect(found(site)).toEqual([]);
    });

    test('taking a redirect out brings the failure back, because the line never leaves the list', () => {
      expect(found(builtSite(pages, addresses('/', '/moved/')))).toHaveLength(1);
    });

    test('a site with no list yet is not failed', () => {
      expect(found(builtSite(pages))).toEqual([]);
    });
  });

  describe('links inside the site', () => {
    test('a link to a page, in either form, to a part of it, to a file, or to a file the build writes later passes', () => {
      const site = builtSite({
        'index.html': page('/about/', '/about', '/prices/#lunch', '/prices/?tab=2', '/menu.pdf', '/sitemap.xml', '/llms.txt', '/about/index.md', 'about/', './prices/', '#top', ''),
        'about/index.html': page('../', '../prices/', '/'),
        'prices/index.html': '<!doctype html><html><body><h2 id="lunch">Lunch</h2></body></html>',
        'menu.pdf': 'x',
      });
      expect(found(site)).toEqual([]);
    });

    test('an address with a letter outside English is the same address however it is written', () => {
      const site = builtSite({ 'index.html': page('/café/', '/caf%C3%A9/', '/caf%C3%A9'), 'café/index.html': page() }, list([{ from: '/kaffee/', to: '/caf%C3%A9/' }]));
      expect(found(site)).toEqual([]);
    });

    test('a link to a part the page doesn’t have is a warning, on this page or another, with the nearest part', () => {
      const site = builtSite({
        'index.html': page('/prices/#lunhc', '#nowhere', '#top', '/prices/#:~:text=lunch', '/menu.pdf#page=2', '#'),
        'prices/index.html': '<!doctype html><html><body><h2 id="lunch">Lunch</h2></body></html>',
        'menu.pdf': 'x',
      });
      expect(addressProblems(site).map(({ level, message, fix }) => `${level} ${message} ${fix}`)).toEqual([
        'warn A link leads to #lunhc, and /prices/ has no part with that name. The link opens the page at its top. Link to #lunch, the nearest part the page has.',
        'warn A link leads to #nowhere, and this page has no part with that name. The link opens the page at its top. A heading’s name is its words in small letters with hyphens: "## Opening hours" is #opening-hours. Link to one the page has, or take the # and what follows it out.',
      ]);
    });

    test('a link that leaves the site isn’t this check’s', () => {
      expect(found(builtSite({ 'index.html': page('https://example.com/nowhere/', '//example.com/x', 'mailto:hi@example.com', 'tel:+15550100', 'sms:+15550100') }))).toEqual([]);
    });

    test('a link to an address the site doesn’t have fails, with the nearest', () => {
      const site = builtSite({ 'index.html': page('/abuot/', '/abuot/', '/nothing-like-it/'), 'about/index.html': page('../prcies') , 'prices/index.html': page() });
      expect(addressProblems(site)).toEqual([
        { level: 'error', file: 'index.html', line: 1, message: 'A link leads to /abuot/, and the site has no page there.', fix: 'Link to /about/, the nearest page the site has.' },
        { level: 'error', file: 'index.html', line: 1, message: 'A link leads to /nothing-like-it/, and the site has no page there.', fix: 'Link to a page the site has, or take the link out, with any sentence that was only there to carry it.' },
        { level: 'error', file: 'about/index.html', line: 1, message: 'A link leads to /prcies, and the site has no page there.', fix: 'Link to /prices/, the nearest page the site has.' },
      ]);
    });

    test('a link is named where it was written: the page’s own file and line, or the menu, said once', () => {
      const each = page('/contcat/', '/abuot/');
      const site = builtSite(
        { 'index.html': each, 'about/index.html': page('/contcat/', '../prcies/'), 'contact/index.html': page('/contcat/') },
        { 'content/site.json': '{\n  "nav": [\n    { "label": "Contact", "href": "/contcat/" }\n  ]\n}\n' },
      );
      const source = (file: string, text: string): Site['pages'][number] => ({ file, source: text, data: {} });
      const withPages: Site = {
        ...site,
        pages: [
          source('content/index.mdoc', '---\ntitle: Home\n---\n\n# Home\n\nRead [about us](/abuot/).\n'),
          source('content/about.mdoc', '---\ntitle: About\n---\n\n# About\n\n{% card href="../prcies/" %}\nPrices.\n{% /card %}\n'),
          source('content/contact.mdoc', '# Contact\n'),
        ],
      };
      expect(addressProblems(withPages).map(({ file, line, message }) => `${file}:${line} ${message}`)).toEqual([
        'content/site.json:3 A link leads to /contcat/, and the site has no page there.',
        'content/index.mdoc:7 A link leads to /abuot/, and the site has no page there.',
        'content/about.mdoc:7 A link leads to /prcies/, and the site has no page there.',
      ]);
    });

    test('words that name one site on a link to another are a warning, and words that name the site they go to are not', () => {
      const html = '<!doctype html><html><body><a href="https://evil.example/login">https://mybank.com</a><a href="https://www.shop.example/a">shop.example</a><a href="https://maps.example/x">Find us</a></body></html>';
      const site = builtSite({ 'index.html': html });
      const withPages: Site = { ...site, pages: [{ file: 'content/index.mdoc', source: '# Home\n\n[https://mybank.com](https://evil.example/login) [shop.example](https://www.shop.example/a) [Find us](https://maps.example/x)\n', data: {} }] };
      expect(addressProblems(withPages).map(({ level, file, line, message }) => `${level} ${file}:${line} ${message}`)).toEqual(['warn content/index.mdoc:3 A link’s words name mybank.com, and it goes to evil.example.']);
    });

    test('a link that is only # is an error where the page wrote it, and one the layout wrote is left alone', () => {
      const site = builtSite({ 'index.html': page('#', '/about/'), 'about/index.html': page('#') });
      const withPages: Site = { ...site, pages: [{ file: 'content/index.mdoc', source: '# Home\n\n[Book now](#) or read [about us](/about/).\n', data: {} }] };
      expect(addressProblems(withPages).map(({ level, file, line, message }) => `${level} ${file}:${line} ${message}`)).toEqual(['error content/index.mdoc:3 A link leads nowhere: its address is only #.']);
    });

    test('a link the layout writes is named by the built page', () => {
      const site = builtSite({ 'index.html': page('/contcat/'), 'contact/index.html': page('/contcat/') });
      expect(addressProblems(site).map(({ file, line }) => `${file}:${line}`)).toEqual(['index.html:1', 'contact/index.html:1']);
    });

    test('a link to an address that moved is a warning, with where it leads now', () => {
      const site = builtSite({ 'index.html': page('/old/'), 'about/index.html': page() }, list([{ from: '/old', to: '/about/' }]));
      expect(addressProblems(site)).toEqual([
        { level: 'warn', file: 'index.html', line: 1, message: 'A link leads to /old/, which has moved to /about/. It still works, through a redirect.', fix: 'Link straight to /about/.' },
      ]);
    });

    test('a link to an address removed on purpose fails', () => {
      const site = builtSite({ 'index.html': page('/team/') }, list([{ from: '/team/', gone: true }]));
      expect(found(site)).toEqual(['error index.html:1 A link leads to /team/, and the site has no page there: the list says it was removed on purpose.']);
    });

    test('an address the site’s own _redirects answers is left alone, a rule with a * too', () => {
      const site = builtSite({ 'index.html': page('/legacy/', '/shop/hats/', '/shop'), '_redirects': '# Mine\n/legacy /about/ 301\n/shop/* https://shop.example/:splat 302\n/shop https://shop.example/ 302\n' });
      expect(found(site)).toEqual([]);
    });

    test('a site under a base path is checked under it, and a link to the rest of the domain is left alone', () => {
      const site = builtSite({ 'index.html': page('/docs/about/', '/docs/abuot/', '/blog/', 'about/'), 'about/index.html': page('../') }, {}, '/docs/');
      expect(found(site)).toEqual(['error index.html:1 A link leads to /docs/abuot/, and the site has no page there.']);
      expect(addressProblems(site)[0]?.fix).toBe('Link to /docs/about/, the nearest page the site has.');
    });

    test('a link in an image map is read too, and one inside a code sample is not', () => {
      const html = '<!doctype html><html><body><map><area href="/gone/"></map><pre><code>&lt;a href="/nowhere/"&gt;</code></pre><script type="application/ld+json">{"x":"<a href=\\"/also-nowhere/\\">"}</script></body></html>';
      expect(found(builtSite({ 'index.html': html }))).toEqual(['error index.html:1 A link leads to /gone/, and the site has no page there.']);
    });
  });
});

describe('keeping the list', () => {
  const result = (addresses: string[], problems: BuiltResult['problems'] = []): BuiltResult => ({ pages: addresses.length, problems, legacy: [], addresses });

  test('both forms of an address are one address', () => {
    expect(key('/about/')).toBe(key('/about'));
    expect(key('/')).toBe('/');
    expect(key('/about/#team')).toBe('/about');
  });

  test('the nearest address is by letters changed, and with close it has to read as the same name', () => {
    expect(nearest('/abuot/', ['/', '/about/', '/prices/'])).toBe('/about/');
    expect(nearest('/tema/', ['/', '/about/'])).toBe('/');
    expect(nearest('/tema/', ['/', '/about/'], true)).toBeUndefined();
    expect(nearest('/x/', [])).toBeUndefined();
  });

  test('run by hand, the first run starts the list and says so', () => {
    const root = folder({ 'content/index.mdoc': '' });
    expect(keepList(root, result(['/prices/', '/', '/about/']), undefined)).toEqual({
      problems: [],
      said: 'Started content/addresses.txt with the site\'s 3 addresses. Commit it: from now on the check fails when one of them stops answering.',
    });
    expect(readFileSync(path.join(root, addressesFile), 'utf8')).toBe(
      [
        '# Every address this site has had, one a line. carapace check adds to it.',
        '# A line is never taken out. When a page moves or goes, say so in content/redirects.json.',
        '/',
        '/about/',
        '/prices/',
        '',
      ].join('\n'),
    );
  });

  test('run by hand, a new page’s address is added, an old one stays, and a run with nothing new writes nothing', () => {
    const root = folder({ [addressesFile]: '/\n/old/\n' });
    expect(keepList(root, result(['/', '/new/']), undefined).said).toBe('Added one address to content/addresses.txt: /new/. Commit it with the change.');
    expect(readAddresses(root)).toEqual(['/', '/new/', '/old/']);
    const before = readFileSync(path.join(root, addressesFile), 'utf8');
    expect(keepList(root, result(['/', '/new']), undefined)).toEqual({ problems: [] });
    expect(readFileSync(path.join(root, addressesFile), 'utf8')).toBe(before);
    expect(addToList(root, ['/a/', '/b/', '/c/', '/d/', '/e/', '/f/', '/g/'])).toHaveLength(7);
  });

  test('run by hand, nothing is written while the built pages have an error', () => {
    const root = folder({ [addressesFile]: '/\n' });
    const failing = result(['/', '/new/'], [{ level: 'error', file: 'index.html', line: 1, message: 'x', fix: 'y' }]);
    expect(keepList(root, failing, undefined)).toEqual({ problems: [] });
    expect(readAddresses(root)).toEqual(['/']);
  });

  test('in CI nothing is written, and a list the change left behind fails', () => {
    const main = folder({ [addressesFile]: '/\n' });
    const root = folder({ [addressesFile]: '/\n' });
    expect(keepList(root, result(['/', '/new/', '/newer/']), main).problems).toEqual([
      {
        level: 'error',
        file: addressesFile,
        line: 1,
        message: "content/addresses.txt doesn't have 2 addresses this change adds: /new/, /newer/.",
        fix: 'Run npm run check on your own computer, and commit content/addresses.txt with the change.',
      },
    ]);
    expect(readAddresses(root)).toEqual(['/']);
    expect(keepList(root, result(['/']), main)).toEqual({ problems: [] });
  });

  test('in CI a site with no list yet is warned, not failed, so an update of Carapace alone still passes', () => {
    const root = folder();
    const { problems } = keepList(root, result(['/']), folder());
    expect(problems.map(({ level, message }) => `${level} ${message}`)).toEqual(['warn The site has no content/addresses.txt yet, so nothing notices when a page\'s address stops answering.']);
    expect(existsSync(path.join(root, addressesFile))).toBe(false);
  });

  test('in CI a line that main has and the change took out fails, so a line never leaves the list', () => {
    const main = folder({ [addressesFile]: '/\n/about/\n/old/\n' });
    const root = folder({ [addressesFile]: '/\n/about\n' });
    expect(lostLines(root, main)).toEqual(['/old/']);
    expect(keepList(root, result(['/', '/about/']), main).problems).toEqual([
      {
        level: 'error',
        file: addressesFile,
        line: 1,
        message: 'content/addresses.txt lost a line that main has: /old/. A line never leaves the list.',
        fix: 'Put it back. If the page is gone, say so in content/redirects.json with a redirect, or with { "from": "/old/", "gone": true }.',
      },
    ]);
    // Deleting the whole file loses every line.
    expect(keepList(folder(), result(['/']), main).problems.map(({ level }) => level)).toEqual(['error', 'warn']);
  });
});

describe('the levels', () => {
  test('the two lists are content, so moving a page needs no click', () => {
    expect(levelOf('content/redirects.json')).toBe(1);
    expect(levelOf('content/addresses.txt')).toBe(1);
  });

  test('only under the exact names', () => {
    expect(levelOf('Content/redirects.json')).toBeGreaterThan(1);
    expect(levelOf('content/blog/redirects.json')).toBeGreaterThan(1);
    expect(levelOf('content/addresses.txt.js')).toBeGreaterThan(1);
    expect(levelOf('public/_redirects')).toBe(3);
  });
});

describe('carapace check, on a real build', () => {
  const bin = path.join(import.meta.dirname, '../bin/carapace.js');
  const copies = path.join(import.meta.dirname, 'fixtures-tmp-addresses');
  rmSync(copies, { recursive: true, force: true });
  mkdirSync(copies, { recursive: true });
  afterAll(() => rmSync(copies, { recursive: true, force: true }));

  /** A copy of the basic site, inside this repository so it finds its packages. */
  function copy(): string {
    const root = realpathSync(mkdtempSync(path.join(copies, 'site-')));
    cpSync(path.join(import.meta.dirname, 'fixtures/basic'), root, { recursive: true, filter: (from) => !/node_modules|dist$/.test(from) });
    return root;
  }
  const { CARAPACE_NO_ADDRESS_LIST: _off, ...env } = process.env;
  const check = (root: string, ...more: string[]): Promise<{ code: number; out: string }> =>
    promisify(execFile)(process.execPath, [bin, 'check', '--root', root, ...more], { env }).then(
      ({ stdout, stderr }) => ({ code: 0, out: stdout + stderr }),
      (error: { code: number; stdout: string; stderr: string }) => ({ code: error.code, out: error.stdout + error.stderr }),
    );

  test('a page that moves fails until its old address has a redirect, and then the build writes the rule', async () => {
    const root = copy();
    const first = await check(root);
    expect(first.out).toContain("Started content/addresses.txt with the site's 4 addresses.");
    expect(first.code).toBe(0);
    expect(readAddresses(root)).toEqual(['/', '/about/', '/guides/', '/guides/brakes/']);

    renameSync(path.join(root, 'content/guides/brakes.mdoc'), path.join(root, 'content/guides/brake-pads.mdoc'));
    const moved = await check(root);
    expect(moved.code).toBe(1);
    expect(moved.out).toContain('content/addresses.txt:6  error  The site had a page at /guides/brakes/, and this build has none.');
    expect(moved.out).toContain('put { "from": "/guides/brakes/", "to": "/guides/brake-pads/" } in content/redirects.json');
    // Nothing was added while the check failed.
    expect(readAddresses(root)).not.toContain('/guides/brake-pads/');

    writeFileSync(path.join(root, redirectsFile), '[{ "from": "/guides/brakes/", "to": "/guides/brake-pads/" }]\n');
    const fixed = await check(root);
    expect(fixed.out).toContain('Added one address to content/addresses.txt: /guides/brake-pads/. Commit it with the change.');
    expect(fixed.code).toBe(0);
    expect(readAddresses(root)).toEqual(['/', '/about/', '/guides/', '/guides/brake-pads/', '/guides/brakes/']);

    // As CI runs it: main is the site before the change, and nothing is written.
    const main = copy();
    writeFileSync(path.join(main, addressesFile), '/\n/about/\n/guides/\n/guides/brakes/\n');
    const before = readFileSync(path.join(root, addressesFile), 'utf8');
    expect((await check(root, '--main', main)).code).toBe(0);
    writeFileSync(path.join(root, addressesFile), '/\n/about/\n/guides/\n/guides/brakes/\n');
    const behind = await check(root, '--main', main);
    expect(behind.code).toBe(1);
    expect(behind.out).toContain("content/addresses.txt doesn't have an address this change adds: /guides/brake-pads/.");
    expect(readFileSync(path.join(root, addressesFile), 'utf8')).not.toBe(before);
    expect(readAddresses(root)).toEqual(['/', '/about/', '/guides/', '/guides/brakes/']);
  }, 120_000);

  test('against main, the statement says where to look and the agent gets the long form', async () => {
    // Step L5, point 11. Main is the site before the change. The change gives one page a new title and takes one page away.
    const [main, root] = [copy(), copy()];
    for (const each of [main, root]) writeFileSync(path.join(each, addressesFile), '/\n/about/\n/guides/\n/guides/brakes/\n');
    const about = path.join(root, 'content/about.mdoc');
    writeFileSync(about, readFileSync(about, 'utf8').replace('title: About', 'title: About the workshop'));
    const changed = path.join(root, '..', `${path.basename(root)}-changed.txt`);
    const written = path.join(root, '..', `${path.basename(root)}-statement.md`);
    writeFileSync(changed, 'content/about.mdoc\n');
    const ran = await check(root, '--main', main, '--changed', changed, '--statement', written);
    expect(ran.code, ran.out).toBe(0);
    const said = readFileSync(written, 'utf8');
    expect(said).toContain('### Where to look\n\n- **This can cost the site its place in search results, so it needs the owner’s OK:** the title of a live page changed. Each is named below.\n- **This changes 1 page.** Look at: `/about/`.\n- **The title changed on 1 live page:** `/about/`. It is what a search result shows.\n');
    expect(said.indexOf('### Where to look')).toBeLessThan(said.indexOf('### What the checks found'));
    // Step L5, point 7: what was looked for and what was found comes first, a sentence for each row.
    expect(said).toContain(
      [
        '### What was looked for, and what was found',
        '',
        '- **Secrets:** No key in a known format and no secret file, in the site’s files or the built pages.',
        '- **Outside sites:** No stylesheet loads from another site, and no redirect leaves this one. The settings list no new one.',
        '- **Packages:** The change installs nothing new.',
        '- **Code that runs in the build:** The change has none.',
        '- **Out of place:** No link file, program, archive or hidden character, and no page asks for a password or a card number.',
        '- **Harm you wouldn’t notice:** Nothing hides the site from search, and no picture in `public/` is too heavy or says where it was taken. No page is gone.',
        '',
        '### What this change touches',
      ].join('\n'),
    );

    // The same two sites, as data.
    const data = JSON.parse((await check(root, '--main', main, '--json')).out) as { compared?: { changed: { address: string }[]; titles: { address: string; after: string }[] } };
    expect(data.compared?.changed.map(({ address }) => address)).toEqual(['/about/']);
    expect(data.compared?.titles[0]?.after).toContain('About the workshop');

    // A change that changes nothing a visitor gets has no such section.
    writeFileSync(about, readFileSync(about, 'utf8').replace('title: About the workshop', 'title: About'));
    await check(root, '--main', main, '--changed', changed, '--statement', written);
    expect(readFileSync(written, 'utf8')).not.toContain('Where to look');

    // By hand, a branch git doesn't have is said in one line, and the check still passes.
    const none = await check(root, '--against', 'no-such-branch-here');
    expect(none.out).toContain("git has no branch named 'no-such-branch-here' to compare with, so the built pages weren’t compared.");
    expect(none.code).toBe(0);
  }, 180_000);
});
