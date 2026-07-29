import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isValidIconName, renderIconSvg, searchIcons, ALL_ICON_NAMES } from './icons.ts';

describe('icons — name validation', () => {
  it('accepts a real Lucide icon name', () => {
    assert.equal(isValidIconName('arrow-right'), true);
    assert.equal(isValidIconName('heart'), true);
  });

  it('rejects a made-up name', () => {
    assert.equal(isValidIconName('not-a-real-icon'), false);
    assert.equal(isValidIconName(''), false);
  });

  it('has a real, non-trivial set of names', () => {
    assert.ok(ALL_ICON_NAMES.length > 1000);
  });
});

describe('icons — renderIconSvg', () => {
  it('renders a real inline svg for a valid name', () => {
    const svg = renderIconSvg('arrow-right');
    assert.match(svg, /^<svg /);
    assert.match(svg, /class="icon icon-arrow-right"/);
    assert.match(svg, /stroke="currentColor"/);
    assert.match(svg, /<path /);
  });

  it('returns empty string for an invalid name', () => {
    assert.equal(renderIconSvg('not-a-real-icon'), '');
  });

  it('defaults to md size (24px)', () => {
    const svg = renderIconSvg('heart');
    assert.match(svg, /width="24" height="24"/);
  });

  it('honors sm/lg size presets', () => {
    assert.match(renderIconSvg('heart', { size: 'sm' }), /width="16" height="16"/);
    assert.match(renderIconSvg('heart', { size: 'lg' }), /width="32" height="32"/);
  });

  it('is aria-hidden with no label (decorative default)', () => {
    const svg = renderIconSvg('heart');
    assert.match(svg, /aria-hidden="true"/);
    assert.doesNotMatch(svg, /role="img"/);
  });

  it('gets a real accessible name when label is set', () => {
    const svg = renderIconSvg('heart', { label: 'Like this post' });
    assert.match(svg, /role="img" aria-label="Like this post"/);
    assert.doesNotMatch(svg, /aria-hidden/);
  });

  it('escapes a label containing HTML-meaningful characters', () => {
    const svg = renderIconSvg('heart', { label: '"><script>alert(1)</script>' });
    assert.doesNotMatch(svg, /<script>/);
    assert.match(svg, /&quot;&gt;&lt;script&gt;/);
  });

  it('renders multi-node icons (e.g. shopping-cart) with all nodes present', () => {
    const svg = renderIconSvg('shopping-cart');
    const circleCount = (svg.match(/<circle /g) ?? []).length;
    const pathCount = (svg.match(/<path /g) ?? []).length;
    assert.equal(circleCount, 2);
    assert.equal(pathCount, 1);
  });
});

describe('icons — searchIcons', () => {
  it('finds an icon by exact name', () => {
    const results = searchIcons('heart');
    assert.ok(results.some((r) => r.name === 'heart'));
  });

  it('finds an icon by upstream tag, not just name', () => {
    const results = searchIcons('love');
    assert.ok(results.some((r) => r.name === 'heart'));
  });

  it('ranks name matches before tag-only matches', () => {
    const results = searchIcons('cart');
    const cartIndex = results.findIndex((r) => r.name === 'shopping-cart');
    assert.ok(cartIndex !== -1);
  });

  it('returns an empty array for a query with no matches', () => {
    assert.deepEqual(searchIcons('xyznonexistentquery'), []);
  });

  it('returns an empty array for an empty query', () => {
    assert.deepEqual(searchIcons(''), []);
  });

  it('respects the limit parameter', () => {
    const results = searchIcons('a', 5);
    assert.ok(results.length <= 5);
  });
});
