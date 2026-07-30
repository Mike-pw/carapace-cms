import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getAllPosts, getRelatedPosts, getPostsByCategory, getCategoryOfPost, getAllCategories, outputPath } from './posts.ts';
import {
  setupTempContentDir,
  teardownTempContentRepo,
  writePostFiles,
  type TempRepo,
} from './test-helpers.ts';

let repo: TempRepo;
let originalCwd: string;
let originalNodeEnv: string | undefined;

beforeEach(() => {
  originalCwd = process.cwd();
  originalNodeEnv = process.env.NODE_ENV;
  repo = setupTempContentDir();
  process.chdir(repo.dir);
});

afterEach(() => {
  process.chdir(originalCwd);
  teardownTempContentRepo(repo);
  process.env.NODE_ENV = originalNodeEnv;
});

describe('getAllPosts', () => {
  it('sorts by date descending', () => {
    writePostFiles(repo.contentDir, 'blog', 'older', '<p>a</p>', { title: 'Older', date: '2026-01-01' });
    writePostFiles(repo.contentDir, 'blog', 'newer', '<p>b</p>', { title: 'Newer', date: '2026-06-01' });

    const posts = getAllPosts();
    assert.deepEqual(posts.map((p) => p.slug), ['newer', 'older']);
  });

  it('includes draft posts outside production', () => {
    delete process.env.NODE_ENV;
    writePostFiles(repo.contentDir, 'blog', 'draft-post', '<p>d</p>', {
      title: 'Draft',
      date: '2026-01-01',
      draft: true,
    });

    const posts = getAllPosts();
    assert.deepEqual(posts.map((p) => p.slug), ['draft-post']);
  });

  it('excludes draft posts in production', () => {
    process.env.NODE_ENV = 'production';
    writePostFiles(repo.contentDir, 'blog', 'draft-post', '<p>d</p>', {
      title: 'Draft',
      date: '2026-01-01',
      draft: true,
    });
    writePostFiles(repo.contentDir, 'blog', 'live-post', '<p>l</p>', { title: 'Live', date: '2026-01-02' });

    const posts = getAllPosts();
    assert.deepEqual(posts.map((p) => p.slug), ['live-post']);
  });

  it('includes future-dated posts outside production', () => {
    delete process.env.NODE_ENV;
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    writePostFiles(repo.contentDir, 'blog', 'future-post', '<p>f</p>', { title: 'Future', date: future });

    const posts = getAllPosts();
    assert.deepEqual(posts.map((p) => p.slug), ['future-post']);
  });

  it('excludes future-dated posts in production, even when not marked draft', () => {
    process.env.NODE_ENV = 'production';
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    writePostFiles(repo.contentDir, 'blog', 'future-post', '<p>f</p>', { title: 'Future', date: future });
    writePostFiles(repo.contentDir, 'blog', 'live-post', '<p>l</p>', { title: 'Live', date: '2026-01-02' });

    const posts = getAllPosts();
    assert.deepEqual(posts.map((p) => p.slug), ['live-post']);
  });

  it('includes a post the instant its date is in the past, even barely', () => {
    process.env.NODE_ENV = 'production';
    const justPast = new Date(Date.now() - 1000).toISOString();
    writePostFiles(repo.contentDir, 'blog', 'just-live', '<p>j</p>', { title: 'Just live', date: justPast });

    const posts = getAllPosts();
    assert.deepEqual(posts.map((p) => p.slug), ['just-live']);
  });

  it('includes archived posts outside production', () => {
    delete process.env.NODE_ENV;
    writePostFiles(repo.contentDir, 'blog', 'archived-post', '<p>a</p>', {
      title: 'Archived',
      date: '2026-01-01',
      archived: true,
    });

    const posts = getAllPosts();
    assert.deepEqual(posts.map((p) => p.slug), ['archived-post']);
  });

  it('excludes archived posts in production', () => {
    process.env.NODE_ENV = 'production';
    writePostFiles(repo.contentDir, 'blog', 'archived-post', '<p>a</p>', {
      title: 'Archived',
      date: '2026-01-01',
      archived: true,
    });
    writePostFiles(repo.contentDir, 'blog', 'live-post', '<p>l</p>', { title: 'Live', date: '2026-01-02' });

    const posts = getAllPosts();
    assert.deepEqual(posts.map((p) => p.slug), ['live-post']);
  });

  it('sanitizes html on read', () => {
    writePostFiles(repo.contentDir, 'blog', 'dirty', '<p>ok</p><script>alert(1)</script>', {
      title: 'Dirty',
      date: '2026-01-01',
    });

    const [post] = getAllPosts();
    assert.equal(post.html, '<p>ok</p>');
  });
});

