import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { faqJsonLd, articleJsonLd, breadcrumbJsonLd, organizationJsonLd, videoObjectJsonLd } from './structured-data.ts';

describe('faqJsonLd', () => {
  it('produces a valid schema.org FAQPage with one Question per item', () => {
    const jsonLd = faqJsonLd([
      { question: 'Is this free?', answer: 'Yes.' },
      { question: 'Does it work offline?', answer: 'No.' },
    ]);

    assert.equal(jsonLd['@context'], 'https://schema.org');
    assert.equal(jsonLd['@type'], 'FAQPage');
    assert.deepEqual(jsonLd.mainEntity, [
      { '@type': 'Question', name: 'Is this free?', acceptedAnswer: { '@type': 'Answer', text: 'Yes.' } },
      { '@type': 'Question', name: 'Does it work offline?', acceptedAnswer: { '@type': 'Answer', text: 'No.' } },
    ]);
  });

  it('produces an empty mainEntity for no items, not an invalid/omitted field', () => {
    const jsonLd = faqJsonLd([]);
    assert.deepEqual(jsonLd.mainEntity, []);
  });
});

describe('articleJsonLd / breadcrumbJsonLd / organizationJsonLd', () => {
  const post = { slug: 'hello', title: 'Hello', date: '2026-01-01', html: '<p>hi</p>' };

  it('articleJsonLd sets the schema.org Article type and core fields', () => {
    const jsonLd = articleJsonLd(post, 'https://example.com/blog/hello/');
    assert.equal(jsonLd['@type'], 'Article');
    assert.equal(jsonLd.headline, 'Hello');
    assert.equal(jsonLd.url, 'https://example.com/blog/hello/');
  });

  it('breadcrumbJsonLd builds a trail matching the passed-in items, resolving hrefs against siteUrl and the last item against currentUrl', () => {
    const jsonLd = breadcrumbJsonLd(
      [{ label: 'Carapace', href: '/' }, { label: post.title }],
      'https://example.com/blog/hello/',
    ) as { itemListElement: { position: number; name: string; item: string }[] };
    assert.equal(jsonLd.itemListElement.length, 2);
    assert.deepEqual(jsonLd.itemListElement[0], { '@type': 'ListItem', position: 1, name: 'Carapace', item: 'http://localhost:3000/' });
    assert.deepEqual(jsonLd.itemListElement[1], {
      '@type': 'ListItem',
      position: 2,
      name: 'Hello',
      item: 'https://example.com/blog/hello/',
    });
  });

  it('supports a longer trail (e.g. Home > Docs > title)', () => {
    const jsonLd = breadcrumbJsonLd(
      [{ label: 'Carapace', href: '/' }, { label: 'Docs', href: '/docs/' }, { label: post.title }],
      'https://example.com/docs/hello/',
    ) as { itemListElement: unknown[] };
    assert.equal(jsonLd.itemListElement.length, 3);
  });

  it('organizationJsonLd sets the schema.org Organization type', () => {
    assert.equal(organizationJsonLd()['@type'], 'Organization');
  });
});

describe('videoObjectJsonLd', () => {
  it('sets the schema.org VideoObject type and core fields, including thumbnailUrl when given', () => {
    const jsonLd = videoObjectJsonLd(
      { title: 'A real video', embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' },
      '2026-07-30',
    );
    assert.equal(jsonLd['@context'], 'https://schema.org');
    assert.equal(jsonLd['@type'], 'VideoObject');
    assert.equal(jsonLd.name, 'A real video');
    assert.equal(jsonLd.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    assert.equal(jsonLd.uploadDate, '2026-07-30');
    assert.equal(jsonLd.thumbnailUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  });

  it('omits thumbnailUrl entirely rather than writing an empty/undefined field when not given', () => {
    const jsonLd = videoObjectJsonLd({ title: 'A screencast', embedUrl: 'https://www.loom.com/embed/abc' }, '2026-07-30');
    assert.equal('thumbnailUrl' in jsonLd, false);
  });
});
