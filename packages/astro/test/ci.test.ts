import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { ci, withoutGitHub, type Command, type Run } from '../src/ci.js';
import { answerFromCi, unprotectedMain } from '../src/protection.js';

/** One run of the job: a folder for the change, the runner's own, and a stand-in for every command it starts. */
function job(answers: { guard?: string; guardList?: number; token?: boolean; search?: string; tokenEnv?: boolean; guardSays?: [number, string]; files?: string; list?: number; install?: number; axeInstall?: number; check?: number; statement?: string | false; comment?: number[] } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'carapace-ci-test-'));
  const change = mkdtempSync(path.join(dir, 'change-'));
  writeFileSync(path.join(change, 'package.json'), '{}');
  const event = path.join(dir, 'event.json');
  writeFileSync(event, JSON.stringify({ pull_request: { number: 7, head: { sha: 'a'.repeat(40) } }, repository: { default_branch: 'main' } }));
  const runner = mkdtempSync(path.join(dir, 'runner-'));
  const summary = path.join(dir, 'summary.md');
  const env = {
    PATH: '/bin', GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'someone/site', GITHUB_EVENT_PATH: event, RUNNER_TEMP: runner,
    GH_TOKEN: 'made-up', GITHUB_STEP_SUMMARY: summary, GITHUB_ENV: path.join(dir, 'env'),
  };
  if (answers.tokenEnv) Object.assign(env, { ACTIONS_ID_TOKEN_REQUEST_URL: 'https://tokens.example/ask?v=1', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'ask-with-this' });
  const sent: { url: string; init?: RequestInit }[] = [];
  const send = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), ...(init ? { init } : {}) });
    if (String(input).startsWith('https://tokens.example/')) return answers.token === false ? new Response('no', { status: 403 }) : Response.json({ value: 'signed.token.value' });
    const [status, text] = answers.guardSays ?? [200, 'Carapace Guard passed this change.\n'];
    return new Response(text, { status });
  }) as typeof fetch;
  const commands: Command[] = [];
  const said: string[] = [];
  const comments = [...(answers.comment ?? [])];
  let commented = '';
  const run: Run = async (command) => {
    commands.push(command);
    const { args } = command;
    if (args[0] === 'api' && args[1]?.includes('/check-runs')) return { code: answers.guardList ?? 0, output: answers.guard ?? '' };
    if (args[0] === 'api') return { code: answers.list ?? 0, output: answers.files ?? 'content/index.mdoc\n' };
    if (args[0] === 'ci' && path.basename(command.cwd) === 'axe') return { code: answers.axeInstall ?? 0, output: '' };
    if (args[0] === 'ci') return { code: answers.install ?? 0, output: '' };
    if (args[0] === 'pr') {
      commented = readFileSync(args.at(-1) ?? '', 'utf8');
      return { code: comments.shift() ?? 0, output: '' };
    }
    const file = args[args.indexOf('--statement') + 1] ?? '';
    if (answers.statement !== false) writeFileSync(file, answers.statement ?? 'The statement.\n');
    if (answers.search !== undefined) writeFileSync(args[args.indexOf('--search') + 1] ?? '', answers.search);
    return { code: answers.check ?? 0, output: '' };
  };
  return {
    change, commands, said, env, runner, sent,
    start: (unprotected?: { repo: string; branch: string }) => ci({ change, env, run, send, unprotected: async () => unprotected, say: (line) => said.push(line) }),
    summary: () => (existsSync(summary) ? readFileSync(summary, 'utf8') : ''),
    commented: () => commented,
  };
}

