import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processImageCompare } from './image-compare.ts';

describe('processImageCompare', () => {
  it('expands a valid image-compare into two real <img>s plus a handle, inside a data-image-compare wrapper', () => {
    const html = '<image-compare before-src="a.jpg" before-alt="Before" after-src="b.jpg" after-alt="After"></image-compare>';
    const result = processImageCompare(html);
    assert.match(result, /data-image-compare/);
    assert.match(result, /<img src="a\.jpg" alt="Before">/);
    assert.match(result, /<img src="b\.jpg" alt="After">/);
    assert.match(result, /class="image-compare-media image-compare-before"/);
    assert.match(result, /class="image-compare-media image-compare-after"/);
    assert.match(result, /role="slider"/);
    assert.doesNotMatch(result, /<image-compare/); // the original tag is gone, not just decorated
  });

  it('leaves html with no image-compare untouched', () => {
    const html = '<p>just text</p>';
    assert.equal(processImageCompare(html), html);
  });

  it('leaves an invalid image-compare as-is rather than guessing', () => {
    // Shouldn't normally reach this function post-sanitization, but the
    // function's own contract doesn't assume that — see its own comment.
    const html = '<image-compare before-src="a.jpg" after-src="b.jpg" after-alt="After"></image-compare>';
    assert.equal(processImageCompare(html), html);
  });

  it('handles multiple image-compares on the same page independently', () => {
    const html =
      '<image-compare before-src="a1.jpg" before-alt="Before 1" after-src="b1.jpg" after-alt="After 1"></image-compare>' +
      '<image-compare before-src="a2.jpg" before-alt="Before 2" after-src="b2.jpg" after-alt="After 2"></image-compare>';
    const result = processImageCompare(html);
    assert.match(result, /a1\.jpg/);
    assert.match(result, /a2\.jpg/);
  });

  it('puts the after image first so it forms the base layer beneath the clipped before image', () => {
    const html = '<image-compare before-src="a.jpg" before-alt="Before" after-src="b.jpg" after-alt="After"></image-compare>';
    const result = processImageCompare(html);
    assert.ok(result.indexOf('image-compare-after') < result.indexOf('image-compare-before'));
  });
});
