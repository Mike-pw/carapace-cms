import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processAvatar } from './avatar.ts';

describe('processAvatar', () => {
  it('expands a valid avatar into a real <img> inside a sized wrapper div', () => {
    const html = '<avatar src="jane.jpg" alt="Jane Doe" size="lg"></avatar>';
    const result = processAvatar(html);
    assert.match(result, /<div class="avatar avatar-lg">/);
    assert.match(result, /<img src="jane\.jpg" alt="Jane Doe">/);
    assert.doesNotMatch(result, /<avatar/); // the original tag is gone, not just decorated
  });

  it('defaults to size md when size is omitted', () => {
    const html = '<avatar src="jane.jpg" alt="Jane Doe"></avatar>';
    const result = processAvatar(html);
    assert.match(result, /<div class="avatar avatar-md">/);
  });

  it('leaves html with no avatar untouched', () => {
    const html = '<p>just text</p>';
    assert.equal(processAvatar(html), html);
  });

  it('leaves an invalid avatar as-is rather than guessing', () => {
    // Shouldn't normally reach this function post-sanitization, but the
    // function's own contract doesn't assume that — see its own comment.
    const html = '<avatar alt="Jane Doe"></avatar>';
    assert.equal(processAvatar(html), html);
  });

  it('handles multiple avatars on the same page independently', () => {
    const html =
      '<avatar src="a.jpg" alt="Person A"></avatar>' +
      '<avatar src="b.jpg" alt="Person B"></avatar>';
    const result = processAvatar(html);
    assert.match(result, /a\.jpg/);
    assert.match(result, /b\.jpg/);
  });
});
