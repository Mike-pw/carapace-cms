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

describe('sanitizeHtml — grid + span', () => {
  it('keeps every valid grid columns value', () => {
    for (const columns of ['2', '3', '4', 'auto-fit']) {
      const html = `<grid columns="${columns}"><card>a</card></grid>`;
      assert.equal(sanitizeHtml(html), html);
    }
  });

  it('strips an invalid grid columns value, keeping the element', () => {
    assert.equal(sanitizeHtml('<grid columns="5"><card>a</card></grid>'), '<grid><card>a</card></grid>');
  });

  it('keeps grid gap/reveal/id/hidden/filter, same as stack/wrap', () => {
    const html = '<grid columns="3" gap="lg" reveal="fade" id="x" hidden="" filter><card>a</card></grid>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps every valid span value on card and column', () => {
    for (const span of ['2', '3', '4']) {
      assert.equal(sanitizeHtml(`<card span="${span}">a</card>`), `<card span="${span}">a</card>`);
      assert.equal(sanitizeHtml(`<column span="${span}">a</column>`), `<column span="${span}">a</column>`);
    }
  });

  it('strips an invalid span value, keeping the element', () => {
    assert.equal(sanitizeHtml('<card span="5">a</card>'), '<card>a</card>');
    assert.equal(sanitizeHtml('<column span="1">a</column>'), '<column>a</column>');
  });

  it('allows a real grid of cards, some spanning multiple columns', () => {
    const html = '<grid columns="auto-fit" gap="md"><card>One</card><card span="2">Wide</card><card>Three</card></grid>';
    assert.equal(sanitizeHtml(html), html);
  });
});

describe('sanitizeHtml — badge', () => {
  it('keeps every valid badge class', () => {
    for (const cls of ['badge-info', 'badge-warning', 'badge-danger', 'badge-success']) {
      const html = `<badge class="${cls}">Active</badge>`;
      assert.equal(sanitizeHtml(html), html);
    }
  });

  it('keeps a plain badge with no class', () => {
    const html = '<badge>Active</badge>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips an invalid badge class, keeping the element', () => {
    assert.equal(sanitizeHtml('<badge class="badge-huge">Active</badge>'), '<badge>Active</badge>');
  });
});

describe('sanitizeHtml — avatar', () => {
  it('keeps a valid avatar with src/alt/size', () => {
    const html = '<avatar src="jane.jpg" alt="Jane Doe" size="lg"></avatar>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('drops the whole element when src is missing', () => {
    assert.equal(sanitizeHtml('<avatar alt="Jane Doe"></avatar>'), '');
  });

  it('drops the whole element when alt is missing or blank', () => {
    assert.equal(sanitizeHtml('<avatar src="jane.jpg"></avatar>'), '');
    assert.equal(sanitizeHtml('<avatar src="jane.jpg" alt="   "></avatar>'), '');
  });

  it('strips an invalid size, keeping the element', () => {
    assert.equal(
      sanitizeHtml('<avatar src="jane.jpg" alt="Jane Doe" size="huge"></avatar>'),
      '<avatar src="jane.jpg" alt="Jane Doe"></avatar>',
    );
  });
});

describe('sanitizeHtml — sticky (stack/section only)', () => {
  it('keeps sticky on stack and section', () => {
    assert.equal(sanitizeHtml('<stack sticky="top"><p>a</p></stack>'), '<stack sticky="top"><p>a</p></stack>');
    assert.equal(sanitizeHtml('<section width="standard" sticky="bottom"><p>a</p></section>'), '<section width="standard" sticky="bottom"><p>a</p></section>');
  });

  it('strips an invalid sticky value, keeping the element', () => {
    assert.equal(sanitizeHtml('<stack sticky="left"><p>a</p></stack>'), '<stack><p>a</p></stack>');
  });

  it('strips sticky on wrap/card/column/grid — not a valid attribute there', () => {
    assert.equal(sanitizeHtml('<wrap sticky="top"><p>a</p></wrap>'), '<wrap><p>a</p></wrap>');
    assert.equal(sanitizeHtml('<card sticky="top">a</card>'), '<card>a</card>');
  });
});

describe('sanitizeHtml — section background', () => {
  it('keeps background on section', () => {
    assert.equal(
      sanitizeHtml('<section width="full-bleed" background="hero.jpg"><h1>a</h1></section>'),
      '<section width="full-bleed" background="hero.jpg"><h1>a</h1></section>',
    );
  });

  it('strips background on stack/wrap/card/column — not a valid attribute there', () => {
    assert.equal(sanitizeHtml('<stack background="hero.jpg"><p>a</p></stack>'), '<stack><p>a</p></stack>');
    assert.equal(sanitizeHtml('<card background="hero.jpg">a</card>'), '<card>a</card>');
  });

  it('strips an unsafe background scheme, keeping the element', () => {
    assert.equal(
      sanitizeHtml('<section width="standard" background="javascript:alert(1)"><p>a</p></section>'),
      '<section width="standard"><p>a</p></section>',
    );
  });
});

describe('sanitizeHtml — caption', () => {
  it('keeps a real table caption', () => {
    const html = '<table><caption>Pricing tiers</caption><tr><td>a</td></tr></table>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips any attribute written on caption — no attribute vocabulary of its own', () => {
    assert.equal(sanitizeHtml('<caption class="whatever">Pricing tiers</caption>'), '<caption>Pricing tiers</caption>');
  });
});

describe('sanitizeHtml — reveal attribute (fade/slide-on-scroll)', () => {
  it('keeps every valid reveal value on stack/wrap/card/column/section', () => {
    for (const value of ['fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right']) {
      assert.equal(sanitizeHtml(`<stack reveal="${value}"><p>a</p></stack>`), `<stack reveal="${value}"><p>a</p></stack>`);
      assert.equal(sanitizeHtml(`<wrap reveal="${value}"><p>a</p></wrap>`), `<wrap reveal="${value}"><p>a</p></wrap>`);
      assert.equal(sanitizeHtml(`<card reveal="${value}"><p>a</p></card>`), `<card reveal="${value}"><p>a</p></card>`);
      assert.equal(
        sanitizeHtml(`<column width="half" reveal="${value}"><p>a</p></column>`),
        `<column width="half" reveal="${value}"><p>a</p></column>`,
      );
      assert.equal(
        sanitizeHtml(`<section width="standard" reveal="${value}"><p>a</p></section>`),
        `<section width="standard" reveal="${value}"><p>a</p></section>`,
      );
    }
  });

  it('strips an invalid reveal value, keeping the element and its children', () => {
    assert.equal(sanitizeHtml('<stack reveal="spin"><p>a</p></stack>'), '<stack><p>a</p></stack>');
  });

  it('rejects reveal on carousel — not one of the primitives it was wired onto', () => {
    assert.equal(sanitizeHtml('<carousel reveal="fade"><p>a</p></carousel>'), '<carousel><p>a</p></carousel>');
  });

  it('combines with stack\'s other attributes without interference', () => {
    const html = '<stack direction="row" gap="lg" reveal="slide-up"><p>a</p></stack>';
    assert.equal(sanitizeHtml(html), html);
  });
});

describe('sanitizeHtml — counter (general animated-number ticker)', () => {
  it('keeps a valid counter with just a target', () => {
    const html = '<counter target="1200">Happy Users</counter>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps a valid counter with from/speed/format/loop/autoplay all set', () => {
    const html = '<counter from="10" target="0" speed="fast" format="comma" loop autoplay>Loading</counter>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('drops the whole element when target is missing or not a plain non-negative integer', () => {
    for (const html of ['<counter>No target</counter>', '<counter target="-5">x</counter>', '<counter target="12.5">x</counter>', '<counter target="abc">x</counter>']) {
      assert.equal(sanitizeHtml(html), '');
    }
  });

  it('drops the whole element when from is present but invalid, even though target is valid', () => {
    assert.equal(sanitizeHtml('<counter from="abc" target="100">x</counter>'), '');
  });

  it('strips only an invalid speed or format value, keeping the element', () => {
    assert.equal(sanitizeHtml('<counter target="10" speed="turbo">x</counter>'), '<counter target="10">x</counter>');
    assert.equal(sanitizeHtml('<counter target="10" format="scientific">x</counter>'), '<counter target="10">x</counter>');
  });

  it('keeps loop/autoplay as bare boolean attributes', () => {
    const html = '<counter target="10" loop autoplay>x</counter>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps a valid counter using until (date-only) instead of target', () => {
    const html = '<counter until="2027-01-01">Launch</counter>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps a valid counter using until with a full datetime and timezone offset', () => {
    const html = '<counter until="2027-01-01T09:00:00-05:00">Launch</counter>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps a valid counter using until with a full datetime and Z', () => {
    const html = '<counter until="2027-01-01T09:00:00Z">Launch</counter>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps a valid counter using until with milliseconds — the real Date.toISOString() shape', () => {
    const html = '<counter until="2027-01-01T09:00:00.000Z">Launch</counter>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('until alone is valid — target is not required when until is present', () => {
    const html = '<counter until="2027-01-01">Launch</counter>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('drops the whole element when until is present but not a real date', () => {
    for (const html of ['<counter until="not-a-date">x</counter>', '<counter until="2027-13-40">x</counter>', '<counter until="27-01-01">x</counter>']) {
      assert.equal(sanitizeHtml(html), '');
    }
  });

  it('until takes priority — target/from/loop/format stay allowed alongside it, not stripped', () => {
    const html = '<counter until="2027-01-01" target="100" from="0" loop format="comma">Launch</counter>';
    assert.equal(sanitizeHtml(html), html);
  });
});

describe('sanitizeHtml — id/hidden (toggle/select-option target containers)', () => {
  it('keeps a valid lowercase-kebab id on stack/wrap/card/column/section', () => {
    assert.equal(sanitizeHtml('<card id="pricing-panel"><p>a</p></card>'), '<card id="pricing-panel"><p>a</p></card>');
    assert.equal(sanitizeHtml('<stack id="x"><p>a</p></stack>'), '<stack id="x"><p>a</p></stack>');
    assert.equal(sanitizeHtml('<wrap id="x"><p>a</p></wrap>'), '<wrap id="x"><p>a</p></wrap>');
    assert.equal(
      sanitizeHtml('<column width="half" id="x"><p>a</p></column>'),
      '<column width="half" id="x"><p>a</p></column>',
    );
    assert.equal(
      sanitizeHtml('<section width="standard" id="x"><p>a</p></section>'),
      '<section width="standard" id="x"><p>a</p></section>',
    );
  });

  it('strips an invalid id (uppercase, leading digit, spaces), keeping the element', () => {
    for (const id of ['Pricing', '1x', 'has space', '']) {
      assert.equal(sanitizeHtml(`<card id="${id}"><p>a</p></card>`), '<card><p>a</p></card>');
    }
  });

  it('rejects id on carousel — not one of the primitives it was wired onto', () => {
    assert.equal(sanitizeHtml('<carousel id="x"><p>a</p></carousel>'), '<carousel><p>a</p></carousel>');
  });

  it('keeps hidden on card — serialized as hidden="" (sanitize-html\'s own empty-attribute form), functionally identical to bare hidden', () => {
    assert.equal(sanitizeHtml('<card hidden><p>a</p></card>'), '<card hidden=""><p>a</p></card>');
  });
});

describe('sanitizeHtml — toggle (general boolean state)', () => {
  it('keeps a bare toggle with no attributes', () => {
    const html = '<toggle>Like</toggle>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps a toggle with a valid target/remember/open', () => {
    const html = '<toggle target="#panel-1" remember="panel-1-open" open>Read more</toggle>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps copy/share/print/scroll as bare boolean attributes', () => {
    assert.equal(sanitizeHtml('<toggle copy>Copy</toggle>'), '<toggle copy>Copy</toggle>');
    assert.equal(sanitizeHtml('<toggle share>Share</toggle>'), '<toggle share>Share</toggle>');
    assert.equal(sanitizeHtml('<toggle print>Print</toggle>'), '<toggle print>Print</toggle>');
    assert.equal(sanitizeHtml('<toggle scroll>Back to top</toggle>'), '<toggle scroll>Back to top</toggle>');
  });

  it('keeps scroll combined with a valid target', () => {
    const html = '<toggle target="#section-2" scroll>Jump to section 2</toggle>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips an invalid target (missing #, uppercase, spaces), keeping the element', () => {
    for (const target of ['panel-1', '#Panel', '#has space']) {
      assert.equal(sanitizeHtml(`<toggle target="${target}">x</toggle>`), '<toggle>x</toggle>');
    }
  });

  it('strips an invalid remember key, keeping the element', () => {
    assert.equal(sanitizeHtml('<toggle remember="Not Valid!">x</toggle>'), '<toggle>x</toggle>');
  });

  it('keeps next/previous as bare boolean attributes, alone or combined with a valid target', () => {
    assert.equal(sanitizeHtml('<toggle next>Next</toggle>'), '<toggle next>Next</toggle>');
    assert.equal(sanitizeHtml('<toggle previous>Previous</toggle>'), '<toggle previous>Previous</toggle>');
    const html = '<toggle target="#slides" next>Next</toggle>';
    assert.equal(sanitizeHtml(html), html);
  });
});

describe('sanitizeHtml — select-group / select-option (one-of-many state)', () => {
  it('keeps a select-group of select-options with target/open/remember', () => {
    const html =
      '<select-group remember="pricing"><select-option target="#monthly" open>Monthly</select-option><select-option target="#yearly">Yearly</select-option></select-group>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps a select-group with no target on its options (e.g. plain filter pills)', () => {
    const html = '<select-group><select-option open>All</select-option><select-option>Active</select-option></select-group>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips an invalid target on select-option, keeping the element', () => {
    assert.equal(
      sanitizeHtml('<select-group><select-option target="bad ref">x</select-option></select-group>'),
      '<select-group><select-option>x</select-option></select-group>',
    );
  });

  it('strips an invalid remember key on select-group, keeping the element', () => {
    assert.equal(
      sanitizeHtml('<select-group remember="Not Valid!"><select-option>x</select-option></select-group>'),
      '<select-group><select-option>x</select-option></select-group>',
    );
  });

  it('keeps a select-group id, autoplay, and a valid interval — the carousel-advance target shape', () => {
    const html = '<select-group id="hero-slides" autoplay interval="fast"><select-option open>One</select-option><select-option>Two</select-option></select-group>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips an invalid select-group id, keeping the element', () => {
    assert.equal(
      sanitizeHtml('<select-group id="Not Valid!"><select-option>x</select-option></select-group>'),
      '<select-group><select-option>x</select-option></select-group>',
    );
  });

  it('strips an invalid interval value on select-group, keeping the element', () => {
    assert.equal(
      sanitizeHtml('<select-group autoplay interval="lightning"><select-option>x</select-option></select-group>'),
      '<select-group autoplay><select-option>x</select-option></select-group>',
    );
  });
});

describe('sanitizeHtml — marquee-strip (continuous auto-scroll)', () => {
  it('keeps a bare marquee-strip with children', () => {
    const html = '<marquee-strip><img src="a.png" alt="a"><img src="b.png" alt="b"></marquee-strip>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps every valid speed/direction combination', () => {
    for (const speed of ['slow', 'normal', 'fast']) {
      for (const direction of ['left', 'right']) {
        const html = `<marquee-strip speed="${speed}" direction="${direction}"><p>a</p></marquee-strip>`;
        assert.equal(sanitizeHtml(html), html);
      }
    }
  });

  it('keeps pause-on-hover as a bare boolean attribute', () => {
    const html = '<marquee-strip pause-on-hover><p>a</p></marquee-strip>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips only an invalid speed or direction value, keeping the element', () => {
    assert.equal(sanitizeHtml('<marquee-strip speed="turbo"><p>a</p></marquee-strip>'), '<marquee-strip><p>a</p></marquee-strip>');
    assert.equal(sanitizeHtml('<marquee-strip direction="up"><p>a</p></marquee-strip>'), '<marquee-strip><p>a</p></marquee-strip>');
  });
});

describe('sanitizeHtml — image-compare (before/after slider)', () => {
  it('keeps a fully-valid image-compare unchanged', () => {
    const html = '<image-compare before-src="a.jpg" before-alt="Before" after-src="b.jpg" after-alt="After"></image-compare>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('drops the whole element when any of the four required attributes is missing', () => {
    for (const html of [
      '<image-compare before-alt="Before" after-src="b.jpg" after-alt="After"></image-compare>',
      '<image-compare before-src="a.jpg" after-src="b.jpg" after-alt="After"></image-compare>',
      '<image-compare before-src="a.jpg" before-alt="Before" after-alt="After"></image-compare>',
      '<image-compare before-src="a.jpg" before-alt="Before" after-src="b.jpg"></image-compare>',
    ]) {
      assert.equal(sanitizeHtml(html), '');
    }
  });

  it('drops the whole element when alt text is blank', () => {
    assert.equal(
      sanitizeHtml('<image-compare before-src="a.jpg" before-alt="   " after-src="b.jpg" after-alt="After"></image-compare>'),
      '',
    );
  });

  it('accepts a relative or https before-src/after-src', () => {
    const html = '<image-compare before-src="/a.jpg" before-alt="Before" after-src="https://example.com/b.jpg" after-alt="After"></image-compare>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('drops the whole element when before-src or after-src uses a disallowed scheme', () => {
    assert.equal(
      sanitizeHtml('<image-compare before-src="javascript:alert(1)" before-alt="Before" after-src="b.jpg" after-alt="After"></image-compare>'),
      '',
    );
  });
});

describe('sanitizeHtml — contact-form / form-field', () => {
  it('keeps a valid contact-form with text/email/textarea/select/hidden fields unchanged', () => {
    const html =
      '<contact-form>' +
      '<form-field type="text" name="name" required>Your name</form-field>' +
      '<form-field type="email" name="email" required>Your email</form-field>' +
      '<form-field type="textarea" name="message">Message</form-field>' +
      '<form-field type="select" name="topic" options="Sales, Support">Topic</form-field>' +
      '<form-field type="hidden" name="source" value="landing-page"></form-field>' +
      '</contact-form>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps a valid access-key override on contact-form', () => {
    const html = '<contact-form access-key="abc-123"><form-field type="text" name="name">Name</form-field></contact-form>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('drops a form-field with a type outside the enumerated vocabulary', () => {
    assert.equal(sanitizeHtml('<contact-form><form-field type="color" name="favorite"></form-field></contact-form>'), '<contact-form></contact-form>');
  });

  it('drops a form-field with a missing or invalid name', () => {
    for (const html of [
      '<contact-form><form-field type="text"></form-field></contact-form>',
      '<contact-form><form-field type="text" name="Has Spaces"></form-field></contact-form>',
      '<contact-form><form-field type="text" name="1starts-with-digit"></form-field></contact-form>',
    ]) {
      assert.equal(sanitizeHtml(html), '<contact-form></contact-form>');
    }
  });

  it('drops a select field with no options', () => {
    assert.equal(sanitizeHtml('<contact-form><form-field type="select" name="topic"></form-field></contact-form>'), '<contact-form></contact-form>');
  });

  it('drops a hidden field with no value', () => {
    assert.equal(sanitizeHtml('<contact-form><form-field type="hidden" name="source"></form-field></contact-form>'), '<contact-form></contact-form>');
  });

  it('strips real <form>/<input>/<select>/<textarea> even inside a contact-form — the reserved tags are the only door', () => {
    const html = '<contact-form><form><input type="text" name="x"></form></contact-form>';
    assert.equal(sanitizeHtml(html), '<contact-form></contact-form>');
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

describe('sanitizeHtml — icon', () => {
  it('keeps a valid icon with a real Lucide name unchanged', () => {
    const html = '<icon name="arrow-right"></icon>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps size and label when present', () => {
    const html = '<icon name="heart" size="lg" label="Like this post"></icon>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('drops the whole element when name is not a real Lucide icon', () => {
    assert.equal(sanitizeHtml('<icon name="not-a-real-icon"></icon>'), '');
  });

  it('drops the whole element when name is missing', () => {
    assert.equal(sanitizeHtml('<icon size="lg"></icon>'), '');
  });

  it('strips an invalid size value but keeps the element', () => {
    assert.equal(sanitizeHtml('<icon name="heart" size="huge"></icon>'), '<icon name="heart"></icon>');
  });

  it('rejects a raw class attribute — icon has no class vocabulary', () => {
    assert.equal(sanitizeHtml('<icon name="heart" class="foo"></icon>'), '<icon name="heart"></icon>');
  });
});

describe('sanitizeHtml — filter/search (filter/category/filter-value/filter-search)', () => {
  it('keeps a valid filter-marked wrap with categorized cards unchanged', () => {
    const html = '<wrap filter><card category="design">A</card><card category="engineering">B</card></wrap>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('keeps filter on stack too', () => {
    const html = '<stack filter><card category="design">A</card></stack>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips an invalid category value but keeps the card', () => {
    assert.equal(sanitizeHtml('<card category="Not Valid!">A</card>'), '<card>A</card>');
  });

  it('keeps a valid filter-search pointing at a real target', () => {
    const html = '<filter-search target="#products">Search products</filter-search>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('drops filter-search entirely when target is missing', () => {
    assert.equal(sanitizeHtml('<filter-search>Search</filter-search>'), '');
  });

  it('drops filter-search entirely when target is malformed', () => {
    assert.equal(sanitizeHtml('<filter-search target="not-a-ref">Search</filter-search>'), '');
  });

  it('keeps select-option filter-value alongside target', () => {
    const html = '<select-group><select-option target="#products" filter-value="design">Design</select-option></select-group>';
    assert.equal(sanitizeHtml(html), html);
  });

  it('strips an invalid filter-value but keeps the option', () => {
    assert.equal(
      sanitizeHtml('<select-group><select-option target="#products" filter-value="Not Valid!">Design</select-option></select-group>'),
      '<select-group><select-option target="#products">Design</select-option></select-group>',
    );
  });

  it('allows a select-option with target and no filter-value — the reset/show-all pill', () => {
    const html = '<select-group><select-option target="#products">All</select-option></select-group>';
    assert.equal(sanitizeHtml(html), html);
  });
});
