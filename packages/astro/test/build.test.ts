import { findChrome } from '../src/browser.js';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import carapace from '../src/index.js';

const fixture = (name: string): string => path.join(import.meta.dirname, 'fixtures', name);
// `astro` doesn't export its bin, so find it next to its package.json.
const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');

/** What Vitest puts in the environment. Vite reads `DEV` and the rest as its own. */
const fromVitest = new Set([
  ...['BASE_URL', 'DEV', 'MODE', 'NODE_ENV', 'PROD', 'SSR', 'TEST'],
  ...['VITEST', 'VITEST_MODE', 'VITEST_POOL_ID', 'VITEST_WORKER_ID'],
]);

/**
 * Builds a fixture the way a site does: `astro build`, in its own process,
 * without Vitest's environment. Built inside Vitest, a page came out as a dev
 * build would, with drafts and dev-only attributes in it.
 */
async function build(root: string): Promise<{ ok: boolean; output: string }> {
  // Start clean, so a page left by an earlier run can't pass the tests.
  rmSync(path.join(root, 'dist'), { recursive: true, force: true });
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !fromVitest.has(key)));
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    return { ok: true, output: stdout + stderr };
  } catch (error) {
    const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
    return { ok: false, output: stdout + stderr };
  }
}

const bin = path.join(import.meta.dirname, '../bin/carapace.js');

/**
 * Runs `carapace check` the way a person or CI does, which builds the site
 * into a temporary folder. In this file, so it never builds a fixture that
 * another test is building.
 */
async function carapaceCheck(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !fromVitest.has(key)));
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [bin, 'check', ...args], { env });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const { code = 1, stdout = '', stderr = '' } = error as { code?: number; stdout?: string; stderr?: string };
    return { code, stdout, stderr };
  }
}

const svg = 'viewBox="0 0 24 24" width="1em" height="1em"';
const stroke =
  'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"';
const email = '<label>Email <input type="email" name="email" autocomplete="email" required></label>';

describe('the basic fixture', () => {
  const root = fixture('basic');
  let html = '';
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');

  beforeAll(async () => {
    const result = await build(root);
    if (!result.ok) throw new Error(result.output);
    html = built('index.html');
  }, 60_000);

  test('has no page files: every page comes from content/', () => {
    expect(existsSync(path.join(root, 'src/pages'))).toBe(false);
  });

  test('routes follow the content folder', () => {
    expect(html).toContain('<p>One paragraph of plain Markdown.</p>');
    expect(built('about/index.html')).toContain('<h1 id="about">About</h1>');
    expect(built('guides/index.html')).toContain('<h1 id="guides">Guides</h1>');
    expect(built('guides/brakes/index.html')).toContain('<h1 id="fixing-brakes">Fixing brakes</h1>');
  });

  test('a draft is left out of the build', () => {
    expect(existsSync(path.join(root, 'dist/draft'))).toBe(false);
  });

  test('the original of a picture a page shows is not in the built site, and the copies the page uses are', () => {
    // Astro keeps the original of every picture a content file names. It still says where a photo was taken.
    const pictures = readdirSync(path.join(root, 'dist/_astro')).filter((name) => name.startsWith('workshop.'));
    expect(pictures.map((name) => name.slice(name.lastIndexOf('.'))).sort()).toEqual(['.avif', '.webp']);
    // The Markdown copy gives the address the page shows the picture at. The source's own (./workshop.png) is no address on the built site.
    expect(built('about/index.md')).toMatch(/!\[Two people repairing a bicycle\]\(\/_astro\/workshop\.[\w-]+\.webp\)/);
  });

  test('the default layout sets the title and description from metadata', () => {
    expect(built('about/index.html')).toMatch(
      /^<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>About<\/title><meta name="description" content="Who runs the workshop.">.*<\/head><body class="page-about"><a class="skip" href="#content">Skip to content<\/a><main id="content" class="wrap prose"><h1 id="about">/,
    );
  });

  test('a Markdown image next to the page is optimised, in a figure as anywhere', () => {
    expect(built('about/index.html')).toMatch(
      /<figure><p><picture><source srcset="\/_astro\/workshop\.[\w-]+\.avif 80w" type="image\/avif" sizes="[^"]+"><img src="\/_astro\/workshop\.[\w-]+\.webp" srcset="[^"]+" alt="Two people repairing a bicycle" sizes="[^"]+" loading="eager" decoding="sync" fetchpriority="high"[^>]* width="80" height="60" class="media media-image"><\/picture><\/p>\s*<figcaption>Our workshop in 2026\.<\/figcaption><\/figure>/,
    );
  });

  // One entry per block: the Markdoc is in content/index.mdoc, this is its exact HTML.
  test.each([
    [
      'section',
      '<section class="section section-accent"><h2 id="opening-hours">Opening hours</h2>' +
        '<p>We are open Monday to Friday, 9 to 5.</p></section>',
    ],
    [
      'grid and card',
      '<div class="grid grid-2">' +
        '<a class="card card-dark card-span-1" href="/guides/"><p><strong>Starter.</strong> For one site.</p></a>' +
        '<div class="card card-plain card-span-2"><p><strong>Team.</strong> For a few people.</p></div>' +
        '</div>',
    ],
    [
      'stack',
      '<div class="stack stack-row stack-gap-lg"><p><a href="/guides/">See the plans</a></p>' +
        '<p><a href="/about/">Talk to us</a></p></div>',
    ],
    ['callout', '<div class="callout callout-warning" role="note"><p>We are closed on public holidays.</p></div>'],
    ['callout, default type', '<div class="callout callout-note" role="note"><p>Ring the bell.</p></div>'],
    [
      'icon, inside a sentence',
      `<p>Delivery <svg class="icon icon-check" ${svg} role="img" aria-label="Included">` +
        `<path ${stroke} d="M20 6L9 17l-5-5"/></svg> and returns ` +
        `<svg class="icon icon-x" ${svg} aria-hidden="true"><path ${stroke} d="M18 6L6 18M6 6l12 12"/></svg>` +
        ' at a glance.</p>',
    ],
    [
      'figure and a Markdown image',
      '<figure><p><img class="media media-image" src="/workshop.svg" alt="Two people repairing a bicycle" loading="eager" decoding="async" fetchpriority="high"></p>' +
        '<figcaption>Our workshop in 2026.</figcaption></figure>',
    ],
    [
      'embed, a video',
      '<video class="media media-video" src="/tour.mp4" controls aria-label="A tour of the workshop" preload="metadata"></video>',
    ],
    ['embed, an audio clip', '<audio class="media media-audio" src="/bell.mp3" controls aria-label="The shop bell"></audio>'],
    [
      'embed, a page',
      '<iframe class="media media-embed" src="https://www.youtube-nocookie.com/embed/M7lc1UVf-VE" ' +
        'title="A tour of the workshop" loading="lazy" ' +
        'sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" ' +
        'allow="fullscreen; picture-in-picture; encrypted-media" ' +
        'referrerpolicy="strict-origin-when-cross-origin"></iframe>',
    ],
    ['details', '<details><summary>Can I change my booking?</summary><p>Yes, up to a day before.</p></details>'],
    // One of a set that starts open, with its mark at the far end.
    ['details in a group', '<details class="details-plus" name="group-faq" open><summary>What to bring</summary><p>The bike and its keys.</p></details>'],
    ['aside', '<aside><p>The shop opened in 1987 in a converted stable.</p></aside>'],
    [
      'table',
      '<table><thead><tr><th>Day</th><th>Hours</th></tr></thead>' +
        '<tbody><tr><td>Monday to Friday</td><td>9 to 5</td></tr>' +
        '<tr><td>Saturday</td><td>10 to 2</td></tr></tbody></table>',
    ],
    [
      'form, with three fields',
      '<form class="form" method="post" action="https://forms.example.com/contact">' +
        '<p>We reply within two working days.</p>' +
        '<label>Name <input type="text" name="name" autocomplete="name" required></label>' +
        email +
        '<label>Message <textarea name="message" required></textarea></label>' +
        '<button type="submit">Send message</button></form>',
    ],
    [
      'form, with one field',
      '<form class="form" method="post" action="https://forms.example.com/newsletter">' +
        `${email}<button type="submit">Send</button></form>`,
    ],
  ])('%s renders as plain HTML', (_, expected) => {
    expect(html).toContain(expected);
  });

  test('has no generated attributes, no <article>, no script and no styles', () => {
    expect(html).not.toContain('data-astro');
    expect(html).not.toContain('<article');
    expect(html).not.toContain('<style');
    expect(html).not.toContain('<script');
    expect(html).not.toContain(' style=');
  });
});

