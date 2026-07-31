import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { describeComponents } from './components.ts';

describe('describeComponents', () => {
  it('lists video-embed, every layout primitive, and every JS-behavior primitive', () => {
    const components = describeComponents();
    assert.deepEqual(
      Object.keys(components).sort(),
      [
        'avatar', 'badge', 'card', 'carousel', 'column', 'contact-form', 'counter', 'filter-search', 'form-field', 'grid', 'icon', 'image-compare', 'marquee-strip',
        'section', 'select-group', 'select-option', 'stack', 'toggle', 'video-embed', 'wrap',
      ],
    );
  });

  it('each entry\'s tag matches its key, and its example actually uses that tag', () => {
    const components = describeComponents();
    for (const [key, component] of Object.entries(components)) {
      assert.equal(component.tag, key);
      assert.match(component.example, new RegExp(`<${key}[ >]`));
    }
  });

  it("card takes only its one optional enumerated 'class' variant plus reveal/id/hidden/category/span; no other structural attributes like every other layout primitive has", () => {
    const { card, stack, wrap, carousel, column, section } = describeComponents();
    assert.deepEqual(
      card.attributes.map((a) => a.name),
      ['class', 'reveal', 'id', 'hidden', 'category', 'span'],
    );
    assert.equal(card.attributes[0].required, false);
    for (const c of [stack, wrap, carousel, column, section]) {
      assert.ok(c.attributes.length > 0);
    }
  });

  it('id/hidden are optional wherever they appear, and absent from carousel (same as reveal)', () => {
    const { stack, wrap, card, column, section, carousel, grid } = describeComponents();
    for (const c of [stack, wrap, card, column, section, grid]) {
      assert.equal(c.attributes.find((a) => a.name === 'id')?.required, false);
      assert.equal(c.attributes.find((a) => a.name === 'hidden')?.required, false);
    }
    assert.equal(carousel.attributes.find((a) => a.name === 'id'), undefined);
    assert.equal(carousel.attributes.find((a) => a.name === 'hidden'), undefined);
  });

  it('toggle: target/remember/open/copy/share/print/scroll/next/previous are all optional', () => {
    const { toggle } = describeComponents();
    for (const name of ['target', 'remember', 'open', 'copy', 'share', 'print', 'scroll', 'next', 'previous']) {
      assert.equal(toggle.attributes.find((a) => a.name === name)?.required, false);
    }
  });

  it('select-group takes remember/id/autoplay/interval, all optional; select-option takes target/open/filter-value, all optional', () => {
    const { 'select-group': selectGroup, 'select-option': selectOption } = describeComponents();
    assert.deepEqual(
      selectGroup.attributes.map((a) => a.name),
      ['remember', 'id', 'autoplay', 'interval'],
    );
    for (const a of selectGroup.attributes) assert.equal(a.required, false);
    assert.deepEqual(
      selectOption.attributes.map((a) => a.name),
      ['target', 'open', 'filter-value'],
    );
    for (const a of selectOption.attributes) assert.equal(a.required, false);
  });

  it('column and section require their width attribute; stack/wrap/carousel gap is optional', () => {
    const { stack, wrap, carousel, column, section } = describeComponents();
    assert.equal(column.attributes.find((a) => a.name === 'width')?.required, true);
    assert.equal(section.attributes.find((a) => a.name === 'width')?.required, true);
    for (const c of [stack, wrap, carousel]) {
      assert.equal(c.attributes.find((a) => a.name === 'gap')?.required, false);
    }
  });

  it('grid requires columns, and takes the same gap/reveal/id/hidden/filter set as stack/wrap', () => {
    const { grid } = describeComponents();
    assert.equal(grid.attributes.find((a) => a.name === 'columns')?.required, true);
    for (const name of ['gap', 'reveal', 'id', 'hidden', 'filter']) {
      assert.equal(grid.attributes.find((a) => a.name === name)?.required, false);
    }
  });

  it('span is optional on both card and column', () => {
    const { card, column } = describeComponents();
    assert.equal(card.attributes.find((a) => a.name === 'span')?.required, false);
    assert.equal(column.attributes.find((a) => a.name === 'span')?.required, false);
  });

  it('reveal is optional wherever it appears, and absent from carousel', () => {
    const { stack, wrap, card, column, section, carousel, grid } = describeComponents();
    for (const c of [stack, wrap, card, column, section, grid]) {
      assert.equal(c.attributes.find((a) => a.name === 'reveal')?.required, false);
    }
    assert.equal(carousel.attributes.find((a) => a.name === 'reveal'), undefined);
  });

  it('marquee-strip: speed/direction/pause-on-hover are all optional', () => {
    const { 'marquee-strip': marqueeStrip } = describeComponents();
    for (const name of ['speed', 'direction', 'pause-on-hover']) {
      assert.equal(marqueeStrip.attributes.find((a) => a.name === name)?.required, false);
    }
  });

  it('image-compare: all four attributes are required, no others', () => {
    const { 'image-compare': imageCompare } = describeComponents();
    assert.deepEqual(
      imageCompare.attributes.map((a) => a.name),
      ['before-src', 'before-alt', 'after-src', 'after-alt'],
    );
    for (const a of imageCompare.attributes) assert.equal(a.required, true);
  });

  it('filter-search: target is its only attribute, and required', () => {
    const { 'filter-search': filterSearch } = describeComponents();
    assert.deepEqual(
      filterSearch.attributes.map((a) => a.name),
      ['target'],
    );
    assert.equal(filterSearch.attributes[0].required, true);
  });

  it('stack/wrap/grid gain an optional filter attribute; carousel/column/section do not', () => {
    const { stack, wrap, carousel, column, section, grid } = describeComponents();
    for (const c of [stack, wrap, grid]) {
      assert.equal(c.attributes.find((a) => a.name === 'filter')?.required, false);
    }
    for (const c of [carousel, column, section]) {
      assert.equal(c.attributes.find((a) => a.name === 'filter'), undefined);
    }
  });

  it('card category and select-option filter-value are both optional', () => {
    const { card, 'select-option': selectOption } = describeComponents();
    assert.equal(card.attributes.find((a) => a.name === 'category')?.required, false);
    assert.equal(selectOption.attributes.find((a) => a.name === 'filter-value')?.required, false);
  });

  it('counter gains an optional until attribute (real-date countdown mode) alongside target/from/speed/format/loop/autoplay', () => {
    const { counter } = describeComponents();
    assert.deepEqual(
      counter.attributes.map((a) => a.name),
      ['target', 'from', 'speed', 'format', 'loop', 'autoplay', 'until'],
    );
    for (const a of counter.attributes) assert.equal(a.required, false);
  });

  it('badge takes only an optional class attribute', () => {
    const { badge } = describeComponents();
    assert.deepEqual(badge.attributes.map((a) => a.name), ['class']);
    assert.equal(badge.attributes[0].required, false);
  });

  it('avatar requires src/alt, and takes an optional size', () => {
    const { avatar } = describeComponents();
    assert.equal(avatar.attributes.find((a) => a.name === 'src')?.required, true);
    assert.equal(avatar.attributes.find((a) => a.name === 'alt')?.required, true);
    assert.equal(avatar.attributes.find((a) => a.name === 'size')?.required, false);
  });

  it('sticky is optional on stack and section only', () => {
    const { stack, section, wrap, card, column, grid, carousel } = describeComponents();
    assert.equal(stack.attributes.find((a) => a.name === 'sticky')?.required, false);
    assert.equal(section.attributes.find((a) => a.name === 'sticky')?.required, false);
    for (const c of [wrap, card, column, grid, carousel]) {
      assert.equal(c.attributes.find((a) => a.name === 'sticky'), undefined);
    }
  });
});
