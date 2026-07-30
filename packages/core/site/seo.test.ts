import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Post } from '../lib/posts.ts';
import { generateSitemap, generateRobotsTxt, generateLlmsTxt, generateRssFeed, type PostGroup } from './seo.ts';

// SITE_URL comes from the real site/config.ts this monorepo dogfoods
// (loadAdopterConfig, resolved relative to cwd) — deliberately not
// asserted against here, so these tests don't need to know or care what
// it currently resolves to; only the path portion each function builds
// is this file's own responsibility.
function post(slug: string, title: string, date: string, path?: string): Post {
  return { slug, title, date, path, html: `<p>${title}</p>` };
}

const blogGroup: PostGroup = {
  urlPrefix: 'blog',
  displayName: 'Blog',
  posts: [post('older-post', 'Older Post', '2026-01-01'), post('newer-post', 'Newer Post', '2026-02-01')],
};

const comparisonsGroup: PostGroup = {
  urlPrefix: 'comparisons',
  displayName: 'Comparisons',
  posts: [post('carapace-vs-wordpress', 'Carapace vs. WordPress', '2026-03-01')],
};

const pagesGroup: PostGroup = {
  urlPrefix: 'pages',
  displayName: 'Pages',
  posts: [post('pricing', 'Pricing', '2026-05-01')],
  flat: true,
};

const docs = [post('getting-started', 'Getting Started', '2026-01-15')];

describe('generateSitemap — generalized across post-shaped collections (2026-07-26)', () => {
  it("includes every group's own index and each of its posts, under its own urlPrefix", () => {
    const xml = generateSitemap([blogGroup, comparisonsGroup], docs);
    assert.match(xml, /<loc>[^<]*\/blog\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/blog\/older-post\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/blog\/newer-post\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/comparisons\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/comparisons\/carapace-vs-wordpress\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/docs\/getting-started\/<\/loc>/);
  });

  it('uses an entry\'s own `path` instead of `slug` when set (nested output paths)', () => {
    const nestedGroup: PostGroup = {
      urlPrefix: 'blog',
      displayName: 'Blog',
      posts: [post('deep-dive', 'Deep Dive', '2026-04-01', 'guides/deep-dive')],
    };
    const nestedDocs = [post('intro', 'Intro', '2026-01-01', 'getting-started/intro')];
    const xml = generateSitemap([nestedGroup], nestedDocs);
    assert.match(xml, /<loc>[^<]*\/blog\/guides\/deep-dive\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/docs\/getting-started\/intro\/<\/loc>/);
    assert.doesNotMatch(xml, /\/blog\/deep-dive\//);
  });

  it('still includes the fixed home/about/docs-index/reference-page urls with zero groups', () => {
    const xml = generateSitemap([]);
    assert.match(xml, /<loc>[^<]*\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/about\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/docs\/<\/loc>/);
    assert.match(xml, /<loc>[^<]*\/docs\/reference\/tools\/<\/loc>/);
  });

  it('includes a flat (page-shaped) group\'s entries but not a group-index url for it', () => {
    const xml = generateSitemap([pagesGroup]);
    assert.match(xml, /<loc>[^<]*\/pages\/pricing\/<\/loc>/);
    assert.doesNotMatch(xml, /<loc>[^<]*\/pages\/<\/loc>/);
  });

  it("declares the image-sitemap xmlns and emits <image:image> entries for a page present in imagesByPageUrl", () => {
    const group: PostGroup = {
      urlPrefix: 'blog',
      displayName: 'Blog',
      posts: [post('with-images', 'With Images', '2026-01-01')],
    };
    const imagesByPageUrl = new Map([
      ['https://example.com/blog/with-images/', ['https://example.com/blog/with-images/photo-1600w.jpg']],
    ]);
    const xml = generateSitemap([group], [], { siteUrl: 'https://example.com' }, imagesByPageUrl);
    assert.match(xml, /xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1"/);
    assert.match(
      xml,
      /<image:image><image:loc>https:\/\/example\.com\/blog\/with-images\/photo-1600w\.jpg<\/image:loc><\/image:image>/,
    );
  });

  it('emits no <image:image> tags for a page with no entry in imagesByPageUrl', () => {
    const xml = generateSitemap([blogGroup], [], {}, new Map());
    assert.doesNotMatch(xml, /<image:image>/);
  });
});

describe('generateRobotsTxt', () => {
  it('points at the real sitemap and allows every AI crawler user-agent', () => {
    const txt = generateRobotsTxt();
    assert.match(txt, /Sitemap: [^\s]*\/sitemap\.xml/);
    assert.match(txt, /User-agent: \*\nAllow: \//);
  });
});

describe('generateLlmsTxt — one section per post-shaped collection (2026-07-26)', () => {
  it("gives each group its own heading (displayName), not a hardcoded 'Posts'", () => {
    const txt = generateLlmsTxt([blogGroup, comparisonsGroup], docs);
    assert.match(txt, /## Blog/);
    assert.match(txt, /## Comparisons/);
    assert.match(txt, /## Docs/);
    assert.match(txt, /\[Carapace vs\. WordPress\]\([^)]*\/comparisons\/carapace-vs-wordpress\/index\.md\)/);
  });

  it('omits a group entirely when it has no posts, rather than an empty heading', () => {
    const emptyGroup: PostGroup = { urlPrefix: 'comparisons', displayName: 'Comparisons', posts: [] };
    const txt = generateLlmsTxt([blogGroup, emptyGroup]);
    assert.match(txt, /## Blog/);
    assert.doesNotMatch(txt, /## Comparisons/);
  });

  it('omits the Docs section entirely when there are no docs', () => {
    const txt = generateLlmsTxt([blogGroup]);
    assert.doesNotMatch(txt, /## Docs/);
  });
});

describe('generateRssFeed — merges every group into one chronological feed (2026-07-26)', () => {
  it('includes posts from every group, each linked under its own urlPrefix', () => {
    const xml = generateRssFeed([blogGroup, comparisonsGroup]);
    assert.match(xml, /<link>[^<]*\/blog\/newer-post\/<\/link>/);
    assert.match(xml, /<link>[^<]*\/comparisons\/carapace-vs-wordpress\/<\/link>/);
  });

  it('sorts items across groups by date, most recent first', () => {
    const xml = generateRssFeed([blogGroup, comparisonsGroup]);
    const newerIdx = xml.indexOf('carapace-vs-wordpress'); // 2026-03-01, most recent
    const middleIdx = xml.indexOf('newer-post'); // 2026-02-01
    const olderIdx = xml.indexOf('older-post'); // 2026-01-01
    assert.ok(newerIdx < middleIdx && middleIdx < olderIdx, 'expected most-recent-first ordering across groups');
  });

  it('excludes a flat (page-shaped) group entirely — not chronological content', () => {
    const xml = generateRssFeed([blogGroup, pagesGroup]);
    assert.match(xml, /<link>[^<]*\/blog\/newer-post\/<\/link>/);
    assert.doesNotMatch(xml, /pricing/);
  });
});
