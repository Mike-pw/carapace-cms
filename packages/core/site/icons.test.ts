import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processIcons } from './icons.ts';

describe('processIcons', () => {
  it('replaces a valid icon with a real inline svg', () => {
    const html = '<p>intro</p><icon name="arrow-right"></icon>';
    const result = processIcons(html);
    assert.match(result, /<svg[^>]*class="icon icon-arrow-right"/);
    assert.doesNotMatch(result, /<icon /); // the original tag is gone, not just decorated
  });

  it('leaves html with no icon untouched', () => {
    const html = '<p>just text</p>';
    assert.equal(processIcons(html), html);
  });

  it('passes size through to the rendered svg', () => {
    const result = processIcons('<icon name="heart" size="lg"></icon>');
    assert.match(result, /width="32" height="32"/);
  });

  it('passes label through as a real accessible name', () => {
    const result = processIcons('<icon name="heart" label="Like this post"></icon>');
    assert.match(result, /role="img" aria-label="Like this post"/);
  });

  it('is aria-hidden with no label', () => {
    const result = processIcons('<icon name="heart"></icon>');
    assert.match(result, /aria-hidden="true"/);
  });

  it('leaves an unrecognized icon name as-is rather than emitting an empty svg', () => {
    // Shouldn't normally reach this function post-sanitization, but the
    // function's own contract doesn't assume that — same posture as
    // processVideoEmbeds's own equivalent test.
    const html = '<icon name="not-a-real-icon"></icon>';
    assert.equal(processIcons(html), html);
  });

  it('handles multiple icons on the same page independently', () => {
    const html = '<icon name="arrow-right"></icon><icon name="heart" size="sm"></icon>';
    const result = processIcons(html);
    assert.match(result, /icon-arrow-right/);
    assert.match(result, /icon-heart/);
    assert.match(result, /width="16" height="16"/);
  });

  it('decodes html-entity-escaped label text correctly', () => {
    const result = processIcons('<icon name="heart" label="Save &amp; share"></icon>');
    assert.match(result, /aria-label="Save &amp; share"/);
  });
});
