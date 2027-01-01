import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { addressOf, compareBuilt, comparisonLines, comparisonReport, evenOut, isStarter, keptOut, kindsIn, rulesOf, same, searchLosses } from '../src/compare.js';

/** Two built sites, compared (step L5, point 11): which pages a change makes come out differently, and why. */

const built = (files: Record<string, string>): string => {
  const out = mkdtempSync(path.join(tmpdir(), 'carapace-compare-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    writeFileSync(path.join(out, file), text);
  }
  return out;
};
const page = (title: string, body: string, head = ''): string =>
  `<!DOCTYPE html><html><head><title>${title}</title><meta name="description" content="About ${title}.">${head}<link rel="stylesheet" href="/_astro/Page.AbCd1234.css"></head><body>${body}</body></html>`;
const css = '.card{padding:1rem}.hero h1{font-size:3rem}a{color:var(--accent)}:root{--accent:#f60;--gap:1rem}@media (min-width:40rem){.card{padding:2rem}}';
const main = {
  'index.html': page('Home', '<section class="hero"><h1>Hello</h1></section><div class="card"><p>One</p></div>'),
  'about/index.html': page('About', '<div class="card"><p>Us</p></div>'),
  'contact/index.html': page('Contact', '<form class="form"><input name="email"></form>'),
  'old/index.html': page('Old', '<p>Old</p>'),
  '_astro/Page.AbCd1234.css': css,
  'sitemap.xml': '<urlset><url><loc>https://shop.example/</loc></url><url><loc>https://shop.example/about/</loc></url><url><loc>https://shop.example/old/</loc></url></urlset>',
  '_redirects': '# a note\n/was /about/ 301\n/was/ /about/ 301\n',
};

describe('what every build changes is evened out', () => {
  test('the hash in a built file’s name and the hashes in the policy', () => {
    expect(evenOut('<link href="/_astro/Page.AbCd1234.css"><img src="/_astro/hill.Zz99_x-1_Q2w3.webp" srcset="/_astro/hill.Zz99_x-1_ab.avif 80w"><a href="/about/team.html">')).toBe(
      '<link href="/_astro/Page.css"><img src="/_astro/hill.webp" srcset="/_astro/hill.avif 80w"><a href="/about/team.html">',
    );
    expect(evenOut(`script-src 'self' 'sha256-P58KWaIsX01q9h4wK/ovTBau+Q=' 'sha256-AAAA'`)).toBe(`script-src 'self' 'sha256' 'sha256'`);
  });

  test('a site built again with new hashes reads as the same', () => {
    const again = Object.fromEntries(Object.entries(main).map(([file, text]) => [file.replace('AbCd1234', 'Zz998877'), text.replace('AbCd1234', 'Zz998877')]));
    const found = compareBuilt(built(main), built(again));
    expect(same(found)).toBe(true);
    expect(comparisonLines(found)).toEqual([]);
    expect(comparisonReport(found)).toEqual(['The built site is the same as the main branch’s. No page came out differently.']);
  });
});

describe('a stylesheet as its rules', () => {
  test('each selector with the at-rules it sits in, nested rules too', () => {
    // A layer is not part of a rule's name: the same rules in a layer and out of one read the same.
    expect([...rulesOf('@layer carapace{.a{color:red}@media (min-width:40rem){.a{color:blue}}}')]).toEqual([...rulesOf('.a{color:red}@media (min-width:40rem){.a{color:blue}}')]);
    const rules = rulesOf('/* note */ .a{color:red} @media (min-width:40rem){.a{color:blue}.b{margin:0}} .c{color:red;.d{color:blue}} @font-face{font-family:X}');
    expect(Object.fromEntries(rules)).toEqual({
      '.a': 'color:red;',
      '@media (min-width:40rem) .a': 'color:blue;',
      '@media (min-width:40rem) .b': 'margin:0;',
      '.c': 'color:red;;',
      '.c .d': 'color:blue;',
      '@font-face': 'font-family:X;',
    });
  });
});

describe('pages', () => {
  test('an address is the folder, and a page that is a file of its own keeps its name', () => {
    expect(['index.html', 'about/index.html', '404.html'].map(addressOf)).toEqual(['/', '/about/', '/404.html']);
  });

  test('a changed block is named by its pages, most changed first, with the class that differs', () => {
    const change = { ...main, 'index.html': main['index.html'].replace('<p>One</p>', '<p>One</p><p>Two</p><p>Three</p>').replace('class="card"', 'class="card card-accent"'), 'about/index.html': main['about/index.html'].replace('Us', 'We') };
    const found = compareBuilt(built(main), built(change));
    expect(found.changed.map(({ address, pieces }) => `${address} ${pieces}`)).toEqual(['/ 8', '/about/ 2']);
    expect(found.changed[0]?.classes).toEqual(['card', 'card-accent']);
    expect(comparisonLines(found)).toEqual(['- **This changes 2 pages.** Look at: `/`, `/about/`.']);
    expect(comparisonLines(found, (address) => `https://preview.example${address}`)[0]).toContain('[/about/](https://preview.example/about/)');
  });

  test('a changed style rule is traced to the pages that have its class, and their words are the same', () => {
    const change = { ...main, '_astro/Page.AbCd1234.css': css.replace('.card{padding:1rem}', '.card{padding:3rem}') };
    const found = compareBuilt(built(main), built(change));
    expect(found.rules).toEqual([{ selector: '.card', pages: 2, every: false }]);
    expect(found.changed.map(({ address, pieces, rules }) => `${address} ${pieces} ${rules.join()}`)).toEqual(['/ 0 .card', '/about/ 0 .card']);
    expect(comparisonLines(found)[1]).toBe('- Their words are the same. A style rule changed, `.card`.');
  });

  test('a changed value of the theme is traced to the rules that use it, and one with no class can reach every page', () => {
    const change = { ...main, '_astro/Page.AbCd1234.css': css.replace('--accent:#f60', '--accent:#06f') };
    const found = compareBuilt(built(main), built(change));
    expect(found.tokens).toEqual(['--accent']);
    expect(found.rules).toEqual([{ selector: 'a', pages: 4, every: true }]);
    expect(found.changed).toHaveLength(4);
    expect(comparisonReport(found).join('\n')).toContain('Style rules with no class, which can reach any page: a.');
    expect(comparisonLines(found)[1]).toBe('- Their words are the same. A value of the theme changed, `--accent`, and 1 style rule uses it.');
  });

  test('when nearly every page changed it says so and names three, never a list of them all', () => {
    const more = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((name) => [`${name}/index.html`, page(name, '<p>Words</p>')]));
    const before = { ...main, ...more };
    const after = Object.fromEntries(Object.entries(before).map(([file, text]) => [file, text.replace('<body>', '<body><header class="site-header">New</header>')]));
    const lines = comparisonLines(compareBuilt(built(before), built(after)));
    expect(lines[0]).toMatch(/^- \*\*This changes every page, or nearly\.\*\* Look at these first: `\/`, `[^`]+`, `[^`]+`\.$/);
    expect(lines[0]).toContain('`/contact/`');
    expect(lines[1]).toBe('- On most of them it is the part with the class `site-header`.');
  });
});

