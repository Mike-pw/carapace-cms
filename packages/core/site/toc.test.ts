import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addHeadingIdsAndBuildToc } from './toc.ts';

describe('addHeadingIdsAndBuildToc', () => {
  it('extracts a TOC entry per heading, in document order, with the right level', () => {
    const { toc } = addHeadingIdsAndBuildToc('<h2>First</h2><p>x</p><h3>Second</h3><h2>Third</h2>');
    assert.deepEqual(
      toc.map((e) => ({ text: e.text, level: e.level })),
      [
        { text: 'First', level: 2 },
        { text: 'Second', level: 3 },
        { text: 'Third', level: 2 },
      ],
    );
  });

  it('slugifies heading text into a URL-safe id', () => {
    const { toc } = addHeadingIdsAndBuildToc('<h2>Hello, World! It\'s a Test</h2>');
    assert.equal(toc[0].id, 'hello-world-it-s-a-test');
  });

  it('injects the exact same id onto the heading element in the returned html', () => {
    const { html, toc } = addHeadingIdsAndBuildToc('<h2>My Heading</h2><p>body</p>');
    assert.match(html, new RegExp(`<h2 id="${toc[0].id}">My Heading</h2>`));
  });

  it('deduplicates identical heading text with a numeric suffix', () => {
    const { toc } = addHeadingIdsAndBuildToc('<h2>Setup</h2><h2>Setup</h2><h2>Setup</h2>');
    assert.deepEqual(
      toc.map((e) => e.id),
      ['setup', 'setup-2', 'setup-3'],
    );
  });

  it('skips a heading with no text content rather than emitting an empty-id entry', () => {
    const { toc } = addHeadingIdsAndBuildToc('<h2></h2><h2>Real</h2>');
    assert.deepEqual(
      toc.map((e) => e.text),
      ['Real'],
    );
  });

  it('returns an empty TOC for content with no headings', () => {
    const { toc, html } = addHeadingIdsAndBuildToc('<p>just a paragraph</p>');
    assert.deepEqual(toc, []);
    assert.equal(html, '<p>just a paragraph</p>');
  });

  it('preserves non-heading content unchanged', () => {
    const { html } = addHeadingIdsAndBuildToc('<h2>Title</h2><p>Some <strong>bold</strong> text.</p>');
    assert.match(html, /<p>Some <strong>bold<\/strong> text\.<\/p>/);
  });
});
