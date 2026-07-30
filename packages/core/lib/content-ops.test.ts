import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import {
  createPost,
  readPost,
  editPost,
  deletePost,
  listPosts,
  addImage,
  createDraftBranch,
  abandonDraft,
  checkoutBranch,
  currentBranch,
  publish,
  preview,
  diff,
  log,
  revertCommit,
  revertFile,
  revalidate,
  deployStatus,
  readTokens,
  writeTokens,
  writeTaxonomies,
  writeCollections,
  ContentValidationError,
  PostNotFoundError,
  PostExistsError,
  PostLockedError,
} from './content-ops.ts';
import { outputPath } from './posts.ts';
import { DEFAULT_TOKENS } from './tokens.ts';
import {
  setupTempContentRepo,
  setupTempContentRepoWithRemote,
  teardownTempContentRepo,
  type TempRepo,
} from './test-helpers.ts';

function makePng(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 200, g: 0, b: 0 } } })
    .png()
    .toBuffer();
}

let repo: TempRepo;
let originalCwd: string;

describe('createPost / readPost', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('creates a post and commits it', () => {
    createPost('hello-world', '<p>Hello</p>', { title: 'Hello World', date: '2026-01-01' });

    const post = readPost('hello-world');
    assert.equal(post.html, '<p>Hello</p>');
    assert.equal(post.metadata.title, 'Hello World');
    assert.match(log(), /create post: hello-world/);
  });

  it('applies schema-registry defaults for real through the actual write path (spec §10 item 11)', () => {
    createPost('with-defaults', '<p>x</p>', { title: 'T', date: '2026-01-01' });
    const post = readPost('with-defaults');
    assert.equal(post.metadata.source, 'ai-drafted');
    assert.equal(post.metadata.category, undefined);
  });

  it('does not let a schema default overwrite an explicitly supplied field, through the real write path', () => {
    createPost('explicit-source', '<p>x</p>', { title: 'T', date: '2026-01-01', source: 'human' });
    const post = readPost('explicit-source');
    assert.equal(post.metadata.source, 'human');
  });

  it('rejects a duplicate slug', () => {
    createPost('dup', '<p>x</p>', { title: 'Dup', date: '2026-01-01' });
    assert.throws(
      () => createPost('dup', '<p>y</p>', { title: 'Dup2', date: '2026-01-01' }),
      PostExistsError,
    );
  });

  it('rejects an invalid slug shape', () => {
    assert.throws(
      () => createPost('Not_Valid', '<p>x</p>', { title: 'x', date: '2026-01-01' }),
      ContentValidationError,
    );
  });

  it('rejects disallowed html', () => {
    assert.throws(
      () => createPost('bad-html', '<script>alert(1)</script>', { title: 'x', date: '2026-01-01' }),
      ContentValidationError,
    );
  });

  it('rejects a missing title', () => {
    assert.throws(
      () => createPost('no-title', '<p>x</p>', { title: '', date: '2026-01-01' }),
      ContentValidationError,
    );
  });

  it('rejects a malformed date', () => {
    assert.throws(
      () => createPost('bad-date', '<p>x</p>', { title: 'x', date: 'not-a-date' }),
      ContentValidationError,
    );
  });

  it('rejects an image missing alt text', () => {
    assert.throws(
      () => createPost('no-alt', '<p>x</p><img src="https://example.com/x.png">', { title: 'x', date: '2026-01-01' }),
      ContentValidationError,
    );
  });

  it('rejects an image with empty alt text', () => {
    assert.throws(
      () =>
        createPost('empty-alt', '<p>x</p><img src="https://example.com/x.png" alt="">', {
          title: 'x',
          date: '2026-01-01',
        }),
      ContentValidationError,
    );
  });

  it('accepts an image with real alt text', () => {
    createPost('with-alt', '<p>x</p><img src="https://example.com/x.png" alt="a description">', {
      title: 'x',
      date: '2026-01-01',
    });
    assert.match(readPost('with-alt').html, /alt="a description"/);
  });

  it('readPost throws PostNotFoundError for a missing slug', () => {
    assert.throws(() => readPost('nope'), PostNotFoundError);
  });
});

