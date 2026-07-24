import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { getPublishedPost, EntryNotVisibleError } from './content.ts';
import type { DraftFetchConfig } from '../preview/content.ts';

const config: DraftFetchConfig = { owner: 'Mike-pw', repo: 'carapace-content', token: 'test-token' };

function b64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}

function mockEntry(frontmatter: Record<string, unknown>): void {
  mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('index.html')) {
      return new Response(JSON.stringify({ content: b64('<p>Hello</p>') }), { status: 200 });
    }
    return new Response(JSON.stringify({ content: b64(JSON.stringify(frontmatter)) }), { status: 200 });
  });
}

describe('getPublishedPost', () => {
  afterEach(() => mock.restoreAll());

  it('reads from main, not a draft branch', async () => {
    const calls: string[] = [];
    mock.method(globalThis, 'fetch', async (url: string) => {
      calls.push(url);
      if (url.includes('index.html')) return new Response(JSON.stringify({ content: b64('<p>Hi</p>') }), { status: 200 });
      return new Response(JSON.stringify({ content: b64(JSON.stringify({ title: 'T', date: '2020-01-01' })) }), {
        status: 200,
      });
    });

    await getPublishedPost(config, 'blog', 'hello');
    assert.ok(calls[0].includes('ref=main'));
  });

  it('returns a visible, non-draft, non-future post', async () => {
    mockEntry({ title: 'Visible Post', date: '2020-01-01' });
    const post = await getPublishedPost(config, 'blog', 'hello');
    assert.equal(post.title, 'Visible Post');
  });

  it('rejects a draft post', async () => {
    mockEntry({ title: 'Draft', date: '2020-01-01', draft: true });
    await assert.rejects(() => getPublishedPost(config, 'blog', 'hello'), EntryNotVisibleError);
  });

  it('rejects an archived post', async () => {
    mockEntry({ title: 'Archived', date: '2020-01-01', archived: true });
    await assert.rejects(() => getPublishedPost(config, 'blog', 'hello'), EntryNotVisibleError);
  });

  it('rejects a future-dated post', async () => {
    mockEntry({ title: 'Future', date: '2099-01-01' });
    await assert.rejects(() => getPublishedPost(config, 'blog', 'hello'), EntryNotVisibleError);
  });
});
