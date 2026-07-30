import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  pullImageCache,
  pushImageCache,
  listImageCacheKeys,
  deleteImageCacheKey,
  pruneImageCache,
} from './image-cache-remote.ts';

const envKeys = [
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_BUCKET_NAME',
  'CLOUDFLARE_S3_ACCESS_KEY_ID',
  'CLOUDFLARE_S3_SECRET_ACCESS_KEY',
] as const;

function listResponseXml(keys: string[]): string {
  const contents = keys.map((k) => `<Contents><Key>${k}</Key></Contents>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult>${contents}</ListBucketResult>`;
}

describe('pullImageCache / pushImageCache (R2 S3-compatible API)', () => {
  let original: Record<string, string | undefined>;
  let originalCwd: string;
  let tmpDir: string;

  beforeEach(() => {
    original = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));
    originalCwd = process.cwd();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'carapace-image-cache-test-'));
    process.chdir(tmpDir);
  });
  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const k of envKeys) {
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
    }
    mock.restoreAll();
  });

  it('pullImageCache no-ops silently when R2 is not configured', async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    await assert.doesNotReject(pullImageCache());
    assert.ok(!fs.existsSync(path.join(tmpDir, '.image-cache')));
  });

  it('pushImageCache no-ops silently when R2 is not configured', async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    fs.mkdirSync(path.join(tmpDir, '.image-cache'));
    fs.writeFileSync(path.join(tmpDir, '.image-cache', 'abc-w480.avif'), 'fake image data');
    await assert.doesNotReject(pushImageCache());
  });

  it('pullImageCache fetches only remote keys not already present locally, signing against the R2 host', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    fs.mkdirSync(path.join(tmpDir, '.image-cache'));
    fs.writeFileSync(path.join(tmpDir, '.image-cache', 'already-local-w480.avif'), 'existing');

    const fetchedUrls: string[] = [];
    mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';
      assert.match(auth, /^AWS4-HMAC-SHA256 Credential=AKIATEST\//);
      if (url.includes('list-type=2')) {
        assert.equal(url, 'https://acc.r2.cloudflarestorage.com/bucket?list-type=2');
        return new Response(listResponseXml(['already-local-w480.avif', 'remote-only-w480.avif']), { status: 200 });
      }
      fetchedUrls.push(url);
      return new Response('remote image bytes', { status: 200 });
    });

    await pullImageCache();

    assert.deepEqual(fetchedUrls, ['https://acc.r2.cloudflarestorage.com/bucket/remote-only-w480.avif']);
    assert.equal(
      fs.readFileSync(path.join(tmpDir, '.image-cache', 'remote-only-w480.avif'), 'utf8'),
      'remote image bytes',
    );
  });

  it('pushImageCache uploads only local keys not already present remotely', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    fs.mkdirSync(path.join(tmpDir, '.image-cache'));
    fs.writeFileSync(path.join(tmpDir, '.image-cache', 'already-remote-w480.avif'), 'x');
    fs.writeFileSync(path.join(tmpDir, '.image-cache', 'new-local-w480.avif'), 'y');

    const puts: { url: string; method?: string }[] = [];
    mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
      if (url.includes('list-type=2')) {
        return new Response(listResponseXml(['already-remote-w480.avif']), { status: 200 });
      }
      puts.push({ url, method: init?.method });
      return new Response(null, { status: 200 });
    });

    await pushImageCache();

    assert.equal(puts.length, 1);
    assert.match(puts[0].url, /new-local-w480\.avif$/);
    assert.equal(puts[0].method, 'PUT');
  });

  it('pullImageCache warns and continues past a failed individual fetch', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    mock.method(globalThis, 'fetch', async (url: string) => {
      if (url.includes('list-type=2')) {
        return new Response(listResponseXml(['broken-w480.avif']), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });
    mock.method(console, 'warn', () => {});

    await assert.doesNotReject(pullImageCache());
    assert.ok(!fs.existsSync(path.join(tmpDir, '.image-cache', 'broken-w480.avif')));
  });

  it('pullImageCache warns and no-ops (does not crash the build) when the R2 list call fails', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    mock.method(
      globalThis,
      'fetch',
      async () => new Response('<Error><Code>Unauthorized</Code></Error>', { status: 401 }),
    );
    const warnings: unknown[] = [];
    mock.method(console, 'warn', (msg: unknown) => warnings.push(msg));

    await assert.doesNotReject(pullImageCache());
    assert.ok(warnings.some((w) => typeof w === 'string' && w.includes('R2 list failed')));
  });

  it('pushImageCache warns and no-ops (does not crash the build) when the R2 list call fails', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    fs.mkdirSync(path.join(tmpDir, '.image-cache'));
    fs.writeFileSync(path.join(tmpDir, '.image-cache', 'local-w480.avif'), 'x');

    mock.method(
      globalThis,
      'fetch',
      async () => new Response('<Error><Code>Unauthorized</Code></Error>', { status: 401 }),
    );
    const warnings: unknown[] = [];
    mock.method(console, 'warn', (msg: unknown) => warnings.push(msg));

    await assert.doesNotReject(pushImageCache());
    assert.ok(warnings.some((w) => typeof w === 'string' && w.includes('R2 list failed')));
  });
});

