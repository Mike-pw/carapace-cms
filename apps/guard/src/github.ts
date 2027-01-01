// Every call the guard makes to GitHub. A token is asked for per event, for
// one repository, and dropped when the event is done. Nothing here logs.
import { LISTED_AT_MOST, type ChangedFile } from './classify.js';
import type { Deps, Env } from './env.js';
import { appJwt } from './seal.js';

const API = 'https://api.github.com';
const USER_AGENT = 'carapace-guard';
export const CHECK_NAME = 'carapace-guard';

/** A call GitHub refused. `what` is one of this file's own short words, never GitHub's text. */
export class GitHubFailed extends Error {
  constructor(readonly what: 'token' | 'files' | 'check' | 'pull' | 'permission' | 'sign-in' | 'job' | 'down', readonly status: number) {
    super(`${what} ${status}`);
  }
}

interface Answer {
  status: number;
  ok: boolean;
  json: unknown;
  /** Whether GitHub said to slow down: a 429, or a 403 that carries its own sign of a limit. An ordinary 403 is not one. */
  limited: boolean;
}

const slowDown = (res: Response): boolean => res.status === 429 || (res.status === 403 && (res.headers.has('retry-after') || res.headers.get('x-ratelimit-remaining') === '0'));

async function call(deps: Deps, pathname: string, token: string, init: { method?: string; body?: unknown } = {}): Promise<Answer> {
  const res = await deps.fetch(`${API}${pathname}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': USER_AGENT,
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  // GitHub being down is not the same as GitHub saying no: the caller decides what a refusal means.
  if (res.status >= 500) throw new GitHubFailed('down', res.status);
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // Not JSON, or no body. The status is what the caller reads.
  }
  return { status: res.status, ok: res.ok, json, limited: slowDown(res) };
}

const field = (value: unknown, key: string): unknown => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined);

/** `owner/name`, each part made safe for an address. */
const repoPath = (repo: string): string => repo.split('/').map(encodeURIComponent).join('/');

/** A token for one repository of one installation, good for an hour and holding only the app's own permissions. */
export async function repositoryToken(env: Env, deps: Deps, installationId: number, repositoryId: number): Promise<string> {
  const res = await call(deps, `/app/installations/${installationId}/access_tokens`, await appJwt(env, deps), {
    method: 'POST',
    body: { repository_ids: [repositoryId] },
  });
  const token = field(res.json, 'token');
  if (!res.ok || typeof token !== 'string') throw new GitHubFailed('token', res.status);
  return token;
}

/** The app's installation on one repository, or null when it isn't installed there. */
export async function installationOf(env: Env, deps: Deps, repo: string): Promise<number | null> {
  const res = await call(deps, `/repos/${repoPath(repo)}/installation`, await appJwt(env, deps));
  const id = field(res.json, 'id');
  if (res.status === 404) return null;
  if (!res.ok || typeof id !== 'number') throw new GitHubFailed('token', res.status);
  return id;
}

/** Every file GitHub will list for a pull request: the path, and the old path of a renamed file. */
export async function listFiles(deps: Deps, token: string, repo: string, number: number): Promise<ChangedFile[]> {
  const files: ChangedFile[] = [];
  for (let page = 1; page <= LISTED_AT_MOST / 100; page++) {
    const res = await call(deps, `/repos/${repoPath(repo)}/pulls/${number}/files?per_page=100&page=${page}`, token);
    if (!res.ok || !Array.isArray(res.json)) throw new GitHubFailed('files', res.status);
    for (const entry of res.json) {
      const filename = field(entry, 'filename');
      const previous = field(entry, 'previous_filename');
      if (typeof filename !== 'string') throw new GitHubFailed('files', res.status);
      files.push(typeof previous === 'string' ? { filename, previous } : { filename });
    }
    if (res.json.length < 100) break;
  }
  return files;
}

export interface Check {
  /** `waiting` is a check that isn't finished: nothing merges on it, and the site's own check can finish it. */
  conclusion: 'success' | 'action_required' | 'failure' | 'waiting';
  title: string;
  summary: string;
  /** Where GitHub's own "Resolve" button and the check's link go. */
  detailsUrl?: string;
}

/** Posts the guard's verdict on one commit. Only the app can post a check under its name. */
export async function postCheck(deps: Deps, token: string, repo: string, sha: string, check: Check): Promise<void> {
  const res = await call(deps, `/repos/${repoPath(repo)}/check-runs`, token, {
    method: 'POST',
    body: {
      name: CHECK_NAME,
      head_sha: sha,
      ...(check.conclusion === 'waiting' ? { status: 'in_progress' } : { status: 'completed', conclusion: check.conclusion }),
      ...(check.detailsUrl ? { details_url: check.detailsUrl } : {}),
      output: { title: check.title, summary: check.summary },
    },
  });
  if (!res.ok) throw new GitHubFailed('check', res.status);
}

/** The pull request as it is now: its newest commit, how many files it changes, and whether it is still open. */
export async function pullNow(deps: Deps, token: string, repo: string, number: number): Promise<{ sha: string; changedFiles: number; open: boolean; /** Whether it is into the repository's default branch. */ intoMain: boolean; /** The commit GitHub made to try the merge on, which a pull request's run is made on. Null while GitHub works it out. */ merge: string | null; /** Whether its branch is in another repository. */ fork: boolean; /** When GitHub last changed anything about it. */ updated: string }> {
  const res = await call(deps, `/repos/${repoPath(repo)}/pulls/${number}`, token);
  const sha = field(field(res.json, 'head'), 'sha');
  const changedFiles = field(res.json, 'changed_files');
  if (!res.ok || typeof sha !== 'string' || typeof changedFiles !== 'number') throw new GitHubFailed('pull', res.status);
  const base = field(res.json, 'base');
  const into = field(base, 'ref');
  const main = field(field(base, 'repo'), 'default_branch');
  const merge = field(res.json, 'merge_commit_sha');
  const from = field(field(field(res.json, 'head'), 'repo'), 'id');
  const fork = typeof from !== 'number' || from !== field(field(base, 'repo'), 'id');
  return { sha, changedFiles, open: field(res.json, 'state') === 'open', intoMain: typeof into === 'string' && into !== '' && into === main, merge: typeof merge === 'string' ? merge : null, fork, updated: String(field(res.json, 'updated_at') ?? '') };
}

/** GitHub Actions' own app. A check of the same name from any other app doesn't count (step L0, point 5). */
export const ACTIONS_APP_ID = 15368;
/** The job that runs `carapace ci`, as the package's workflow names it. */
export const JOB_NAME = 'check';

export type JobResult = 'passed' | 'failed' | 'running' | 'none';

/**
 * What the site's own check job said about one commit. This is the one thing
 * the guard reads besides paths: a job's result, never a file and never the
 * job's text. `main`'s copy of the check has read the packages by then, and
 * the guard can't.
 */
export async function jobResult(deps: Deps, token: string, repo: string, sha: string): Promise<JobResult> {
  const res = await call(deps, `/repos/${repoPath(repo)}/commits/${sha}/check-runs?check_name=${JOB_NAME}&app_id=${ACTIONS_APP_ID}&filter=latest&per_page=100`, token);
  const runs = field(res.json, 'check_runs');
  if (!res.ok || !Array.isArray(runs)) throw new GitHubFailed('job', res.status);
  // Asked for by name and app, and looked at again here: an answer is never trusted to have filtered.
  const ours = runs.filter((run) => field(run, 'name') === JOB_NAME && field(field(run, 'app'), 'id') === ACTIONS_APP_ID);
  if (ours.length === 0) return 'none';
  if (ours.some((run) => field(run, 'status') !== 'completed')) return 'running';
  return ours.every((run) => field(run, 'conclusion') === 'success') ? 'passed' : 'failed';
}

export type Access = 'admin' | 'write' | 'read' | 'none';

/**
 * What access a person has to a repository, asked as the app. It needs none
 * of the person's own tokens and no permission beyond the three the app holds
 * (measured in step G1).
 */
export async function accessOf(deps: Deps, token: string, repo: string, login: string): Promise<Access> {
  const found = await accessNow(deps, token, repo, login);
  if (!found) throw new GitHubFailed('permission', 404);
  return found.access;
}

/**
 * The same, with the number of the account GitHub answered for, for a login that was remembered and may have
 * changed hands since. Null when GitHub knows no such person on this repository now.
 */
export async function accessNow(deps: Deps, token: string, repo: string, login: string): Promise<{ access: Access; id: number | null } | null> {
  const res = await call(deps, `/repos/${repoPath(repo)}/collaborators/${encodeURIComponent(login)}/permission`, token);
  if (!res.ok) return null;
  const permission = field(res.json, 'permission');
  const id = field(field(res.json, 'user'), 'id');
  return { access: permission === 'admin' || permission === 'write' || permission === 'read' ? permission : 'none', id: typeof id === 'number' ? id : null };
}

/** Why a sign-in gave nobody: the code was wrong or used, the app's own details were refused, GitHub said to slow down, the person couldn't be read, or something else. */
export type Miss = 'miss-code' | 'miss-app' | 'miss-limit-429' | 'miss-limit-403' | 'miss-limit-word' | 'miss-limit-user' | 'miss-user' | 'miss-other';

/** GitHub said to slow down. The word after says how: by a 429, a 403 with its sign of a limit, a word in its answer, or when asked who the person is. */
export const isLimit = (miss: Miss): boolean => miss.startsWith('miss-limit');
/** A limit met before the code was read, so the same code can be asked about again. */
export const limitBeforeCode = (miss: Miss): boolean => isLimit(miss) && miss !== 'miss-limit-user';

/** Someone who signed in: their login, and the number of their account, which a rename doesn't change. */
export interface Person {
  login: string;
  id: number;
}

/**
 * Who signed in. The code from GitHub is swapped for the person's token, the
 * token is used once to ask who they are, and then it is dropped. When the
 * sign-in gives nobody, the reason is one of a fixed few, and never GitHub's words.
 */
export async function signIn(env: Env, deps: Deps, code: string): Promise<Person | { miss: Miss }> {
  const res = await deps.fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
    body: JSON.stringify({ client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, code }),
  });
  // GitHub being down is not the same as a wrong code: one is a 502, the other a 400.
  if (res.status >= 500) throw new GitHubFailed('sign-in', res.status);
  if (slowDown(res)) return { miss: res.status === 429 ? 'miss-limit-429' : 'miss-limit-403' };
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    return { miss: 'miss-other' };
  }
  const token = field(json, 'access_token');
  if (typeof token !== 'string') {
    const error = field(json, 'error');
    if (error === 'bad_verification_code') return { miss: 'miss-code' };
    if (error === 'incorrect_client_credentials' || error === 'redirect_uri_mismatch') return { miss: 'miss-app' };
    return { miss: typeof error === 'string' && /rate|slow|limit|abuse/i.test(error) ? 'miss-limit-word' : 'miss-other' };
  }
  const me = await call(deps, '/user', token);
  if (me.status >= 500) throw new GitHubFailed('sign-in', me.status);
  const login = field(me.json, 'login');
  const id = field(me.json, 'id');
  if (me.ok && typeof login === 'string' && typeof id === 'number') return { login, id };
  return { miss: me.limited ? 'miss-limit-user' : 'miss-user' };
}

/** The address that starts the sign-in on GitHub. `state` comes back unchanged to /callback. */
export function signInUrl(env: Env, origin: string, state: string): string {
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', env.CLIENT_ID);
  url.searchParams.set('redirect_uri', `${origin}/callback`);
  url.searchParams.set('state', state);
  return url.toString();
}
