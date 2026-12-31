// The site's own check proving itself to the guard.
//
// A change that only touches content needs nobody's approval, and it passes
// only once the check named `check` has passed on it. A check run can be
// forged or kept from starting by anyone who can push a branch (the guard's
// review, 2026-12-30), so the guard doesn't read check runs for this. The job
// asks GitHub for a signed token and sends it here. What the token says can't
// be set by the workflow: the repository, the pull request, the event, the
// workflow file and the commit the run was made on.
//
// The token is good only when all of this holds:
// - GitHub signed it, for this guard's own address, and it hasn't run out.
// - It is from a `pull_request` run of `.github/workflows/check.yml`.
// - The commit it ran on is the one GitHub made to try this pull request's
//   merge on, now. So it ran on this head, merged into this base.
// - The pull request is into the default branch and touches nothing outside
//   content and files that can't run code. Then the workflow file and the
//   package that judged it are the main branch's own, because the change
//   didn't bring any.
//
// With the token come codes for what search engines can lose by the change.
// None: the change passes. Any: it waits for the owner, who is told which.
// The token is dropped when the request is answered. Nothing is kept.
import { AGENT_LINE } from './pages.js';
import { LOOK_FIRST } from './classify.js';
import type { Deps, Env } from './env.js';
import { installationOf, postCheck, pullNow, repositoryToken } from './github.js';
import { judge } from './judge.js';
import { log, type Outcome } from './log.js';
import { planFor } from './plan.js';
import { readCodes, SEARCH_SAYS, type SearchCode } from './search.js';
import { fromBase64url, seal } from './seal.js';
import { passAndLookAgain, type Held } from './webhook.js';

export const ISSUER = 'https://token.actions.githubusercontent.com';
const KEYS_AT = `${ISSUER}/.well-known/jwks`;
/** The most a proof's body may hold. A token is about 2,000 characters. */
const BODY_AT_MOST = 16_000;
/** GitHub works the merge commit out after a push. It is asked for this many times, a pause apart. */
const MERGE_TRIES = 3;
const MERGE_PAUSE = 2000;

/** GitHub's public keys, by their id. Public, and the same for everyone, so they are kept while the Worker stays warm. */
const keys = new Map<string, CryptoKey>();

