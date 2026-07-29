import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ContentValidationError } from './content-validation.ts';
import { DEFAULT_TAXONOMIES, assertValidTaxonomiesUpdate, assertValidTaxonomyValues, resolveTaxonomies, mergeTaxonomiesUpdate } from './taxonomies.ts';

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

describe('assertValidTaxonomyValues', () => {
  const CONTENT_TYPE = { name: 'content-type', displayName: 'Content Type', collections: ['blog'], cardinality: 'single' as const, vocabulary: ['guide', 'news'] };
  const RELATED_TOOLS = { name: 'related-tools', displayName: 'Related Tools', collections: ['blog', 'docs'], cardinality: 'multi' as const };
  const TAXONOMIES = [CONTENT_TYPE, RELATED_TOOLS];

  it('accepts undefined taxonomyValues — nothing to validate', () => {
    assert.doesNotThrow(() => assertValidTaxonomyValues(undefined, 'blog', TAXONOMIES));
  });

  it('accepts a valid single-cardinality, fixed-vocabulary value', () => {
    assert.doesNotThrow(() => assertValidTaxonomyValues({ 'content-type': 'guide' }, 'blog', TAXONOMIES));
  });

  it('accepts a valid multi-cardinality, free-form value', () => {
    assert.doesNotThrow(() => assertValidTaxonomyValues({ 'related-tools': ['git', 'npm'] }, 'blog', TAXONOMIES));
  });

  it('rejects an unregistered taxonomy name', () => {
    assert.throws(() => assertValidTaxonomyValues({ 'made-up': 'x' }, 'blog', TAXONOMIES), ContentValidationError);
  });

  it('rejects a taxonomy not applicable to the given collection', () => {
    assert.throws(() => assertValidTaxonomyValues({ 'content-type': 'guide' }, 'docs', TAXONOMIES), ContentValidationError);
  });

  it('accepts a taxonomy applicable to multiple collections, checked against each', () => {
    assert.doesNotThrow(() => assertValidTaxonomyValues({ 'related-tools': ['git'] }, 'docs', TAXONOMIES));
  });

  it('rejects a single-cardinality taxonomy given an array', () => {
    assert.throws(() => assertValidTaxonomyValues({ 'content-type': ['guide'] as unknown as string }, 'blog', TAXONOMIES), ContentValidationError);
  });

  it('rejects a multi-cardinality taxonomy given a plain string', () => {
    assert.throws(() => assertValidTaxonomyValues({ 'related-tools': 'git' as unknown as string[] }, 'blog', TAXONOMIES), ContentValidationError);
  });

  it('rejects an empty string for single cardinality', () => {
    assert.throws(() => assertValidTaxonomyValues({ 'content-type': '' }, 'blog', TAXONOMIES), ContentValidationError);
  });

  it('rejects an empty array or an array containing an empty string for multi cardinality', () => {
    assert.throws(() => assertValidTaxonomyValues({ 'related-tools': [] }, 'blog', TAXONOMIES), ContentValidationError);
    assert.throws(() => assertValidTaxonomyValues({ 'related-tools': ['git', ''] }, 'blog', TAXONOMIES), ContentValidationError);
  });

  it('rejects a value outside a fixed vocabulary', () => {
    assert.throws(() => assertValidTaxonomyValues({ 'content-type': 'opinion' }, 'blog', TAXONOMIES), ContentValidationError);
  });

  it('accepts any value when no vocabulary is registered (free-form)', () => {
    assert.doesNotThrow(() => assertValidTaxonomyValues({ 'related-tools': ['anything-goes'] }, 'blog', TAXONOMIES));
  });

  it('reports every invalid value in a multi-cardinality vocabulary mismatch, not just the first', () => {
    const strict = [{ name: 'level', displayName: 'Level', collections: ['blog'], cardinality: 'multi' as const, vocabulary: ['beginner', 'advanced'] }];
    assert.throws(
      () => assertValidTaxonomyValues({ level: ['beginner', 'expert', 'intermediate'] }, 'blog', strict),
      /expert.*intermediate|intermediate.*expert/,
    );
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
