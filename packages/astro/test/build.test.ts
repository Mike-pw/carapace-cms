import { execFile } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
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

  test('the default layout sets the title and description from front matter', () => {
    expect(built('about/index.html')).toMatch(
      /^<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>About<\/title><meta name="description" content="Who runs the workshop.">.*<\/head><body><main><h1 id="about">/,
    );
  });

  test('media optimises a file next to the page, the same way ![alt](./file.png) does', () => {
    expect(built('about/index.html')).toMatch(
      /<figure><img src="\/_astro\/workshop\.[\w-]+\.webp" alt="Two people repairing a bicycle" loading="lazy" decoding="async" width="80" height="60" class="media media-image"><figcaption>Our workshop in 2026\.<\/figcaption><\/figure>/,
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
        '<a class="card card-accent card-span-1" href="/pricing/"><p><strong>Starter.</strong> For one site.</p></a>' +
        '<div class="card card-plain card-span-2"><p><strong>Team.</strong> For a few people.</p></div>' +
        '</div>',
    ],
    [
      'stack',
      '<div class="stack stack-row stack-gap-lg"><p><a href="/pricing/">See the plans</a></p>' +
        '<p><a href="/contact/">Talk to us</a></p></div>',
    ],
    ['callout', '<aside class="callout callout-warning"><p>We are closed on public holidays.</p></aside>'],
    ['callout, default type', '<aside class="callout callout-note"><p>Ring the bell.</p></aside>'],
    [
      'icon, inside a sentence',
      `<p>Delivery <svg class="icon icon-check" ${svg} role="img" aria-label="Included">` +
        `<path ${stroke} d="M20 6L9 17l-5-5"/></svg> and returns ` +
        `<svg class="icon icon-x" ${svg} aria-hidden="true"><path ${stroke} d="M18 6L6 18M6 6l12 12"/></svg>` +
        ' at a glance.</p>',
    ],
    [
      'figure and media',
      '<figure><img class="media media-image" src="/workshop.jpg" alt="Two people repairing a bicycle">' +
        '<figcaption>Our workshop in 2026.</figcaption></figure>',
    ],
    ['media, decorative', '<img class="media media-image" src="/divider.png" alt>'],
    [
      'media, video',
      '<video class="media media-video" src="/tour.mp4" controls aria-label="A tour of the workshop"></video>',
    ],
    ['media, audio', '<audio class="media media-audio" src="/bell.mp3" controls aria-label="The shop bell"></audio>'],
    [
      'media, embed',
      '<iframe class="media media-embed" src="https://www.youtube-nocookie.com/embed/M7lc1UVf-VE" ' +
        'title="A tour of the workshop" loading="lazy" ' +
        'sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" ' +
        'allow="fullscreen; picture-in-picture; encrypted-media" ' +
        'referrerpolicy="strict-origin-when-cross-origin"></iframe>',
    ],
    ['details', '<details><summary>Can I change my booking?</summary><p>Yes, up to a day before.</p></details>'],
    ['aside', '<aside><p>The shop opened in 1987 in a converted stable.</p></aside>'],
    [
      'table',
      '<table><thead><tr><th>Day</th><th>Hours</th></tr></thead>' +
        '<tbody><tr><td>Monday to Friday</td><td>9 to 5</td></tr>' +
        '<tr><td>Saturday</td><td>10 to 2</td></tr></tbody></table>',
    ],
    [
      'form, contact',
      '<form class="form form-contact" method="post" action="https://forms.example.com/contact">' +
        '<p>We reply within two working days.</p>' +
        '<label>Name <input type="text" name="name" autocomplete="name" required></label>' +
        email +
        '<label>Message <textarea name="message" required></textarea></label>' +
        '<button type="submit">Send message</button></form>',
    ],
    [
      'form, signup',
      '<form class="form form-signup" method="post" action="https://forms.example.com/newsletter">' +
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

/** Builds a fixture that must fail, and returns what the build said. */
async function failure(name: string): Promise<string> {
  const { ok, output } = await build(fixture(name));
  expect(ok, output).toBe(false);
  return output;
}

test('a link that would run code fails the build, naming the page', { timeout: 60_000 }, async () => {
  expect(await failure('unsafe-link')).toContain(
    '**content/index.mdoc** contains invalid content:\n' +
      "- Attribute 'href' must be a site path (/about/), a relative path (./photo.jpg) or an http(s) address. " +
      "Got 'javascript:alert(1)' instead.",
  );
});

test('a page that names a form the site config does not have fails the build', { timeout: 60_000 }, async () => {
  expect(await failure('no-endpoint')).toContain(
    "A page uses a form named 'contact', but the site config has no endpoint for it. " +
      "Set one in astro.config.mjs: carapace({ forms: { 'contact': { endpoint: 'https://...' } } }).",
  );
});

test('a media file that is not next to the page fails the build, naming both', { timeout: 60_000 }, async () => {
  expect(await failure('missing-file')).toContain(
    "media in content/index.mdoc names './nowhere.png', but there is no image file at content/nowhere.png.",
  );
});

test('the integration refuses a form endpoint that is not a safe address', () => {
  expect(() => carapace({ forms: { contact: { endpoint: 'javascript:alert(1)' } } })).toThrow(
    "The endpoint of form 'contact' must be a site path (/about/), a relative path (./photo.jpg) or an http(s) address. Got 'javascript:alert(1)' instead.",
  );
});
