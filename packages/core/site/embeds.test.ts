import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processVideoEmbeds } from './embeds.ts';

describe('processVideoEmbeds', () => {
  it('replaces a valid video-embed with a real, safe iframe', () => {
    const html = '<p>intro</p><video-embed provider="youtube" id="dQw4w9WgXcQ" title="A real video"></video-embed>';
    const result = processVideoEmbeds(html);
    assert.match(result, /<iframe[^>]*src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ"/);
    assert.match(result, /title="A real video"/);
    assert.match(result, /class="video-embed"/);
    assert.match(result, /loading="lazy"/);
    assert.doesNotMatch(result, /video-embed provider/); // the original tag is gone, not just decorated
  });

  it('leaves html with no video-embed untouched', () => {
    const html = '<p>just text</p>';
    assert.equal(processVideoEmbeds(html), html);
  });

  it('leaves an invalid video-embed as-is rather than guessing at a URL', () => {
    // Shouldn't normally reach this function post-sanitization, but the
    // function's own contract doesn't assume that — see its own comment.
    const html = '<video-embed provider="vimeo" id="not-a-real-id" title="x"></video-embed>';
    assert.equal(processVideoEmbeds(html), html);
  });

  it('handles multiple embeds on the same page independently', () => {
    const html =
      '<video-embed provider="youtube" id="aaaaaaaaaaa" title="First"></video-embed>' +
      '<video-embed provider="youtube" id="bbbbbbbbbbb" title="Second"></video-embed>';
    const result = processVideoEmbeds(html);
    assert.match(result, /embed\/aaaaaaaaaaa/);
    assert.match(result, /embed\/bbbbbbbbbbb/);
  });

  it('replaces a valid Loom video-embed with its own provider-specific iframe', () => {
    const id = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
    const html = `<video-embed provider="loom" id="${id}" title="A screencast"></video-embed>`;
    const result = processVideoEmbeds(html);
    assert.match(result, new RegExp(`<iframe[^>]*src="https://www\\.loom\\.com/embed/${id}"`));
    assert.match(result, /title="A screencast"/);
    assert.match(result, /class="video-embed"/);
  });

  it('rejects a YouTube-shaped id on a Loom embed, and vice versa — id format is per-provider, not one shared pattern', () => {
    const youtubeShapedIdOnLoom = '<video-embed provider="loom" id="dQw4w9WgXcQ" title="x"></video-embed>';
    assert.equal(processVideoEmbeds(youtubeShapedIdOnLoom), youtubeShapedIdOnLoom);

    const loomShapedIdOnYoutube =
      '<video-embed provider="youtube" id="a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6" title="x"></video-embed>';
    assert.equal(processVideoEmbeds(loomShapedIdOnYoutube), loomShapedIdOnYoutube);
  });
});