describe('carapace ci', () => {
  test('lists the files, installs with scripts off, checks, and comments, in that order', async () => {
    const it = job();
    expect(await it.start()).toBe(0);
    const [list, install, check, comment] = it.commands;
    // The last one asks whether Carapace Guard is waiting.
    expect(it.commands).toHaveLength(5);
    expect(list?.args).toContain('repos/someone/site/pulls/7/files');
    expect([install?.command, ...(install?.args ?? [])]).toEqual(['npm', 'ci', '--no-audit', '--no-fund', '--ignore-scripts']);
    expect(install?.cwd).toBe(it.change);
    // The judge is this package's own command, never the change's.
    expect(check?.args[0]).toBe(path.resolve(import.meta.dirname, '../bin/carapace.js'));
    expect(check?.args.slice(1, 4)).toEqual(['check', '--root', it.change]);
    // It is told where main is, so it writes nothing into the change and sees a line the address list lost.
    expect(path.isAbsolute(check?.args[(check?.args.indexOf('--main') ?? -1) + 1] ?? '')).toBe(true);
    expect(check?.args).toContain('--main');
    expect(comment?.args.slice(0, 7)).toEqual(['pr', 'comment', '7', '--repo', 'someone/site', '--edit-last', '--create-if-none']);
    expect(it.summary()).toBe('The statement.\n');
    expect(it.commented()).toBe('The statement.\n');
    expect(readdirSync(it.runner)).toEqual([]);
  });

  test('a change to a layout installs axe-core in a folder of its own, scripts off and no token, and tells check where', async () => {
    const it = job({ files: 'content/index.mdoc\nsrc/layouts/Shop.astro\n' });
    expect(await it.start()).toBe(0);
    expect(it.commands).toHaveLength(6);
    const [, install, axe, check] = it.commands;
    expect(install?.cwd).toBe(it.change);
    expect([axe?.command, ...(axe?.args ?? [])]).toEqual(['npm', 'ci', '--no-audit', '--no-fund', '--ignore-scripts']);
    // Never in the site's own folder, and gone with the run's work folder.
    expect(axe?.cwd.startsWith(it.runner)).toBe(true);
    expect(axe?.cwd.startsWith(it.change)).toBe(false);
    expect(axe?.env.GH_TOKEN).toBeUndefined();
    expect(check?.args.slice(-2)).toEqual(['--axe', axe?.cwd]);
    expect(existsSync(axe?.cwd ?? '')).toBe(false);
  });

  test('a change to content alone runs no axe-core', async () => {
    const it = job({ files: 'content/index.mdoc\ncontent/about.mdoc\ncontent/hero.jpg\n' });
    expect(await it.start()).toBe(0);
    // The last one asks whether Carapace Guard is waiting.
    expect(it.commands).toHaveLength(5);
    expect(it.commands.filter(({ args }) => args[0] === 'ci')).toHaveLength(1);
    expect(it.commands[2]?.args).not.toContain('--axe');
  });

  test('axe-core that can’t be installed never fails the job: check is still run, and is told the folder', async () => {
    const it = job({ files: 'src/layouts/Shop.astro\n', axeInstall: 1 });
    expect(await it.start()).toBe(0);
    expect(it.commands[3]?.args).toContain('--axe');
  });

  test('the change’s code is never handed GitHub’s token', async () => {
    const it = job();
    await it.start();
    const [list, install, check, comment] = it.commands;
    expect(list?.env.GH_TOKEN).toBe('made-up');
    expect(comment?.env.GH_TOKEN).toBe('made-up');
    for (const each of [install, check]) {
      expect(Object.keys(each?.env ?? {}).filter((name) => /TOKEN|GITHUB_ENV|GITHUB_STEP_SUMMARY/.test(name))).toEqual([]);
      expect(each?.env.PATH).toBe('/bin');
    }
    expect(withoutGitHub({ GITHUB_TOKEN: 'a', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'b', GITHUB_PATH: 'c', GITHUB_ACTIONS: 'true' })).toEqual({ GITHUB_ACTIONS: 'true' });
  });

  test('a failed check fails the job, and the statement is still written', async () => {
    const it = job({ check: 1 });
    expect(await it.start()).toBe(1);
    expect(it.commented()).toBe('The statement.\n');
  });

  test('a check that wrote no statement is never a pass, even when it says it passed', async () => {
    const it = job({ statement: false });
    expect(await it.start()).toBe(1);
    expect(it.said.join('\n')).toContain('stopped before it finished');
  });

  test('packages that don’t install fail the job, with what to do on the pull request', async () => {
    // The packages themselves weren't changed here, so they aren't read first (packages.test.ts covers that).
    const it = job({ install: 1, files: 'src/layouts/Site.astro\n' });
    expect(await it.start({ repo: 'someone/site', branch: 'main' })).toBe(1);
    expect(it.commands.map(({ args }) => args[0])).toEqual(['api', 'ci', 'pr']);
    expect(it.commented()).toContain('`src/layouts/Site.astro`');
    expect(it.commented()).toContain('run npm install and commit package-lock.json');
    expect(it.commented()).toContain('**`main` isn’t protected.**');
  });

  test('nothing is checked when GitHub can’t say which files changed', async () => {
    const it = job({ list: 1 });
    expect(await it.start()).toBe(1);
    expect(it.commands).toHaveLength(1);
    expect(it.said.join('\n')).toContain('fix: Run the job again');
  });

  test('a comment that can’t be edited is written new, and one that can’t be written isn’t a failure', async () => {
    const edited = job({ comment: [1, 0] });
    expect(await edited.start()).toBe(0);
    expect(edited.commands.at(-1)?.args).not.toContain('--edit-last');
    const fork = job({ comment: [1, 1] });
    expect(await fork.start()).toBe(0);
    expect(fork.said.join('\n')).toContain('It couldn’t be written on the pull request');
    expect(fork.summary()).toBe('The statement.\n');
  });

  test('outside a pull request it says which command to run, and starts nothing', async () => {
    const it = job();
    const said: string[] = [];
    expect(await ci({ change: it.change, env: {}, run: async () => { throw new Error('started'); }, say: (line) => said.push(line) })).toBe(1);
    expect(said.join('\n')).toContain('run carapace check');
  });

  test('check is told whether main is protected, and asks nobody', async () => {
    const it = job();
    await it.start({ repo: 'someone/site', branch: 'main' });
    const env = it.commands[2]?.env ?? {};
    const never = async (): Promise<never> => { throw new Error('asked'); };
    expect(await unprotectedMain(env, never)).toEqual({ repo: 'someone/site', branch: 'main' });
    expect(await unprotectedMain({ ...env, [answerFromCi]: 'null' }, never)).toBeUndefined();
  });
});

