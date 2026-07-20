import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import packageJson from '../package.json' with { type: 'json' };
import { applySchemaDefaults } from './schema-registry.ts';

describe('applySchemaDefaults', () => {
  it('applies source: ai-drafted on blog when not supplied', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01' });
    assert.equal(result.source, 'ai-drafted');
  });

  it('does not overwrite an author-supplied source', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01', source: 'human' });
    assert.equal(result.source, 'human');
  });

  it('leaves pillar unset when not supplied — no default for an editorial decision', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01' });
    assert.equal(result.pillar, undefined);
  });

  it('preserves an author-supplied pillar', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01', pillar: 'architecture' });
    assert.equal(result.pillar, 'architecture');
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

  it('passes frontmatter through unchanged for a collection with no registered schema', () => {
    const result = applySchemaDefaults('tokens', { title: 'T', date: '2026-01-01' });
    assert.deepEqual(result, { title: 'T', date: '2026-01-01' });
  });

  it('preserves fields outside the schema entirely (e.g. draft, tags)', () => {
    const result = applySchemaDefaults('blog', { title: 'T', date: '2026-01-01', draft: true, tags: ['a', 'b'] });
    assert.equal(result.draft, true);
    assert.deepEqual(result.tags, ['a', 'b']);
  });
});