describe('what search engines and visitors find differently', () => {
  test('more than 10 pages gone in one change is said first, with the number', () => {
    const many = Object.fromEntries(Array.from({ length: 11 }, (_, n) => [`p${n}/index.html`, page(`P${n}`, '<p>Words</p>')]));
    const found = compareBuilt(built({ ...main, ...many }), built(main));
    expect(comparisonLines(found)[0]).toBe('- **This takes 11 pages off the site.** If that isn’t meant, don’t approve it.');
    expect(comparisonReport(found).join('\n')).toContain('This takes 11 pages off the site.\n  fix: If the person didn’t ask for that, put the pages back.');
    const ten = Object.fromEntries(Object.entries(many).slice(0, 10));
    expect(comparisonLines(compareBuilt(built({ ...main, ...ten }), built(main))).join('\n')).not.toContain('off the site');
  });

  test('a page gone with and without a redirect, a new page, noindex, a title, the sitemap and a redirect', () => {
    const change: Record<string, string> = {
      ...main,
      'about/index.html': page('About us', '<div class="card"><p>Us</p></div>', '<meta name="robots" content="noindex, follow">'),
      'new/index.html': page('New', '<p>New</p>'),
      'sitemap.xml': '<urlset><url><loc>https://shop.example/</loc></url><url><loc>https://shop.example/new/</loc></url></urlset>',
      '_redirects': `${main._redirects}/gone /new/ 301\n/gone/ /new/ 301\n/contact /new/ 301\n/contact/ /new/ 301\n`,
    };
    delete change['old/index.html'];
    delete change['contact/index.html'];
    const found = compareBuilt(built(main), built(change));
    expect(found.added).toEqual(['/new/']);
    expect(found.gone).toEqual([{ address: '/contact/', redirect: '/new/' }, { address: '/old/' }]);
    expect(found.noindex).toEqual({ hidden: ['/about/'], shown: [] });
    expect(found.titles).toEqual([{ address: '/about/', before: 'About', after: 'About us' }]);
    expect(found.descriptions).toEqual(['/about/']);
    expect(found.sitemap).toEqual({ added: ['/new/'], dropped: ['/about/', '/old/'] });
    expect(found.redirects).toEqual(['/gone → /new/', '/contact → /new/']);
    const lines = comparisonLines(found);
    expect(lines).toEqual([
      '- **This can cost the site its place in search results, so it needs the owner’s OK:** a page that search engines list is now hidden from them, an address is gone with no redirect and the title of a live page changed. Each is named below.',
      '- **This changes 1 page.** Look at: `/about/`.',
      '- 1 new page: `/new/`.',
      '- **1 address is gone with no redirect:** `/old/`. A link to it from another site now finds nothing.',
      '- 1 address moved, and a redirect sends each on.',
      '- **Now hidden from search engines:** `/about/`.',
      '- **The title changed on 1 live page:** `/about/`. It is what a search result shows.',
      '- The description under a search result changed on 1 page.',
      '- **Left the sitemap:** `/about/`.',
      '- 2 redirects added.',
    ]);
    expect(lines.length).toBeLessThanOrEqual(10);
    const report = comparisonReport(found).join('\n');
    for (const said of ['/old/ is gone, and nothing sends its visitors on.', 'fix: Add a redirect in content/redirects.json', "/about/ has a new title: 'About us'. Before: 'About'.", '/about/ is now hidden from search engines (noindex).']) expect(report).toContain(said);
    expect(`${lines.join('\n')}${report}`).not.toMatch(/\bsafe\b/i);
  });
});

