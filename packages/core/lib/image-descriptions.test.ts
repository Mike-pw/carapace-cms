import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  createPost,
  editPost,
  readPost,
  addImage,
  writeSite,
  searchImages,
  listImages,
} from './content-ops.ts';
import { ContentValidationError } from './content-validation.ts';
import { setupTempContentRepo, teardownTempContentRepo, type TempRepo } from './test-helpers.ts';

function makePng(w: number, h: number): Promise<Buffer> {
  return sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 0, b: 0 } } })
    .png()
    .toBuffer();
}

function anthropicOk(description: string, altText: string) {
  return async () =>
    new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ description, altText }) }] }), {
      status: 200,
    });
}

let repo: TempRepo;
let originalCwd: string;

describe('addImage — upload-time description enrichment', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    createPost('post', '<p>body</p>', { title: 'Post', date: '2026-01-01' });
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
    mock.restoreAll();
  });

  it('stores description + altText in index.json when a key is configured', async () => {
    writeSite({ imageDescriptionApiKey: 'sk-ant-test' });
    mock.method(globalThis, 'fetch', anthropicOk('A red square test image.', 'Red square'));

    const result = await addImage('post', 'photo.png', await makePng(4, 4));
    assert.equal(result.filename, 'photo.png');
    // Upload itself still succeeded.
    assert.ok(fs.existsSync(path.join(repo.contentDir, 'blog', 'post', 'photo.png')));
    // And the description landed in metadata.
    const { metadata } = readPost('post');
    assert.deepEqual(metadata.images, {
      'photo.png': { description: 'A red square test image.', altText: 'Red square' },
    });
  });

  it('still succeeds (image committed, no images metadata) when describeImage throws', async () => {
    writeSite({ imageDescriptionApiKey: 'sk-ant-test' });
    mock.method(globalThis, 'fetch', async () => {
      throw new Error('network down');
    });

    const result = await addImage('post', 'photo.png', await makePng(4, 4));
    assert.equal(result.filename, 'photo.png');
    assert.ok(fs.existsSync(path.join(repo.contentDir, 'blog', 'post', 'photo.png')));
    assert.equal(readPost('post').metadata.images, undefined);
  });

  it('still succeeds (no images metadata) when the API returns a non-OK response', async () => {
    writeSite({ imageDescriptionApiKey: 'sk-ant-test' });
    mock.method(globalThis, 'fetch', async () => new Response('bad key', { status: 401 }));

    await addImage('post', 'photo.png', await makePng(4, 4));
    assert.equal(readPost('post').metadata.images, undefined);
  });

  it('does not call the API at all when no key is configured', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => {
      throw new Error('should not be called');
    });
    await addImage('post', 'photo.png', await makePng(4, 4));
    assert.equal(fetchMock.mock.callCount(), 0);
    assert.equal(readPost('post').metadata.images, undefined);
  });
});

describe('search_images / list_images', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    writeSite({ imageDescriptionApiKey: 'sk-ant-test' });
    createPost('post-a', '<p>a</p>', { title: 'A', date: '2026-01-01' });
    createPost('post-b', '<p>b</p>', { title: 'B', date: '2026-01-02' });
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
    mock.restoreAll();
  });

  it('lists every described image and searches by description substring', async () => {
    mock.method(globalThis, 'fetch', anthropicOk('A red bicycle on a street.', 'Red bicycle'));
    await addImage('post-a', 'bike.png', await makePng(3, 3));
    mock.restoreAll();
    mock.method(globalThis, 'fetch', anthropicOk('A blue sailboat on the water.', 'Blue sailboat'));
    await addImage('post-b', 'boat.png', await makePng(3, 3));

    const all = listImages();
    assert.equal(all.length, 2);
    const byFile = Object.fromEntries(all.map((i) => [i.filename, i]));
    assert.equal(byFile['bike.png'].slug, 'post-a');
    assert.equal(byFile['bike.png'].collection, 'blog');
    assert.equal(byFile['bike.png'].status, 'published');
    assert.equal(byFile['boat.png'].altText, 'Blue sailboat');

    const bicycle = searchImages('bicycle');
    assert.equal(bicycle.length, 1);
    assert.equal(bicycle[0].filename, 'bike.png');

    // Matches alt text and filename too, case-insensitively.
    assert.equal(searchImages('SAILBOAT').length, 1);
    assert.equal(searchImages('boat.png').length, 1);
    // No match.
    assert.equal(searchImages('helicopter').length, 0);
  });
});

describe('editPost — auto-alt-text backfill from stored descriptions', () => {
  beforeEach(() => {
    originalCwd = process.cwd();
    repo = setupTempContentRepo();
    process.chdir(repo.dir);
    writeSite({ imageDescriptionApiKey: 'sk-ant-test' });
    createPost('post', '<p>intro</p>', { title: 'Post', date: '2026-01-01' });
  });
  afterEach(() => {
    process.chdir(originalCwd);
    teardownTempContentRepo(repo);
    mock.restoreAll();
  });

  it('fills alt into an <img> that references a described image', async () => {
    mock.method(globalThis, 'fetch', anthropicOk('A mountain lake at dawn.', 'Mountain lake at dawn'));
    await addImage('post', 'lake.png', await makePng(3, 3));

    // Author writes an <img> with no alt — normally rejected by the
    // missing-alt gate, but backfill fills it from stored metadata first.
    editPost('post', { html: '<p><img src="lake.png"></p>' });
    const { html } = readPost('post');
    assert.equal(html, '<p><img src="lake.png" alt="Mountain lake at dawn"></p>');
  });

  it('still rejects an <img> missing alt when no description is stored for it', async () => {
    // No image uploaded/described for this src, so backfill can't help and
    // the accessibility gate still fires.
    assert.throws(() => editPost('post', { html: '<p><img src="undescribed.png"></p>' }), ContentValidationError);
  });
});