describe('createPost / editPost — taxonomy write-time validation', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    writeTaxonomies({
      taxonomies: [
        { name: 'content-type', displayName: 'Content Type', collections: ['blog'], cardinality: 'single', vocabulary: ['guide', 'news'] },
        { name: 'related-tools', displayName: 'Related Tools', collections: ['blog'], cardinality: 'multi' },
      ],
    });
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('accepts a real single-cardinality, fixed-vocabulary value through the real write path', () => {
    createPost('has-content-type', '<p>x</p>', { title: 'T', date: '2026-01-01', taxonomyValues: { 'content-type': 'guide' } });
    assert.deepEqual(readPost('has-content-type').metadata.taxonomyValues, { 'content-type': 'guide' });
  });

  it('accepts a real multi-cardinality, free-form value through the real write path', () => {
    createPost('has-related', '<p>x</p>', { title: 'T', date: '2026-01-01', taxonomyValues: { 'related-tools': ['git', 'npm'] } });
    assert.deepEqual(readPost('has-related').metadata.taxonomyValues, { 'related-tools': ['git', 'npm'] });
  });

  it('rejects an unregistered taxonomy name on create', () => {
    assert.throws(
      () => createPost('bad-taxonomy', '<p>x</p>', { title: 'T', date: '2026-01-01', taxonomyValues: { 'made-up': 'x' } }),
      ContentValidationError,
    );
  });

  it('rejects a taxonomy not applicable to the target collection', () => {
    writeTaxonomies({ taxonomies: [{ name: 'docs-only', displayName: 'Docs Only', collections: ['docs'], cardinality: 'single' }] });
    assert.throws(
      () => createPost('wrong-collection', '<p>x</p>', { title: 'T', date: '2026-01-01', taxonomyValues: { 'docs-only': 'x' } }, undefined, 'blog'),
      ContentValidationError,
    );
  });

  it('rejects a cardinality mismatch — array for single, string for multi', () => {
    assert.throws(
      () => createPost('single-as-array', '<p>x</p>', { title: 'T', date: '2026-01-01', taxonomyValues: { 'content-type': ['guide'] as unknown as string } }),
      ContentValidationError,
    );
    assert.throws(
      () => createPost('multi-as-string', '<p>x</p>', { title: 'T', date: '2026-01-01', taxonomyValues: { 'related-tools': 'git' as unknown as string[] } }),
      ContentValidationError,
    );
  });

  it('rejects a value outside a fixed vocabulary', () => {
    assert.throws(
      () => createPost('bad-vocab', '<p>x</p>', { title: 'T', date: '2026-01-01', taxonomyValues: { 'content-type': 'opinion' } }),
      ContentValidationError,
    );
  });

  it('validates on edit too, through the real write path', () => {
    createPost('editable', '<p>x</p>', { title: 'T', date: '2026-01-01' });
    editPost('editable', { metadata: { taxonomyValues: { 'content-type': 'news' } } });
    assert.deepEqual(readPost('editable').metadata.taxonomyValues, { 'content-type': 'news' });

    assert.throws(
      () => editPost('editable', { metadata: { taxonomyValues: { 'content-type': 'not-a-real-value' } } }),
      ContentValidationError,
    );
  });
});

describe('createPost — docs collection schema defaults', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo(['blog', 'docs']);
    process.chdir(repo.dir);
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('applies docs_version on docs, through the real write path — and not source (a blog-only default)', () => {
    createPost('a-doc', '<p>x</p>', { title: 'A Doc', date: '2026-01-01' }, undefined, 'docs');
    const post = readPost('a-doc', 'docs');
    assert.ok(post.metadata.docs_version);
    assert.equal(post.metadata.source, undefined);
  });
});