describe('robots.txt, before and after', () => {
  test('which addresses every crawler is told to stay out of', () => {
    const out = keptOut('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/ # a note\nDisallow: /*.pdf$\nAllow: /private/open/\nDisallow:\n');
    expect(['/', '/private/', '/private/notes/', '/private/open/', '/files/a.pdf', '/files/a.pdf.html'].map(out)).toEqual([false, true, true, false, true, false]);
    expect(keptOut('User-agent: Googlebot\nUser-agent: *\nDisallow: /\n')('/about/')).toBe(true);
    expect(keptOut('User-agent: GPTBot\nDisallow: /\n')('/about/')).toBe(false);
    expect(keptOut('')('/')).toBe(false);
  });

  test('a change that shuts the whole site is said in both reports', () => {
    const open = { ...main, 'robots.txt': 'User-agent: *\nAllow: /\n' };
    const found = compareBuilt(built(open), built({ ...main, 'robots.txt': 'User-agent: *\nDisallow: /\n' }));
    expect(found.robots.blocked).toEqual(['/', '/about/', '/contact/', '/old/']);
    expect(same(found)).toBe(false);
    expect(comparisonLines(found).join('\n')).toContain('`robots.txt` now tells every search engine to stay out of the whole site.');
    expect(comparisonReport(found).join('\n')).toContain('robots.txt now tells every search engine to stay out of the whole site.');
  });

  test('a change that shuts some pages names them, and one that opens them says so', () => {
    const shut = { ...main, 'robots.txt': 'User-agent: *\nDisallow: /old/\n' };
    const found = compareBuilt(built(main), built(shut));
    expect(found.robots).toEqual({ blocked: ['/old/'], opened: [] });
    expect(comparisonLines(found).join('\n')).toContain('stay out of 1 page:** `/old/`');
    expect(comparisonReport(found).join('\n')).toContain('robots.txt now tells search engines to stay out of 1 page: /old/.');
    const back = compareBuilt(built(shut), built(main));
    expect(back.robots).toEqual({ blocked: [], opened: ['/old/'] });
    expect(comparisonLines(back).join('\n')).toContain('no longer keeps search engines out of 1 page');
  });

  test('the same robots.txt on both sides says nothing', () => {
    const shut = { ...main, 'robots.txt': 'User-agent: *\nDisallow: /old/\n' };
    expect(same(compareBuilt(built(shut), built(shut)))).toBe(true);
  });
});

