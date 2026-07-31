import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processSectionBackground } from './section-background.ts';

describe('processSectionBackground', () => {
  it('expands a section with background into image/scrim/content layers', () => {
    const html = '<section width="full-bleed" background="hero.jpg"><h1>Title</h1></section>';
    const result = processSectionBackground(html);
    assert.match(result, /<section width="full-bleed" class="section-has-background">/);
    assert.match(result, /<div class="section-background-image"><img src="hero\.jpg" alt=""><\/div>/);
    assert.match(result, /<div class="section-background-scrim"><\/div>/);
    assert.match(result, /<div class="section-background-content"><h1>Title<\/h1><\/div>/);
    assert.doesNotMatch(result, /background="hero\.jpg"/); // the attribute is consumed, not left behind
  });

  it('leaves a section with no background untouched', () => {
    const html = '<section width="standard"><p>just text</p></section>';
    assert.equal(processSectionBackground(html), html);
  });

  it('leaves html with no section untouched', () => {
    const html = '<p>just text</p>';
    assert.equal(processSectionBackground(html), html);
  });

  it('handles multiple background sections on the same page independently', () => {
    const html =
      '<section background="a.jpg"><p>A</p></section>' +
      '<section background="b.jpg"><p>B</p></section>';
    const result = processSectionBackground(html);
    assert.match(result, /a\.jpg/);
    assert.match(result, /b\.jpg/);
  });
});