describe('createPost — pages collection (ROADMAP.md Long-term item 3, flat v1)', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo(['blog', 'pages']);
    process.chdir(repo.dir);
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('round-trips a page entry through the same generic create/read/list path as blog — no dedicated pages code needed', async () => {
    createPost('pricing', '<p>Plans</p>', { title: 'Pricing', date: '2026-07-29' }, undefined, 'pages');
    const post = readPost('pricing', 'pages');
    assert.equal(post.html, '<p>Plans</p>');
    assert.equal(post.metadata.title, 'Pricing');

    const listed = await listPosts('pages');
    assert.equal(listed.length, 1);
    assert.equal(listed[0].slug, 'pricing');
  });
});

describe('custom post types via edit_collections + nested path (ROADMAP.md Long-term "Custom post types, WordPress-style")', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo(['blog', 'resources']);
    process.chdir(repo.dir);
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('a dynamically-registered collection with a nested per-entry path resolves through the exact same generic write/output-path path as a static collection — no code change needed for a new top-level section', () => {
    writeCollections({ collections: [{ name: 'resources', displayName: 'Resources' }] });
    createPost(
      'guide-to-styling',
      '<p>Guide</p>',
      { title: 'Guide to Styling', date: '2026-07-30', path: 'guides/guide-to-styling' },
      undefined,
      'resources',
    );
    const post = readPost('guide-to-styling', 'resources');
    assert.equal(outputPath({ slug: 'guide-to-styling', path: post.metadata.path }), 'guides/guide-to-styling');
  });
});

describe('editPost', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    createPost('post-1', '<p>original</p>', { title: 'Original', date: '2026-01-01', tags: ['a'] });
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('updates html only, leaving metadata untouched', () => {
    editPost('post-1', { html: '<p>updated</p>' });
    const post = readPost('post-1');
    assert.equal(post.html, '<p>updated</p>');
    assert.equal(post.metadata.title, 'Original');
    assert.deepEqual(post.metadata.tags, ['a']);
  });

  it('updates metadata only, leaving html untouched', () => {
    editPost('post-1', { metadata: { title: 'New Title' } });
    const post = readPost('post-1');
    assert.equal(post.html, '<p>original</p>');
    assert.equal(post.metadata.title, 'New Title');
  });

  it('an omitted metadata field does not clobber the existing value', () => {
    // Mirrors the real MCP tool handler shape: it always sends all four
    // metadata keys, undefined for whichever ones the caller didn't set.
    editPost('post-1', { metadata: { title: 'New Title', tags: undefined } });
    const post = readPost('post-1');
    assert.equal(post.metadata.title, 'New Title');
    assert.deepEqual(post.metadata.tags, ['a']);
  });

  it('rejects disallowed html on edit', () => {
    assert.throws(() => editPost('post-1', { html: '<script>x</script>' }), ContentValidationError);
  });
});

describe('readTokens / writeTokens', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('returns real defaults when no tokens/tokens.json exists yet', () => {
    assert.deepEqual(readTokens(), DEFAULT_TOKENS);
  });

  it('writes a real partial override and commits it, creating tokens/tokens.json on first write', () => {
    assert.equal(fs.existsSync(path.join(repo.contentDir, 'tokens', 'tokens.json')), false);
    writeTokens({ colors: { 'color-accent': { light: '#ff0000', dark: '#ff8888' } } });
    assert.equal(fs.existsSync(path.join(repo.contentDir, 'tokens', 'tokens.json')), true);

    const tokens = readTokens();
    assert.equal(tokens.colors['color-accent'].light, '#ff0000');
    assert.equal(tokens.colors['color-accent'].dark, '#ff8888');
    // Untouched tokens keep their defaults.
    assert.equal(tokens.colors['color-bg'].light, DEFAULT_TOKENS.colors['color-bg'].light);

    const log = execFileSync('git', ['log', '--oneline', '-1'], { cwd: repo.contentDir, encoding: 'utf8' });
    assert.match(log, /edit tokens/);
  });

  it('a second write accumulates rather than clobbering the first override', () => {
    writeTokens({ colors: { 'color-accent': { light: '#ff0000' } } });
    writeTokens({ lengths: { 'content-width': '50rem' } });
    const tokens = readTokens();
    assert.equal(tokens.colors['color-accent'].light, '#ff0000');
    assert.equal(tokens.lengths['content-width'], '50rem');
  });

  it('rejects an invalid value and writes nothing', () => {
    assert.throws(() => writeTokens({ colors: { 'color-accent': { light: 'not-a-color' } } }), ContentValidationError);
    assert.equal(fs.existsSync(path.join(repo.contentDir, 'tokens', 'tokens.json')), false);
  });

  it('rejects an unknown token name', () => {
    assert.throws(() => writeTokens({ colors: { 'made-up': { light: '#fff' } } } as never), ContentValidationError);
  });
});