describe('what else search engines and AI tools read', () => {
  const ld = (json: string): string => `<script type="application/ld+json">${json}</script>`;
  const full = {
    ...main,
    'index.html': page('Home', '<p>Hello</p>', `<link rel="canonical" href="https://shop.example/">${ld('{"@context":"https://schema.org","@graph":[{"@type":"WebSite"},{"@type":["WebPage","FAQPage"],"mainEntity":[{"@type":"Question"}]}]}')}`),
    'index.md': '# Home',
    'about/index.md': '# About',
    'llms.txt': '# Shop',
    'llms-full.txt': '# Shop',
    'robots.txt': 'User-agent: *\nAllow: /\n',
  };

  test('every kind a page’s structured data names', () => {
    expect(kindsIn(full['index.html'])).toEqual(['FAQPage', 'Question', 'WebPage', 'WebSite']);
    expect(kindsIn(`<head>${ld('{not json')}</head>`)).toEqual([]);
  });

  test('a lost kind, a changed canonical, a lost copy and a lost file are each said', () => {
    const { 'llms.txt': _llms, 'about/index.md': _copy, ...rest } = full;
    const change = { ...rest, 'index.html': page('Home', '<p>Hello</p>', `<link rel="canonical" href="https://shop.example/home/">${ld('{"@type":"WebSite"}')}`) };
    const found = compareBuilt(built(full), built(change));
    expect(found.data).toEqual([{ address: '/', lost: ['FAQPage', 'Question', 'WebPage'], gained: [] }]);
    expect(found.canonical).toEqual(['/']);
    expect(found.copies).toEqual(['/about/']);
    expect(found.lost).toEqual(['llms.txt']);
    const { 'sitemap.xml': _map, ...bare } = full;
    expect(compareBuilt(built(full), built(bare)).lost).toEqual(['sitemap.xml']);
    expect(compareBuilt(built(full), built({ ...bare, 'sitemap-0.xml': full['sitemap.xml'] })).lost).toEqual([]);
    const short = comparisonLines(found).join('\n');
    expect(short).toContain('**`llms.txt` is gone.**');
    expect(short).toContain('**Structured data is gone from 1 page:** `/` (FAQPage, Question, WebPage)');
    expect(short).toContain('The canonical address changed on 1 page.');
    expect(short).toContain('1 page lost its Markdown copy, which AI tools read: `/about/`.');
    const long = comparisonReport(found).join('\n');
    expect(long).toContain('/ no longer has structured data for: FAQPage, Question, WebPage.');
    expect(long).toContain('llms.txt is gone from the built site.');
    expect(long).toContain('No Markdown copy any more for: /about/.');
  });

  test('what a change adds is a plain line, and a page newly hidden is not said to have lost its copy', () => {
    const found = compareBuilt(built(main), built(full));
    expect(found.data).toEqual([{ address: '/', lost: [], gained: ['FAQPage', 'Question', 'WebPage', 'WebSite'] }]);
    expect(found.lost).toEqual([]);
    expect(comparisonLines(found).join('\n')).toContain('- Structured data added on 1 page.');
    const { 'about/index.md': _copy, ...rest } = full;
    const hid = compareBuilt(built(full), built({ ...rest, 'about/index.html': page('About', '<div class="card"><p>Us</p></div>', '<meta name="robots" content="noindex">') }));
    expect(hid.copies).toEqual([]);
    expect(hid.noindex.hidden).toEqual(['/about/']);
  });
});