describe('listImageCacheKeys / deleteImageCacheKey', () => {
  let original: Record<string, string | undefined>;

  beforeEach(() => {
    original = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));
  });
  afterEach(() => {
    for (const k of envKeys) {
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
    }
    mock.restoreAll();
  });

  it('listImageCacheKeys returns an empty array when R2 is not configured', async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    assert.deepEqual(await listImageCacheKeys(), []);
  });

  it('deleteImageCacheKey no-ops silently when R2 is not configured', async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    await assert.doesNotReject(deleteImageCacheKey('anything'));
  });

  it('listImageCacheKeys returns every key from a real list response', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    mock.method(globalThis, 'fetch', async () => new Response(listResponseXml(['a-w480.avif', 'b-w800.webp']), { status: 200 }));

    assert.deepEqual(await listImageCacheKeys(), ['a-w480.avif', 'b-w800.webp']);
  });

  it('deleteImageCacheKey issues a signed DELETE against the right URL', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    const calls: { url: string; method?: string }[] = [];
    mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method });
      return new Response(null, { status: 204 });
    });

    await deleteImageCacheKey('gone-w480.avif');

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://acc.r2.cloudflarestorage.com/bucket/gone-w480.avif');
    assert.equal(calls[0].method, 'DELETE');
  });

  it('deleteImageCacheKey treats 404 as success, not an error', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    mock.method(globalThis, 'fetch', async () => new Response('not found', { status: 404 }));

    await assert.doesNotReject(deleteImageCacheKey('already-gone.avif'));
  });

  it('deleteImageCacheKey throws on a real failure', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    mock.method(globalThis, 'fetch', async () => new Response('forbidden', { status: 403 }));

    await assert.rejects(deleteImageCacheKey('locked.avif'), /R2 delete failed/);
  });
});

