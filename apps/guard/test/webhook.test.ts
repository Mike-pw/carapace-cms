import { describe, expect, it } from 'vitest';
import { LOOK_FIRST } from '../src/classify.js';
import { AGENT_LINE } from '../src/pages.js';
import { ORIGIN, fixture, forPull, jobToken, proof, send, sign, webhook, world } from './helpers.js';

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
    // Not passed yet: it waits for the site's own check to prove it ran, and says where to send the proof.
    expect(w.checks).toHaveLength(1);
    expect(w.checks[0]).toMatchObject({ name: 'carapace-guard', head_sha: JSON.parse(content).pull_request.head.sha, status: 'in_progress', output: { title: 'Waiting for the check' }, details_url: `${ORIGIN}/proof` });
    expect(w.checks[0].conclusion).toBeUndefined();
    // The check passed and says so, with nothing for search engines to lose.
    const told = await send(w, proof());
    expect(told.res.status).toBe(200);
    expect(w.checks).toHaveLength(2);
    expect(w.checks[1]).toMatchObject({
      name: 'carapace-guard',
      head_sha: JSON.parse(content).pull_request.head.sha,
      status: 'completed',
      conclusion: 'success',
      output: { title: 'Content only' },
    });
    expect(w.checks[1].details_url).toBeUndefined();
  });

  it('asks for a token for that one repository only', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    await send(w, webhook('pull_request', content));
    const token = w.calls.find((call) => call.url.endsWith('/app/installations/3003/access_tokens'));
    expect(token?.body).toEqual({ repository_ids: [2002] });
  });
});

