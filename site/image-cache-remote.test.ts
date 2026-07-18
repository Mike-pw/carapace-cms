import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pullImageCache, pushImageCache } from './image-cache-remote.ts';

const envKeys = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_BUCKET_NAME', 'CLOUDFLARE_R2_TOKEN'] as const;

describe('pullImageCache / pushImageCache', () => {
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

  it('pullImageCache fetches only remote keys not already present locally', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_R2_TOKEN = 'token';

    fs.mkdirSync(path.join(tmpDir, '.image-cache'));
    fs.writeFileSync(path.join(tmpDir, '.image-cache', 'already-local-w480.avif'), 'existing');

    const fetched: string[] = [];
    mock.method(globalThis, 'fetch', async (url: string) => {
      if (url.endsWith('/objects')) {
        return new Response(
          JSON.stringify({ result: [{ key: 'already-local-w480.avif' }, { key: 'remote-only-w480.avif' }] }),
          { status: 200 },
        );
      }
      fetched.push(url);
      return new Response('remote image bytes', { status: 200 });
    });

    await pullImageCache();

    assert.deepEqual(fetched, [
      'https://api.cloudflare.com/client/v4/accounts/acc/r2/buckets/bucket/objects/remote-only-w480.avif',
    ]);
    assert.equal(
      fs.readFileSync(path.join(tmpDir, '.image-cache', 'remote-only-w480.avif'), 'utf8'),
      'remote image bytes',
    );
  });

  it('pushImageCache uploads only local keys not already present remotely', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
    process.env.CLOUDFLARE_BUCKET_NAME = 'bucket';
    process.env.CLOUDFLARE_R2_TOKEN = 'token';

    fs.mkdirSync(path.join(tmpDir, '.image-cache'));
    fs.writeFileSync(path.join(tmpDir, '.image-cache', 'already-remote-w480.avif'), 'x');
    fs.writeFileSync(path.join(tmpDir, '.image-cache', 'new-local-w480.avif'), 'y');

    const puts: { url: string; method?: string }[] = [];
    mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
      if (url.endsWith('/objects')) {
        return new Response(JSON.stringify({ result: [{ key: 'already-remote-w480.avif' }] }), { status: 200 });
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
    process.env.CLOUDFLARE_R2_TOKEN = 'token';

    mock.method(globalThis, 'fetch', async (url: string) => {
      if (url.endsWith('/objects')) {
        return new Response(JSON.stringify({ result: [{ key: 'broken-w480.avif' }] }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });
    mock.method(console, 'warn', () => {});

    await assert.doesNotReject(pullImageCache());
    assert.ok(!fs.existsSync(path.join(tmpDir, '.image-cache', 'broken-w480.avif')));
  });
});
