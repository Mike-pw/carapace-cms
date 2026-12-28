import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { navLinks, siteDetails } from '../src/site.js';

const family = { label: 'Family', href: '/sessions/family/' };
const couples = { label: 'Couples', href: '/sessions/couples/' };

describe('a menu item with links under it, in content/site.json', () => {
  test('holds a list, with an address of its own or none', () => {
    const nav = [{ label: 'Home', href: '/' }, { label: 'Sessions', children: [family, couples] }, { label: 'Prices', href: '/prices/', children: [family] }];
    expect(siteDetails({ nav }).nav).toEqual(nav);
    // Anything else on a link under an item is left out, as it is on an item.
    expect(siteDetails({ nav: [{ label: 'Sessions', children: [{ ...family, extra: 1 }] }] }).nav).toEqual([{ label: 'Sessions', children: [family] }]);
  });

  test('gives its links in reading order, the item’s own first', () => {
    expect(navLinks([{ label: 'Home', href: '/' }, { label: 'Sessions', children: [family, couples] }, { label: 'Prices', href: '/prices/', children: [family] }])).toEqual([
      { label: 'Home', href: '/' },
      family,
      couples,
      { label: 'Prices', href: '/prices/' },
      family,
    ]);
  });

  test.each([
    [
      [{ label: 'Sessions', children: [{ label: 'Family', href: '/family/', children: [couples] }] }],
      'link 1 under item 1 of "nav" has "children" of its own. The menu goes one level deep. Move those links up beside it, or give them an item of their own.',
    ],
    [
      [{ label: 'Home', href: '/' }, { label: 'Sessions', children: [family, { label: 'Couples' }] }],
      'link 2 under item 2 of "nav" needs a "label" and an "href", such as { "label": "Family", "href": "/sessions/family/" }.',
    ],
    [[{ label: 'Sessions', children: [] }], '"children" of item 1 of "nav" must be a list with at least one link'],
    [[{ label: 'Sessions', children: family }], '"children" of item 1 of "nav" must be a list with at least one link'],
    [[{ children: [family] }], 'item 1 of "nav" needs a "label", such as { "label": "Sessions", "children": [{ "label": "Family", "href": "/sessions/family/" }] }.'],
    [[{ label: 'Sessions', href: '', children: [family] }], '"href" of item 1 of "nav" must be an address, such as "/sessions/". Leave it out if the item only opens its list.'],
    // An item with no list still needs its address.
    [[{ label: 'Sessions' }], 'item 1 of "nav" needs a "label" and an "href"'],
  ])('a list that is wrong is an error that says how to put it right: %j', (nav, message) => {
    expect(() => siteDetails({ nav })).toThrow(`content/site.json: ${message}`);
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));

describe('a menu with a list under an item, in a built site', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-menu/site');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    const site = JSON.parse(readFileSync(path.join(root, 'content/site.json'), 'utf8')) as Record<string, unknown>;
    // Three items, so the count alone wouldn't fold the menu: the list under an item does.
    const nav = [
      { label: 'Home', href: '/' },
      { label: 'Repairs', href: '/repairs/', children: [{ label: 'Prices', href: '/prices/' }] },
      { label: 'More', children: [{ label: 'About', href: '/about/' }, { label: 'Contact', href: '/contact/' }, { label: 'Our prices', href: '/prices/' }] },
    ];
    writeFileSync(path.join(root, 'content/site.json'), JSON.stringify({ ...site, nav }, null, 2));
    await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
  }, 240_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('on a wide screen an item is a details that opens its list, and one shared name lets one be open at a time', () => {
    const html = built('about/index.html');
    const row = html.slice(html.indexOf('<nav class="site-nav'), html.indexOf('</nav>'));
    expect(row).toContain('<nav class="site-nav site-nav-folds" aria-label="Main">');
    // An item with an address of its own leads its list with it.
    expect(row).toContain(
      '<li><details name="site-nav"><summary>Repairs</summary><ul><li><a href="/repairs/">Repairs</a></li><li><a href="/prices/">Prices</a></li></ul></details></li>',
    );
    // The item that holds the page being shown is marked, and so is the link.
    expect(row).toContain(
      '<li><details name="site-nav" class="site-nav-current"><summary>More</summary><ul><li><a href="/about/" aria-current="page">About</a></li><li><a href="/contact/">Contact</a></li><li><a href="/prices/">Our prices</a></li></ul></details></li>',
    );
    expect(row.match(/<details name="site-nav"/g)).toHaveLength(2);
  });

  test('behind the phone’s button every link is shown under its item, with no second fold', () => {
    const html = built('about/index.html');
    const menu = html.slice(html.indexOf('<details class="site-menu">'), html.indexOf('<a class="button button-small header-action"'));
    expect(menu).toContain('<li><a href="/repairs/">Repairs</a><ul class="site-menu-under"><li><a href="/prices/">Prices</a></li></ul></li>');
    // An item with no address is its name, and not a link that leads nowhere.
    expect(menu).toContain('<li><span class="site-menu-name">More</span><ul class="site-menu-under"><li><a href="/about/" aria-current="page">About</a></li>');
    expect(menu.match(/<details/g)).toHaveLength(1);
  });

  test('the footer lists each address once', () => {
    const html = built('about/index.html');
    const footer = html.slice(html.indexOf('<nav aria-label="Footer">'));
    expect(footer.slice(0, footer.indexOf('</nav>'))).toBe(
      '<nav aria-label="Footer"><ul class="footer-links"><li><a href="/">Home</a></li><li><a href="/repairs/">Repairs</a></li><li><a href="/prices/">Prices</a></li><li><a href="/about/">About</a></li><li><a href="/contact/">Contact</a></li></ul>',
    );
  });

  test('none of it needs a script', () => {
    expect(built('about/index.html')).not.toMatch(/<script(?! type="application\/ld\+json")/);
  });
});