const policyOf = (page: string): string =>
  /<meta http-equiv="content-security-policy" content="([^"]*)">/.exec(page)?.[1] ?? '';
const directive = (policy: string, name: string): string | undefined =>
  policy
    .split(';')
    .map((each) => each.trim())
    .find((each) => each.startsWith(`${name} `));

describe('the Content Security Policy', () => {
  test('is on every page of the basic fixture, with frame-src only the hosts that page frames', { timeout: 60_000 }, () => {
    const root = fixture('basic');
    for (const file of ['index.html', 'about/index.html', 'guides/index.html', 'guides/brakes/index.html']) {
      const policy = policyOf(readFileSync(path.join(root, 'dist', file), 'utf8'));
      // The site's list is YouTube and Vimeo. The home page frames one video from YouTube, and the others frame nothing.
      expect(directive(policy, 'frame-src'), file).toBe(file === 'index.html' ? 'frame-src https://www.youtube-nocookie.com' : "frame-src 'none'");
      expect(directive(policy, 'object-src'), file).toBe("object-src 'none'");
      expect(directive(policy, 'base-uri'), file).toBe("base-uri 'none'");
      expect(directive(policy, 'script-src'), file).toMatch(/^script-src 'self' ('sha256-[\w+/]+=*' )*'strict-dynamic'$/);
      // No inline styles, so no style hashes.
      expect(directive(policy, 'style-src'), file).toBe("style-src 'self'");
    }
  });
});

describe('a site with its own embed list', () => {
  const root = fixture('embeds');
  let html = '';
  const attributes =
    'loading="lazy" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" ' +
    'allow="fullscreen; picture-in-picture; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"';

  beforeAll(async () => {
    const result = await build(root);
    if (!result.ok) throw new Error(result.output);
    html = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
  }, 60_000);

  test('an embed from a host on the list builds, with the fixed attributes', () => {
    expect(html).toContain(
      `<iframe class="media media-embed" src="https://player.vimeo.com/video/76979871" title="The New Vimeo Player" ${attributes}></iframe>`,
    );
    expect(html).toContain(
      '<iframe class="media media-embed" src="https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184" ' +
        `title="A walk through the settings" ${attributes}></iframe>`,
    );
  });

  test('an embedded page takes a shape, or a height of its own', () => {
    expect(html).toContain(`<iframe class="media media-embed media-embed-9x16" src="https://player.vimeo.com/video/1084537" title="An upright film" ${attributes}></iframe>`);
    expect(html).toContain(`<iframe class="media media-embed" src="https://www.loom.com/embed/e5b8c04bca094dd8a5507925ab887002" title="A page that needs room" height="700" ${attributes}></iframe>`);
  });

  test('frame-src is exactly that list, so YouTube is no longer in it', () => {
    expect(directive(policyOf(html), 'frame-src')).toBe('frame-src https://player.vimeo.com https://www.loom.com');
  });
});

describe('a layout with a script and a style of its own', () => {
  const root = fixture('own-script');
  let html = '';

  beforeAll(async () => {
    const result = await build(root);
    if (!result.ok) throw new Error(result.output);
    html = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
  }, 60_000);

  test('builds: Astro bundles the script and puts its hash in the policy', () => {
    const script = /<script type="module">(.*?)<\/script>/.exec(html)?.[1] ?? '';
    expect(script).toContain('addEventListener');
    const hash = createHash('sha256').update(script).digest('base64');
    expect(directive(policyOf(html), 'script-src')).toContain(`'sha256-${hash}'`);
  });

  test('the style is a file, not a <style> element', () => {
    expect(html).toMatch(/<link rel="stylesheet" href="\/_astro\/[\w.-]+\.css">/);
    expect(html).not.toContain('<style');
  });

  test('content/404.mdoc builds 404.html, the file a host serves for an address with no page', () => {
    expect(readFileSync(path.join(root, 'dist/404.html'), 'utf8')).toContain('<h1 id="page-not-found">Page not found</h1>');
    expect(existsSync(path.join(root, 'dist/404/index.html'))).toBe(false);
  });
});