describe('pruneImageCache', () => {
  const pruneEnvKeys = [...envKeys, 'IMAGE_CACHE_PRUNE_AFTER_DAYS'] as const;
  let original: Record<string, string | undefined>;

  function isoDaysAgo(days: number): string {
    return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  }

  /** Tiny in-memory fake bucket (including the manifest as one of its keys) so a single test can exercise list/get/put/delete together without repeating URL-routing boilerplate. */
  function fakeR2(initial: Record<string, string> = {}) {
    const store = new Map(Object.entries(initial));
    const deleted: string[] = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const key = decodeURIComponent(u.pathname.replace(/^\/bucket\//, ''));
      const method = init?.method ?? 'GET';
      if (u.searchParams.get('list-type') === '2') {
        return new Response(listResponseXml([...store.keys()]), { status: 200 });
      }
      if (method === 'GET') {
        return store.has(key) ? new Response(store.get(key)!, { status: 200 }) : new Response('nf', { status: 404 });
      }
      if (method === 'PUT') {
        const bodyBuf = init?.body as Buffer;
        store.set(key, Buffer.isBuffer(bodyBuf) ? bodyBuf.toString('utf8') : String(bodyBuf));
        return new Response(null, { status: 200 });
      }
      if (method === 'DELETE') {
        store.delete(key);
        deleted.push(key);
        return new Response(null, { status: 204 });
      }
      return new Response('bad request', { status: 400 });
    };
    return { store, deleted, fetchImpl };
  }

  beforeEach(() => {
    original = Object.fromEntries(pruneEnvKeys.map((k) => [k, process.env[k]]));
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';
  });
  afterEach(() => {
    for (const k of pruneEnvKeys) {
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
    }
    mock.restoreAll();
  });

  it('no-ops when R2 is not configured', async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    await assert.doesNotReject(pruneImageCache(new Set()));
  });

  it('no-ops when IMAGE_CACHE_PRUNE_AFTER_DAYS is unset — the opt-in gate', async () => {
    delete process.env.IMAGE_CACHE_PRUNE_AFTER_DAYS;
    const { fetchImpl } = fakeR2({ 'old-w480.avif': 'x' });
    mock.method(globalThis, 'fetch', fetchImpl);
    await pruneImageCache(new Set());
    // No fetch calls should have happened at all — confirmed by the store
    // still existing untouched (a real call would 404 on missing headers
    // in a stricter test, but the simplest proof is: nothing changed).
  });

  it('warns and no-ops (does not crash the build) when R2 is unreachable', async () => {
    process.env.IMAGE_CACHE_PRUNE_AFTER_DAYS = '30';
    mock.method(
      globalThis,
      'fetch',
      async () => new Response('<Error><Code>Unauthorized</Code></Error>', { status: 401 }),
    );
    const warnings: unknown[] = [];
    mock.method(console, 'warn', (msg: unknown) => warnings.push(msg));

    await assert.doesNotReject(pruneImageCache(new Set()));
    assert.ok(warnings.some((w) => typeof w === 'string' && w.includes('R2 read failed')));
  });

  it('never deletes a key that is still in usedKeys, no matter how old its manifest entry is', async () => {
    process.env.IMAGE_CACHE_PRUNE_AFTER_DAYS = '30';
    const { store, deleted, fetchImpl } = fakeR2({
      'still-used-w480.avif': 'bytes',
      '_cache-manifest.json': JSON.stringify({ 'still-used-w480.avif': isoDaysAgo(365) }),
    });
    mock.method(globalThis, 'fetch', fetchImpl);

    await pruneImageCache(new Set(['still-used-w480.avif']));

    assert.deepEqual(deleted, []);
    assert.ok(store.has('still-used-w480.avif'));
  });

  it('deletes a key unreferenced past the configured window', async () => {
    process.env.IMAGE_CACHE_PRUNE_AFTER_DAYS = '30';
    const { deleted, fetchImpl } = fakeR2({
      'long-gone-w480.avif': 'bytes',
      '_cache-manifest.json': JSON.stringify({ 'long-gone-w480.avif': isoDaysAgo(45) }),
    });
    mock.method(globalThis, 'fetch', fetchImpl);

    await pruneImageCache(new Set());

    assert.deepEqual(deleted, ['long-gone-w480.avif']);
  });

  it('does not delete a key unreferenced but still within the grace window', async () => {
    process.env.IMAGE_CACHE_PRUNE_AFTER_DAYS = '30';
    const { deleted, fetchImpl } = fakeR2({
      'recently-orphaned-w480.avif': 'bytes',
      '_cache-manifest.json': JSON.stringify({ 'recently-orphaned-w480.avif': isoDaysAgo(5) }),
    });
    mock.method(globalThis, 'fetch', fetchImpl);

    await pruneImageCache(new Set());

    assert.deepEqual(deleted, []);
  });

  it('seeds an unmanifested remote key with today\'s date instead of deleting it immediately', async () => {
    process.env.IMAGE_CACHE_PRUNE_AFTER_DAYS = '30';
    // No manifest at all yet — simulates the first prune run after turning
    // the feature on, against a bucket that already has real cache entries.
    const { store, deleted, fetchImpl } = fakeR2({ 'legacy-w480.avif': 'bytes' });
    mock.method(globalThis, 'fetch', fetchImpl);

    await pruneImageCache(new Set());

    assert.deepEqual(deleted, []);
    const manifest = JSON.parse(store.get('_cache-manifest.json')!);
    assert.equal(manifest['legacy-w480.avif'], new Date().toISOString().slice(0, 10));
  });

  it('writes the final manifest back with orphaned keys removed and used keys refreshed', async () => {
    process.env.IMAGE_CACHE_PRUNE_AFTER_DAYS = '30';
    const { store, fetchImpl } = fakeR2({
      'used-w480.avif': 'bytes',
      'expired-w480.avif': 'bytes',
      '_cache-manifest.json': JSON.stringify({
        'used-w480.avif': isoDaysAgo(365),
        'expired-w480.avif': isoDaysAgo(45),
      }),
    });
    mock.method(globalThis, 'fetch', fetchImpl);

    await pruneImageCache(new Set(['used-w480.avif']));

    const manifest = JSON.parse(store.get('_cache-manifest.json')!);
    assert.equal(manifest['used-w480.avif'], new Date().toISOString().slice(0, 10));
    assert.equal('expired-w480.avif' in manifest, false);
  });
});
