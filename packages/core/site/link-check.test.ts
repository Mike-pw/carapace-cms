import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Post } from '../lib/posts.ts';
import { checkInternalLinks, type LinkCheckCollection } from './link-check.ts';

function post(slug: string, html: string, path?: string): Post {
  return { slug, path, title: slug, date: '2026-01-01', html };
}

describe('checkInternalLinks', () => {
  it('finds no broken links when every referenced slug exists', () => {
    const collections: LinkCheckCollection[] = [
      { prefix: 'blog', posts: [post('a', '<a href="/blog/b/">B</a>'), post('b', '<p>b</p>')] },
    ];
    assert.deepEqual(checkInternalLinks(collections), []);
  });

  it('flags a link to a slug that does not exist', () => {
    const collections: LinkCheckCollection[] = [
      { prefix: 'blog', posts: [post('a', '<a href="/blog/missing/">Missing</a>')] },
    ];
    const broken = checkInternalLinks(collections);
    assert.equal(broken.length, 1);
    assert.match(broken[0], /"a" links to \/blog\/missing\//);
  });

  it('resolves a link against an entry\'s own `path` rather than its `slug` (nested output paths)', () => {
    const collections: LinkCheckCollection[] = [
      {
        prefix: 'docs',
        posts: [
          post('deep-dive', '<a href="/docs/guides/deep-dive/">Deep dive</a>', 'guides/deep-dive'),
          post('intro', '<p>intro</p>'),
        ],
      },
    ];
    assert.deepEqual(checkInternalLinks(collections), []);
  });

  it('flags a link still using the old flat slug once an entry has moved to a nested `path`', () => {
    const collections: LinkCheckCollection[] = [
      {
        prefix: 'docs',
        posts: [
          post('deep-dive', '<p>deep dive</p>', 'guides/deep-dive'),
          post('intro', '<a href="/docs/deep-dive/">Deep dive</a>'),
        ],
      },
    ];
    const broken = checkInternalLinks(collections);
    assert.equal(broken.length, 1);
    assert.match(broken[0], /"intro" links to \/docs\/deep-dive\//);
  });
});