describe('tokens go through the same draft-branch -> publish pipeline as any other collection', () => {
  let originalHookUrl: string | undefined;

  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepoWithRemote();
    process.chdir(repo.dir);
    originalHookUrl = process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
    delete process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
    if (originalHookUrl === undefined) delete process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
    else process.env.CLOUDFLARE_DEPLOY_HOOK_URL = originalHookUrl;
  });

  it('createDraftBranch/writeTokens/publish work unmodified with the fixed tokens/tokens pseudo-slug', async () => {
    createDraftBranch('tokens', 'tokens');
    writeTokens({ colors: { 'color-accent': { light: '#00ff00' } } });
    assert.equal(currentBranch(), 'draft/tokens/tokens');

    const result = await publish('tokens', 'direct', 'tokens');
    assert.equal(typeof result.revalidated, 'boolean');
    assert.equal(currentBranch(), 'main');
    assert.equal(readTokens().colors['color-accent'].light, '#00ff00');
    assert.throws(() => checkoutBranch('draft/tokens/tokens'));
  });
});

describe('deletePost', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('removes the post files and commits', () => {
    createPost('to-delete', '<p>x</p>', { title: 'x', date: '2026-01-01' });
    deletePost('to-delete');
    assert.throws(() => readPost('to-delete'), PostNotFoundError);
    assert.match(log(), /delete post: to-delete/);
  });

  it('removes the image directory too, if one exists', async () => {
    createPost('with-image', '<p>x</p>', { title: 'x', date: '2026-01-01' });
    await addImage('with-image', 'photo.png', await makePng(2, 2));

    const imageDirPath = path.join(repo.contentDir, 'blog', 'with-image');
    assert.ok(fs.existsSync(imageDirPath));

    deletePost('with-image');
    assert.ok(!fs.existsSync(imageDirPath));
  });

  it('throws PostNotFoundError for a missing slug', () => {
    assert.throws(() => deletePost('nope'), PostNotFoundError);
  });
});

describe('listPosts', () => {
  let originalPushToken: string | undefined;

  beforeEach(() => {
    originalCwd = process.cwd();
    originalPushToken = process.env.MCP_PUSH_TOKEN;
    delete process.env.MCP_PUSH_TOKEN;
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
    if (originalPushToken === undefined) delete process.env.MCP_PUSH_TOKEN;
    else process.env.MCP_PUSH_TOKEN = originalPushToken;
  });

  it('returns every post with its metadata', async () => {
    createPost('a', '<p>a</p>', { title: 'A', date: '2026-01-01' });
    createPost('b', '<p>b</p>', { title: 'B', date: '2026-01-02' });
    const posts = await listPosts();
    assert.deepEqual(
      posts.map((p) => p.slug).sort(),
      ['a', 'b'],
    );
  });

  it('marks a post with no draft branch as published', async () => {
    createPost('merged', '<p>a</p>', { title: 'Merged', date: '2026-01-01' });
    const [post] = await listPosts();
    assert.equal(post.status, 'published');
  });

  it('marks an archived post as archived even though it has no draft branch', async () => {
    createPost('retired', '<p>a</p>', { title: 'Retired', date: '2026-01-01', archived: true });
    const [post] = await listPosts();
    assert.equal(post.status, 'archived');
  });

  it('marks a post being re-edited on its draft branch as drafting, not published', async () => {
    createPost('being-edited', '<p>a</p>', { title: 'Being edited', date: '2026-01-01' });
    createDraftBranch('being-edited');
    const posts = await listPosts();
    assert.equal(posts.find((p) => p.slug === 'being-edited')?.status, 'drafting');
  });

  it('surfaces a brand-new post that only exists on its draft branch, not yet on main', async () => {
    createDraftBranch('never-merged');
    createPost('never-merged', '<p>a</p>', { title: 'Never merged', date: '2026-01-01' });

    const posts = await listPosts();
    const post = posts.find((p) => p.slug === 'never-merged');
    assert.equal(post?.status, 'drafting');
    assert.equal(post?.metadata.title, 'Never merged');
  });

  it('falls back to drafting (skipping the PR check) when there is no remote configured', async () => {
    createPost('local-only', '<p>a</p>', { title: 'Local only', date: '2026-01-01' });
    createDraftBranch('local-only');
    const posts = await listPosts();
    assert.equal(posts.find((p) => p.slug === 'local-only')?.status, 'drafting');
  });
});

