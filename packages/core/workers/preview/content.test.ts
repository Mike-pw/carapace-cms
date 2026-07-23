import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { getDraftPost, getDraftImage, DraftNotFoundError, type DraftFetchConfig } from './content.ts';

const config: DraftFetchConfig = { owner: 'Mike-pw', repo: 'carapace-content', token: 'test-token' };

function b64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}

describe('getDraftPost', () => {
  afterEach(() => mock.restoreAll());

  it('fetches, decodes, and merges index.html + index.json from the given branch', async () => {
    const calls: string[] = [];
    mock.method(globalThis, 'fetch', async (url: string) => {
      calls.push(url);
      if (url.includes('index.html')) {
        return new Response(JSON.stringify({ content: b64('<p>Hello draft</p>') }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ content: b64(JSON.stringify({ title: 'Draft Post', date: '2026-01-01' })) }),
        { status: 200 },
      );
    });

    const post = await getDraftPost(config, 'draft/blog/hello', 'blog', 'hello');

    assert.equal(post.slug, 'hello');
    assert.equal(post.title, 'Draft Post');
    assert.equal(post.date, '2026-01-01');
    assert.equal(post.html, '<p>Hello draft</p>');
    assert.ok(calls[0].includes('/repos/Mike-pw/carapace-content/contents/blog/hello/index.html'));
    assert.ok(calls[0].includes('ref=draft%2Fblog%2Fhello'));
  });

  it('sends the token as a Bearer auth header', async () => {
    let authHeader: string | undefined;
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      authHeader = (init?.headers as Record<string, string>)?.Authorization;
      return new Response(JSON.stringify({ content: b64('{}') }), { status: 200 });
    });
    await getDraftPost(config, 'draft/blog/x', 'blog', 'x').catch(() => {});
    assert.equal(authHeader, 'Bearer test-token');
  });

  it('throws DraftNotFoundError when the branch/file does not exist', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('not found', { status: 404 }));
    await assert.rejects(getDraftPost(config, 'draft/blog/missing', 'blog', 'missing'), DraftNotFoundError);
  });

  it('throws with the response body on a real API failure', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('rate limited', { status: 403 }));
    await assert.rejects(getDraftPost(config, 'draft/blog/x', 'blog', 'x'), /HTTP 403/);
  });

  it('throws clearly when GitHub omits inline content (over the ~1MB Contents API limit)', async () => {
    mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({}), { status: 200 }));
    await assert.rejects(getDraftPost(config, 'draft/blog/big', 'blog', 'big'), /no inline content/);
  });
});

describe('getDraftImage', () => {
  afterEach(() => mock.restoreAll());

  it('fetches and decodes raw image bytes from the branch', async () => {
    const rawBytes = new Uint8Array([137, 80, 78, 71]); // PNG magic bytes
    mock.method(globalThis, 'fetch', async (url: string) => {
      assert.ok(url.includes('/contents/blog/hello/cover.png'));
      return new Response(JSON.stringify({ content: Buffer.from(rawBytes).toString('base64') }), { status: 200 });
    });

    const bytes = await getDraftImage(config, 'draft/blog/hello', 'blog', 'hello', 'cover.png');
    assert.deepEqual([...bytes], [...rawBytes]);
  });

  it('throws DraftNotFoundError for a missing image', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('not found', { status: 404 }));
    await assert.rejects(
      getDraftImage(config, 'draft/blog/hello', 'blog', 'hello', 'missing.png'),
      DraftNotFoundError,
    );
  });
});