describe('a site with nothing of its own but content', () => {
  const root = fixture('site');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');
  const addresses = ['index.html', 'repairs/index.html', 'prices/index.html', 'about/index.html', 'contact/index.html'];
  const menu =
    '<nav class="site-nav site-nav-folds" aria-label="Main"><ul><li><a href="/">Home</a></li><li><a href="/repairs/" aria-current="page">Repairs</a></li>' +
    '<li><a href="/prices/">Prices</a></li><li><a href="/about/">About</a></li><li><a href="/contact/">Contact</a></li></ul></nav>';
  const credit = '<p class="footer-small">Built with <a href="https://carapace-cms.com">Carapace</a></p>';

  beforeAll(async () => {
    const result = await build(root);
    if (!result.ok) throw new Error(result.output);
  }, 60_000);

  test('gets its headers from the build, with no file of its own', () => {
    expect(existsSync(path.join(root, 'public'))).toBe(false);
    const file = built('_headers');
    expect(file).toContain("/*\n  Strict-Transport-Security: max-age=31536000\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n");
    expect(file).toContain("  Content-Security-Policy: frame-ancestors 'none'\n");
    expect(file).toContain('/_astro/*\n  Cache-Control: public, max-age=31536000, immutable\n');
  });

  test('has no layout and no stylesheet: content/, and the config files every site has', () => {
    expect(readdirSync(path.join(root, 'src'))).toEqual(['content.config.ts']);
  });

  test('builds five pages, each with the skip link, the name, the menu and the footer', () => {
    for (const address of addresses) {
      const html = built(address);
      expect(html).toContain('<a class="skip" href="#content">Skip to content</a>');
      expect(html).toContain('<a class="brand" href="/" aria-label="Riverside Bikes, home">Riverside Bikes</a>');
      expect(html).toContain('<nav class="site-nav site-nav-folds" aria-label="Main">');
      expect(html).toContain('<main id="content" class="wrap prose">');
      expect(html).toContain('<footer class="site-footer">');
    }
  });

  test('the one action is a button at the end of the header, and it can dial', () => {
    for (const address of addresses) {
      expect(built(address)).toContain('</nav></details><a class="button button-small header-action" href="tel:+15550100">Call the workshop</a></div>');
    }
  });

  test('the footer draws the business’s details from content/site.json, with a phone link that dials and an email link that writes', () => {
    expect(built('about/index.html')).toContain(
      '<div class="footer-business"><address>4 Mill Lane<br>Riverside R1 2AB</address>' +
        '<p><a href="tel:+15550100">+1 555 0100</a><br><a href="mailto:hello@riversidebikes.example">hello@riversidebikes.example</a></p>' +
        '<ul class="footer-hours"><li>Tue to Sat, 9:00 AM to 5:00 PM</li></ul>' +
        '<ul class="footer-profiles"><li><a href="https://www.instagram.com/riversidebikes">Instagram</a></li></ul></div>',
    );
  });

  test('the menu marks the page being shown, and no other', () => {
    expect(built('repairs/index.html')).toContain(menu);
    expect(built('index.html')).toContain('<li><a href="/" aria-current="page">Home</a></li>');
    // Once in the row of links, and once in the same menu behind the phone's button.
    expect(built('index.html').match(/aria-current/g)).toHaveLength(2);
  });

  test('the title carries the site’s name, except on the home page', () => {
    expect(built('repairs/index.html')).toContain('<title>Repairs | Riverside Bikes</title>');
    expect(built('index.html')).toContain('<title>Riverside Bikes</title>');
  });

  test('the footer has the name, the line from site.json, the menu again and the link to Carapace', () => {
    expect(built('about/index.html')).toContain(
      '<footer class="site-footer"><div class="wrap footer-inner"><div><p class="footer-brand">Riverside Bikes</p>' +
        `<p class="footer-tag">Open Tuesday to Saturday, 9 to 5.</p>${credit}</div>`,
    );
    expect(built('about/index.html')).toContain('</div><nav aria-label="Footer"><ul class="footer-links"><li><a href="/">Home</a></li>');
  });

  test('the home page has cards in a grid and a callout', () => {
    const html = built('index.html');
    expect(html).toContain('<div class="grid grid-3"><a class="card card-plain card-span-1" href="/repairs/">');
    expect(html).toContain('<div class="callout callout-warning" role="note"><p>We are closed on public holidays.</p></div>');
  });

  test('every page links one stylesheet, a file, and it styles the frame and the blocks', () => {
    const sheets = new Set(addresses.map((address) => /<link rel="stylesheet" href="(\/_astro\/[\w.-]+\.css)">/.exec(built(address))?.[1]));
    expect(sheets.size).toBe(1);
    const css = built([...sheets][0] ?? '');
    for (const selector of ['.site-header', '.site-nav', '.site-footer', '.grid-3', '.card', '.callout-warning', '.stack-row', '.media', '.form', 'details', 'table']) {
      expect(css, selector).toContain(selector);
    }
    for (const address of addresses) {
      expect(built(address)).not.toContain('<style');
      expect(built(address)).not.toContain(' style=');
      expect(built(address)).not.toContain('data-astro');
    }
  });

  test('with "credit": false in site.json the same site builds without the link, and keeps the rest of the footer', { timeout: 60_000 }, async () => {
    // A copy next to the fixtures, so the fixture itself is never changed.
    const copy = path.join(import.meta.dirname, 'fixtures-tmp/site-no-credit');
    rmSync(copy, { recursive: true, force: true });
    mkdirSync(path.dirname(copy), { recursive: true });
    cpSync(root, copy, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    try {
      const file = path.join(copy, 'content/site.json');
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), credit: false }));
      const result = await build(copy);
      expect(result.ok, result.output).toBe(true);
      const html = readFileSync(path.join(copy, 'dist/index.html'), 'utf8');
      expect(html).not.toContain('carapace-cms.com');
      expect(html).not.toContain('Built with');
      expect(html).toContain('<p class="footer-tag">Open Tuesday to Saturday, 9 to 5.</p></div>');
    } finally {
      rmSync(path.dirname(copy), { recursive: true, force: true });
    }
  });
});

