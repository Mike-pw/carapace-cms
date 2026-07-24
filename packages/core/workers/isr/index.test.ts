import { describe, it, before, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
// Named `nodeCrypto`, not `crypto` — the global `crypto` (Web Crypto,
// used below via crypto.subtle for the HMAC signature tests) would
// otherwise be shadowed by this module-scoped import, since node:crypto's
// own default export has no top-level .subtle of its own.
import nodeCrypto from 'node:crypto';
import { pathsToPurge, createIsrHandler, type Env } from './index.ts';

function generatePkcs1KeyPair(): string {
  // Same shape as lib/github-app-auth.test.ts's own helper — GitHub App
  // keys are PKCS#1, and signAppJwt (called internally by
  // getInstallationToken) needs a real key Web Crypto can import, not a
  // placeholder string.
  return nodeCrypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  }).privateKey;
}

function b64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}

/**
 * Node has no `caches` global at all — the Cache API is Workers-runtime-only
 * (confirmed directly: `node -e "console.log(typeof caches)"` prints
 * "undefined" even on Node 24). A minimal in-memory stand-in, matching the
 * exact subset createIsrHandler actually calls (match/put/delete keyed by
 * request URL), same "mock what the Workers runtime provides" posture as
 * every other Worker test file in this project mocking `globalThis.fetch`.
 */
class FakeCache {
  private store = new Map<string, Response>();
  async match(request: Request): Promise<Response | undefined> {
    return this.store.get(request.url)?.clone();
  }
  async put(request: Request, response: Response): Promise<void> {
    this.store.set(request.url, response);
  }
  async delete(request: Request): Promise<boolean> {
    return this.store.delete(request.url);
  }
}

describe('pathsToPurge', () => {
  it('extracts /<collection>/<slug>/ from added/modified/removed entry files', () => {
    const paths = pathsToPurge({
      commits: [
        { added: ['blog/hello/index.html'], modified: [], removed: [] },
        { added: [], modified: ['docs/getting-started/index.json'], removed: [] },
        { added: [], modified: [], removed: ['blog/old-post/index.html'] },
      ],
    });
    assert.deepEqual(new Set(paths), new Set(['/blog/hello/', '/docs/getting-started/', '/blog/old-post/']));
  });

  it('dedupes when both index.html and index.json changed in one push', () => {
    const paths = pathsToPurge({
      commits: [{ added: [], modified: ['blog/hello/index.html', 'blog/hello/index.json'], removed: [] }],
    });
    assert.deepEqual(paths, ['/blog/hello/']);
  });

  it('ignores non-entry files (images, other paths)', () => {
    const paths = pathsToPurge({
      commits: [{ added: ['blog/hello/screenshot.png', 'tokens/tokens.json'], modified: [], removed: [] }],
    });
    assert.deepEqual(paths, []);
  });

  it('handles no commits / empty payload', () => {
    assert.deepEqual(pathsToPurge({}), []);
  });
});

