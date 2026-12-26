import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { unprotectedLines, unprotectedMain } from '../src/protection.js';
import { statement } from '../src/statement.js';

const eventFile = (branch: string): string => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'carapace-event-')), 'event.json');
  writeFileSync(file, JSON.stringify({ repository: { default_branch: branch } }));
  return file;
};
const ci = (more: Record<string, string> = {}): Record<string, string> => ({
  GITHUB_ACTIONS: 'true',
  GITHUB_REPOSITORY: 'someone/site',
  GITHUB_EVENT_PATH: eventFile('main'),
  ...more,
});
/** A GitHub that answers the two questions, and keeps what it was asked. */
const github = (rules: unknown, branch: unknown = { protected: false }, ok = true) => {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  const ask = async (url: string, init: { headers: Record<string, string> }) => {
    asked.push({ url, headers: init.headers });
    return { ok, json: async () => (url.includes('/rules/branches/') ? rules : branch) };
  };
  return { ask, asked };
};

describe('whether main is protected', () => {
  it('says nothing outside CI, and asks nobody', async () => {
    const { ask, asked } = github([]);
    expect(await unprotectedMain({ GITHUB_REPOSITORY: 'someone/site' }, ask)).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('names the repository and the branch when no rule holds it', async () => {
    const { ask, asked } = github([]);
    expect(await unprotectedMain(ci({ GH_TOKEN: 't0ken' }), ask)).toEqual({ repo: 'someone/site', branch: 'main' });
    expect(asked.map(({ url }) => url)).toEqual([
      'https://api.github.com/repos/someone/site/rules/branches/main?per_page=100',
      'https://api.github.com/repos/someone/site/branches/main',
    ]);
    expect(asked[0]?.headers.authorization).toBe('Bearer t0ken');
  });

  it('asks with no sign-in when the run has no token', async () => {
    const { ask, asked } = github([]);
    await unprotectedMain(ci(), ask);
    expect(asked[0]?.headers.authorization).toBeUndefined();
  });

  it.each(['pull_request', 'required_status_checks'])('is quiet when a %s rule is on', async (type) => {
    const { ask, asked } = github([{ type }]);
    expect(await unprotectedMain(ci(), ask)).toBeUndefined();
    expect(asked).toHaveLength(1);
  });

  it('still warns when the only rules are ones a push gets past', async () => {
    const { ask } = github([{ type: 'deletion' }, { type: 'non_fast_forward' }]);
    expect(await unprotectedMain(ci(), ask)).toEqual({ repo: 'someone/site', branch: 'main' });
  });

  it('is quiet when the branch has the older kind of protection', async () => {
    const { ask } = github([], { protected: true });
    expect(await unprotectedMain(ci(), ask)).toBeUndefined();
  });

  it('uses the default branch from the event, whatever it is called', async () => {
    const { ask, asked } = github([]);
    expect(await unprotectedMain(ci({ GITHUB_EVENT_PATH: eventFile('release/live') }), ask)).toEqual({ repo: 'someone/site', branch: 'release/live' });
    expect(asked[0]?.url).toContain('/rules/branches/release/live?');
  });

  it('falls back to the pull request’s base when there is no event to read', async () => {
    const { ask } = github([]);
    expect(await unprotectedMain(ci({ GITHUB_EVENT_PATH: '/nowhere/event.json', GITHUB_BASE_REF: 'trunk' }), ask)).toEqual({ repo: 'someone/site', branch: 'trunk' });
  });

  it('is quiet when GitHub can’t be asked, refuses, or answers something else', async () => {
    expect(await unprotectedMain(ci(), github([], {}, false).ask)).toBeUndefined();
    expect(await unprotectedMain(ci(), github({ message: 'Not Found' }).ask)).toBeUndefined();
    expect(await unprotectedMain(ci(), github([], {}).ask)).toBeUndefined();
    expect(await unprotectedMain(ci(), async () => { throw new Error('offline'); })).toBeUndefined();
  });

  it('is quiet when the repository or branch isn’t a plain name', async () => {
    const { ask, asked } = github([]);
    expect(await unprotectedMain(ci({ GITHUB_REPOSITORY: 'someone/site?x=1' }), ask)).toBeUndefined();
    expect(await unprotectedMain(ci({ GITHUB_EVENT_PATH: eventFile('main?x') }), ask)).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('gives the link to the Rules page, in the output and in the statement', () => {
    const where = { repo: 'someone/site', branch: 'main' };
    expect(unprotectedLines(where).join('\n')).toContain('https://github.com/someone/site/settings/rules');
    expect(unprotectedLines(where).join('\n')).toContain('npx carapace harden');
    const base = { changed: ['content/index.mdoc'], pages: 1, errors: 0, warnings: 0, problems: [] };
    expect(statement({ ...base, unprotected: where })).toContain('**`main` isn’t protected.**');
    expect(statement({ ...base, unprotected: where })).toContain('(https://github.com/someone/site/settings/rules)');
    expect(statement(base)).not.toContain('protected');
  });
});
