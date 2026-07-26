import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { describeComponents } from './components.ts';

describe('describeComponents', () => {
  it('lists video-embed plus every layout primitive', () => {
    const components = describeComponents();
    assert.deepEqual(
      Object.keys(components).sort(),
      ['card', 'carousel', 'column', 'section', 'stack', 'video-embed', 'wrap'],
    );
  });

  it('each entry\'s tag matches its key, and its example actually uses that tag', () => {
    const components = describeComponents();
    for (const [key, component] of Object.entries(components)) {
      assert.equal(component.tag, key);
      assert.match(component.example, new RegExp(`<${key}[ >]`));
    }
  });

  it("card takes only its one optional enumerated 'class' variant; no structural attributes like every other layout primitive has", () => {
    const { card, stack, wrap, carousel, column, section } = describeComponents();
    assert.deepEqual(
      card.attributes.map((a) => a.name),
      ['class'],
    );
    assert.equal(card.attributes[0].required, false);
    for (const c of [stack, wrap, carousel, column, section]) {
      assert.ok(c.attributes.length > 0);
    }
  });

  it('column and section require their width attribute; stack/wrap/carousel gap is optional', () => {
    const { stack, wrap, carousel, column, section } = describeComponents();
    assert.equal(column.attributes.find((a) => a.name === 'width')?.required, true);
    assert.equal(section.attributes.find((a) => a.name === 'width')?.required, true);
    for (const c of [stack, wrap, carousel]) {
      assert.equal(c.attributes.find((a) => a.name === 'gap')?.required, false);
    }
  });
});
