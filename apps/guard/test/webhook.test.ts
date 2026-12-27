import { describe, expect, it } from 'vitest';
import { AGENT_LINE } from '../src/pages.js';
import { ORIGIN, fixture, send, sign, webhook, world } from './helpers.js';

const content = fixture('pull_request.opened.content');
const code = fixture('pull_request.opened.code');

describe('the webhook door', () => {
  it('answers 401 to a body with no signature, and calls nobody', async () => {
    const w = world();
    const { res } = await send(w, webhook('pull_request', code, null));
    expect(res.status).toBe(401);
    expect(w.calls).toEqual([]);
  });

  it.each([
    ['a wrong signature', 'sha256=' + '0'.repeat(64)],
    ['a signature made with another secret', sign(code, 'someone-elses-secret')],
    ['the signature of another body', sign(content)],
    ['a signature that is not hex', 'sha256=zzzz'],
    ['the older sha1 form', 'sha1=' + '0'.repeat(40)],
  ])('answers 401 to %s, and calls nobody', async (_what, signature) => {
    const w = world();
    const { res } = await send(w, webhook('pull_request', code, signature));
    expect(res.status).toBe(401);
    expect(w.calls).toEqual([]);
  });

  it('answers 400 to a signed body that is not JSON', async () => {
    const { res } = await send(world(), webhook('pull_request', 'not json'));
    expect(res.status).toBe(400);
  });

  it.each([
    ['ping', 'ping'],
    ['installation', 'installation.created'],
    ['check_suite', 'check_suite.requested'],
    ['pull_request', 'pull_request.closed'],
  ])('answers 204 to a %s event it has no work for, and calls nobody', async (event, name) => {
    const w = world();
    const { res } = await send(w, webhook(event, fixture(name)));
    expect(res.status).toBe(204);
    expect(w.calls).toEqual([]);
  });

  it('answers 503 when a secret is missing', async () => {
    const { handle } = await import('../src/index.js');
    const res = await handle(webhook('pull_request', code), { APP_ID: '1' } as never, { waitUntil: () => {} });
    expect(res.status).toBe(503);
  });
});

describe('a pull request that only touches content', () => {
  it('gets a passing check, with nobody asked', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    const { res, answeredBeforeWork } = await send(w, webhook('pull_request', content));
    expect(res.status).toBe(202);
    // GitHub waits ten seconds, so it is answered before any check is posted.
    expect(answeredBeforeWork).toBe(true);
    expect(w.checks).toHaveLength(1);
    expect(w.checks[0]).toMatchObject({
      name: 'carapace-guard',
      head_sha: JSON.parse(content).pull_request.head.sha,
      status: 'completed',
      conclusion: 'success',
      output: { title: 'Content only' },
    });
    expect(w.checks[0].details_url).toBeUndefined();
  });

  it('asks for a token for that one repository only', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    await send(w, webhook('pull_request', content));
    const token = w.calls.find((call) => call.url.endsWith('/app/installations/3003/access_tokens'));
    expect(token?.body).toEqual({ repository_ids: [2002] });
  });
});

describe('a pull request that touches astro.config.mjs', () => {
  it('is held, with a link to the yes page', async () => {
    const w = world({ files: { 2: [{ filename: 'astro.config.mjs' }] } });
    const { res } = await send(w, webhook('pull_request', code));
    expect(res.status).toBe(202);
    expect(w.checks).toHaveLength(1);
    expect(w.checks[0]).toMatchObject({ name: 'carapace-guard', conclusion: 'action_required', output: { title: 'Held for the owner' } });
    // An agent reads the check before it opens any link, so the line for it is there too.
    expect(w.checks[0].output.summary).toContain(AGENT_LINE);
    expect(w.checks[0].details_url).toMatch(new RegExp(`^${ORIGIN}/yes\\?t=[A-Za-z0-9_-]+$`));
    expect(w.checks[0].output.summary).toContain(w.checks[0].details_url);
  });

  it('names no file and no repository on the check or in its link', async () => {
    const w = world({ files: { 2: [{ filename: 'astro.config.mjs' }] } });
    await send(w, webhook('pull_request', code));
    const check = JSON.stringify(w.checks[0]);
    expect(check).not.toContain('astro.config.mjs');
    // The link's value is encrypted, so the repository's name can't be read out of it.
    const sealed = new URL(w.checks[0].details_url).searchParams.get('t')!;
    expect(Buffer.from(sealed, 'base64url').toString('latin1')).not.toContain('octo-site');
  });

  it('is held again when a new commit is pushed', async () => {
    const pushed = fixture('pull_request.synchronize');
    const w = world({ files: { 2: [{ filename: 'astro.config.mjs' }] } });
    await send(w, webhook('pull_request', pushed));
    expect(w.checks[0]).toMatchObject({ conclusion: 'action_required', head_sha: JSON.parse(pushed).pull_request.head.sha });
  });
});

describe('a pull request the guard holds without listing it', () => {
  const withCount = (count: number): string => {
    const event = JSON.parse(content);
    event.pull_request.changed_files = count;
    return JSON.stringify(event);
  };

  it.each([
    [0, 'no files'],
    [3001, 'more than GitHub will list'],
    [3100, 'the size measured in step G1'],
  ])('holds a change of %i files (%s) and never asks for the list', async (count) => {
    const w = world();
    await send(w, webhook('pull_request', withCount(count)));
    expect(w.checks[0]).toMatchObject({ conclusion: 'action_required' });
    expect(w.calls.some((call) => call.url.includes('/files'))).toBe(false);
  });

  it('lists a change of 250 files over three pages', async () => {
    const files = Array.from({ length: 250 }, (_, i) => ({ filename: `content/p${i}.mdoc` }));
    const w = world({ files: { 1: files } });
    await send(w, webhook('pull_request', withCount(250)));
    expect(w.calls.filter((call) => call.url.includes('/files'))).toHaveLength(3);
    expect(w.checks[0]).toMatchObject({ conclusion: 'success' });
  });
});

describe('when GitHub does not answer', () => {
  it('posts no check, so nothing merges', async () => {
    const w = world({ down: true });
    const { res } = await send(w, webhook('pull_request', code));
    expect(res.status).toBe(202);
    expect(w.checks).toEqual([]);
  });
});
