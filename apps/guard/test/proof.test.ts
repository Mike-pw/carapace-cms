import { describe, expect, it } from 'vitest';
import { SEARCH_CODES, SEARCH_SAYS, SEARCH_SHOWS } from '../src/search.js';
import { MERGE, ORIGIN, REPO, fixture, forPull, jobToken, proof, send, webhook, world, type World } from './helpers.js';

/** The site's check proving itself to the guard (step 8): a content change passes on the check's signed word, and on nothing else. */

const content = fixture('pull_request.opened.content');
const head = JSON.parse(content).pull_request.head.sha;
const waiting = async (over: Partial<World> = {}): Promise<World> => {
  const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] }, ...over });
  await send(w, webhook('pull_request', content));
  return w;
};
const said = (w: World): unknown[] => w.checks.map((check) => check.conclusion ?? check.status);

describe('a content change and the check’s proof', () => {
  it('waits, then passes when the check says it passed and search engines lose nothing', async () => {
    const w = await waiting();
    expect(said(w)).toEqual(['in_progress']);
    const { res } = await send(w, proof());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('Carapace Guard passed this change.\n');
    expect(said(w)).toEqual(['in_progress', 'success']);
    expect(w.checks[1]).toMatchObject({ head_sha: head, output: { title: 'Content only' } });
  });

  it('is held for the owner when search engines can lose something, in the guard’s own words', async () => {
    const w = await waiting();
    const { res } = await send(w, proof(['title', 'unlisted']));
    expect(res.status).toBe(200);
    expect(said(w)).toEqual(['in_progress', 'action_required']);
    const check = w.checks[1];
    expect(check.output.title).toBe('Needs your OK');
    // In the guard's order, whatever order they were sent in.
    expect(check.output.summary).toContain(`- ${SEARCH_SAYS.unlisted}\n- ${SEARCH_SAYS.title}`);
    expect(check.details_url).toMatch(new RegExp(`^${ORIGIN}/yes\\?t=`));
    expect(check.output.summary).toContain(check.details_url);
  });

  it('has a sentence for every code', () => {
    for (const code of SEARCH_CODES) expect(SEARCH_SAYS[code]).toMatch(/\.$/);
  });

  it('the owner approves a change held for search, on a page that says why', async () => {
    const w = await waiting();
    await send(w, proof(['address-gone']));
    const yesUrl = w.checks[1].details_url as string;
    const state = new URL(yesUrl).searchParams.get('t')!;
    const review = (await send(w, new Request(`${ORIGIN}/callback?code=sign-in-code&state=${state}`))).res.headers.get('Location')!;
    const html = await (await send(w, new Request(review))).res.text();
    expect(html).toContain('search engines can lose something by it');
    expect(html).toContain(SEARCH_SAYS['address-gone']);
    const grant = html.match(/name="grant" value="([^"]+)"/)![1]!;
    const approved = await send(w, new Request(`${ORIGIN}/approve`, { method: 'POST', body: new URLSearchParams({ grant }), headers: { Origin: ORIGIN } }));
    expect(approved.res.status).toBe(200);
    expect(said(w).at(-1)).toBe('success');
  });
});

describe('two things search engines can lose come one at a time', () => {
  it('each on a page of its own, with why it matters and where to look, and the button on the last', async () => {
    const w = await waiting();
    await send(w, proof(['title', 'unlisted']));
    const state = new URL(w.checks[1].details_url as string).searchParams.get('t')!;
    const review = (await send(w, new Request(`${ORIGIN}/callback?code=sign-in-code&state=${state}`))).res.headers.get('Location')!;
    const first = await (await send(w, new Request(review))).res.text();
    expect(first).toContain('search engines can lose something by it');
    expect(first).toContain('<p class="step">1 of 2</p>');
    expect(first).toContain(`<h2>${SEARCH_SHOWS.unlisted.name}</h2>`);
    expect(first).toContain(SEARCH_SHOWS.unlisted.why);
    expect(first).toContain(`<strong>Look at:</strong> ${SEARCH_SHOWS.unlisted.look}`);
    expect(first).not.toContain(SEARCH_SHOWS.title.name);
    expect(first).not.toContain('name="grant"');
    const next = ORIGIN + first.match(/href="(\/review\?g=[^"]+)"/)![1]!;
    const second = await (await send(w, new Request(next))).res.text();
    expect(second).toContain('<p class="step">2 of 2</p>');
    expect(second).toContain(`<h2>${SEARCH_SHOWS.title.name}</h2>`);
    expect(second).toContain('name="grant"');
  });

  it('has a name, a reason and a place to look for every code', () => {
    for (const code of SEARCH_CODES) {
      const { name, why, look } = SEARCH_SHOWS[code];
      expect(name).not.toMatch(/\.$/);
      expect(why).toMatch(/\.$/);
      expect(look).toMatch(/[.?]$/);
    }
  });
});