describe('a site with a stylesheet of its own', () => {
  const root = fixture('own-styles');

  beforeAll(async () => {
    const result = await build(root);
    if (!result.ok) throw new Error(result.output);
  }, 60_000);

  test('src/styles/custom.css is in the same file as Carapace’s styles, after them, so what it sets wins', () => {
    const html = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
    const sheets = [...html.matchAll(/<link rel="stylesheet" href="(\/_astro\/[\w.-]+\.css)">/g)].map((match) => match[1] ?? '');
    expect(sheets).toHaveLength(1);
    const css = readFileSync(path.join(root, 'dist', sheets[0] ?? ''), 'utf8');
    expect(css.indexOf('--accent:#2f5bd3')).toBeGreaterThan(-1);
    expect(css.indexOf('--accent:#b00020')).toBeGreaterThan(css.indexOf('--accent:#2f5bd3'));
  });

  test('Carapace’s styles are in a layer and the site’s are outside it, so a site’s rule wins however short it is written', () => {
    const html = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
    const sheet = /<link rel="stylesheet" href="(\/_astro\/[\w.-]+\.css)">/.exec(html)?.[1] ?? '';
    const css = readFileSync(path.join(root, 'dist', sheet), 'utf8');
    expect(css.startsWith('@layer carapace{')).toBe(true);
    // Where the layer ends: the brace that closes the one it opens with.
    let depth = 0;
    let end = -1;
    for (let at = css.indexOf('{'); at < css.length; at++) {
      if (css[at] === '{') depth++;
      else if (css[at] === '}' && --depth === 0) {
        end = at;
        break;
      }
    }
    expect(end).toBeGreaterThan(0);
    // Carapace's own colour is inside it, and the site's colour, in light and in dark, comes after it.
    expect(css.indexOf('--accent:#2f5bd3')).toBeLessThan(end);
    expect(css.indexOf('--accent:#b00020')).toBeGreaterThan(end);
    expect(css.indexOf('--accent:#ff8a9b')).toBeGreaterThan(end);
    expect(css.slice(end)).not.toContain('@layer');
  });

  test('the menu link of a section says "page" on the page it leads to and "true" on a page deeper in it', () => {
    expect(readFileSync(path.join(root, 'dist/guides/index.html'), 'utf8')).toContain(
      '<li><a href="/">Home</a></li><li><a href="/guides/" aria-current="page">Guides</a></li>',
    );
    expect(readFileSync(path.join(root, 'dist/guides/setup/index.html'), 'utf8')).toContain(
      '<li><a href="/">Home</a></li><li><a href="/guides/" aria-current="true">Guides</a></li>',
    );
  });

  test('the dark look sets the colours again and nothing else: no rule in the block but :root', () => {
    const html = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
    const sheet = /<link rel="stylesheet" href="(\/_astro\/[\w.-]+\.css)">/.exec(html)?.[1] ?? '';
    const css = readFileSync(path.join(root, 'dist', sheet), 'utf8');
    const dark = /@media \(prefers-color-scheme: ?dark\)\{(.*?\})\}/.exec(css)?.[1] ?? '';
    expect(dark).toMatch(/^:root\{(--[\w-]+:[^;{}]+;?)+\}$/);
    expect(dark).toContain('--paper:#0d1b2a');
  });

  test('a site with no file at content/site.json still builds: the basic fixture has no header', () => {
    const html = readFileSync(path.join(fixture('basic'), 'dist/index.html'), 'utf8');
    expect(html).not.toContain('<header');
    expect(html).toContain('<main id="content" class="wrap prose">');
  });
});

/** Builds a fixture that must fail, and returns what the build said. */
async function failure(name: string): Promise<string> {
  const { ok, output } = await build(fixture(name));
  expect(ok, output).toBe(false);
  return output;
}

test('a link that would run code fails the build, with its file and line', { timeout: 60_000 }, async () => {
  expect(await failure('unsafe-link')).toContain(
    'The content has problems, so nothing was built.\n\n' +
      "content/index.mdoc:8  error  Attribute 'href' must be a site path (/about/), an http(s) address, a phone number (tel:+15550100) or an email address (mailto:hello@example.com). " +
      "Got 'javascript:alert(1)' instead.",
  );
});

test('a drawing beside a page that would run code fails the build, and one with only shapes does not', { timeout: 60_000 }, async () => {
  const output = await failure('unsafe-image');
  expect(output).toContain(
    'The content has problems, so nothing was built.\n\n' +
      'content/drawing.svg:2  error  <script> A script in an image runs when the image is opened at its own address.\n' +
      '  fix: Remove it. An image holds shapes, text and colours, and nothing that runs.\n',
  );
  expect(output).toContain('content/drawing.svg:3  error  <rect width="10" height="10" fill="red" onclick="alert(1)"/> The onclick attribute runs code.');
  expect(output).toContain('content/drawing.svg:4  error  <a href="javascript:alert(1)"> The href attribute holds a javascript: address.');
  expect(output).toContain('3 errors in 1 file. 1 page checked.');
  expect(output).not.toContain('shapes.svg');
});

test('a drawing in public/ that would run code fails the build too, before anything is built', { timeout: 60_000 }, async () => {
  const output = await failure('unsafe-public-image');
  expect(output).toContain('The content has problems, so nothing was built.');
  expect(output).toContain(
    'public/images/logo.svg:1  error  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"> The onload attribute runs code.\n' +
      '  fix: Remove onload. Remove it. An image holds shapes, text and colours, and nothing that runs.\n',
  );
});

test('carapace check opens the built pages that carry a script in a browser, and says how many', { timeout: 120_000 }, async () => {
  // Step L7. Every other test runs with the browser off (test/setup.ts). In CI every system has one.
  const off = process.env.CARAPACE_NO_BROWSER;
  delete process.env.CARAPACE_NO_BROWSER;
  try {
    const ran = await carapaceCheck('--root', fixture('own-script'));
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    if (findChrome() || process.env.CI) expect(ran.stdout).toMatch(/\n\d+ pages? opened in a browser, at a phone’s width and a computer’s, in light and in dark\..* Nothing found\. Text over a picture or a gradient isn’t measured, so look at it yourself\.\n/);
    else expect(ran.stdout).toContain('No Chrome, Chromium or Edge was found on this machine.');
    expect((await carapaceCheck('--root', fixture('own-script'), '--no-browser')).stdout).not.toContain('in a browser');
  } finally {
    if (off !== undefined) process.env.CARAPACE_NO_BROWSER = off;
  }
});

test('carapace check refuses both drawings too', { timeout: 120_000 }, async () => {
  const beside = await carapaceCheck('--root', fixture('unsafe-image'));
  expect(beside.stdout).toContain('content/drawing.svg:2  error  <script> A script in an image');
  expect(beside.code).toBe(1);
  const inPublic = await carapaceCheck('--root', fixture('unsafe-public-image'));
  // It is refused on the file where it sits, before the build (step L5, a refusal since 2026-12-29).
  expect(inPublic.stdout).toContain('public/images/logo.svg:1  error  ');
  expect(inPublic.stdout).toContain('1 error in 1 file. 1 page checked.\n');
  expect(inPublic.code).toBe(1);
});