describe('createIsrHandler', () => {
  const env: Env = {
    GITHUB_APP_ID: 'id',
    GITHUB_APP_PRIVATE_KEY: generatePkcs1KeyPair(),
    GITHUB_APP_INSTALLATION_ID: '1',
    CONTENT_REPO_OWNER: 'Mike-pw',
    CONTENT_REPO_NAME: 'carapace-content',
    PRODUCTION_ORIGIN: 'https://carapace-cms.com',
    ISR_WEBHOOK_SECRET: 'test-secret',
  };
  const deps = {
    renderPost: ((post: { title: string }) => ({ html: `<html>${post.title}</html>` })) as unknown as Parameters<
      typeof createIsrHandler
    >[0]['renderPost'],
    renderDocsPage: ((post: { title: string }) => ({ html: `<html>${post.title}</html>` })) as unknown as Parameters<
      typeof createIsrHandler
    >[0]['renderDocsPage'],
  };

  afterEach(() => mock.restoreAll());

  before(() => {
    (globalThis as unknown as { caches: { default: FakeCache } }).caches = { default: new FakeCache() };
  });
  after(() => {
    delete (globalThis as unknown as { caches?: unknown }).caches;
  });

  it('404s an unrecognized route', async () => {
    const handler = createIsrHandler(deps);
    const res = await handler.fetch(new Request('https://carapace-cms.com/about/'), env);
    assert.equal(res.status, 404);
  });

  it('rejects a purge webhook with a bad signature', async () => {
    const handler = createIsrHandler(deps);
    const res = await handler.fetch(
      new Request('https://carapace-cms.com/_purge', {
        method: 'POST',
        body: JSON.stringify({ commits: [] }),
        headers: { 'X-Hub-Signature-256': 'sha256=deadbeef' },
      }),
      env,
    );
    assert.equal(res.status, 401);
  });

  it('accepts a purge webhook with a correctly-signed payload', async () => {
    const handler = createIsrHandler(deps);
    const body = JSON.stringify({ commits: [{ added: ['blog/hello/index.html'], modified: [], removed: [] }] });
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.ISR_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
    ]);
    const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
    const signature = `sha256=${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

    const res = await handler.fetch(
      new Request('https://carapace-cms.com/_purge', {
        method: 'POST',
        body,
        headers: { 'X-Hub-Signature-256': signature },
      }),
      env,
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as { purged: string[] };
    assert.deepEqual(json.purged, ['/blog/hello/']);
  });

  it('renders a published blog post on a cache miss, then serves the cached copy on a second request without re-fetching', async () => {
    let contentFetches = 0;
    mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
      if (url.includes('/access_tokens')) {
        return new Response(JSON.stringify({ token: 'installation-token', expires_at: '2099-01-01T00:00:00Z' }), { status: 200 });
      }
      if (url.includes('/contents/')) {
        contentFetches++;
        if (url.includes('index.html')) return new Response(JSON.stringify({ content: b64('<p>Hi</p>') }), { status: 200 });
        return new Response(JSON.stringify({ content: b64(JSON.stringify({ title: 'Real Post', date: '2020-01-01' })) }), {
          status: 200,
        });
      }
      throw new Error(`Unexpected fetch in test: ${init?.method ?? 'GET'} ${url}`);
    });

    const handler = createIsrHandler(deps);
    const first = await handler.fetch(new Request('https://carapace-cms.com/blog/hello/'), env);
    assert.equal(first.status, 200);
    assert.equal(await first.text(), '<html>Real Post</html>');
    assert.equal(contentFetches, 2); // index.html + index.json, once

    const second = await handler.fetch(new Request('https://carapace-cms.com/blog/hello/'), env);
    assert.equal(await second.text(), '<html>Real Post</html>');
    assert.equal(contentFetches, 2, 'second request should be served from cache, not re-fetched');
  });

  it('purging a path forces a fresh render on the next request', async () => {
    mock.method(globalThis, 'fetch', async (url: string) => {
      if (url.includes('/access_tokens')) {
        return new Response(JSON.stringify({ token: 't', expires_at: '2099-01-01T00:00:00Z' }), { status: 200 });
      }
      if (url.includes('index.html')) return new Response(JSON.stringify({ content: b64('<p>Hi</p>') }), { status: 200 });
      return new Response(JSON.stringify({ content: b64(JSON.stringify({ title: 'Updated Post', date: '2020-01-01' })) }), {
        status: 200,
      });
    });
    const handler = createIsrHandler(deps);
    await handler.fetch(new Request('https://carapace-cms.com/blog/hello/'), env); // prime the cache

    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.ISR_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
    ]);
    const body = JSON.stringify({ commits: [{ added: [], modified: ['blog/hello/index.html'], removed: [] }] });
    const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
    const signature = `sha256=${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    await handler.fetch(
      new Request('https://carapace-cms.com/_purge', { method: 'POST', body, headers: { 'X-Hub-Signature-256': signature } }),
      env,
    );

    const after = await handler.fetch(new Request('https://carapace-cms.com/blog/hello/'), env);
    assert.equal(await after.text(), '<html>Updated Post</html>');
  });

  it('404s a draft entry rather than serving it', async () => {
    mock.method(globalThis, 'fetch', async (url: string) => {
      if (url.includes('/access_tokens')) {
        return new Response(JSON.stringify({ token: 't', expires_at: '2099-01-01T00:00:00Z' }), { status: 200 });
      }
      if (url.includes('index.html')) return new Response(JSON.stringify({ content: b64('<p>Hi</p>') }), { status: 200 });
      return new Response(JSON.stringify({ content: b64(JSON.stringify({ title: 'Draft', date: '2020-01-01', draft: true })) }), {
        status: 200,
      });
    });
    const handler = createIsrHandler(deps);
    const res = await handler.fetch(new Request('https://carapace-cms.com/blog/still-drafting/'), env);
    assert.equal(res.status, 404);
  });
});