async function keyFor(deps: Deps, kid: string): Promise<CryptoKey | null> {
  if (!keys.has(kid)) {
    const res = await deps.fetch(KEYS_AT);
    const listed = res.ok ? ((await res.json().catch(() => null)) as { keys?: unknown } | null)?.keys : null;
    for (const key of Array.isArray(listed) ? listed : []) {
      if (typeof key?.kid !== 'string' || key.kty !== 'RSA' || typeof key.n !== 'string' || typeof key.e !== 'string') continue;
      keys.set(key.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: key.n, e: key.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
    }
  }
  return keys.get(kid) ?? null;
}

const parse = (part: string | undefined): Record<string, unknown> | null => {
  const bytes = fromBase64url(part ?? '');
  if (!bytes) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** What a good token says, and nothing else of it. */
export interface Proved {
  repo: string;
  repoId: number;
  number: number;
  /** The commit the run was made on: the pull request's head merged into its base. */
  merge: string;
}

/** Reads a token GitHub signed for `audience`. Null for anything else, whatever is wrong with it. */
export async function readToken(deps: Deps, token: unknown, audience: string): Promise<Proved | null> {
  if (typeof token !== 'string') return null;
  const [head, body, signature, ...more] = token.split('.');
  const header = parse(head);
  const claims = parse(body);
  const signed = fromBase64url(signature ?? '');
  if (!header || !claims || !signed || more.length > 0) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const key = await keyFor(deps, header.kid);
  if (!key || !(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signed, new TextEncoder().encode(`${head}.${body}`)))) return null;

  const now = deps.now() / 1000;
  const { iss, aud, exp, nbf, event_name: event, ref, repository, repository_id: id, workflow_ref: workflow, job_workflow_ref: job, sha } = claims;
  if (iss !== ISSUER || aud !== audience) return null;
  if (typeof exp !== 'number' || exp <= now || (typeof nbf === 'number' && nbf > now + 60)) return null;
  if (event !== 'pull_request' || typeof ref !== 'string' || typeof repository !== 'string' || typeof sha !== 'string') return null;
  const number = ref.match(/^refs\/pull\/([1-9]\d*)\/merge$/)?.[1];
  if (!number || !/^[^/\s]+\/[^/\s]+$/.test(repository) || !/^[1-9]\d*$/.test(String(id)) || !/^[0-9a-f]{40,64}$/.test(sha)) return null;
  // The run is of the check's own file, on this pull request. A job called from another file names that file here.
  const file = `${repository}/.github/workflows/check.yml@${ref}`;
  if (workflow !== file || job !== file) return null;
  return { repo: repository, repoId: Number(id), number: Number(number), merge: sha };
}

const answer = (text: string, status: number): Response => new Response(`${text}\n`, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

/** What a change that only touches content and can cost the site its place in search says on its check. */
export const searchSummary = (codes: readonly SearchCode[], yesUrl: string): string =>
  `This change only touches content, and search engines can lose something by it:\n\n${codes.map((code) => `- ${SEARCH_SAYS[code]}`).join('\n')}\n\nIt waits for the site’s owner to approve it. ${LOOK_FIRST}\n\n[Open the page to approve](${yesUrl})\n\n${AGENT_LINE}`;

export async function handleProof(request: Request, url: URL, env: Env, deps: Deps): Promise<Response> {
  const startedAt = deps.now();
  const done = (installation: number | null, outcome: Outcome, text: string, status: number): Response => {
    log('proof', installation, outcome, deps.now() - startedAt);
    return answer(text, status);
  };

  const text = await request.text();
  let sent: Record<string, unknown> | null = null;
  try {
    const value: unknown = text.length <= BODY_AT_MOST ? JSON.parse(text) : null;
    sent = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    // Not JSON: answered below.
  }
  const codes = readCodes(sent?.search);
  if (!sent || !codes) return done(null, 'bad-body', 'Carapace Guard couldn’t read that.', 400);

  const proved = await readToken(deps, sent.token, url.origin);
  if (!proved) return done(null, 'bad-token', 'That isn’t a token GitHub signed for this guard, from the check on a pull request.', 401);

  const installation = await installationOf(env, deps, proved.repo);
  if (installation === null) return done(null, 'not-installed', 'Carapace Guard isn’t installed on this repository.', 404);
  const held: Held = { r: proved.repo, i: proved.repoId, n: proved.number, s: '', a: installation };
  const token = await repositoryToken(env, deps, held.a, held.i);

  // The run was made on GitHub's trial merge of this pull request. If that isn't the one GitHub
  // holds now, the head or the base moved since, and the run says nothing about what is there.
  let pull = await pullNow(deps, token, held.r, held.n);
  for (let tries = 1; pull.merge === null && tries < MERGE_TRIES; tries++) {
    await deps.wait(MERGE_PAUSE);
    pull = await pullNow(deps, token, held.r, held.n);
  }
  if (pull.merge !== proved.merge) return done(held.a, 'moved', 'The pull request or the main branch changed after this check started. Run the check again.', 409);
  held.s = pull.sha;

  const plan = planFor(held.a);
  const judged = await judge(deps, token, held.r, held.n, held.s, plan);
  if ('moved' in judged) return done(held.a, 'moved', 'The pull request changed while it was being read. Run the check again.', 409);
  if ('otherBase' in judged) return done(held.a, 'other-base', 'This pull request isn’t into the main branch, so Carapace Guard says nothing about it.', 200);
  // Held or refused already, by what it touches. The check's word changes neither.
  if (!judged.verdict.pass) return done(held.a, 'not-needed', 'Carapace Guard already answered this change by the files it touches.', 200);

  if (codes.length === 0) {
    const stood = await passAndLookAgain(deps, token, held, plan, judged);
    return stood ? done(held.a, 'passed', 'Carapace Guard passed this change.', 200) : done(held.a, 'moved', 'The pull request changed while it was being read. Run the check again.', 409);
  }
  const yesUrl = `${url.origin}/yes?t=${await seal(env, { ...held, c: codes })}`;
  await postCheck(deps, token, held.r, held.s, { conclusion: 'action_required', title: 'Needs your OK', summary: searchSummary(codes, yesUrl), detailsUrl: yesUrl });
  return done(held.a, 'held-search', 'Carapace Guard holds this change for the site’s owner.', 200);
}
