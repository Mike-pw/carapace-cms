import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareAxe, wantsAxe } from './axe.js';
import { checkPackages, touchesPackages } from './packages.js';
import { prove } from './prove.js';
import { answerFromCi, unprotectedMain, type Env, type Unprotected } from './protection.js';
import { changedFiles, statement } from './statement.js';

export interface Command {
  command: string;
  args: string[];
  cwd: string;
  env: Env;
  /** Give back what it printed, in place of printing it. */
  capture?: boolean;
}
/** Runs a command and gives its exit code. It never throws: a command that can't start is a failure like any other. */
export type Run = (command: Command) => Promise<{ code: number; output: string }>;

const run: Run = ({ command, args, cwd, env, capture }) =>
  new Promise((done) => {
    let output = '';
    const child = spawn(command, args, { cwd, env: env as NodeJS.ProcessEnv, stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'] });
    child.stdout?.setEncoding('utf8').on('data', (text: string) => (output += text));
    child.on('error', () => done({ code: 1, output }));
    child.on('close', (code) => done({ code: code ?? 1, output }));
  });

/**
 * What the change's own code gets to see. Its config and its layouts run while the site is
 * built, so GitHub's token isn't handed to them, nor the files a step uses to change the run.
 * This keeps the token out of an honest mistake and a plain attempt. The code still runs as the
 * same user on the same machine, so the token is one that can do little: read, and comment.
 */
export function withoutGitHub(env: Env): Env {
  const hidden = /^(GH_TOKEN|GITHUB_TOKEN|ACTIONS_.*|GITHUB_(ENV|PATH|OUTPUT|STATE|STEP_SUMMARY))$/i;
  return Object.fromEntries(Object.entries(env).filter(([name]) => !hidden.test(name)));
}

/** The pull request's number and its newest commit, from the event GitHub hands the run. */
function pullRequest(env: Env): { number: number; sha?: string } | undefined {
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH ?? '', 'utf8')) as { pull_request?: { number?: unknown; head?: { sha?: unknown } } };
    const number = event.pull_request?.number;
    const sha = event.pull_request?.head?.sha;
    return typeof number === 'number' && Number.isInteger(number) ? { number, ...(typeof sha === 'string' && /^[0-9a-f]{40,64}$/.test(sha) ? { sha } : {}) } : undefined;
  } catch {
    return undefined;
  }
}

export interface CiOptions {
  /** The folder the change is checked out in. */
  change: string;
  /**
   * The folder the main branch is checked out in. The default is the site this copy of the
   * package is installed in, which is the main branch's when the workflow runs it from there.
   */
  main?: string;
  /** How npm's registry is asked. A test brings its own. */
  ask?: typeof fetch;
  /** The time a package's age is counted from. The default is the clock. A test brings its own. */
  now?: number;
  env?: Env;
  run?: Run;
  /** How GitHub is asked for a signed token, and how the guard is told. A test brings its own. */
  send?: typeof fetch;
  unprotected?: (env: Env) => Promise<Unprotected | undefined>;
  say?: (line: string) => void;
}

/**
 * `carapace ci`: everything the `check` job does, in one command, so the workflow file has no
 * reason to change. It is run from `main`'s copy of the package, on a change in a folder of
 * its own: a change can't bring the judge it is judged by.
 */
