import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { faqJsonLd, articleJsonLd, breadcrumbJsonLd, organizationJsonLd } from './structured-data.ts';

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

  it('breadcrumbJsonLd builds a two-level Home -> Post trail', () => {
    const jsonLd = breadcrumbJsonLd(post, 'https://example.com/blog/hello/') as { itemListElement: unknown[] };
    assert.equal(jsonLd.itemListElement.length, 2);
  });

  it('organizationJsonLd sets the schema.org Organization type', () => {
    assert.equal(organizationJsonLd()['@type'], 'Organization');
  });
});
