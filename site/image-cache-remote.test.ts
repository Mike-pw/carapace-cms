import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pullImageCache, pushImageCache, listImageCacheKeys, deleteImageCacheKey } from './image-cache-remote.ts';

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

  it('throws with the response body when the R2 list call fails', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_S3_ACCESS_KEY_ID = 'AKIATEST';
    process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY = 'secret';

    mock.method(
      globalThis,
      'fetch',
      async () => new Response('<Error><Code>Unauthorized</Code></Error>', { status: 401 }),
    );

    await assert.rejects(pullImageCache(), /R2 list failed: HTTP 401/);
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