describe('what an agent changes without being asked', () => {
  const words = (n: number): string => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
  const was = {
    ...main,
    'index.html': page('Home', `<p>${words(200)}</p><a href="tel:+15550100">Call</a> <a href="mailto:hello@shop.example?subject=Hi">Write</a> <a href="https://www.friend.example/a">Friend</a>`, '<meta property="og:image" content="https://shop.example/_share/index.png">'),
    'contact/index.html': page('Contact', '<form class="form" action="https://forms.example/send"><input name="email"></form>'),
    'about/index.html': page('About', '<form action="/thanks/"><input name="email"></form>'),
  };
  const now = {
    ...main,
    'index.html': page('Home', `<p>${words(120)}</p><script>${words(300)}</script><a href="tel:+15550199">Call</a> <a href="mailto:hello@shop.example">Write</a> <a href="https://friend.example/b">Friend</a> <a href="https://shop.example/about/">Us</a> <a href="https://casino.example/">Win</a>`),
    'contact/index.html': page('Contact', '<form class="form" action="https://elsewhere.example/send"><input name="email"></form>'),
    'about/index.html': page('About', '<p>Us</p>'),
  };

  test('fewer words, a form, a contact, a new site and a share picture', () => {
    const found = compareBuilt(built(was), built(now));
    expect(found.thinner).toEqual([{ address: '/', before: 203, after: 125 }]);
    expect(found.forms).toEqual([
      { address: '/about/', what: 'gone' },
      { address: '/contact/', what: 'sends' },
    ]);
    expect(found.contacts).toEqual({ gone: ['tel:+15550100'], added: ['tel:+15550199'] });
    expect(found.outside).toEqual(['casino.example']);
    expect(found.share).toEqual(['/']);
    const short = comparisonLines(found).join('\n');
    expect(short).toContain('**1 page holds far fewer words:** `/` (203 to 125).');
    expect(short).toContain('**A form is gone from** `/about/`.');
    expect(short).toContain('another address:** `/contact/`.');
    expect(short).toContain('(1 new, 1 gone)');
    expect(short).not.toContain('15550199');
    expect(short).toContain('1 site this site didn’t link to before: `casino.example`.');
    const long = comparisonReport(found).join('\n');
    expect(long).toContain('/ holds 125 words where the main branch holds 200.'.replace('200', '203'));
    expect(long).toContain('New in a phone or email link: tel:+15550199.');
    expect(long).toContain('Links to sites this site didn’t link to before: casino.example.');
  });

  test('a small edit says none of it', () => {
    const found = compareBuilt(built(was), built({ ...was, 'index.html': was['index.html'].replace('word0 word1 word2', 'three new words here') }));
    expect([found.thinner, found.forms, found.outside, found.share, found.contacts.added, found.contacts.gone]).toEqual([[], [], [], [], [], []]);
  });
});

describe('what no check can know is true', () => {
  test('new figures and new quotes are put in front of the owner, and a year, a phone number and an old figure are not', () => {
    const was = { ...main, 'index.html': page('Home', '<p>Since 1998. Call 555 0100. Plans from $19 a month.</p>') };
    const now = {
      ...main,
      'index.html': page('Home', '<p>Since 1998. Call 555 0199. Plans from $19 a month, or $1,200 a year. Trusted by 10,000 happy customers, 98% of whom stay. 500+ gardens in 2026.</p><blockquote><p>The best gardeners we have ever hired.</p></blockquote>'),
    };
    const found = compareBuilt(built(was), built(now));
    expect(found.claims).toEqual({ figures: ['$1,200', '10,000', '500+', '98%'], quotes: ['The best gardeners we have ever hired.'], sums: [] });
    expect(same(found)).toBe(false);
    const short = comparisonLines(found).join('\n');
    expect(short).toContain('**New figures. Check each is true:** `$1,200`, `10,000`, `500+`, `98%`.');
    expect(short).toContain('**New quotes. Check each is real:** “The best gardeners we have ever hired.”.');
    expect(comparisonReport(found).join('\n')).toContain('New figures on the site: $1,200, 10,000, 500+, 98%.');
    expect(compareBuilt(built(now), built(now)).claims).toEqual({ figures: [], quotes: [], sums: [] });
  });
});