describe('getRelatedPosts', () => {
  it('ranks by shared-tag count, then recency', () => {
    writePostFiles(repo.contentDir, 'blog', 'current', '<p>c</p>', {
      title: 'Current',
      date: '2026-01-01',
      tags: ['a', 'b', 'c'],
    });
    writePostFiles(repo.contentDir, 'blog', 'one-shared-older', '<p>1</p>', {
      title: 'One shared, older',
      date: '2026-01-01',
      tags: ['a'],
    });
    writePostFiles(repo.contentDir, 'blog', 'two-shared', '<p>2</p>', {
      title: 'Two shared',
      date: '2026-01-01',
      tags: ['a', 'b'],
    });
    writePostFiles(repo.contentDir, 'blog', 'one-shared-newer', '<p>3</p>', {
      title: 'One shared, newer',
      date: '2026-02-01',
      tags: ['c'],
    });
    writePostFiles(repo.contentDir, 'blog', 'unrelated', '<p>4</p>', {
      title: 'Unrelated',
      date: '2026-03-01',
      tags: ['z'],
    });

    const related = getRelatedPosts('current');
    assert.deepEqual(related.map((p) => p.slug), ['two-shared', 'one-shared-newer', 'one-shared-older']);
  });

  it('excludes the current post itself even if self-comparison would match', () => {
    writePostFiles(repo.contentDir, 'blog', 'current', '<p>c</p>', {
      title: 'Current',
      date: '2026-01-01',
      tags: ['a'],
    });

    const related = getRelatedPosts('current');
    assert.deepEqual(related, []);
  });

  it('returns nothing for an untagged post, not an arbitrary recent-posts fallback', () => {
    writePostFiles(repo.contentDir, 'blog', 'current', '<p>c</p>', { title: 'Current', date: '2026-01-01' });
    writePostFiles(repo.contentDir, 'blog', 'other', '<p>o</p>', {
      title: 'Other',
      date: '2026-02-01',
      tags: ['a'],
    });

    assert.deepEqual(getRelatedPosts('current'), []);
  });

  it('never suggests a future-dated post as related, in production', () => {
    process.env.NODE_ENV = 'production';
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    writePostFiles(repo.contentDir, 'blog', 'current', '<p>c</p>', {
      title: 'Current',
      date: '2026-01-01',
      tags: ['a'],
    });
    writePostFiles(repo.contentDir, 'blog', 'not-live-yet', '<p>f</p>', {
      title: 'Not live yet',
      date: future,
      tags: ['a'],
    });

    assert.deepEqual(getRelatedPosts('current'), []);
  });

  it('respects the limit', () => {
    writePostFiles(repo.contentDir, 'blog', 'current', '<p>c</p>', {
      title: 'Current',
      date: '2026-01-01',
      tags: ['a'],
    });
    for (const slug of ['p1', 'p2', 'p3']) {
      writePostFiles(repo.contentDir, 'blog', slug, '<p>x</p>', { title: slug, date: '2026-01-01', tags: ['a'] });
    }

    assert.equal(getRelatedPosts('current', 2).length, 2);
  });
});