// The git-only statuses above (drafting/published/archived) use real temp
// repos, same as everywhere else in this file. The PR-state statuses need a
// real GitHub API response shape, which a local git remote can't provide —
// so `fetch` is mocked here specifically, the same precedent already set by
// the `revalidate`/`deployStatus` describe blocks below for exactly this
// reason (an HTTP dependency, not a git one).
describe('listPosts — PR-derived status (in review / changes requested)', () => {
  let originalPushToken: string | undefined;

  beforeEach(() => {
    originalCwd = process.cwd();
    originalPushToken = process.env.MCP_PUSH_TOKEN;
    process.env.MCP_PUSH_TOKEN = 'test-token';
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    // createPost pushes if it's run on main and a remote exists, so the
    // post is created before the remote is added — the fake origin below is
    // never meant to be reachable, only to give parseOwnerRepo a
    // github.com-shaped URL string to read; branchExists (checked first, and
    // satisfied by the real local draft branch) means nothing here ever
    // needs to actually push or fetch against it.
    createPost('reviewed', '<p>a</p>', { title: 'Reviewed', date: '2026-01-01' });
    execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/testowner/testrepo.git'], {
      cwd: repo.contentDir,
    });
    createDraftBranch('reviewed');
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
    if (originalPushToken === undefined) delete process.env.MCP_PUSH_TOKEN;
    else process.env.MCP_PUSH_TOKEN = originalPushToken;
    mock.restoreAll();
  });

  function mockGitHub(reviews: Array<{ user: { login: string }; state: string; submitted_at: string }>) {
    mock.method(globalThis, 'fetch', async (input: string | URL) => {
      const url = String(input);
      if (url.includes('/pulls?')) {
        return new Response(JSON.stringify([{ number: 42 }]), { status: 200 });
      }
      if (url.includes('/pulls/42/reviews')) {
        return new Response(JSON.stringify(reviews), { status: 200 });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
  }

  it('marks a draft with an open PR and no reviews as "in review"', async () => {
    mockGitHub([]);
    const posts = await listPosts();
    assert.equal(posts.find((p) => p.slug === 'reviewed')?.status, 'in review');
  });

  it('marks a draft with a changes-requested review as "changes requested"', async () => {
    mockGitHub([{ user: { login: 'reviewer' }, state: 'CHANGES_REQUESTED', submitted_at: '2026-01-01T00:00:00Z' }]);
    const posts = await listPosts();
    assert.equal(posts.find((p) => p.slug === 'reviewed')?.status, 'changes requested');
  });

  it('uses each reviewer\'s latest review, not their first', async () => {
    mockGitHub([
      { user: { login: 'reviewer' }, state: 'CHANGES_REQUESTED', submitted_at: '2026-01-01T00:00:00Z' },
      { user: { login: 'reviewer' }, state: 'APPROVED', submitted_at: '2026-01-02T00:00:00Z' },
    ]);
    const posts = await listPosts();
    assert.equal(posts.find((p) => p.slug === 'reviewed')?.status, 'in review');
  });

  it('falls back to drafting when no open PR exists for the branch', async () => {
    mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify([]), { status: 200 }));
    const posts = await listPosts();
    assert.equal(posts.find((p) => p.slug === 'reviewed')?.status, 'drafting');
  });
});

