import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  findNewlyDuePost,
  listBlogPostDates,
  getLatestDeploymentTime,
  checkAndTriggerPublish,
  type DeployCheckConfig,
} from './deploy-check.ts';

const config: DeployCheckConfig = {
  githubToken: 'gh-token',
  repoOwner: 'Mike-pw',
  repoName: 'carapace-content',
  cloudflareApiToken: 'cf-token',
  cloudflareAccountId: 'acc',
  cloudflarePagesProject: 'carapace',
  deployHookUrl: 'https://example.com/hook',
};

function b64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}

describe('findNewlyDuePost (pure)', () => {
  const since = new Date('2026-07-18T00:00:00Z');
  const now = new Date('2026-07-18T12:00:00Z');

  it('finds a non-draft post dated between the last deployment and now', () => {
    const due = findNewlyDuePost(
      [{ slug: 'newly-due', date: '2026-07-18T09:00:00Z' }],
      since,
      now,
    );
    assert.equal(due, 'newly-due');
  });

  it('ignores posts still in the future', () => {
    assert.equal(findNewlyDuePost([{ slug: 'later', date: '2026-07-19T09:00:00Z' }], since, now), null);
  });

  it('ignores posts already live before the last deployment', () => {
    assert.equal(findNewlyDuePost([{ slug: 'old', date: '2026-07-01T00:00:00Z' }], since, now), null);
  });

  it('ignores drafts even when their date is newly due', () => {
    assert.equal(
      findNewlyDuePost([{ slug: 'draft', date: '2026-07-18T09:00:00Z', draft: true }], since, now),
      null,
    );
  });

  it('boundary: a post dated exactly at the last deployment time is NOT newly due (was already included in that build)', () => {
    assert.equal(findNewlyDuePost([{ slug: 'exact', date: '2026-07-18T00:00:00Z' }], since, now), null);
  });

  it('boundary: a post dated exactly now IS due (matches lib/posts.ts::isFutureDated, which uses strict >)', () => {
    assert.equal(findNewlyDuePost([{ slug: 'right-now', date: '2026-07-18T12:00:00Z' }], since, now), 'right-now');
  });
});

describe('listBlogPostDates', () => {
  afterEach(() => mock.restoreAll());

  it('lists each blog subdirectory and reads its index.json date/draft', async () => {
    mock.method(globalThis, 'fetch', async (url: string) => {
      if (url.endsWith('/contents/blog?ref=main')) {
        return new Response(
          JSON.stringify([
            { name: 'post-a', type: 'dir' },
            { name: 'post-b', type: 'dir' },
            { name: 'stray-file.txt', type: 'file' },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('post-a')) {
        return new Response(JSON.stringify({ content: b64('{"date":"2026-01-01"}') }), { status: 200 });
      }
      return new Response(JSON.stringify({ content: b64('{"date":"2026-02-01","draft":true}') }), {
        status: 200,
      });
    });

    const posts = await listBlogPostDates(config);
    assert.deepEqual(posts, [
      { slug: 'post-a', date: '2026-01-01', draft: undefined },
      { slug: 'post-b', date: '2026-02-01', draft: true },
    ]);
  });

  it('throws on a GitHub API failure', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('forbidden', { status: 403 }));
    await assert.rejects(listBlogPostDates(config), /HTTP 403/);
  });
});

describe('getLatestDeploymentTime', () => {
  afterEach(() => mock.restoreAll());

  it('reads created_on from the latest deployment', async () => {
    mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response(JSON.stringify({ result: [{ created_on: '2026-07-18T06:00:00Z' }] }), { status: 200 }),
    );
    const t = await getLatestDeploymentTime(config);
    assert.equal(t.toISOString(), '2026-07-18T06:00:00.000Z');
  });

  it('throws when there are no deployments at all', async () => {
    mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ result: [] }), { status: 200 }));
    await assert.rejects(getLatestDeploymentTime(config), /No deployments found/);
  });
});

describe('checkAndTriggerPublish', () => {
  afterEach(() => mock.restoreAll());

  function mockWorld(opts: { postDate: string; lastDeploy: string }) {
    const hookCalls: string[] = [];
    mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
      if (url === config.deployHookUrl) {
        hookCalls.push(init?.method ?? 'GET');
        return new Response(null, { status: 200 });
      }
      if (url.endsWith('/contents/blog?ref=main')) {
        return new Response(JSON.stringify([{ name: 'the-post', type: 'dir' }]), { status: 200 });
      }
      if (url.includes('index.json')) {
        return new Response(JSON.stringify({ content: b64(JSON.stringify({ date: opts.postDate })) }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ result: [{ created_on: opts.lastDeploy }] }), { status: 200 });
    });
    return hookCalls;
  }

  it('fires the deploy hook when a post became due since the last deployment', async () => {
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const longAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const hookCalls = mockWorld({ postDate: past, lastDeploy: longAgo });

    const result = await checkAndTriggerPublish(config);
    assert.equal(result.triggered, true);
    assert.match(result.reason, /the-post/);
    assert.deepEqual(hookCalls, ['POST']);
  });

  it('does not fire the hook when nothing is newly due', async () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const recent = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hookCalls = mockWorld({ postDate: future, lastDeploy: recent });

    const result = await checkAndTriggerPublish(config);
    assert.equal(result.triggered, false);
    assert.deepEqual(hookCalls, []);
  });
});
