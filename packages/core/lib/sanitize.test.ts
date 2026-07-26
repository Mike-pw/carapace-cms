import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeHtml, findImagesWithoutAlt } from './sanitize.ts';

describe('sanitizeHtml — allowed content passes through', () => {
  it('keeps every allowed tag', () => {
    const html =
      '<p>para</p><h1>h1</h1><h2>h2</h2><h3>h3</h3><h4>h4</h4>' +
      '<strong>s</strong><em>e</em><ul><li>li</li></ul><ol><li>li</li></ol>' +
      '<blockquote>bq</blockquote><code>c</code><pre>pre</pre>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps href on <a> and src/alt on <img>', () => {
    const html = '<a href="/relative">link</a><img src="https://example.com/x.png" alt="x">';
    assert.equal(sanitizeHtml(html), html);
  });

  it('allows https:// and relative URLs', () => {
    assert.equal(sanitizeHtml('<a href="https://example.com">x</a>'), '<a href="https://example.com">x</a>');
    assert.equal(sanitizeHtml('<a href="/local/path">x</a>'), '<a href="/local/path">x</a>');
  });
});

describe('sanitizeHtml — button classes on <a> (link-mode only)', () => {
  it('keeps button-primary and button-secondary', () => {
    assert.equal(
      sanitizeHtml('<a href="/docs/" class="button-primary">Get started</a>'),
      '<a href="/docs/" class="button-primary">Get started</a>',
    );
    assert.equal(
      sanitizeHtml('<a href="/docs/" class="button-secondary">Learn more</a>'),
      '<a href="/docs/" class="button-secondary">Learn more</a>',
    );
  });

  it('strips a bare "button" class — content only ever gets a real variant', () => {
    assert.equal(sanitizeHtml('<a href="/x" class="button">x</a>'), '<a href="/x">x</a>');
  });

  it('strips an unrecognized class value on <a>', () => {
    assert.equal(sanitizeHtml('<a href="/x" class="made-up">x</a>'), '<a href="/x">x</a>');
  });

  it('never allows a real <button> element at all', () => {
    assert.equal(sanitizeHtml('<button>Click</button>'), 'Click');
  });
});

describe('sanitizeHtml — video-embed (spec item 14)', () => {
  it('keeps a fully-valid video-embed unchanged', () => {
    const html = '<video-embed provider="youtube" id="dQw4w9WgXcQ" title="A real video"></video-embed>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips the whole element when the video id is not 11 chars from the valid set', () => {
    assert.equal(sanitizeHtml('<video-embed provider="youtube" id="short" title="x"></video-embed>'), '');
    assert.equal(sanitizeHtml('<video-embed provider="youtube" id="waytoolongforavalidid" title="x"></video-embed>'), '');
    assert.equal(sanitizeHtml('<video-embed provider="youtube" id="has spaces!" title="x"></video-embed>'), '');
  });

  it('strips the whole element for an unsupported provider', () => {
    assert.equal(sanitizeHtml('<video-embed provider="vimeo" id="dQw4w9WgXcQ" title="x"></video-embed>'), '');
  });

  it('keeps a fully-valid Loom video-embed, with its own id format', () => {
    const html = '<video-embed provider="loom" id="a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6" title="A screencast"></video-embed>';
    assert.equal(sanitizeHtml(html), html);
  });

  it("rejects a YouTube-shaped id on provider=loom — each provider has its own id format, not one shared pattern", () => {
    assert.equal(sanitizeHtml('<video-embed provider="loom" id="dQw4w9WgXcQ" title="x"></video-embed>'), '');
  });

  it('strips the whole element when title is missing or blank', () => {
    assert.equal(sanitizeHtml('<video-embed provider="youtube" id="dQw4w9WgXcQ"></video-embed>'), '');
    assert.equal(sanitizeHtml('<video-embed provider="youtube" id="dQw4w9WgXcQ" title="   "></video-embed>'), '');
  });

  it('still rejects a raw <iframe> even though video-embed is now allowed', () => {
    assert.equal(sanitizeHtml('<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>'), '');
  });
});

describe('sanitizeHtml — standard semantic tags (figure/figcaption/aside)', () => {
  it('keeps figure/figcaption/aside unchanged, with no attributes', () => {
    const html = '<figure><img src="a.png" alt="a"><figcaption>A caption</figcaption></figure><aside><p>A note.</p></aside>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips any attribute written on them — no attribute vocabulary of their own', () => {
    assert.equal(sanitizeHtml('<aside class="whatever" id="x"><p>a</p></aside>'), '<aside><p>a</p></aside>');
  });
});

describe('sanitizeHtml — layout primitives (stack/wrap/card/carousel/column/section)', () => {
  it('keeps stack with a valid direction and gap', () => {
    const html = '<stack direction="row" gap="lg"><p>a</p></stack>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips only an invalid direction value, keeping the element and its children', () => {
    assert.equal(sanitizeHtml('<stack direction="diagonal"><p>a</p></stack>'), '<stack><p>a</p></stack>');
  });

  it('strips only an invalid gap value on stack/wrap/carousel', () => {
    assert.equal(sanitizeHtml('<stack gap="huge"><p>a</p></stack>'), '<stack><p>a</p></stack>');
    assert.equal(sanitizeHtml('<wrap gap="huge"><p>a</p></wrap>'), '<wrap><p>a</p></wrap>');
    assert.equal(sanitizeHtml('<carousel gap="huge"><p>a</p></carousel>'), '<carousel><p>a</p></carousel>');
  });

  it('keeps card with arbitrary allowed children, stripping any non-class attribute written on it', () => {
    assert.equal(sanitizeHtml('<card title="whatever"><p>a</p></card>'), '<card><p>a</p></card>');
  });

  it("keeps card's class only when it's the one allowed variant", () => {
    assert.equal(sanitizeHtml('<card class="card-featured"><p>a</p></card>'), '<card class="card-featured"><p>a</p></card>');
    assert.equal(sanitizeHtml('<card class="whatever"><p>a</p></card>'), '<card><p>a</p></card>');
  });

  it('keeps every valid column width', () => {
    for (const width of ['half', 'third', 'two-thirds', 'quarter', 'three-quarters', 'two-fifths', 'three-fifths']) {
      const html = `<column width="${width}"><p>a</p></column>`;
      assert.equal(sanitizeHtml(html), html);
    }
  });

  it('strips an invalid column width, keeping the element', () => {
    assert.equal(sanitizeHtml('<column width="60-40"><p>a</p></column>'), '<column><p>a</p></column>');
  });

  it('keeps every valid section width', () => {
    for (const width of ['standard', 'wide', 'full-bleed']) {
      const html = `<section width="${width}"><p>a</p></section>`;
      assert.equal(sanitizeHtml(html), html);
    }
  });

  it('strips an invalid section width, keeping the element', () => {
    assert.equal(sanitizeHtml('<section width="huge"><p>a</p></section>'), '<section><p>a</p></section>');
  });

  it('allows real content nested arbitrarily deep across these primitives', () => {
    const html = '<section width="wide"><wrap gap="md"><card><stack><p>x</p><a href="/y">y</a></stack></card></wrap></section>';
    assert.equal(sanitizeHtml(html), html);
  });
});

describe('sanitizeHtml — disallowed content is stripped', () => {
  it('strips <script> entirely, including its content', () => {
    assert.equal(sanitizeHtml('<p>ok</p><script>alert(1)</script>'), '<p>ok</p>');
  });

  it('strips <iframe>', () => {
    assert.equal(sanitizeHtml('<iframe src="https://evil.com"></iframe>'), '');
  });

  it('strips inline style attributes', () => {
    assert.equal(sanitizeHtml('<p style="color:red">x</p>'), '<p>x</p>');
  });

  it('strips on* event handlers', () => {
    assert.equal(sanitizeHtml('<p onclick="alert(1)">x</p>'), '<p>x</p>');
  });

  it('strips <form>', () => {
    assert.equal(sanitizeHtml('<form><input></form>'), '');
  });

  it('strips arbitrary data-* attributes', () => {
    assert.equal(sanitizeHtml('<p data-foo="bar">x</p>'), '<p>x</p>');
  });

  it('strips javascript: URIs', () => {
    assert.equal(sanitizeHtml('<a href="javascript:alert(1)">x</a>'), '<a>x</a>');
  });

  it('strips data: URIs', () => {
    assert.equal(sanitizeHtml('<a href="data:text/html,evil">x</a>'), '<a>x</a>');
  });
});

describe('sanitizeHtml — class allowlist, per tag', () => {
  it('keeps an allowed code-language class on code/pre', () => {
    assert.equal(
      sanitizeHtml('<code class="language-ts">x</code>'),
      '<code class="language-ts">x</code>',
    );
    assert.equal(
      sanitizeHtml('<pre class="language-bash">x</pre>'),
      '<pre class="language-bash">x</pre>',
    );
  });

  it('keeps language-typescript alongside language-ts (real gap found live, both are aliases now)', () => {
    assert.equal(
      sanitizeHtml('<code class="language-typescript">x</code>'),
      '<code class="language-typescript">x</code>',
    );
  });

  it('keeps an allowed callout class on blockquote', () => {
    assert.equal(
      sanitizeHtml('<blockquote class="callout-warning">x</blockquote>'),
      '<blockquote class="callout-warning">x</blockquote>',
    );
  });

  it('strips an unrecognized class value', () => {
    assert.equal(sanitizeHtml('<code class="made-up-class">x</code>'), '<code>x</code>');
  });

  it('rejects cross-tag contamination: a code-language class on blockquote', () => {
    assert.equal(sanitizeHtml('<blockquote class="language-ts">x</blockquote>'), '<blockquote>x</blockquote>');
  });

  it('rejects cross-tag contamination: a callout class on code', () => {
    assert.equal(sanitizeHtml('<code class="callout-danger">x</code>'), '<code>x</code>');
  });

  it('strips class entirely on tags with no class vocabulary at all', () => {
    assert.equal(sanitizeHtml('<p class="language-ts">x</p>'), '<p>x</p>');
  });

  it('keeps an allowed card class', () => {
    assert.equal(
      sanitizeHtml('<card class="card-featured">x</card>'),
      '<card class="card-featured">x</card>',
    );
  });
});

describe('sanitizeHtml — table vocabulary', () => {
  it('keeps every table tag', () => {
    const html = '<table><thead><tr><th scope="col">H</th></tr></thead><tbody><tr><td>d</td></tr></tbody></table>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps scope="col" and scope="row" on th', () => {
    // A bare <tr> child of <table> gets auto-wrapped in <tbody> by the
    // underlying HTML parser (standard parsing behavior, not a sanitizer
    // decision) — fixtures use explicit <tbody> to avoid asserting against
    // that normalization.
    assert.equal(
      sanitizeHtml('<table><tbody><tr><th scope="col">x</th></tr></tbody></table>'),
      '<table><tbody><tr><th scope="col">x</th></tr></tbody></table>',
    );
    assert.equal(
      sanitizeHtml('<table><tbody><tr><th scope="row">x</th></tr></tbody></table>'),
      '<table><tbody><tr><th scope="row">x</th></tr></tbody></table>',
    );
  });

  it('strips an unrecognized scope value', () => {
    assert.equal(
      sanitizeHtml('<table><tbody><tr><th scope="bogus">x</th></tr></tbody></table>'),
      '<table><tbody><tr><th>x</th></tr></tbody></table>',
    );
  });

  it('strips scope on td (only th carries it)', () => {
    assert.equal(
      sanitizeHtml('<table><tbody><tr><td scope="col">x</td></tr></tbody></table>'),
      '<table><tbody><tr><td>x</td></tr></tbody></table>',
    );
  });
});

describe('findImagesWithoutAlt', () => {
  it('returns the src of images missing alt entirely', () => {
    assert.deepEqual(findImagesWithoutAlt('<img src="a.png">'), ['a.png']);
  });

  it('returns the src of images with empty alt', () => {
    assert.deepEqual(findImagesWithoutAlt('<img src="a.png" alt="">'), ['a.png']);
  });

  it('returns the src of images with whitespace-only alt', () => {
    assert.deepEqual(findImagesWithoutAlt('<img src="a.png" alt="   ">'), ['a.png']);
  });

  it('returns an empty array when every image has real alt text', () => {
    assert.deepEqual(findImagesWithoutAlt('<img src="a.png" alt="a description">'), []);
  });

  it('returns an empty array for content with no images', () => {
    assert.deepEqual(findImagesWithoutAlt('<p>no images here</p>'), []);
  });

  it('reports each offending image independently', () => {
    assert.deepEqual(
      findImagesWithoutAlt('<img src="a.png" alt="good"><img src="b.png"><img src="c.png" alt="">'),
      ['b.png', 'c.png'],
    );
  });
});