describe('category queries', () => {
  it('getPostsByCategory returns every post sharing that category, sorted like getAllPosts', () => {
    writePostFiles(repo.contentDir, 'blog', 'older', '<p>a</p>', {
      title: 'Older',
      date: '2026-01-01',
      category: 'architecture',
    });
    writePostFiles(repo.contentDir, 'blog', 'newer', '<p>b</p>', {
      title: 'Newer',
      date: '2026-02-01',
      category: 'architecture',
    });
    writePostFiles(repo.contentDir, 'blog', 'other-category', '<p>c</p>', {
      title: 'Other',
      date: '2026-01-15',
      category: 'marketing',
    });

    assert.deepEqual(getPostsByCategory('architecture').map((p) => p.slug), ['newer', 'older']);
  });

  it('getPostsByCategory returns nothing for a category with no posts', () => {
    writePostFiles(repo.contentDir, 'blog', 'a', '<p>a</p>', { title: 'A', date: '2026-01-01', category: 'real' });
    assert.deepEqual(getPostsByCategory('imaginary'), []);
  });

  it('getPostsByCategory excludes posts with no category set at all', () => {
    writePostFiles(repo.contentDir, 'blog', 'has-category', '<p>a</p>', {
      title: 'A',
      date: '2026-01-01',
      category: 'real',
    });
    writePostFiles(repo.contentDir, 'blog', 'no-category', '<p>b</p>', { title: 'B', date: '2026-01-02' });
    assert.deepEqual(getPostsByCategory('real').map((p) => p.slug), ['has-category']);
  });

  it('getCategoryOfPost returns the post\'s category', () => {
    writePostFiles(repo.contentDir, 'blog', 'a', '<p>a</p>', { title: 'A', date: '2026-01-01', category: 'real' });
    assert.equal(getCategoryOfPost('a'), 'real');
  });

  it('getCategoryOfPost returns undefined for a post with no category, or a nonexistent post', () => {
    writePostFiles(repo.contentDir, 'blog', 'a', '<p>a</p>', { title: 'A', date: '2026-01-01' });
    assert.equal(getCategoryOfPost('a'), undefined);
    assert.equal(getCategoryOfPost('does-not-exist'), undefined);
  });

  it('getAllCategories returns every distinct category in use, sorted, deduped', () => {
    writePostFiles(repo.contentDir, 'blog', 'a', '<p>a</p>', { title: 'A', date: '2026-01-01', category: 'zebra' });
    writePostFiles(repo.contentDir, 'blog', 'b', '<p>b</p>', { title: 'B', date: '2026-01-02', category: 'architecture' });
    writePostFiles(repo.contentDir, 'blog', 'c', '<p>c</p>', { title: 'C', date: '2026-01-03', category: 'architecture' });
    writePostFiles(repo.contentDir, 'blog', 'd', '<p>d</p>', { title: 'D', date: '2026-01-04' });

    assert.deepEqual(getAllCategories(), ['architecture', 'zebra']);
  });

  it('getAllCategories returns an empty array when nothing has a category', () => {
    writePostFiles(repo.contentDir, 'blog', 'a', '<p>a</p>', { title: 'A', date: '2026-01-01' });
    assert.deepEqual(getAllCategories(), []);
  });

  it('reads a legacy "pillar" key off disk as category, for a post published before the 2026-07-26 rename', () => {
    writePostFiles(repo.contentDir, 'blog', 'legacy', '<p>a</p>', { title: 'A', date: '2026-01-01', pillar: 'real' });
    assert.equal(getCategoryOfPost('legacy'), 'real');
    assert.deepEqual(getPostsByCategory('real').map((p) => p.slug), ['legacy']);
  });

  it('prefers a real "category" key over a legacy "pillar" key if a post somehow has both', () => {
    writePostFiles(repo.contentDir, 'blog', 'both', '<p>a</p>', {
      title: 'A',
      date: '2026-01-01',
      category: 'new',
      pillar: 'old',
    });
    assert.equal(getCategoryOfPost('both'), 'new');
  });
});

describe('outputPath', () => {
  it('falls back to slug when no path is set', () => {
    assert.equal(outputPath({ slug: 'my-post' }), 'my-post');
  });

  it('uses path when set, ignoring slug', () => {
    assert.equal(outputPath({ slug: 'my-post', path: 'guides/my-post' }), 'guides/my-post');
  });
});