describe('a proof the guard doesn’t take', () => {
  const refused = async (token: string, over: Partial<World> = {}): Promise<World> => {
    const w = await waiting(over);
    const { res } = await send(w, proof([], token));
    expect(res.status).toBe(401);
    expect(said(w)).toEqual(['in_progress']);
    return w;
  };

  it('a token someone else signed', () => refused(jobToken({}, 'stranger')));
  it('a token made for another guard', () => refused(jobToken({ aud: 'https://another-guard.example' })));
  it('a token that has run out', () => refused(jobToken({ exp: Math.floor(Date.now() / 1000) - 1 })));
  it('a token from another issuer', () => refused(jobToken({ iss: 'https://token.example' })));
  it('a run that wasn’t for a pull request', () => refused(jobToken({ event_name: 'push', ref: 'refs/heads/main' })));
  it('a run of another workflow file', () => refused(jobToken({ workflow_ref: `${REPO}/.github/workflows/other.yml@refs/pull/1/merge` })));
  it('a job called from another file', () => refused(jobToken({ job_workflow_ref: `${REPO}/.github/workflows/other.yml@refs/pull/1/merge` })));
  it('a token with its signature cut off', () => refused(jobToken().split('.').slice(0, 2).join('.')));
  it('a token whose claims were changed after signing', async () => {
    const [h, , s] = jobToken().split('.');
    const [, other] = jobToken(forPull(2)).split('.');
    await refused(`${h}.${other}.${s}`);
  });
  it('words that aren’t a token', () => refused('not-a-token'));

  it('a code that isn’t one of the guard’s, so nothing of the site’s can ride in', async () => {
    const w = await waiting();
    const { res } = await send(w, proof(['/secret-page/']));
    expect(res.status).toBe(400);
    expect(said(w)).toEqual(['in_progress']);
  });

  it('a body that isn’t JSON', async () => {
    const w = await waiting();
    const { res } = await send(w, new Request(`${ORIGIN}/proof`, { method: 'POST', body: 'hello' }));
    expect(res.status).toBe(400);
  });

  it('a run made on another merge: the head or the base moved since', async () => {
    const w = await waiting();
    const { res } = await send(w, proof([], jobToken({ sha: '6'.repeat(40) })));
    expect(res.status).toBe(409);
    expect(said(w)).toEqual(['in_progress']);
  });

  it('asks again while GitHub works the merge out, then gives up', async () => {
    const w = await waiting({ pulls: { 1: { sha: head, changed_files: 1, state: 'open', merge: null } } });
    const { res } = await send(w, proof());
    expect(res.status).toBe(409);
    expect(w.waits).toEqual([2000, 2000]);
  });

  it('a repository the guard isn’t installed on', async () => {
    const w = await waiting({ notInstalled: true });
    const { res } = await send(w, proof());
    expect(res.status).toBe(404);
    expect(said(w)).toEqual(['in_progress']);
  });

  it('a pull request into another branch gets nothing, whatever its run says', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] }, pulls: { 1: { sha: head, changed_files: 1, state: 'open', base: 'side' } } });
    await send(w, webhook('pull_request', content));
    const { res } = await send(w, proof());
    expect(res.status).toBe(200);
    expect(w.checks).toEqual([]);
  });

  it('a change the guard holds for what it touches stays held: the check’s word changes nothing', async () => {
    const w = world({ files: { 1: [{ filename: 'src/blocks.mjs' }] } });
    await send(w, webhook('pull_request', content));
    expect(said(w)).toEqual(['action_required']);
    const { res } = await send(w, proof());
    expect(res.status).toBe(200);
    expect(said(w)).toEqual(['action_required']);
  });

  it('a change to the checks stays refused', async () => {
    const w = world({ files: { 1: [{ filename: '.github/workflows/check.yml' }] } });
    await send(w, webhook('pull_request', content));
    await send(w, proof());
    expect(said(w)).toEqual(['failure']);
  });
});

describe('a content change from a fork', () => {
  it('is held for the owner at once, since its run gets no token', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] }, pulls: { 1: { sha: head, changed_files: 1, state: 'open', fork: true } } });
    await send(w, webhook('pull_request', content));
    expect(said(w)).toEqual(['action_required']);
    expect(w.checks[0].output.summary).toContain('It comes from a copy of the repository');
    expect(w.checks[0].details_url).toMatch(new RegExp(`^${ORIGIN}/yes\\?t=`));
    expect(MERGE).toHaveLength(40);
  });
});