describe('a price inside a formula', () => {
  const calc = (steps: string): string => `<template data-calc="gutters" data-steps="${steps}" data-order="0"></template><p>Gutters cost <output class="output" data-value="gutters" data-format="number">–</output>.</p>`;

  test('is named when its number changes, though no page shows it until a visitor types', () => {
    const found = compareBuilt(built({ ...main, 'index.html': page('Home', calc('metres 80 *')) }), built({ ...main, 'index.html': page('Home', calc('metres 95 *')) }));
    expect(found.claims).toEqual({ figures: [], quotes: [], sums: ['gutters (95)'] });
    expect(same(found)).toBe(false);
    expect(comparisonLines(found).join('\n')).toContain('- **Sums with new numbers in them. Check each number is true:** `gutters (95)`.');
    expect(comparisonReport(found).join('\n')).toContain('Sums on the site with new numbers in them: gutters (95).\n  fix: A price or a rate inside a formula must come from the person');
  });

  test('a choice’s values are numbers the sums use, so a changed one is named', () => {
    const pick = (dj: number): string => `<p class="input"><label>Extras <select data-sum="extras" disabled><option value="0" selected>None</option><option value="${dj}">A DJ</option></select></label></p>`;
    const found = compareBuilt(built({ ...main, 'index.html': page('Home', pick(75)) }), built({ ...main, 'index.html': page('Home', pick(95)) }));
    expect(found.claims.sums).toEqual(['extras (0, 95)']);
  });

  test('a new sum is named too, and one that didn’t change is not', () => {
    const fresh = compareBuilt(built(main), built({ ...main, 'index.html': page('Home', calc('metres 80 *')) }));
    expect(fresh.claims.sums).toEqual(['gutters (80)']);
    const still = compareBuilt(built({ ...main, 'index.html': page('Home', calc('metres 80 *')) }), built({ ...main, 'index.html': page('Home', `<p>More words.</p>${calc('metres 80 *')}`) }));
    expect(still.claims.sums).toEqual([]);
  });
});

describe('the site telling search engines it lives somewhere else', () => {
  const at = (origin: string): Record<string, string> => ({
    ...main,
    'index.html': page('Home', '<p>Hello</p>', `<link rel="canonical" href="${origin}/"><script type="application/ld+json">{"@type":"WebSite","url":"${origin}/"}</script>`),
    'about/index.html': page('About', '<p>Us</p>', `<link rel="canonical" href="${origin}/about/">`),
  });

  test('a changed address is said first, once, and the data block is not called the title', () => {
    const found = compareBuilt(built(at('https://shop.example')), built(at('http://localhost:4321')));
    expect(found.address).toEqual({ before: 'https://shop.example', after: 'http://localhost:4321' });
    const short = comparisonLines(found);
    expect(short[0]).toBe('- **The site’s address changed from `https://shop.example` to `http://localhost:4321`.** Every page now tells search engines it lives there. If the site hasn’t moved, don’t approve it.');
    expect(short.join('\n')).not.toContain('The canonical address changed on');
    expect(found.changed.find(({ address }) => address === '/')?.head).toEqual(['link canonical', 'structured data']);
    expect(compareBuilt(built(at('https://shop.example')), built(at('https://shop.example'))).address).toBeUndefined();
  });

  test('robots.txt that shuts crawlers out of the styles and scripts is said', () => {
    const found = compareBuilt(built(main), built({ ...main, 'robots.txt': 'User-agent: *\nDisallow: /_astro/\n' }));
    expect(found.assets).toBe(true);
    expect(found.robots.blocked).toEqual([]);
    expect(comparisonLines(found).join('\n')).toContain('**`robots.txt` now keeps search engines from the site’s styles and scripts.**');
  });
});