export async function ci({ change, main = fileURLToPath(new URL('../../../../', import.meta.url)), ask: askNpm = fetch, now, env = process.env, run: start = run, send = fetch, unprotected: ask = unprotectedMain, say = (line) => void process.stdout.write(`${line}\n`) }: CiOptions): Promise<number> {
  const repo = env.GITHUB_REPOSITORY ?? '';
  const pull = pullRequest(env);
  const number = pull?.number;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || number === undefined) {
    say('carapace ci runs in GitHub Actions, on a pull request. To check a site on your own computer, run carapace check.');
    return 1;
  }
  if (!existsSync(path.join(change, 'package.json'))) {
    say(`carapace ci found no package.json in ${change}.\n  fix: Check the pull request out into that folder first, as Carapace's own workflows/check.yml does.`);
    return 1;
  }

  const work = mkdtempSync(path.join(env.RUNNER_TEMP || tmpdir(), 'carapace-ci-'));
  try {
    const gh = (args: string[], capture = false): ReturnType<Run> => start({ command: 'gh', args, cwd: work, env, capture });

    const listed = await gh(['api', `repos/${repo}/pulls/${number}/files`, '--paginate', '--jq', '.[] | .filename, (.previous_filename // empty)'], true);
    if (listed.code !== 0) {
      say('carapace ci couldn’t read from GitHub which files this change touches, so nothing was checked.\n  fix: Run the job again. If it fails again, look at https://www.githubstatus.com.');
      return 1;
    }
    const changedFile = path.join(work, 'changed.txt');
    writeFileSync(changedFile, listed.output);

    const unprotected = await ask(env);
    const statementFile = path.join(work, 'statement.md');
    const searchFile = path.join(work, 'search.json');
    const quiet = withoutGitHub(env);
    let code: number;

    // The packages are read before any of them is installed (step L4). A change that leaves
    // package.json and the lockfile alone installs what main already has, and isn't asked about.
    const read = (folder: string, file: string): string | null => {
      try {
        return readFileSync(path.join(folder, file), 'utf8');
      } catch {
        return null;
      }
    };
    const packages = touchesPackages(changedFiles(listed.output))
      ? await checkPackages({
          mainJson: read(main, 'package.json'),
          mainLock: read(main, 'package-lock.json'),
          changeJson: read(change, 'package.json') ?? '',
          changeLock: read(change, 'package-lock.json'),
          ask: askNpm,
          ...(now === undefined ? {} : { now }),
        })
      : undefined;
    const packageLines = packages && packages.lines.length > 0 ? ['', '### What this change installs', '', ...packages.lines, ''].join('\n') : '';

    if (packages && packages.problems.length > 0) {
      code = 1;
      for (const problem of packages.problems) say(problem);
      writeFileSync(
        statementFile,
        statement({
          changed: changedFiles(listed.output),
          pages: 0,
          errors: packages.problems.length,
          warnings: 0,
          problems: packages.problems.map((problem) => problem.replace(/\n\s+fix: /, ' Fix: ')),
          failure: 'The packages were refused.',
          stopped: 'The packages this change asks for are not allowed, so nothing was installed or built.',
          ...(unprotected ? { unprotected } : {}),
        }),
      );
    } else if ((await start({ command: 'npm', args: ['ci', '--no-audit', '--no-fund', '--ignore-scripts'], cwd: change, env: quiet })).code !== 0) {
      // Install scripts off: a new package can't run code here by being installed.
      code = 1;
      writeFileSync(
        statementFile,
        statement({
          changed: changedFiles(listed.output),
          pages: 0,
          errors: 0,
          warnings: 0,
          problems: ['npm ci couldn’t install the packages this change asks for. If package.json changed, run npm install and commit package-lock.json with it.'],
          failure: 'npm ci failed.',
          ...(unprotected ? { unprotected } : {}),
        }),
      );
    } else {
      const bin = fileURLToPath(new URL('../bin/carapace.js', import.meta.url));
      // A second opinion on accessibility, only for a change to what draws every page (step C12b).
      // axe-core goes in a folder of its own, pinned by the lockfile this package ships, so it is
      // never in the site's install. If it can't be installed the check says so and carries on.
      const axe = wantsAxe(changedFiles(listed.output)) ? path.join(work, 'axe') : undefined;
      if (axe) {
        try {
          prepareAxe(axe);
        } catch {
          // Nothing to install from. `check` finds the folder empty and says the second opinion couldn't be installed.
        }
        await start({ command: 'npm', args: ['ci', '--no-audit', '--no-fund', '--ignore-scripts'], cwd: axe, env: quiet });
      }
      ({ code } = await start({
        command: process.execPath,
        args: [bin, 'check', '--root', change, '--changed', changedFile, '--statement', statementFile, '--search', searchFile, '--main', main, '--no-update-line', ...(packages ? ['--packages-read', String(packages.lines.length)] : []), ...(axe ? ['--axe', axe] : [])],
        cwd: change,
        // `check` holds no token to ask GitHub with, so it is told the answer.
        env: { ...quiet, [answerFromCi]: JSON.stringify(unprotected ?? null) },
      }));
      // A check that stopped early wrote nothing. It never counts as a pass, whatever its exit code says.
      if (!existsSync(statementFile)) {
        say('carapace check stopped before it finished, so this change isn’t checked. What it printed is above.');
        return 1;
      }
    }

    if (packageLines) appendFileSync(statementFile, packageLines);
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, readFileSync(statementFile));

    // One comment, kept up to date. A pull request from a fork can't be commented on, and the summary still has it.
    const comment = ['pr', 'comment', String(number), '--repo', repo];
    const body = ['--body-file', statementFile];
    const written = (await gh([...comment, '--edit-last', '--create-if-none', ...body])).code === 0 || (await gh([...comment, ...body])).code === 0;
    if (!written) say('The statement is in this run’s summary. It couldn’t be written on the pull request.');

    // Last, and only on a pass: the guard is told, with a token GitHub signs for this run (prove.ts).
    if (code === 0 && pull?.sha) {
      let search: string[] = ['not-compared'];
      try {
        const found: unknown = JSON.parse(readFileSync(searchFile, 'utf8'));
        if (Array.isArray(found) && found.every((each) => typeof each === 'string')) search = found;
      } catch {
        // The check wrote none: the guard is told the two builds weren't compared.
      }
      await prove({ repo, sha: pull.sha, env, gh: (args) => gh(args, true), search, send, say });
    }
    return code === 0 ? 0 : 1;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
