import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import markdoc from '@astrojs/markdoc';
import { build } from 'astro';
import { beforeAll, describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import carapace from '../src/index.js';

const fixture = (name: string): string => path.join(import.meta.dirname, 'fixtures', name);

const svg = 'viewBox="0 0 24 24" width="1em" height="1em"';
const stroke =
  'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"';
const email = '<label>Email <input type="email" name="email" autocomplete="email" required></label>';

describe('the basic fixture', () => {
  const root = fixture('basic');
  let html = '';

  beforeAll(async () => {
    // Start clean, so a page left by an earlier run can't pass the tests.
    rmSync(path.join(root, 'dist'), { recursive: true, force: true });
    await build({ root, logLevel: 'error' });
    html = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
  }, 60_000);

  test('builds its content page', () => {
    expect(html).toContain('<p>One paragraph of plain Markdown.</p>');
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

  test('fails when a page names a form the site config does not have', async () => {
    await expect(
      build({
        root,
        configFile: false,
        integrations: [markdoc(), carapace()],
        outDir: path.join(root, 'dist/no-endpoint'),
        logLevel: 'silent',
      }),
    ).rejects.toThrow("A page uses a form named 'contact', but the site config has no endpoint for it.");
  }, 60_000);
});

test('a link that would run code fails the build, naming the page', { timeout: 60_000 }, async () => {
  await expect(build({ root: fixture('unsafe-link'), logLevel: 'silent' })).rejects.toThrow(
    '**content/index.mdoc** contains invalid content:\n' +
      "- Attribute 'href' must be a site path (/about/), a relative path (./photo.jpg) or an http(s) address. " +
      "Got 'javascript:alert(1)' instead.",
  );
});

test('the integration refuses a form endpoint that is not a safe address', () => {
  expect(() => carapace({ forms: { contact: { endpoint: 'javascript:alert(1)' } } })).toThrow(
    "The endpoint of form 'contact' must be a site path (/about/), a relative path (./photo.jpg) or an http(s) address. Got 'javascript:alert(1)' instead.",
  );
});
