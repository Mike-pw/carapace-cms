import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ContentValidationError } from './content-validation.ts';
import { DEFAULT_NAV, assertValidNavUpdate, resolveNav, mergeNavUpdate, resolveNavHref, resolveNavItemHref } from './nav.ts';

describe('assertValidNavUpdate', () => {
  it('accepts a real partial update (items only)', () => {
    assert.doesNotThrow(() => assertValidNavUpdate({ items: [{ label: 'About', href: '/about/' }] }));
  });

  it('accepts a real partial update (cta only)', () => {
    assert.doesNotThrow(() => assertValidNavUpdate({ cta: { label: 'Get Started', href: '/docs/' } }));
  });

  it('accepts a site-relative href and an https:// href', () => {
    assert.doesNotThrow(() => assertValidNavUpdate({ items: [{ label: 'A', href: '/a/' }, { label: 'B', href: 'https://example.com/b' }] }));
  });

  it('rejects an unknown top-level field', () => {
    assert.throws(() => assertValidNavUpdate({ links: [] }), ContentValidationError);
  });

  it('rejects a non-array items', () => {
    assert.throws(() => assertValidNavUpdate({ items: { label: 'About', href: '/about/' } }), ContentValidationError);
  });

  it('rejects an item missing label or href', () => {
    assert.throws(() => assertValidNavUpdate({ items: [{ href: '/about/' }] }), ContentValidationError);
    assert.throws(() => assertValidNavUpdate({ items: [{ label: 'About' }] }), ContentValidationError);
  });

  it('rejects an item with an unknown field', () => {
    assert.throws(() => assertValidNavUpdate({ items: [{ label: 'About', href: '/about/', icon: 'star' }] }), ContentValidationError);
  });

  it('rejects an unsafe href (javascript:, data:, mailto:)', () => {
    for (const href of ['javascript:alert(1)', 'data:text/html,x', 'mailto:x@example.com']) {
      assert.throws(() => assertValidNavUpdate({ items: [{ label: 'X', href }] }), ContentValidationError);
    }
  });

  it('rejects a non-object update', () => {
    assert.throws(() => assertValidNavUpdate('nope'), ContentValidationError);
    assert.throws(() => assertValidNavUpdate(null), ContentValidationError);
  });
});

describe('assertValidNavUpdate — group items (dropdown/grouping, 2026-07-30)', () => {
  it('accepts a group item (label + items) alongside plain leaves', () => {
    assert.doesNotThrow(() =>
      assertValidNavUpdate({
        items: [
          { label: 'About', href: '/about/' },
          { label: 'Resources', items: [{ label: 'Blog', href: '/blog/' }, { label: 'Docs', href: '/docs/' }] },
        ],
      }),
    );
  });

  it('accepts nested groups, no depth cap', () => {
    assert.doesNotThrow(() =>
      assertValidNavUpdate({
        items: [
          {
            label: 'Company',
            items: [{ label: 'Team', items: [{ label: 'Leadership', href: '/team/leadership/' }] }],
          },
        ],
      }),
    );
  });

  it('rejects an item with both href and items', () => {
    assert.throws(
      () => assertValidNavUpdate({ items: [{ label: 'X', href: '/x/', items: [{ label: 'Y', href: '/y/' }] }] }),
      ContentValidationError,
    );
  });

  it('rejects an item with neither href nor items', () => {
    assert.throws(() => assertValidNavUpdate({ items: [{ label: 'X' }] }), ContentValidationError);
  });

  it('rejects a group with an empty items array', () => {
    assert.throws(() => assertValidNavUpdate({ items: [{ label: 'Empty', items: [] }] }), ContentValidationError);
  });

  it('rejects an invalid leaf nested inside a group', () => {
    assert.throws(
      () => assertValidNavUpdate({ items: [{ label: 'Group', items: [{ label: 'Bad', href: 'javascript:alert(1)' }] }] }),
      ContentValidationError,
    );
  });

  it('rejects cta as a group — the call to action must stay a single link', () => {
    assert.throws(
      () => assertValidNavUpdate({ cta: { label: 'Explore', items: [{ label: 'Docs', href: '/docs/' }] } }),
      ContentValidationError,
    );
  });
});

describe('resolveNav', () => {
  it('returns exactly the defaults when nothing is stored', () => {
    assert.deepEqual(resolveNav(null), DEFAULT_NAV);
  });

  it('replaces items wholesale when stored, leaving cta at its default', () => {
    const customItems = [{ label: 'Home', href: '/' }];
    const resolved = resolveNav({ items: customItems });
    assert.deepEqual(resolved.items, customItems);
    assert.deepEqual(resolved.cta, DEFAULT_NAV.cta);
  });

  it('replaces cta wholesale when stored, leaving items at their default', () => {
    const customCta = { label: 'Try it', href: '/try/' };
    const resolved = resolveNav({ cta: customCta });
    assert.deepEqual(resolved.cta, customCta);
    assert.deepEqual(resolved.items, DEFAULT_NAV.items);
  });
});

describe('mergeNavUpdate', () => {
  it('accumulates a cta update without dropping a previously stored items override', () => {
    const stored = { items: [{ label: 'Home', href: '/' }] };
    const merged = mergeNavUpdate(stored, { cta: { label: 'Try it', href: '/try/' } });
    assert.deepEqual(merged.items, stored.items);
    assert.deepEqual(merged.cta, { label: 'Try it', href: '/try/' });
  });

  it('starts fresh when nothing was stored yet', () => {
    const merged = mergeNavUpdate(null, { items: [{ label: 'Home', href: '/' }] });
    assert.deepEqual(merged, { items: [{ label: 'Home', href: '/' }] });
  });

  it('replaces (not appends to) a previously stored items list', () => {
    const stored = { items: [{ label: 'Home', href: '/' }, { label: 'Old', href: '/old/' }] };
    const merged = mergeNavUpdate(stored, { items: [{ label: 'New', href: '/new/' }] });
    assert.deepEqual(merged.items, [{ label: 'New', href: '/new/' }]);
  });
});

describe('resolveNavHref', () => {
  it('substitutes docsLandingPath for the literal default placeholder', () => {
    assert.equal(resolveNavHref('/docs/', '/docs/getting-started/'), '/docs/getting-started/');
  });

  it('falls back to the literal default when no docsLandingPath is known', () => {
    assert.equal(resolveNavHref('/docs/', undefined), '/docs/');
  });

  it('leaves a deliberately different href untouched', () => {
    assert.equal(resolveNavHref('/about/', '/docs/getting-started/'), '/about/');
  });
});

describe('resolveNavItemHref', () => {
  it('resolves a leaf the same way resolveNavHref does', () => {
    const resolved = resolveNavItemHref({ label: 'Docs', href: '/docs/' }, '/docs/getting-started/');
    assert.deepEqual(resolved, { label: 'Docs', href: '/docs/getting-started/' });
  });

  it('recurses into a group, resolving every descendant leaf', () => {
    const item = {
      label: 'Resources',
      items: [
        { label: 'Docs', href: '/docs/' },
        { label: 'More', items: [{ label: 'Docs again', href: '/docs/' }] },
      ],
    };
    const resolved = resolveNavItemHref(item, '/docs/getting-started/');
    assert.deepEqual(resolved, {
      label: 'Resources',
      items: [
        { label: 'Docs', href: '/docs/getting-started/' },
        { label: 'More', items: [{ label: 'Docs again', href: '/docs/getting-started/' }] },
      ],
    });
  });
});