describe('draft locking', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    createPost('locked-post', '<p>x</p>', { title: 'x', date: '2026-01-01' });
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('createDraftBranch checks out draft/<collection>/<slug>', () => {
    const branch = createDraftBranch('locked-post');
    assert.equal(branch, 'draft/blog/locked-post');
    assert.equal(currentBranch(), 'draft/blog/locked-post');
  });

  it('a second createDraftBranch on the same slug throws PostLockedError', () => {
    createDraftBranch('locked-post');
    assert.throws(() => createDraftBranch('locked-post'), PostLockedError);
  });

  it('editing from main while a draft branch exists throws PostLockedError', () => {
    createDraftBranch('locked-post');
    checkoutBranch('main');
    assert.throws(() => editPost('locked-post', { html: '<p>sneaky</p>' }), PostLockedError);
  });

  it('editing from the draft branch itself succeeds', () => {
    createDraftBranch('locked-post');
    editPost('locked-post', { html: '<p>drafted</p>' });
    assert.equal(readPost('locked-post').html, '<p>drafted</p>');
  });

  it('abandonDraft releases the lock and deletes the branch', () => {
    createDraftBranch('locked-post');
    abandonDraft('locked-post');
    assert.equal(currentBranch(), 'main');

    // Lock released: a fresh draft can be started again.
    const branch = createDraftBranch('locked-post');
    assert.equal(branch, 'draft/blog/locked-post');
  });
});

describe('publish', () => {
  let originalHookUrl: string | undefined;

  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepoWithRemote();
    process.chdir(repo.dir);
    createPost('to-publish', '<p>v1</p>', { title: 'V1', date: '2026-01-01' });
    originalHookUrl = process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
    delete process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
    if (originalHookUrl === undefined) delete process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
    else process.env.CLOUDFLARE_DEPLOY_HOOK_URL = originalHookUrl;
  });

  it('merges the draft branch into main, pushes, and deletes the branch', async () => {
    createDraftBranch('to-publish');
    editPost('to-publish', { html: '<p>v2</p>' });

    // revalidate() throws (no CLOUDFLARE_DEPLOY_HOOK_URL here) but publish
    // reports that as revalidated: false rather than failing the whole
    // call — the commit/push already genuinely happened by this point.
    const result = await publish('to-publish');
    assert.equal(result.revalidated, false);

    assert.equal(currentBranch(), 'main');
    assert.equal(readPost('to-publish').html, '<p>v2</p>');
    assert.throws(() => checkoutBranch('draft/blog/to-publish'));
  });

  it('mode: pr pushes the branch, then fails clearly on a non-GitHub origin', async () => {
    // setupTempContentRepoWithRemote()'s origin is a local bare repo, not a
    // real GitHub URL — this hermetic test can prove the branch-push half
    // and the clear-failure-on-a-non-GitHub-remote half without any
    // network; the actual PR-creation call against a real GitHub repo is
    // covered by lib/content-ops.realtest.ts instead.
    createDraftBranch('to-publish');
    editPost('to-publish', { html: '<p>v2</p>' });

    const original = process.env.MCP_PUSH_TOKEN;
    process.env.MCP_PUSH_TOKEN = 'dummy-token-for-this-test';
    try {
      await assert.rejects(publish('to-publish', 'pr'), /not a GitHub URL/);
    } finally {
      if (original === undefined) delete process.env.MCP_PUSH_TOKEN;
      else process.env.MCP_PUSH_TOKEN = original;
    }

    const remoteBranches = execFileSync('git', ['ls-remote', '--heads', 'origin', 'draft/blog/to-publish'], {
      cwd: repo.contentDir,
      encoding: 'utf8',
    });
    assert.match(remoteBranches, /draft\/blog\/to-publish/);
  });

  it('mode: pr requires MCP_PUSH_TOKEN', async () => {
    createDraftBranch('to-publish');
    const original = process.env.MCP_PUSH_TOKEN;
    delete process.env.MCP_PUSH_TOKEN;
    try {
      await assert.rejects(publish('to-publish', 'pr'), /MCP_PUSH_TOKEN is required/);
    } finally {
      if (original === undefined) delete process.env.MCP_PUSH_TOKEN;
      else process.env.MCP_PUSH_TOKEN = original;
    }
  });

  it('throws PostNotFoundError when there is no draft branch', async () => {
    await assert.rejects(publish('to-publish'), PostNotFoundError);
  });
});

