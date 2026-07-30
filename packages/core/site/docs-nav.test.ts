import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDocsNav, flattenDocsNav, getPrevNext, getAllDocsVersions, UNSECTIONED_LABEL } from './docs-nav.ts';
import type { Post } from '../lib/posts.ts';

function doc(slug: string, title: string, extra: Partial<Post> = {}): Post {
  return { slug, title, date: '2026-01-01', html: '', ...extra };
}

describe('buildDocsNav', () => {
  it('groups docs by section', () => {
    const nav = buildDocsNav([
      doc('a', 'A', { section: 'Guides' }),
      doc('b', 'B', { section: 'Reference' }),
      doc('c', 'C', { section: 'Guides' }),
    ]);
    const sections = nav.map((s) => s.section);
    assert.ok(sections.includes('Guides'));
    assert.ok(sections.includes('Reference'));
    assert.equal(nav.find((s) => s.section === 'Guides')?.items.length, 2);
  });

  it('puts docs with no section in the General bucket, listed first', () => {
    const nav = buildDocsNav([doc('a', 'A', { section: 'Zebra' }), doc('b', 'B')]);
    assert.equal(nav[0].section, UNSECTIONED_LABEL);
    assert.deepEqual(nav[0].items.map((i) => i.slug), ['b']);
  });

  it('sorts sections alphabetically after General', () => {
    const nav = buildDocsNav([doc('a', 'A', { section: 'Zebra' }), doc('b', 'B', { section: 'Alpha' })]);
    assert.deepEqual(
      nav.map((s) => s.section),
      ['Alpha', 'Zebra'],
    );
  });

  it('sorts docs within a section by order ascending', () => {
    const nav = buildDocsNav([
      doc('third', 'Third', { section: 'G', order: 3 }),
      doc('first', 'First', { section: 'G', order: 1 }),
      doc('second', 'Second', { section: 'G', order: 2 }),
    ]);
    assert.deepEqual(
      nav[0].items.map((i) => i.slug),
      ['first', 'second', 'third'],
    );
  });

  it('sorts unordered docs after ordered ones, then alphabetically by title', () => {
    const nav = buildDocsNav([
      doc('zebra', 'Zebra', { section: 'G' }),
      doc('ordered', 'Ordered', { section: 'G', order: 1 }),
      doc('alpha', 'Alpha', { section: 'G' }),
    ]);
    assert.deepEqual(
      nav[0].items.map((i) => i.slug),
      ['ordered', 'alpha', 'zebra'],
    );
  });

  it('returns an empty array for no docs', () => {
    assert.deepEqual(buildDocsNav([]), []);
  });
});

describe('flattenDocsNav / getPrevNext', () => {
  it('flattens sections into one ordered sequence', () => {
    const nav = buildDocsNav([
      doc('b', 'B', { section: 'S1', order: 1 }),
      doc('a', 'A', { section: 'S1', order: 0 }),
      doc('c', 'C', { section: 'S2', order: 0 }),
    ]);
    assert.deepEqual(
      flattenDocsNav(nav).map((i) => i.slug),
      ['a', 'b', 'c'],
    );
  });

  it('getPrevNext returns neighbors for a middle item', () => {
    const flat = [{ slug: 'a', path: 'a', title: 'A' }, { slug: 'b', path: 'b', title: 'B' }, { slug: 'c', path: 'c', title: 'C' }];
    const result = getPrevNext(flat, 'b');
    assert.equal(result.prev?.slug, 'a');
    assert.equal(result.next?.slug, 'c');
  });

  it('getPrevNext omits prev for the first item, next for the last', () => {
    const flat = [{ slug: 'a', path: 'a', title: 'A' }, { slug: 'b', path: 'b', title: 'B' }];
    assert.equal(getPrevNext(flat, 'a').prev, undefined);
    assert.equal(getPrevNext(flat, 'a').next?.slug, 'b');
    assert.equal(getPrevNext(flat, 'b').next, undefined);
    assert.equal(getPrevNext(flat, 'b').prev?.slug, 'a');
  });

  it('getPrevNext returns nothing for a slug not in the list', () => {
    const flat = [{ slug: 'a', path: 'a', title: 'A' }];
    assert.deepEqual(getPrevNext(flat, 'missing'), {});
  });
});

describe('getAllDocsVersions', () => {
  it('returns distinct versions, newest first, numerically not lexically', () => {
    const versions = getAllDocsVersions([
      doc('a', 'A', { docs_version: '0.9.0' }),
      doc('b', 'B', { docs_version: '0.10.0' }),
      doc('c', 'C', { docs_version: '0.9.0' }),
    ]);
    assert.deepEqual(versions, ['0.10.0', '0.9.0']);
  });

  it('omits docs with no docs_version', () => {
    assert.deepEqual(getAllDocsVersions([doc('a', 'A')]), []);
  });

  it('returns an empty array for no docs', () => {
    assert.deepEqual(getAllDocsVersions([]), []);
  });
});