test('the build refuses what carapace check refuses, and says the same', { timeout: 60_000 }, async () => {
  // Five problems, and Markdoc's own schema would let two of them through: a second '# ' heading
  // builds, and so does a page with no description until the content collection reads it.
  const root = fixture('problems');
  const output = await failure('problems');
  expect(output).toContain(readFileSync(path.join(root, 'expected.txt'), 'utf8'));
  expect(existsSync(path.join(root, 'dist'))).toBe(false);
});

test('a page that names a form the site config does not have fails the build, with its line', { timeout: 60_000 }, async () => {
  // The content check finds it before anything renders, so it comes with every other problem.
  expect(await failure('no-endpoint')).toContain(
    'The content has problems, so nothing was built.\n\n' +
      "content/index.mdoc:8  error  The site has no form named 'contact'.\n" +
      "  fix: The site has no forms yet. To add one, the site owner sets it in carapace.settings.json: " +
      '"forms": { "contact": { "endpoint": "https://..." } }.\n',
  );
});

test('an embed file that is not next to the page fails the build, with its line', { timeout: 60_000 }, async () => {
  expect(await failure('missing-file')).toContain(
    'The content has problems, so nothing was built.\n\n' +
      "content/index.mdoc:8  error  'embed' names './nowhere.mp4', and there is no file at content/nowhere.mp4.\n" +
      '  fix: Put the file there, next to the page, or fix the name.\n',
  );
});

test('the integration refuses a form endpoint that is not a safe address', () => {
  expect(() => carapace({ forms: { contact: { endpoint: 'javascript:alert(1)' } } })).toThrow(
    "The endpoint of form 'contact' must be a site path (/about/), a relative path (./photo.jpg) or an http(s) address. Got 'javascript:alert(1)' instead.",
  );
});

test('the integration refuses an analytics token that is not Cloudflare\u2019s', () => {
  expect(() => carapace({ analytics: { cloudflare: 'UA-12345' } })).toThrow(
    "analytics.cloudflare must be the token from Cloudflare's Web Analytics snippet: 32 characters, 0 to 9 and a to f. Got 'UA-12345' instead.",
  );
  expect(carapace().settings.analytics).toEqual({});
  expect(carapace({ analytics: {} }).settings.analytics).toEqual({});
});

