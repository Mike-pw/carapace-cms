import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { backfillAltText } from './alt-text-backfill.ts';
import { sanitizeHtml } from './sanitize.ts';

const images = {
  'photo.png': { description: 'A red bicycle.', altText: 'Red bicycle against a brick wall' },
  'chart.jpg': { description: 'A bar chart.', altText: 'Quarterly revenue bar chart' },
};

describe('backfillAltText', () => {
  it('inserts alt into an <img> with no alt attribute at all', () => {
    const out = backfillAltText('<p><img src="photo.png"></p>', images);
    assert.equal(out, '<p><img src="photo.png" alt="Red bicycle against a brick wall"></p>');
  });

  it('fills an empty alt="" in place', () => {
    const out = backfillAltText('<img src="photo.png" alt="">', images);
    assert.equal(out, '<img src="photo.png" alt="Red bicycle against a brick wall">');
  });

  it('fills a whitespace-only alt', () => {
    const out = backfillAltText('<img src="photo.png" alt="   ">', images);
    assert.equal(out, '<img src="photo.png" alt="Red bicycle against a brick wall">');
  });

  it("NEVER overwrites an author's real alt text", () => {
    const html = '<img src="photo.png" alt="My own careful description">';
    assert.equal(backfillAltText(html, images), html);
  });

  it('leaves an img alone when nothing is described for its src', () => {
    const html = '<img src="unknown.png">';
    assert.equal(backfillAltText(html, images), html);
  });

  it('handles multiple images in one document independently', () => {
    const out = backfillAltText('<img src="photo.png"><img src="chart.jpg" alt="keep me">', images);
    assert.equal(
      out,
      '<img src="photo.png" alt="Red bicycle against a brick wall"><img src="chart.jpg" alt="keep me">',
    );
  });

  it('resolves a path-prefixed src by its basename', () => {
    const out = backfillAltText('<img src="./photo.png">', images);
    assert.equal(out, '<img src="./photo.png" alt="Red bicycle against a brick wall">');
  });

  it('returns the html unchanged when there is no images map', () => {
    assert.equal(backfillAltText('<img src="photo.png">', undefined), '<img src="photo.png">');
    assert.equal(backfillAltText('<img src="photo.png">', {}), '<img src="photo.png">');
  });

  it('is idempotent (running twice changes nothing after the first fill)', () => {
    const once = backfillAltText('<img src="photo.png">', images);
    assert.equal(backfillAltText(once, images), once);
  });

  it('escapes special characters so the injected alt survives re-sanitization', () => {
    const tricky = { 'x.png': { description: 'd', altText: 'A "quote" & <angle> test' } };
    const out = backfillAltText('<img src="x.png">', tricky);
    assert.ok(out.includes('alt="A &quot;quote&quot; &amp; &lt;angle&gt; test"'));
    // The whole point: the backfilled HTML must be sanitizer-stable, or
    // assertValidHtml (which re-sanitizes and compares) would reject it.
    assert.equal(sanitizeHtml(out), out);
  });
});