describe('carapace ci tells Carapace Guard the check passed', () => {
  const guard = 'https://guard.example/proof\n';

  test('a site with no guard waiting sends nothing to anyone', async () => {
    const it = job({ tokenEnv: true, search: '[]' });
    expect(await it.start()).toBe(0);
    expect(it.sent).toEqual([]);
    expect(it.said).toEqual([]);
  });

  test('a guard that is waiting gets a token made for its own address, and the codes', async () => {
    const it = job({ guard, tokenEnv: true, search: '["unlisted","title"]' });
    expect(await it.start()).toBe(0);
    const asked = it.commands.find(({ args }) => args[1]?.includes('/check-runs'));
    expect(asked?.args[1]).toBe(`repos/someone/site/commits/${'a'.repeat(40)}/check-runs?check_name=carapace-guard&filter=latest&per_page=100`);
    expect(it.sent.map(({ url }) => url)).toEqual(['https://tokens.example/ask?v=1&audience=https%3A%2F%2Fguard.example', 'https://guard.example/proof']);
    expect(new Headers(it.sent[0]?.init?.headers).get('Authorization')).toBe('Bearer ask-with-this');
    expect(JSON.parse(String(it.sent[1]?.init?.body))).toEqual({ token: 'signed.token.value', search: ['unlisted', 'title'] });
    expect(it.said).toEqual(['Carapace Guard passed this change.']);
  });

  test('the check that judges the change is never handed the means to ask for a token', async () => {
    const it = job({ guard, tokenEnv: true, search: '[]' });
    await it.start();
    const check = it.commands.find(({ args }) => args.includes('--statement'));
    expect(Object.keys(check?.env ?? {}).filter((name) => name.startsWith('ACTIONS_'))).toEqual([]);
  });

  test('a check that failed tells the guard nothing', async () => {
    const it = job({ guard, tokenEnv: true, search: '[]', check: 1 });
    expect(await it.start()).toBe(1);
    expect(it.sent).toEqual([]);
  });

  test('when the two builds weren’t compared, the guard is told so', async () => {
    const it = job({ guard, tokenEnv: true });
    await it.start();
    expect(JSON.parse(String(it.sent[1]?.init?.body)).search).toEqual(['not-compared']);
  });

  test('a link that isn’t a guard’s is left alone', async () => {
    const it = job({ guard: 'https://guard.example/yes?t=sealed\nhttp://guard.example/proof\nnot a link\n', tokenEnv: true, search: '[]' });
    await it.start();
    expect(it.sent).toEqual([]);
  });

  test('an older workflow file, with no leave to ask for a token, is said with the fix', async () => {
    const it = job({ guard, search: '[]' });
    expect(await it.start()).toBe(0);
    expect(it.sent).toEqual([]);
    expect(it.said.join('\n')).toContain('Carapace Guard is waiting for this check, and the check can’t prove to it that it ran');
    expect(it.said.join('\n')).toContain('fix: Copy the newest .github/workflows/check.yml');
  });

  test('an older workflow file that can’t read the checks is said too, and the check still passes', async () => {
    const it = job({ guardList: 1, tokenEnv: true, search: '[]' });
    expect(await it.start()).toBe(0);
    expect(it.said.join('\n')).toContain('couldn’t ask GitHub whether Carapace Guard is waiting');
  });

  test('a guard that refuses is said, and the check still passes', async () => {
    const it = job({ guard, tokenEnv: true, search: '[]', guardSays: [409, 'The pull request or the main branch changed after this check started. Run the check again.\n'] });
    expect(await it.start()).toBe(0);
    expect(it.said.join('\n')).toContain('Carapace Guard didn’t take the check’s word (409). The pull request or the main branch changed');
  });

  test('a run GitHub gives no token says so', async () => {
    const it = job({ guard, tokenEnv: true, search: '[]', token: false });
    expect(await it.start()).toBe(0);
    expect(it.sent).toHaveLength(1);
    expect(it.said.join('\n')).toContain('GitHub gave this run no signed token');
  });
});