describe('a pull request that touches the layout', () => {
  it('is held, with a link to the yes page', async () => {
    const w = world({ files: { 2: [{ filename: 'src/layouts/Site.astro' }] } });
    const { res } = await send(w, webhook('pull_request', code));
    expect(res.status).toBe(202);
    expect(w.checks).toHaveLength(1);
    expect(w.checks[0]).toMatchObject({ name: 'carapace-guard', conclusion: 'action_required', output: { title: 'Needs your OK' } });
    // What to look at is on GitHub, in the check's own comment. The guard only points at it.
    expect(w.checks[0].output.summary).toContain(LOOK_FIRST);
    expect(w.checks[0].output.summary).toContain('**The layout.**');
    // An agent reads the check before it opens any link, so the line for it is there too.
    expect(w.checks[0].output.summary).toContain(AGENT_LINE);
    expect(w.checks[0].details_url).toMatch(new RegExp(`^${ORIGIN}/yes\\?t=[A-Za-z0-9_-]+$`));
    expect(w.checks[0].output.summary).toContain(w.checks[0].details_url);
  });

  it('names no file and no repository on the check or in its link', async () => {
    const w = world({ files: { 2: [{ filename: 'src/layouts/Site.astro' }] } });
    await send(w, webhook('pull_request', code));
    const check = JSON.stringify(w.checks[0]);
    expect(check).not.toContain('src/layouts/Site.astro');
    // The link's value is encrypted, so the repository's name can't be read out of it.
    const sealed = new URL(w.checks[0].details_url).searchParams.get('t')!;
    expect(Buffer.from(sealed, 'base64url').toString('latin1')).not.toContain('octo-site');
  });

  it('is held again when a new commit is pushed', async () => {
    const pushed = fixture('pull_request.synchronize');
    const w = world({ files: { 2: [{ filename: 'src/layouts/Site.astro' }] } });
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

  it('holds a change of no files and never asks for the list', async () => {
    const w = world();
    await send(w, webhook('pull_request', withCount(0)));
    expect(w.checks[0]).toMatchObject({ conclusion: 'action_required' });
    expect(w.calls.some((call) => call.url.includes('/files'))).toBe(false);
  });

  // A file of Carapace's core could be among the ones GitHub leaves out, so no yes can pass it.
  it.each([
    [3001, 'more than GitHub will list'],
    [3100, 'the size measured in step G1'],
  ])('refuses a change of %i files (%s), with no link, and never asks for the list', async (count) => {
    const w = world();
    await send(w, webhook('pull_request', withCount(count)));
    expect(w.checks[0]).toMatchObject({ conclusion: 'failure', output: { title: 'Too big to check' } });
    expect(w.checks[0].details_url).toBeUndefined();
    expect(w.checks[0].output.summary).not.toContain('/yes');
    expect(w.calls.some((call) => call.url.includes('/files'))).toBe(false);
  });

  it('lists a change of 250 files over three pages', async () => {
    const files = Array.from({ length: 250 }, (_, i) => ({ filename: `content/p${i}.mdoc` }));
    const w = world({ files: { 1: files } });
    await send(w, webhook('pull_request', withCount(250)));
    expect(w.calls.filter((call) => call.url.includes('/files'))).toHaveLength(3);
    expect(w.checks).toHaveLength(1);
    expect(w.checks[0]).toMatchObject({ status: 'in_progress' });
    // Three pages, twice more: read again when the proof comes, and once more after the pass is posted.
    await send(w, proof());
    expect(w.calls.filter((call) => call.url.includes('/files'))).toHaveLength(9);
    expect(w.checks[1]).toMatchObject({ conclusion: 'success' });
  });
});

describe('the levels, on recorded pull requests', () => {
  it.each([
    ['package.json', 'What the site installs'],
    ['carapace.settings.json', 'The site’s settings'],
    ['src/blocks.mjs', 'The site’s own blocks'],
  ])('holds a change to %s with one button, and says what kind of file it is', async (path, name) => {
    const w = world({ files: { 2: [{ filename: path }, { filename: 'content/a.mdoc' }] } });
    await send(w, webhook('pull_request', code));
    expect(w.checks[0]).toMatchObject({ conclusion: 'action_required', output: { title: 'Needs your OK' } });
    expect(w.checks[0].output.summary).toContain(`**${name}.**`);
    expect(w.checks[0].details_url).toMatch(new RegExp(`^${ORIGIN}/yes\\?t=`));
  });

  it.each(['src/styles/theme.css', 'content/site.json'])('passes a change to %s, which can’t run code, with nobody asked', async (path) => {
    const w = world({ files: { 2: [{ filename: path }, { filename: 'content/a.mdoc' }] } });
    await send(w, webhook('pull_request', code));
    expect(w.checks[0]).toMatchObject({ status: 'in_progress', output: { title: 'Waiting for the check' } });
    await send(w, proof([], jobToken(forPull(2))));
    expect(w.checks[1]).toMatchObject({ conclusion: 'success', output: { title: 'Nothing that runs' } });
    expect(w.checks[1].details_url).toBeUndefined();
  });

  // The sentences are the table's own and the same for every site. Nothing of the change's is in them.
  it('names no file of the change, at any level', async () => {
    const files = ['src/styles/quarter-launch.css', 'src/pages/secret-plan.astro', 'public/quarter-prices.pdf', 'quarter-notes.txt'];
    const w = world({ files: { 2: files.map((filename) => ({ filename })) } });
    await send(w, webhook('pull_request', code));
    expect(w.checks[0]).toMatchObject({ conclusion: 'action_required' });
    // The check holds a sealed token, random letters and digits, in more than one place. A word of two characters
    // turns up in one by chance about one run in twenty, so every word looked for here is six letters or more.
    const said = JSON.stringify(w.checks[0]);
    for (const word of ['quarter', 'secret', 'launch', 'prices']) expect(said).not.toContain(word);
  });

  it.each([
    ['.github/workflows/check.yml', 'How changes are checked'],
    ['.GitHub/workflows/check.yml', 'How changes are checked'],
    ['astro.config.mjs', 'How the site is built'],
    ['Package.json/../astro.config.mjs', 'A path that isn’t what it seems'],
    ['AGENTS.md', 'The instructions agents read'],
    ['public/_headers', 'How the site is hosted'],
    ['.env', 'A file of secrets'],
    ['evil.js', 'A new file at the top of the repository'],
  ])('refuses a change to %s: a failed check, the reason, a better way, and no link', async (path, name) => {
    const w = world({ files: { 2: [{ filename: path }, { filename: 'src/layouts/Site.astro' }, { filename: 'content/a.mdoc' }] } });
    await send(w, webhook('pull_request', code));
    expect(w.checks).toHaveLength(1);
    expect(w.checks[0]).toMatchObject({ conclusion: 'failure', output: { title: 'Not allowed' } });
    const summary: string = w.checks[0].output.summary;
    expect(summary).toContain(`**${name}.**`);
    expect(summary).toContain('Instead: ');
    expect(summary).toContain('There is no button to approve this');
    expect(summary).toContain('turning off the guard’s rule');
    // Only the kinds at the top level are named: the layout in the same change isn't what stops it.
    expect(summary).not.toContain('The layout');
    expect(w.checks[0].details_url).toBeUndefined();
    expect(summary).not.toContain('/yes');
    expect(JSON.stringify(w.checks[0])).not.toContain(path);
  });

  it('refuses a file renamed out of the core, under its old path', async () => {
    const w = world({ files: { 2: [{ filename: 'content/old.mdoc', previous_filename: '.github/workflows/check.yml' }] } });
    await send(w, webhook('pull_request', code));
    expect(w.checks[0]).toMatchObject({ conclusion: 'failure', output: { title: 'Not allowed' } });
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

// The guard's review, 2026-12-29. A check sits on a commit, and the file list belongs to a pull request.
describe('a pull request into another branch', () => {
  const sha = JSON.parse(code).pull_request.head.sha;

  it('gets no check, and its files are never listed', async () => {
    const w = world({ files: { 2: [{ filename: 'content/a.mdoc' }] }, pulls: { 2: { sha, changed_files: 1, state: 'open', base: 'staging' } } });
    const { res } = await send(w, webhook('pull_request', code));
    expect(res.status).toBe(202);
    expect(w.checks).toEqual([]);
    expect(w.calls.some((call) => call.url.includes('/files'))).toBe(false);
  });

  it('is read when it is pointed at main, with the files it lists then', async () => {
    // Into `staging` it listed one content file. Into main, the same commit changes the workflow.
    const w = world({ files: { 2: [{ filename: 'content/a.mdoc' }] }, pulls: { 2: { sha, changed_files: 1, state: 'open', base: 'staging' } } });
    await send(w, webhook('pull_request', code));
    expect(w.checks).toEqual([]);

    w.files[2] = [{ filename: 'content/a.mdoc' }, { filename: '.github/workflows/check.yml' }];
    w.pulls[2] = { sha, changed_files: 2, state: 'open' };
    const edited = JSON.stringify({ ...JSON.parse(code), action: 'edited', changes: { base: { ref: { from: 'staging' }, sha: { from: '0'.repeat(40) } } } });
    const { res } = await send(w, webhook('pull_request', edited));
    expect(res.status).toBe(202);
    expect(w.checks).toHaveLength(1);
    expect(w.checks[0]).toMatchObject({ head_sha: sha, conclusion: 'failure', output: { title: 'Not allowed' } });
  });

  it('is not read again for an edit to its title', async () => {
    const w = world();
    const edited = JSON.stringify({ ...JSON.parse(code), action: 'edited', changes: { title: { from: 'An older title' } } });
    const { res } = await send(w, webhook('pull_request', edited));
    expect(res.status).toBe(204);
    expect(w.calls).toEqual([]);
  });

  it('pointed away from main while a pass was being posted, has the pass taken back', async () => {
    const head = JSON.parse(content).pull_request.head.sha;
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    await send(w, webhook('pull_request', content));
    // Asked twice by the webhook, three times when the proof comes, and a sixth time after the pass is posted.
    w.onPull = (asked) => {
      if (asked === 6) w.pulls[1] = { sha: head, changed_files: 1, state: 'open', base: 'staging' };
    };
    expect((await send(w, proof())).res.status).toBe(409);
    expect(w.checks.map((check) => check.conclusion)).toEqual([undefined, 'success', 'failure']);
    expect(w.checks[2]).toMatchObject({ head_sha: head, output: { title: 'Changed while it was being read' } });
  });
});

describe('a pull request that changes while it is read', () => {
  const head = JSON.parse(content).pull_request.head.sha;

  it('gets no check on the older commit when a push lands before the files are listed', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] }, pulls: { 1: { sha: 'f'.repeat(40), changed_files: 1, state: 'open' } } });
    await send(w, webhook('pull_request', content));
    expect(w.checks).toEqual([]);
    expect(w.calls.some((call) => call.url.includes('/files'))).toBe(false);
  });

  it('gets no check when a push lands between the listing and the look after it', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    w.onPull = (asked) => {
      if (asked === 2) w.pulls[1] = { sha: 'f'.repeat(40), changed_files: 2, state: 'open' };
    };
    await send(w, webhook('pull_request', content));
    expect(w.checks).toEqual([]);
  });

  it('gets no check when the count of files changed under the same commit', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    w.onPull = (asked) => {
      if (asked === 2) w.pulls[1] = { sha: head, changed_files: 2, state: 'open' };
    };
    await send(w, webhook('pull_request', content));
    expect(w.checks).toEqual([]);
  });

  it('gets no check when it was touched on every reading, as a base moved away and back would', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    // The commit, the branch and the count are the same each time. Only GitHub's "last changed" moves.
    w.onPull = (asked) => {
      if (asked % 2 === 0) w.pulls[1] = { sha: head, changed_files: 1, state: 'open', updated_at: `2026-12-29T00:00:${10 + asked}Z` };
    };
    await send(w, webhook('pull_request', content));
    expect(w.checks).toEqual([]);
    expect(w.calls.filter((call) => /\/pulls\/\d+$/.test(call.url))).toHaveLength(6);
  });

  it('still passes when a comment lands during the first reading', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    w.onPull = (asked) => {
      if (asked === 2) w.pulls[1] = { sha: head, changed_files: 1, state: 'open', updated_at: '2026-12-29T00:00:59Z' };
    };
    await send(w, webhook('pull_request', content));
    expect(w.checks.map((check) => check.status)).toEqual(['in_progress']);
  });

  it('takes a pass back when GitHub fails at the look after it', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] } });
    await send(w, webhook('pull_request', content));
    w.onPull = (asked) => {
      if (asked === 6) w.pullDown = true;
    };
    await send(w, proof());
    expect(w.checks.map((check) => check.conclusion)).toEqual([undefined, 'success', 'failure']);
  });

  it('goes by GitHub’s count of files, not the webhook’s', async () => {
    // The webhook says one file. GitHub says none, which is held without listing.
    const w = world({ files: { 1: [] }, pulls: { 1: { sha: head, changed_files: 0, state: 'open' } } });
    await send(w, webhook('pull_request', content));
    expect(w.checks[0]).toMatchObject({ conclusion: 'action_required' });
    expect(w.calls.some((call) => call.url.includes('/files'))).toBe(false);
  });

  it('writes a line with four fields and no more for each of these', async () => {
    const { logged } = await import('./helpers.js');
    const w = world({ files: { 1: [] }, pulls: { 1: { sha: head, changed_files: 1, state: 'open', base: 'staging' } } });
    const lines = await logged(async () => void (await send(w, webhook('pull_request', content))));
    expect(lines).toHaveLength(1);
    expect(Object.keys(JSON.parse(lines[0]!)).sort()).toEqual(['installation', 'kind', 'ms', 'outcome']);
    expect(JSON.parse(lines[0]!).outcome).toBe('other-base');
  });
});