describe('preview', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepoWithRemote();
    process.chdir(repo.dir);
    createPost('to-preview', '<p>x</p>', { title: 'x', date: '2026-01-01' });
    createDraftBranch('to-preview');
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('pushes the draft branch to origin', () => {
    const result = preview('to-preview');
    assert.equal(result.branch, 'draft/blog/to-preview');

    const remoteBranches = execFileSync('git', ['ls-remote', '--heads', 'origin', result.branch], {
      cwd: repo.contentDir,
      encoding: 'utf8',
    });
    assert.match(remoteBranches, /draft\/blog\/to-preview/);
  });

  it('throws PostNotFoundError when there is no draft branch', () => {
    assert.throws(() => preview('no-draft'), PostNotFoundError);
  });

  it('omits url when PREVIEW_WORKER_URL is unset', () => {
    delete process.env.PREVIEW_WORKER_URL;
    const result = preview('to-preview');
    assert.equal('url' in result, false);
  });

  it('builds the preview url from PREVIEW_WORKER_URL when set', () => {
    const original = process.env.PREVIEW_WORKER_URL;
    process.env.PREVIEW_WORKER_URL = 'https://carapace-preview.example.workers.dev/';
    try {
      const result = preview('to-preview');
      assert.equal(result.url, 'https://carapace-preview.example.workers.dev/draft/blog/to-preview');
    } finally {
      if (original === undefined) delete process.env.PREVIEW_WORKER_URL;
      else process.env.PREVIEW_WORKER_URL = original;
    }
  });
});

describe('addImage', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    createPost('with-image', '<p>x</p>', { title: 'x', date: '2026-01-01' });
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('adds an image, returns dimensions, and commits it', async () => {
    const result = await addImage('with-image', 'photo.png', await makePng(4, 4));
    assert.equal(result.filename, 'photo.png');
    assert.equal(result.width, 4);
    assert.equal(result.height, 4);
    assert.ok(fs.existsSync(path.join(repo.contentDir, 'blog', 'with-image', 'photo.png')));
    assert.match(log(), /add image: blog\/with-image\/photo\.png/);
  });

  it('rejects when the target post does not exist', async () => {
    await assert.rejects(addImage('no-such-post', 'photo.png', await makePng(2, 2)), PostNotFoundError);
  });

  it('rejects non-image bytes', async () => {
    await assert.rejects(
      addImage('with-image', 'photo.png', Buffer.from('not an image')),
      ContentValidationError,
    );
  });

  it('rejects an extension/decoded-format mismatch', async () => {
    // Real bytes are PNG; filename claims JPEG.
    await assert.rejects(addImage('with-image', 'photo.jpg', await makePng(2, 2)), ContentValidationError);
  });

  it('rejects a path-traversal filename', async () => {
    await assert.rejects(
      addImage('with-image', '../../etc/photo.png', await makePng(2, 2)),
      ContentValidationError,
    );
  });

  it('rejects oversized input', async () => {
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);
    await assert.rejects(addImage('with-image', 'photo.png', oversized), ContentValidationError);
  });
});