describe('what can cost the site its place in search results', () => {
  const hidden = { ...main, 'about/index.html': page('About', '<div class="card"><p>Us</p></div>', '<meta name="robots" content="noindex">') };

  test('a listed page that becomes hidden is a loss, named by a code that says nothing about the site', () => {
    const found = compareBuilt(built(main), built(hidden));
    expect(searchLosses(found)).toEqual(['unlisted']);
    expect(comparisonLines(found).join('\n')).toContain('- **This can cost the site its place in search results, so it needs the owner’s OK:** a page that search engines list is now hidden from them. Each is named below.');
    expect(comparisonReport(found).join('\n')).toContain('  fix: Undo any the person didn’t ask for. For the rest, name each one to the person in your hand-over and in the pull request, and say it needs the owner’s OK before the merge.');
  });

  test('an address gone with no redirect, a lost sitemap and a blocking robots.txt are losses', () => {
    const { 'old/index.html': _old, 'sitemap.xml': _map, ...rest } = main;
    const found = compareBuilt(built(main), built({ ...rest, 'robots.txt': 'User-agent: *\nDisallow: /\n' }));
    expect(searchLosses(found)).toEqual(['unlisted', 'address-gone', 'sitemap-lost']);
    expect(comparisonLines(found).join('\n')).toContain('a page that search engines list is now hidden from them, an address is gone with no redirect and the sitemap is gone.');
  });

  test('a new site’s first build loses nothing: the starter’s page is known to no search engine', () => {
    const found = { ...compareBuilt(built(main), built(hidden)), starter: true as const };
    expect(searchLosses(found)).toEqual([]);
    const short = comparisonLines(found).join('\n');
    expect(short).toContain('- **This is the site’s first build.**');
    expect(short).not.toContain('This can cost the site its place');
    expect(comparisonReport(found).join('\n')).toContain('This is the site’s first build');
    expect(comparisonReport(found).join('\n')).not.toContain('This can cost the site its place');
  });

  test('the starter is a site with "setup": true and no address, and nothing else is', () => {
    const site = (json: string): string => {
      const folder = mkdtempSync(path.join(tmpdir(), 'carapace-starter-'));
      mkdirSync(path.join(folder, 'content'));
      writeFileSync(path.join(folder, 'content', 'site.json'), json);
      return folder;
    };
    expect(isStarter(site('{ "name": "My new site", "setup": true }'))).toBe(true);
    expect(isStarter(site('{ "name": "Shop", "setup": true, "url": "https://shop.example" }'))).toBe(false);
    expect(isStarter(site('{ "name": "Shop", "setup": false }'))).toBe(false);
    expect(isStarter(site('{ "name": "Shop" }'))).toBe(false);
    expect(isStarter(site('not json'))).toBe(false);
    expect(isStarter(path.join(tmpdir(), 'carapace-no-such-folder'))).toBe(false);
  });

  test('a page that moved with a redirect, a new page and a new hidden page are not', () => {
    const { 'old/index.html': _old, ...rest } = main;
    const moved = compareBuilt(built(main), built({ ...rest, 'new/index.html': page('New', '<p>New</p>'), '_redirects': `${main._redirects}/old /new/ 301\n/old/ /new/ 301\n` }));
    expect(searchLosses(moved)).toEqual([]);
    const added = compareBuilt(built(main), built({ ...main, 'secret/index.html': page('Secret', '<p>Shh</p>', '<meta name="robots" content="noindex">') }));
    expect(searchLosses(added)).toEqual([]);
    expect(comparisonLines(added).join('\n')).not.toContain('place in search results');
    expect(searchLosses(compareBuilt(built(main), built(main)))).toEqual([]);
  });
});
