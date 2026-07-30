import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import packageJson from '../package.json' with { type: 'json' };
import { applySchemaDefaults, describeCollections, collectionNamesOfShape, postShapedCollectionNames } from './schema-registry.ts';
import { COLOR_TOKEN_NAMES, LENGTH_TOKEN_NAMES } from './tokens.ts';

describe('applySchemaDefaults', () => {
  it('applies source: ai-drafted on blog when not supplied', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01' });
    assert.equal(result.source, 'ai-drafted');
  });

  it('does not overwrite an author-supplied source', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01', source: 'human' });
    assert.equal(result.source, 'human');
  });

  it('leaves category unset when not supplied — no default for an editorial decision', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01' });
    assert.equal(result.category, undefined);
  });

  it('preserves an author-supplied category', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01', category: 'architecture' });
    assert.equal(result.category, 'architecture');
  });

  it('applies docs_version from the real installed package version on docs', () => {
    const result = applySchemaDefaults('docs', { title: 'T', date: '2026-01-01' });
    assert.equal(result.docs_version, packageJson.version);
  });

  it('does not overwrite an author-supplied docs_version', () => {
    const result = applySchemaDefaults('docs', { title: 'T', date: '2026-01-01', docs_version: '0.0.1-pinned' });
    assert.equal(result.docs_version, '0.0.1-pinned');
  });

  it('leaves order/section unset on docs when not supplied', () => {
    const result = applySchemaDefaults('docs', { title: 'T', date: '2026-01-01' });
    assert.equal(result.order, undefined);
    assert.equal(result.section, undefined);
  });

  it('does not apply docs-only defaults on blog, or blog-only defaults on docs', () => {
    const blogResult = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01' });
    assert.equal(blogResult.docs_version, undefined);

    const docsResult = applySchemaDefaults('docs', { title: 'T', date: '2026-01-01' });
    assert.equal(docsResult.source, undefined);
  });

  it('passes metadata through unchanged for a collection with no registered schema', () => {
    const result = applySchemaDefaults('tokens', { title: 'T', date: '2026-01-01' });
    assert.deepEqual(result, { title: 'T', date: '2026-01-01' });
  });

  it('preserves fields outside the schema entirely (e.g. draft, tags)', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01', draft: true, tags: ['a', 'b'] });
    assert.equal(result.draft, true);
    assert.deepEqual(result.tags, ['a', 'b']);
  });
});

describe('describeCollections', () => {
  it('describes blog and docs as entry-style collections with the universal base fields', () => {
    const collections = describeCollections();
    assert.equal(collections.blog.kind, 'entries');
    assert.deepEqual(collections.blog.baseFields, ['title', 'date', 'excerpt', 'featuredImage', 'seoMetadata', 'taxonomyValues', 'draft', 'archived']);
    assert.equal(collections.docs.kind, 'entries');
  });

  it("includes each collection's real extra fields, with the real default value where one exists", () => {
    const collections = describeCollections();
    const source = collections.blog.extraFields?.find((f) => f.name === 'source');
    assert.equal(source?.default, 'ai-drafted');
    const category = collections.blog.extraFields?.find((f) => f.name === 'category');
    assert.equal(category?.default, undefined);
    const docsVersion = collections.docs.extraFields?.find((f) => f.name === 'docs_version');
    assert.equal(docsVersion?.default, packageJson.version);
  });

  it('describes tokens as a single with the real color/length token registry, not an entries list', () => {
    const collections = describeCollections();
    assert.equal(collections.tokens.kind, 'single');
    assert.deepEqual(collections.tokens.colorTokens, COLOR_TOKEN_NAMES);
    assert.deepEqual(collections.tokens.lengthTokens, LENGTH_TOKEN_NAMES);
    assert.equal(collections.tokens.baseFields, undefined);
  });

  it('describes pages as an entry-style collection with no extra fields', () => {
    const collections = describeCollections();
    assert.equal(collections.pages.kind, 'entries');
    assert.deepEqual(collections.pages.extraFields, []);
  });

  it('flags the pages collection\'s root-level URL gotcha with a note; blog gets none', () => {
    const collections = describeCollections();
    assert.match(collections.pages.note ?? '', /own page-shaped collection via edit_collections/);
    assert.equal(collections.blog.note, undefined);
  });
});

describe('collectionNamesOfShape', () => {
  it('returns exactly blog and comparisons for "post"', () => {
    assert.deepEqual(collectionNamesOfShape('post'), ['blog', 'comparisons']);
  });

  it('returns exactly docs for "docs"', () => {
    assert.deepEqual(collectionNamesOfShape('docs'), ['docs']);
  });

  it('returns exactly pages for "page"', () => {
    assert.deepEqual(collectionNamesOfShape('page'), ['pages']);
  });
});

describe('postShapedCollectionNames', () => {
  it('stays equivalent to collectionNamesOfShape("post")', () => {
    assert.deepEqual(postShapedCollectionNames(), collectionNamesOfShape('post'));
  });
});
