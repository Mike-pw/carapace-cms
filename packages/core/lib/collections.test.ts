import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ContentValidationError } from './content-validation.ts';
import { DEFAULT_COLLECTIONS, assertValidCollectionsUpdate, resolveCollections, mergeCollectionsUpdate } from './collections.ts';

const RESERVED = ['tokens', 'nav', 'collections', 'blog', 'docs', 'comparisons'];

describe('assertValidCollectionsUpdate', () => {
  it('accepts a real update', () => {
    assert.doesNotThrow(() =>
      assertValidCollectionsUpdate({ collections: [{ name: 'resources', displayName: 'Resources' }] }, RESERVED),
    );
  });

  it('accepts an empty list (removing every dynamic collection)', () => {
    assert.doesNotThrow(() => assertValidCollectionsUpdate({ collections: [] }, RESERVED));
  });

  it('rejects an unknown top-level field', () => {
    assert.throws(() => assertValidCollectionsUpdate({ items: [] }, RESERVED), ContentValidationError);
  });

  it('rejects a non-array collections', () => {
    assert.throws(
      () => assertValidCollectionsUpdate({ collections: { name: 'resources', displayName: 'Resources' } }, RESERVED),
      ContentValidationError,
    );
  });

  it('rejects an entry missing name or displayName', () => {
    assert.throws(() => assertValidCollectionsUpdate({ collections: [{ displayName: 'Resources' }] }, RESERVED), ContentValidationError);
    assert.throws(() => assertValidCollectionsUpdate({ collections: [{ name: 'resources' }] }, RESERVED), ContentValidationError);
  });

  it('rejects an entry with an unknown field', () => {
    assert.throws(
      () => assertValidCollectionsUpdate({ collections: [{ name: 'resources', displayName: 'Resources', icon: 'star' }] }, RESERVED),
      ContentValidationError,
    );
  });

  it('rejects a name that is not lowercase kebab-case', () => {
    for (const name of ['Resources', 'my_resources', 'resources!', '1resources', '-resources']) {
      assert.throws(
        () => assertValidCollectionsUpdate({ collections: [{ name, displayName: 'X' }] }, RESERVED),
        ContentValidationError,
        `expected "${name}" to be rejected`,
      );
    }
  });

  it('accepts a real lowercase-kebab-case name', () => {
    assert.doesNotThrow(() => assertValidCollectionsUpdate({ collections: [{ name: 'case-studies', displayName: 'Case Studies' }] }, RESERVED));
  });

  it('rejects a name colliding with a reserved/static collection name', () => {
    for (const name of RESERVED) {
      assert.throws(
        () => assertValidCollectionsUpdate({ collections: [{ name, displayName: 'X' }] }, RESERVED),
        ContentValidationError,
        `expected reserved name "${name}" to be rejected`,
      );
    }
  });

  it('rejects a duplicate name within the same update', () => {
    assert.throws(
      () =>
        assertValidCollectionsUpdate(
          { collections: [{ name: 'resources', displayName: 'A' }, { name: 'resources', displayName: 'B' }] },
          RESERVED,
        ),
      ContentValidationError,
    );
  });

  it('rejects an empty displayName', () => {
    assert.throws(
      () => assertValidCollectionsUpdate({ collections: [{ name: 'resources', displayName: '' }] }, RESERVED),
      ContentValidationError,
    );
  });

  it('rejects a non-object update', () => {
    assert.throws(() => assertValidCollectionsUpdate('nope', RESERVED), ContentValidationError);
    assert.throws(() => assertValidCollectionsUpdate(null, RESERVED), ContentValidationError);
  });

  it('accepts an entry with shape "page"', () => {
    assert.doesNotThrow(() =>
      assertValidCollectionsUpdate({ collections: [{ name: 'pricing', displayName: 'Pricing', shape: 'page' }] }, RESERVED),
    );
  });

  it('accepts an entry with shape "post"', () => {
    assert.doesNotThrow(() =>
      assertValidCollectionsUpdate({ collections: [{ name: 'resources', displayName: 'Resources', shape: 'post' }] }, RESERVED),
    );
  });

  it('accepts an entry with shape omitted (defaults to post downstream)', () => {
    assert.doesNotThrow(() => assertValidCollectionsUpdate({ collections: [{ name: 'resources', displayName: 'Resources' }] }, RESERVED));
  });

  it('rejects an invalid shape value', () => {
    assert.throws(
      () => assertValidCollectionsUpdate({ collections: [{ name: 'resources', displayName: 'Resources', shape: 'docs' }] }, RESERVED),
      ContentValidationError,
    );
  });
});

describe('resolveCollections', () => {
  it('returns exactly the defaults (empty list) when nothing is stored', () => {
    assert.deepEqual(resolveCollections(null), DEFAULT_COLLECTIONS);
  });

  it('replaces the list wholesale when stored', () => {
    const stored = { collections: [{ name: 'resources', displayName: 'Resources' }] };
    assert.deepEqual(resolveCollections(stored).collections, stored.collections);
  });
});

describe('mergeCollectionsUpdate', () => {
  it('starts fresh when nothing was stored yet', () => {
    const merged = mergeCollectionsUpdate(null, { collections: [{ name: 'resources', displayName: 'Resources' }] });
    assert.deepEqual(merged, { collections: [{ name: 'resources', displayName: 'Resources' }] });
  });

  it('replaces (not appends to) a previously stored list', () => {
    const stored = { collections: [{ name: 'resources', displayName: 'Resources' }] };
    const merged = mergeCollectionsUpdate(stored, { collections: [{ name: 'events', displayName: 'Events' }] });
    assert.deepEqual(merged.collections, [{ name: 'events', displayName: 'Events' }]);
  });

  it('an update with no collections field keeps the stored list untouched', () => {
    const stored = { collections: [{ name: 'resources', displayName: 'Resources' }] };
    const merged = mergeCollectionsUpdate(stored, {});
    assert.deepEqual(merged, stored);
  });
});
