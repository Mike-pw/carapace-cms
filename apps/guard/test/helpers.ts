// A stand-in for GitHub, and the pieces every test needs. No network.
import { createHmac, createSign, generateKeyPairSync, createVerify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { vi } from 'vitest';
import type { Context, Deps, Env } from '../src/env.js';
import { handle } from '../src/index.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

export const env: Env = {
  APP_ID: '4004',
  PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  WEBHOOK_SECRET: 'a-webhook-secret-for-tests',
  CLIENT_ID: 'Iv-client-id',
  CLIENT_SECRET: 'CLIENT-SECRET-VALUE',
  STATE_SECRET: 'a-state-secret-for-tests-0123456789abcdef',
};

export const ORIGIN = 'https://guard.test';

/** GitHub's own key for the tokens it gives a running job, and one that isn't GitHub's. */
const actions = generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
/** The commit GitHub tried the merge on, for a pull request a test didn't give one. */
export const MERGE = '5'.repeat(40);
export const REPO = 'octo-owner/octo-site';
/** Things that must never reach a log line. */
export const SENSITIVE = ['octo-owner', 'octo-site', 'src/layouts/Site.astro', 'G1 test', 'INSTALL-TOKEN-VALUE', 'USER-TOKEN-VALUE', 'CLIENT-SECRET-VALUE', 'sign-in-code'];

export function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}.json`, import.meta.url)), 'utf8');
}

export const sign = (body: string, secret = env.WEBHOOK_SECRET): string => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

export interface Call {
  method: string;
  url: string;
  body: any;
}

export interface World {
  /** The files GitHub lists for a pull request, by its number. */
  files: Record<number, { filename: string; previous_filename?: string }[]>;
  /** The pull request as it is now, by its number. One a webhook names and the test didn't set is as the webhook says. `base` is the branch it is into, `main` when left out. */
  pulls: Record<number, { sha: string; changed_files: number; state: string; base?: string; updated_at?: string; /** The commit GitHub tried the merge on. `MERGE` when left out. */ merge?: string | null; /** Its branch is in another repository. */ fork?: boolean }>;
  /** The app isn't installed on the repository. */
  notInstalled?: boolean;
  /** Run each time GitHub is asked for a pull request, with how many times it has been asked. A test changes the world here, as a push in the middle of the guard's work would. */
  onPull?: (asked: number) => void;
  /** Set to make GitHub fail when asked for a pull request, and for nothing else. */
  pullDown?: boolean;
  /** What access a login has. Anyone not listed has `read`. */
  access: Record<string, string>;
  /** Who a sign-in code belongs to. */
  codes: Record<string, string>;
  /** Set to make every call to api.github.com fail. */
  /** The site's own check job on a commit, as GitHub lists check runs. Nothing listed means the job never ran. */
  jobs: Record<string, { name?: string; status: string; conclusion: string | null; app?: { id: number } }[]>;
  down: boolean;
  /** Set to make GitHub refuse a sign-in the way it does when an app asks too often. */
  /** GitHub says to slow down at the sign-in: always, or this many times and then not. */
  limited?: boolean | number;
  /** The number of each login's account. Anyone not listed is 7001. */
  ids?: Record<string, number>;
  /** Logins GitHub no longer knows on the repository. */
  gone?: string[];
  /** What `/user` answers, in place of the usual. */
  user?: Response;
  calls: Call[];
  checks: any[];
  /** Each pause the Worker took, in milliseconds. */
  waits: number[];
  /** How many times GitHub refuses a good sign-in code before it takes it. */
  notYet?: number;
}

export function world(over: Partial<World> = {}): World {
  return { files: {}, pulls: {}, access: { 'octo-owner': 'admin' }, codes: { 'sign-in-code': 'octo-owner' }, jobs: {}, down: false, calls: [], checks: [], waits: [], ...over };
}

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

/** Answers the way GitHub does, for the handful of calls the guard makes. Anything else is a 404, and a test will see it. */
export function fakeGitHub(w: World): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    w.calls.push({ method, url: url.toString(), body });
    const auth = new Headers(init?.headers).get('Authorization') ?? '';

    if (url.host === 'github.com' && url.pathname === '/login/oauth/access_token') {
      if (w.limited === true || (typeof w.limited === 'number' && w.limited-- > 0)) return json({ message: 'You have exceeded a secondary rate limit.' }, 429);
      if (body.client_id !== env.CLIENT_ID || body.client_secret !== env.CLIENT_SECRET) return json({ error: 'incorrect_client_credentials' });
      if (w.codes[body.code] && (w.notYet ?? 0) > 0) {
        w.notYet = (w.notYet ?? 0) - 1;
        return json({ error: 'bad_verification_code' });
      }
      return w.codes[body.code] ? json({ access_token: `USER-TOKEN-VALUE:${w.codes[body.code]}` }) : json({ error: 'bad_verification_code' });
    }
    if (url.host === 'token.actions.githubusercontent.com' && url.pathname === '/.well-known/jwks') {
      return json({ keys: [{ ...actions.publicKey.export({ format: 'jwk' }), kid: 'actions-key-1', alg: 'RS256', use: 'sig' }] });
    }
    if (url.host !== 'api.github.com') return json({ message: 'Not Found' }, 404);
    if (w.down) return json({ message: 'Server Error' }, 500);

    const p = url.pathname;
    if (p === '/user') {
      const login = auth.match(/^Bearer USER-TOKEN-VALUE:(.+)$/)?.[1];
      if (w.user) return w.user;
      return login ? json({ login, id: w.ids?.[login] ?? 7001 }) : json({ message: 'Bad credentials' }, 401);
    }
    const tokenFor = p.match(/^\/app\/installations\/(\d+)\/access_tokens$/);
    if (tokenFor && method === 'POST') {
      // Only the app's own signed token gets an installation token.
      const [head, payload, signature] = auth.replace('Bearer ', '').split('.');
      const good = createVerify('RSA-SHA256').update(`${head}.${payload}`).verify(publicKey, Buffer.from(signature ?? '', 'base64url'));
      const claims = good ? JSON.parse(Buffer.from(payload!, 'base64url').toString()) : {};
      if (!good || claims.iss !== env.APP_ID) return json({ message: 'A JSON web token could not be decoded' }, 401);
      return json({ token: `INSTALL-TOKEN-VALUE:${tokenFor[1]}:${body.repository_ids.join(',')}` }, 201);
    }
    if (p === '/repos/octo-owner/octo-site/installation') {
      const [head, payload, signature] = auth.replace('Bearer ', '').split('.');
      const good = createVerify('RSA-SHA256').update(`${head}.${payload}`).verify(publicKey, Buffer.from(signature ?? '', 'base64url'));
      if (!good) return json({ message: 'A JSON web token could not be decoded' }, 401);
      return w.notInstalled ? json({ message: 'Not Found' }, 404) : json({ id: 3003 });
    }
    if (!auth.startsWith('Bearer INSTALL-TOKEN-VALUE:3003:2002')) return json({ message: 'Bad credentials' }, 401);

    const repo = p.match(/^\/repos\/octo-owner\/octo-site\/(.+)$/)?.[1];
    if (!repo) return json({ message: 'Not Found' }, 404);
    const files = repo.match(/^pulls\/(\d+)\/files$/);
    if (files) {
      const page = Number(url.searchParams.get('page') ?? '1');
      return json((w.files[Number(files[1])] ?? []).slice((page - 1) * 100, page * 100));
    }
    const pull = repo.match(/^pulls\/(\d+)$/);
    if (pull) {
      w.onPull?.(w.calls.filter((call) => /\/pulls\/\d+$/.test(call.url)).length);
      if (w.pullDown) return json({ message: 'Server Error' }, 500);
      const now = w.pulls[Number(pull[1])];
      return now
        ? json({ head: { sha: now.sha, repo: { id: now.fork ? 9009 : 2002 } }, base: { ref: now.base ?? 'main', repo: { id: 2002, default_branch: 'main' } }, merge_commit_sha: now.merge === undefined ? MERGE : now.merge, changed_files: now.changed_files, state: now.state, updated_at: now.updated_at ?? '2026-12-29T00:00:00Z' })
        : json({ message: 'Not Found' }, 404);
    }
    const access = repo.match(/^collaborators\/([^/]+)\/permission$/);
    if (access) {
      const login = decodeURIComponent(access[1]!);
      if (w.gone?.includes(login)) return json({ message: 'Not Found' }, 404);
      return json({ permission: w.access[login] ?? 'read', user: { login, id: w.ids?.[login] ?? 7001 } });
    }
    const job = repo.match(/^commits\/([0-9a-f]+)\/check-runs$/);
    if (job) return json({ check_runs: (w.jobs[job[1]!] ?? []).map((run) => ({ name: 'check', app: { id: 15368 }, ...run })) });
    if (repo === 'check-runs' && method === 'POST') {
      w.checks.push(body);
      return json({ id: w.checks.length }, 201);
    }
    return json({ message: 'Not Found' }, 404);
  }) as typeof fetch;
}

/** Runs one request through the Worker and waits for the work it left for after its answer. */
export async function send(w: World, request: Request, now: () => number = () => Date.now()): Promise<{ res: Response; answeredBeforeWork: boolean }> {
  const waiting: Promise<unknown>[] = [];
  const ctx: Context = { waitUntil: (work) => void waiting.push(work) };
  const deps: Deps = { fetch: fakeGitHub(w), now, wait: async (ms) => void w.waits.push(ms) };
  // GitHub's own copy of a pull request agrees with the webhook it just sent, unless the test says otherwise.
  if (request.method === 'POST' && new URL(request.url).pathname === '/webhook') {
    try {
      const told = JSON.parse(await request.clone().text());
      const pr = told?.pull_request;
      if (typeof told?.number === 'number' && pr && !w.pulls[told.number]) w.pulls[told.number] = { sha: pr.head.sha, changed_files: pr.changed_files, state: pr.state ?? 'open' };
    } catch {
      // Not JSON: the door answers it, and no pull request is asked for.
    }
  }
  const res = await handle(request, env, ctx, deps);
  const callsAtAnswer = w.checks.length;
  await Promise.all(waiting);
  return { res, answeredBeforeWork: waiting.length > 0 && callsAtAnswer === 0 };
}

/** A token as GitHub signs one for a job, for the check's run on pull request 1. `over` changes what it says, and `by` who signed it. */
export function jobToken(over: Record<string, unknown> = {}, by: 'github' | 'stranger' = 'github'): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: 'https://token.actions.githubusercontent.com',
    aud: ORIGIN,
    iat: now,
    nbf: now - 300,
    exp: now + 300,
    event_name: 'pull_request',
    ref: 'refs/pull/1/merge',
    base_ref: 'main',
    repository: REPO,
    repository_id: '2002',
    actor: 'octo-owner',
    sha: MERGE,
    workflow_ref: `${REPO}/.github/workflows/check.yml@refs/pull/1/merge`,
    job_workflow_ref: `${REPO}/.github/workflows/check.yml@refs/pull/1/merge`,
    ...over,
  };
  const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  const signed = `${part({ alg: 'RS256', kid: 'actions-key-1', typ: 'JWT' })}.${part(claims)}`;
  return `${signed}.${createSign('RSA-SHA256').update(signed).sign((by === 'github' ? actions : stranger).privateKey).toString('base64url')}`;
}

/** What a token says differently when the run was for another pull request. */
export const forPull = (number: number): Record<string, unknown> => ({
  ref: `refs/pull/${number}/merge`,
  workflow_ref: `${REPO}/.github/workflows/check.yml@refs/pull/${number}/merge`,
  job_workflow_ref: `${REPO}/.github/workflows/check.yml@refs/pull/${number}/merge`,
});

/** The site's check telling the guard it passed, with what search engines can lose by the change. */
export function proof(search: string[] = [], token: string = jobToken()): Request {
  return new Request(`${ORIGIN}/proof`, { method: 'POST', body: JSON.stringify({ token, search }), headers: { 'Content-Type': 'application/json' } });
}

export function webhook(event: string, body: string, signature: string | null = sign(body)): Request {
  return new Request(`${ORIGIN}/webhook`, {
    method: 'POST',
    body,
    headers: { 'X-GitHub-Event': event, 'Content-Type': 'application/json', ...(signature ? { 'X-Hub-Signature-256': signature } : {}) },
  });
}

/** Every line written to the console while `run` runs. */
export async function logged(run: () => Promise<void>): Promise<string[]> {
  const lines: string[] = [];
  const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) =>
    vi.spyOn(console, name).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(' '))),
  );
  try {
    await run();
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  return lines;
}
