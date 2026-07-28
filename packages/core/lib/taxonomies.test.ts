import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ContentValidationError } from './content-validation.ts';
import { DEFAULT_TAXONOMIES, assertValidTaxonomiesUpdate, resolveTaxonomies, mergeTaxonomiesUpdate } from './taxonomies.ts';

const RESERVED = ['tags', 'category'];
const VALID = { name: 'content-type', displayName: 'Content Type', collections: ['blog'], cardinality: 'single' as const };

describe('assertValidTaxonomiesUpdate', () => {
  it('accepts a real update', () => {
    assert.doesNotThrow(() => assertValidTaxonomiesUpdate({ taxonomies: [VALID] }, RESERVED));
  });

  it('accepts a real update with a fixed vocabulary', () => {
    assert.doesNotThrow(() =>
      assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, vocabulary: ['guide', 'reference'] }] }, RESERVED),
    );
  });

  it('accepts an empty list (removing every taxonomy)', () => {
    assert.doesNotThrow(() => assertValidTaxonomiesUpdate({ taxonomies: [] }, RESERVED));
  });

  it('rejects an unknown top-level field', () => {
    assert.throws(() => assertValidTaxonomiesUpdate({ items: [] }, RESERVED), ContentValidationError);
  });

  it('rejects a non-array taxonomies', () => {
    assert.throws(() => assertValidTaxonomiesUpdate({ taxonomies: VALID }, RESERVED), ContentValidationError);
  });

  it('rejects an entry with an unknown field', () => {
    assert.throws(
      () => assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, icon: 'star' }] }, RESERVED),
      ContentValidationError,
    );
  });

  it('rejects a name that is not lowercase kebab-case', () => {
    for (const name of ['ContentType', 'content_type', 'content-type!', '1content-type']) {
      assert.throws(
        () => assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, name }] }, RESERVED),
        ContentValidationError,
        `expected "${name}" to be rejected`,
      );
    }
  });

  it('rejects a name colliding with a reserved built-in mechanism', () => {
    for (const name of RESERVED) {
      assert.throws(
        () => assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, name }] }, RESERVED),
        ContentValidationError,
        `expected reserved name "${name}" to be rejected`,
      );
    }
  });

  it('rejects a duplicate name within the same update', () => {
    assert.throws(
      () => assertValidTaxonomiesUpdate({ taxonomies: [VALID, { ...VALID, displayName: 'Other' }] }, RESERVED),
      ContentValidationError,
    );
  });

  it('rejects an empty displayName', () => {
    assert.throws(() => assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, displayName: '' }] }, RESERVED), ContentValidationError);
  });

  it('rejects an empty or non-array collections', () => {
    assert.throws(() => assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, collections: [] }] }, RESERVED), ContentValidationError);
    assert.throws(() => assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, collections: 'blog' }] }, RESERVED), ContentValidationError);
  });

  it('rejects an invalid cardinality', () => {
    assert.throws(() => assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, cardinality: 'many' }] }, RESERVED), ContentValidationError);
  });

  it('rejects an empty vocabulary array', () => {
    assert.throws(() => assertValidTaxonomiesUpdate({ taxonomies: [{ ...VALID, vocabulary: [] }] }, RESERVED), ContentValidationError);
  });

  it('rejects a non-object update', () => {
    assert.throws(() => assertValidTaxonomiesUpdate('nope', RESERVED), ContentValidationError);
    assert.throws(() => assertValidTaxonomiesUpdate(null, RESERVED), ContentValidationError);
  });
});

describe('resolveTaxonomies', () => {
  it('returns exactly the defaults (empty list) when nothing is stored', () => {
    assert.deepEqual(resolveTaxonomies(null), DEFAULT_TAXONOMIES);
  });

  it('replaces the list wholesale when stored', () => {
    const stored = { taxonomies: [VALID] };
    assert.deepEqual(resolveTaxonomies(stored).taxonomies, stored.taxonomies);
  });
});

describe('mergeTaxonomiesUpdate', () => {
  it('starts fresh when nothing was stored yet', () => {
    const merged = mergeTaxonomiesUpdate(null, { taxonomies: [VALID] });
    assert.deepEqual(merged, { taxonomies: [VALID] });
  });

  it('replaces (not appends to) a previously stored list', () => {
    const stored = { taxonomies: [VALID] };
    const other = { ...VALID, name: 'audience' };
    const merged = mergeTaxonomiesUpdate(stored, { taxonomies: [other] });
    assert.deepEqual(merged.taxonomies, [other]);
  });

  it('an update with no taxonomies field keeps the stored list untouched', () => {
    const stored = { taxonomies: [VALID] };
    const merged = mergeTaxonomiesUpdate(stored, {});
    assert.deepEqual(merged, stored);
  });
});