describe('a site that says its address in content/site.json', () => {
  const copy = path.join(import.meta.dirname, 'fixtures-tmp-found/site');
  const built = (file: string): string => readFileSync(path.join(copy, 'dist', file), 'utf8');
  let result: { ok: boolean; output: string };

  beforeAll(async () => {
    // A copy next to the fixtures, so the fixture itself is never changed.
    rmSync(path.dirname(copy), { recursive: true, force: true });
    mkdirSync(path.dirname(copy), { recursive: true });
    cpSync(fixture('site'), copy, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    const file = path.join(copy, 'content/site.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), url: 'https://shop.example', currency: 'CAD' }));
    // One page names its own share picture, a file beside it: a PNG of one pixel.
    writeFileSync(path.join(copy, 'content/share.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
    const about = path.join(copy, 'content/about.mdoc');
    writeFileSync(about, readFileSync(about, 'utf8').replace('---\n', '---\nimage: ./share.png\n'));
    // A logo where the layout guide puts one, which the share image lays over its top left.
    mkdirSync(path.join(copy, 'src/assets'), { recursive: true });
    writeFileSync(path.join(copy, 'src/assets/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 28" width="120" height="28"><rect width="120" height="28" fill="#b00020"/></svg>');
    // The prices page gains a day it changed, two questions and a plan, for the data block and the sitemap.
    const prices = path.join(copy, 'content/prices.mdoc');
    writeFileSync(
      prices,
      `${readFileSync(prices, 'utf8').replace(/^---\n/, '---\nupdated: 2026-08-01\n')}
{% details summary="Do you fix e-bikes?" %}
We do.
{% /details %}

{% details summary="Can I wait while you work?" %}
Yes, for a tune-up.
{% /details %}

{% plan
   name="Tune-up"
   price="$60"
   per="per bike"
   href="/contact/"
   action="Book a tune-up" %}
- Gears and brakes adjusted
{% /plan %}
`,
    );
    result = await build(copy);
    return () => rmSync(path.dirname(copy), { recursive: true, force: true });
  }, 60_000);

  test('builds, and says how many pages the sitemap lists', () => {
    expect(result.ok, result.output).toBe(true);
    expect(result.output).toContain('sitemap.xml lists 5 pages, and robots.txt points to it.');
  });

  test('every page names its own address as the canonical one, and for a shared link', () => {
    expect(built('index.html')).toContain('<link rel="canonical" href="https://shop.example/">');
    expect(built('repairs/index.html')).toContain('<link rel="canonical" href="https://shop.example/repairs/">');
    expect(built('repairs/index.html')).toContain('<meta property="og:url" content="https://shop.example/repairs/">');
  });

  test('a shared link gets the page’s title and description, and the site’s name', () => {
    const html = built('repairs/index.html');
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
    const description = /<meta name="description" content="([^"]*)">/.exec(html)?.[1];
    expect(html).toContain(`<meta property="og:title" content="${title.split(' | ')[0]}">`);
    expect(html).toContain(`<meta property="og:description" content="${description}">`);
    expect(html).toContain('<meta property="og:type" content="website">');
    expect(html).toContain(`<meta property="og:site_name" content="${title.split(' | ')[1]}">`);
    // The big card, because the build drew a picture for the page.
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
  });

  test('sitemap.xml holds the five pages, and robots.txt points to it', () => {
    const sitemap = built('sitemap.xml');
    for (const address of ['/', '/repairs/', '/prices/', '/about/', '/contact/']) {
      expect(sitemap).toContain(`<loc>https://shop.example${address}</loc>`);
    }
    expect(sitemap.match(/<loc>/g)).toHaveLength(5);
    expect(built('robots.txt')).toBe('User-agent: *\nAllow: /\n\nSitemap: https://shop.example/sitemap.xml\n');
  });

  test('every page says what it is in a data block: the site, the page, and the way down to it', () => {
    const block = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(built('repairs/index.html'))?.[1] ?? '';
    const graph = (JSON.parse(block) as { '@graph': Record<string, unknown>[] })['@graph'];
    expect(graph.map((item) => item['@type'])).toEqual(['WebSite', 'WebPage', 'BreadcrumbList']);
    expect(graph[0]).toMatchObject({ url: 'https://shop.example/' });
    expect(graph[1]).toMatchObject({ url: 'https://shop.example/repairs/', isPartOf: { '@id': 'https://shop.example/#website' } });
    // The home page has no way down.
    expect(built('index.html').match(/"@type":"BreadcrumbList"/g)).toBeNull();
    expect(built('index.html')).toContain('application/ld+json');
  });

  test('a page’s questions, plans and the day it changed are in its data block, and the day is in the sitemap', () => {
    const block = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(built('prices/index.html'))?.[1] ?? '';
    const graph = (JSON.parse(block) as { '@graph': Record<string, unknown>[] })['@graph'];
    expect(graph[1]).toMatchObject({
      '@type': ['WebPage', 'FAQPage'],
      dateModified: '2026-08-01',
      mainEntity: [
        { '@type': 'Question', name: 'Do you fix e-bikes?', acceptedAnswer: { '@type': 'Answer', text: 'We do.' } },
        { '@type': 'Question', name: 'Can I wait while you work?', acceptedAnswer: { '@type': 'Answer', text: 'Yes, for a tune-up.' } },
      ],
    });
    expect(graph[2]).toMatchObject({
      '@id': 'https://shop.example/#business',
      makesOffer: [
        {
          '@type': 'Offer',
          name: 'Tune-up',
          description: 'Gears and brakes adjusted',
          url: 'https://shop.example/contact/',
          priceSpecification: { '@type': 'UnitPriceSpecification', price: '60', priceCurrency: 'CAD', unitText: 'per bike' },
        },
      ],
    });
    // Every word of the data is a word a visitor can read on the page.
    const page = built('prices/index.html');
    for (const words of ['Do you fix e-bikes?', 'We do.', 'Tune-up', '$60', 'per bike', 'Gears and brakes adjusted']) expect(page.split('</head>')[1]).toContain(words);
    expect(built('sitemap.xml')).toContain('<url><loc>https://shop.example/prices/</loc><lastmod>2026-08-01</lastmod></url>');
    expect(built('sitemap.xml').match(/<lastmod>/g)).toHaveLength(1);
  });

  test('llms.txt lists the five pages by their whole addresses', () => {
    const llms = built('llms.txt');
    expect(llms.split('\n')[0]).toMatch(/^# \S/);
    expect(llms.match(/^- \[/gm)).toHaveLength(5);
    expect(llms).toContain('](https://shop.example/repairs/index.md): ');
  });

  test('every page has a Markdown copy next to it, linked from its head, and llms-full.txt holds them all', () => {
    expect(built('repairs/index.html')).toContain('<link rel="alternate" type="text/markdown" href="/repairs/index.md">');
    expect(built('index.html')).toContain('<link rel="alternate" type="text/markdown" href="/index.md">');
    expect(built('repairs/index.md')).toMatch(/^# \S/);
    expect(built('repairs/index.md')).not.toContain('{%');
    expect(built('llms-full.txt')).not.toContain('](./');
    expect(built('llms-full.txt').match(/^Source: https:\/\/shop\.example\//gm)).toHaveLength(5);
  });

  test('the site’s logo is laid over the top left of the share image', async () => {
    // sharp is Astro's, as it is for the build.
    const from = createRequire(import.meta.url).resolve('astro/package.json');
    const sharp = createRequire(from)('sharp') as (file: string) => { extract(box: object): { raw(): { toBuffer(): Promise<Buffer> } } };
    const pixel = await sharp(path.join(copy, 'dist/_share/repairs.png')).extract({ left: 100, top: 80, width: 1, height: 1 }).raw().toBuffer();
    expect([...pixel.subarray(0, 3)]).toEqual([0xb0, 0x00, 0x20]);
  });

  test('every page gets a share image the build drew, 1200 by 630, and the tags for it', () => {
    expect(result.output).toContain('Drew 4 share images.');
    const picture = readFileSync(path.join(copy, 'dist/_share/repairs.png'));
    // A PNG says its size in its first chunk: width at byte 16, height at byte 20.
    expect(picture.subarray(1, 4).toString()).toBe('PNG');
    expect([picture.readUInt32BE(16), picture.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(existsSync(path.join(copy, 'dist/_share/index.png'))).toBe(true);
    const html = built('repairs/index.html');
    expect(html).toContain('<meta property="og:image" content="https://shop.example/_share/repairs.png">');
    expect(html).toContain('<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).not.toContain('content="summary"');
  });

  test('a page that names a picture in its metadata shows that one when it is shared, and the build draws none for it', () => {
    const html = built('about/index.html');
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/shop\.example\/_astro\/share\.[^"]+\.jpg">/);
    expect(html).toContain('<meta property="og:image:alt" content="About">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html.match(/property="og:image"/g)).toHaveLength(1);
    expect(existsSync(path.join(copy, 'dist/_share/about.png'))).toBe(false);
  });

  test('the same site with no address has share tags, and no canonical link and no sitemap', () => {
    const html = readFileSync(path.join(fixture('site'), 'dist/index.html'), 'utf8');
    expect(html).toContain('<meta property="og:title"');
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain('og:url');
    expect(html).not.toContain('og:image');
    expect(html).toContain('<meta name="twitter:card" content="summary">');
    expect(existsSync(path.join(fixture('site'), 'dist/_share'))).toBe(false);
    expect(html).not.toContain('ld+json');
    expect(readFileSync(path.join(fixture('site'), 'dist/llms.txt'), 'utf8')).toContain('](/repairs/index.md): ');
    expect(existsSync(path.join(fixture('site'), 'dist/sitemap.xml'))).toBe(false);
    expect(readFileSync(path.join(fixture('site'), 'dist/robots.txt'), 'utf8')).toBe('User-agent: *\nAllow: /\n');
  });
});

describe('analytics', () => {
  const token = '0123456789abcdef0123456789abcdef';
  const copy = path.join(import.meta.dirname, 'fixtures-tmp-analytics/site');
  const pages = ['index.html', 'repairs/index.html', 'prices/index.html', 'about/index.html', 'contact/index.html'];
  const built = (file: string): string => readFileSync(path.join(copy, 'dist', file), 'utf8');
  let result: { ok: boolean; output: string };

  beforeAll(async () => {
    // A copy next to the fixtures, so the fixture itself is never changed.
    rmSync(path.dirname(copy), { recursive: true, force: true });
    mkdirSync(path.dirname(copy), { recursive: true });
    cpSync(fixture('site'), copy, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    const config = path.join(copy, 'astro.config.mjs');
    writeFileSync(config, readFileSync(config, 'utf8').replace('carapace()', `carapace({ analytics: { cloudflare: '${token}' } })`));
    result = await build(copy);
    return () => rmSync(path.dirname(copy), { recursive: true, force: true });
  }, 60_000);

  test('off unless set: the plain site has no analytics script and names no other host in a script', () => {
    for (const file of pages) {
      const html = readFileSync(path.join(fixture('site'), 'dist', file), 'utf8');
      expect(html).not.toContain('cloudflareinsights');
      expect(html).not.toContain('<script');
    }
  });

  test('set, every page holds one loader with the token, and the build still passes the allow-list', () => {
    expect(result.ok, result.output).toBe(true);
    expect(result.output).toContain('is inside the allow-list');
    for (const file of pages) {
      const html = built(file);
      const scripts = html.match(/<script[^>]*>[^]*?<\/script>/g) ?? [];
      expect(scripts).toHaveLength(1);
      expect(scripts[0]).toContain('https://static.cloudflareinsights.com/beacon.min.js');
      expect(scripts[0]).toContain(token);
      // The loader is the page's own script: no tag in the built page loads from another host.
      expect(html).not.toMatch(/<script[^>]*\ssrc=/);
    }
  });

  test('the page\u2019s policy holds the hash of the loader, so a browser runs it', () => {
    const html = built('index.html');
    const body = /<script[^>]*>([^]*?)<\/script>/.exec(html)?.[1] ?? '';
    const hash = createHash('sha256').update(body).digest('base64');
    expect(html).toContain(`'sha256-${hash}'`);
    expect(html).toContain("'strict-dynamic'");
  });
});

test('a layout that adds what the allow-list refuses fails the build, naming the page', { timeout: 60_000 }, async () => {
  const output = await failure('unsafe-layout');
  expect(output).toContain('The built pages have problems, so the build failed.');
  // The layout is on both pages, so each problem is printed once, with both.
  expect(output).toContain(
    '/  error  <button type="button" onclick="alert(1)"> The onclick attribute runs code.\n' +
      '  fix: Remove onclick. Add the behaviour in a <script> in the component, with addEventListener.\n' +
      '  also on: /about/\n',
  );
  for (const line of [
    '/  error  <style> A <style> element is in the page.',
    '/  error  <p style="color: red"> An inline style attribute.',
    '/  error  <a href="javascript:alert(1)"> The href attribute holds a javascript: address.',
    '/  error  <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt> The src attribute holds a data: address.',
    "/  error  <script> This script is not in the page's Content Security Policy, so a browser would refuse to run it.",
    '/  error  <script src="https://cdn.example.com/widget.js"> This script is not in the page\'s Content Security Policy',
    // A subdomain of a host on the list is not on the list.
    '/  error  <iframe src="https://evil.player.vimeo.com/video/1" title="A video" loading="lazy" sandbox="allow-scripts"> ' +
      'This iframe needs an https address on the embed list (www.youtube-nocookie.com and player.vimeo.com).',
  ]) {
    expect(output).toContain(line);
  }
  expect(output).toContain('8 errors in 2 built pages. 2 built pages checked.');
});

describe('carapace check builds the site, and checks the built pages too', () => {
  test('a site with nothing wrong passes both, and exits with 0', { timeout: 60_000 }, async () => {
    const root = fixture('embeds');
    const result = await carapaceCheck('--root', root);
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe('No problems in 1 page.\n\nNo problems in 1 built page.\n');
    expect(result.code).toBe(0);
  });

  test('with --axe, axe-core looks at the built pages, and what it says is in the statement and never fails the check', { timeout: 120_000 }, async () => {
    const work = mkdtempSync(path.join(tmpdir(), 'carapace-axe-'));
    const changed = path.join(work, 'changed.txt');
    const out = path.join(work, 'statement.md');
    writeFileSync(changed, 'src/layouts/Shop.astro\n');
    // This package's own install has axe-core and jsdom. A site's never does: carapace ci installs them apart.
    const result = await carapaceCheck('--root', fixture('embeds'), '--changed', changed, '--statement', out, '--axe', path.join(import.meta.dirname, '..'));
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('### Accessibility, a second opinion');
    const text = readFileSync(out, 'utf8');
    expect(text).toContain('so axe-core, a widely used accessibility checker, looked at the 1 built page. **It found nothing wrong.**');
    expect(text).toContain('Every check passed, on 1 page.');

    // No install to run from: said, and still a pass.
    const none = await carapaceCheck('--root', fixture('embeds'), '--changed', changed, '--statement', out, '--axe', work);
    expect(none.code).toBe(0);
    expect(readFileSync(out, 'utf8')).toContain('axe-core couldn’t be run on this change, so it has no second opinion. It couldn’t be installed.');

    // Without the option, nothing is said of it.
    const plain = await carapaceCheck('--root', fixture('embeds'), '--changed', changed, '--statement', out);
    expect(plain.stdout).not.toContain('second opinion');
    expect(readFileSync(out, 'utf8')).not.toContain('second opinion');
  });

  test('what only a layout adds is found, which the content alone can’t show', { timeout: 60_000 }, async () => {
    const root = fixture('unsafe-layout');
    const result = await carapaceCheck('--root', root);
    expect(result.stdout).toContain('No problems in 2 pages.\n\n');
    expect(result.stdout).toContain(
      '/  error  <button type="button" onclick="alert(1)"> The onclick attribute runs code.\n' +
        '  fix: Remove onclick. Add the behaviour in a <script> in the component, with addEventListener.\n' +
        '  also on: /about/\n',
    );
    expect(result.stdout).toContain('8 errors in 2 built pages. 2 built pages checked.\n');
    expect(result.code).toBe(1);

    // The content alone is fine, so --no-build passes. It is faster, and it proves less.
    const contentOnly = await carapaceCheck('--no-build', '--root', root);
    expect(contentOnly.stdout).toBe('No problems in 2 pages.\n');
    expect(contentOnly.code).toBe(0);
  });

  test('--json holds the problems of both', { timeout: 60_000 }, async () => {
    const result = await carapaceCheck('--json', '--root', fixture('unsafe-layout'));
    const data = JSON.parse(result.stdout);
    expect(data).toMatchObject({ pages: 2, errors: 16, warnings: 0, problems: [], built: { pages: 2, legacy: [] } });
    expect(data.built.problems).toHaveLength(16);
    expect(Object.keys(data.built.problems[0])).toEqual(['level', 'file', 'line', 'message', 'fix']);
    expect(result.code).toBe(1);
  });

  test('it builds into a temporary folder, and leaves the site’s own output alone', { timeout: 60_000 }, async () => {
    const root = fixture('embeds');
    rmSync(path.join(root, 'dist'), { recursive: true, force: true });
    expect((await carapaceCheck('--root', root)).code).toBe(0);
    expect(existsSync(path.join(root, 'dist'))).toBe(false);
  });

  test('a build that fails for another reason is said, and fails the check', { timeout: 60_000 }, async () => {
    const result = await carapaceCheck('--root', fixture('broken-build'));
    expect(result.stdout).toBe('No problems in 1 page.\n');
    expect(result.stderr).toContain("The build failed, so the built pages weren't checked.");
    expect(result.stderr).toContain('The layout is broken.');
    expect(result.code).toBe(1);
  });
});

describe('a site with pages on the legacy list', () => {
  const root = fixture('legacy');
  let output = '';
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');
  const policy = 'http-equiv="content-security-policy"';

  beforeAll(async () => {
    const result = await build(root);
    if (!result.ok) throw new Error(result.output);
    output = result.output;
  }, 60_000);

  test('builds, though two of its pages hold what the allow-list refuses', () => {
    expect(built('old/index.html')).toContain('onclick="alert(1)"');
    expect(built('old/about/index.html')).toContain('<p style="color: red">Red.</p>');
  });

  test('the listed pages have no Content Security Policy, which they would break', () => {
    expect(built('old/index.html')).not.toContain(policy);
    expect(built('old/about/index.html')).not.toContain(policy);
  });

  test('every other page keeps its policy and is checked: the page from content/, and a hand-written one', () => {
    expect(built('index.html')).toContain(policy);
    expect(built('hand/index.html')).toContain(policy);
    expect(output).toContain('The built HTML of 2 pages is inside the allow-list.');
  });

  test('the build names the listed pages, every time', () => {
    expect(output).toContain(
      '2 built pages on the legacy list were not checked and have no Content Security Policy: /old/, /old/about/',
    );
  });

  test('carapace check names them twice: the files, and the built pages', { timeout: 60_000 }, async () => {
    const result = await carapaceCheck('--root', root);
    expect(result.stdout).toContain(
      'src/pages/old/index.astro:1  warning  This page is on the legacy list, so the allow-list and the Content Security Policy skip it.',
    );
    expect(result.stdout).toContain(
      '3 warnings in 3 files. 1 page checked.\n\n' +
        'No problems in 2 built pages.\n' +
        '2 built pages on the legacy list were not checked and have no Content Security Policy: /old/, /old/about/\n',
    );
    // Warnings, so the check passes. The list is a loud opt-out, not a failure.
    expect(result.code).toBe(0);
  });

  test('a page that isn’t on the list is still refused', { timeout: 60_000 }, async () => {
    // The same site without its list: the two old pages now fail the build.
    const output = await failure('legacy-unlisted');
    expect(output).toContain('The built pages have problems, so the build failed.');
    expect(output).toContain('/old/  error  <button type="button" onclick="alert(1)"> The onclick attribute runs code.');
    expect(output).toContain('/old/about/  error  <p style="color: red"> An inline style attribute.');
  });
});

describe('a site with a plugin', () => {
  const root = fixture('plugin');
  const built = (file: string): string => readFileSync(path.join(root, 'dist', file), 'utf8');
  let output = '';

  beforeAll(async () => {
    const result = await build(root);
    if (!result.ok) throw new Error(result.output);
    output = result.output;
  }, 60_000);

  test('lists its plugins once, in astro.config.mjs: the other two config files are the ones every site has', () => {
    for (const file of ['markdoc.config.mjs', 'src/content.config.ts']) {
      expect(readFileSync(path.join(root, file), 'utf8')).toBe(readFileSync(path.join(fixture('basic'), file), 'utf8'));
    }
  });

  test('the block the plugin adds renders with the plugin’s component, next to Carapace’s own', () => {
    expect(built('index.html')).toContain('<blockquote class="pullquote"><p>It builds in a second.</p><footer>Dana</footer></blockquote>');
    expect(built('index.html')).toContain('<div class="callout callout-tip" role="note">');
  });

  test('the metadata field the plugin adds passes the schema, and the layout can read it', () => {
    expect(built('index.html')).toContain('<meta name="author" content="Dana">');
    expect(built('about/index.html')).not.toContain('<meta name="author"');
  });

  test('the check the plugin adds runs in the build: on the content before it, and on the built pages after', () => {
    expect(output).toContain('content/about.mdoc:1  warning  The page has no owner.');
    expect(output).toContain('/about/  warning  The built page names no author.');
    // Warnings, so the build goes on.
    expect(output).toContain('2 page(s) built');
  });

  test('the build says nothing about the package itself', () => {
    // The pages collection and the Markdoc preset read the site's settings, so Vite bundles that file.
    // The command's config loader used to be in it, and Vite warned about its import on every build.
    expect(output).not.toContain('cannot be analyzed by Vite');
  });

  test('carapace check reports it with everything else', { timeout: 60_000 }, async () => {
    const result = await carapaceCheck('--root', root);
    expect(result.stdout).toBe(
      [
        'content/about.mdoc:1  warning  The page has no owner.',
        '  fix: Add a line between the --- lines, like this: owner: Dana',
        '',
        '1 warning in 1 page. 2 pages checked.',
        '',
        '/about/  warning  The built page names no author.',
        `  fix: Set owner in the page's metadata.`,
        '',
        '1 warning in 1 built page. 2 built pages checked.',
        '',
        'A warning doesn’t stop the change, and each one is still yours. Fix it, or tell the person which you left and why.',
        '',
      ].join('\n'),
    );
    expect(result.code).toBe(0);

    const data = JSON.parse((await carapaceCheck('--json', '--root', root)).stdout);
    expect(data).toMatchObject({ pages: 2, errors: 0, warnings: 2, built: { pages: 2 } });
    expect(data.built.problems).toEqual([
      { level: 'warn', file: 'about/index.html', line: 1, message: 'The built page names no author.', fix: `Set owner in the page's metadata.` },
    ]);
  });
});

test('an error from a plugin’s check stops the build before anything is built, like one of Carapace’s own', { timeout: 60_000 }, async () => {
  const output = await failure('plugin-error');
  expect(output).toContain(
    'The content has problems, so nothing was built.\n\n' +
      'content/index.mdoc:2  error  The title is 38 characters, and the most is 20.\n' +
      '  fix: Shorten the title to 20 characters or fewer.\n',
  );
  expect(existsSync(path.join(fixture('plugin-error'), 'dist'))).toBe(false);
});