describe('diff / log / revertCommit / revertFile — smoke tests', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    createPost('smoke', '<p>v1</p>', { title: 'Smoke', date: '2026-01-01' });
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
  });

  it('log lists commits touching a slug', () => {
    assert.match(log('smoke'), /create post: smoke/);
  });

  it('diff shows no changes against main right after commit', () => {
    assert.equal(diff('smoke'), '');
  });

  it('revertCommit reverts the most recent commit', () => {
    editPost('smoke', { html: '<p>v2</p>' });
    const latestHash = log('smoke').split('\n')[0].split(' ')[0];
    revertCommit(latestHash);
    assert.equal(readPost('smoke').html, '<p>v1</p>');
  });

  it('revertFile restores a slug to an older commit state', () => {
    editPost('smoke', { html: '<p>v2</p>' });
    const createCommitHash = log('smoke').split('\n')[1].split(' ')[0];
    revertFile('smoke', createCommitHash);
    assert.equal(readPost('smoke').html, '<p>v1</p>');
  });
});

describe('revalidate', () => {
  let originalHookUrl: string | undefined;

  beforeEach(() => {
    originalHookUrl = process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
  });
  afterEach(() => {
    if (originalHookUrl === undefined) delete process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
    else process.env.CLOUDFLARE_DEPLOY_HOOK_URL = originalHookUrl;
    mock.restoreAll();
  });

  it('throws when CLOUDFLARE_DEPLOY_HOOK_URL is unset', async () => {
    delete process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
    await assert.rejects(revalidate(), /CLOUDFLARE_DEPLOY_HOOK_URL is not configured/);
  });

  it('resolves when the hook responds ok', async () => {
    process.env.CLOUDFLARE_DEPLOY_HOOK_URL = 'https://example.com/hook';
    mock.method(globalThis, 'fetch', async () => new Response(null, { status: 200 }));
    await assert.doesNotReject(revalidate());
  });

  it('throws with the status when the hook responds not-ok', async () => {
    process.env.CLOUDFLARE_DEPLOY_HOOK_URL = 'https://example.com/hook';
    mock.method(
      globalThis,
      'fetch',
      async () => new Response(null, { status: 500, statusText: 'Internal Server Error' }),
    );
    await assert.rejects(revalidate(), /500/);
  });
});

describe('deployStatus', () => {
  const envKeys = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_PAGES_PROJECT'] as const;
  let original: Record<string, string | undefined>;

  beforeEach(() => {
    original = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));
    process.env.CLOUDFLARE_API_TOKEN = 'test-token';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'test-account';
    process.env.CLOUDFLARE_PAGES_PROJECT = 'test-project';
  });
  afterEach(() => {
    for (const k of envKeys) {
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
    }
    mock.restoreAll();
  });

  it('throws when any of the three required vars is unset', async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    await assert.rejects(deployStatus(), /all required for deploy_status/);
  });

  it('returns the latest deployment\'s status, url, and timestamps', async () => {
    mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            result: [
              {
                url: 'https://abc123.carapace-52x.pages.dev',
                created_on: '2026-07-17T00:00:00Z',
                modified_on: '2026-07-17T00:05:00Z',
                latest_stage: { status: 'success' },
              },
            ],
          }),
          { status: 200 },
        ),
    );

    const result = await deployStatus();
    assert.equal(result.status, 'success');
    assert.equal(result.url, 'https://abc123.carapace-52x.pages.dev');
    assert.equal(result.createdOn, '2026-07-17T00:00:00Z');
    assert.equal(result.modifiedOn, '2026-07-17T00:05:00Z');
  });

  it('throws with the status when the Cloudflare API responds not-ok', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('unauthorized', { status: 403 }));
    await assert.rejects(deployStatus(), /403/);
  });

  it('throws clearly when the project has no deployments at all', async () => {
    mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ result: [] }), { status: 200 }));
    await assert.rejects(deployStatus(), /No deployments found/);
  });
});
