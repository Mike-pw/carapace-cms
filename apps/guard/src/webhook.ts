// GitHub's webhook. The signature is checked before the body is parsed.
// GitHub is answered first and the work is done after, because it waits ten
// seconds and listing a very large change takes longer (step G1).
import { AGENT_LINE } from './pages.js';
import { canBeApproved, changesPackages, explain, summarise, LOOK_FIRST, type Verdict } from './classify.js';
import type { Context, Deps, Env } from './env.js';
import { JOB_NAME, postCheck, repositoryToken } from './github.js';
import { judge, sameAnswer, MOVED } from './judge.js';
import { log, type Outcome } from './log.js';
import { planFor } from './plan.js';
import { seal, webhookSignatureIsGood } from './seal.js';

const ACTIONS = ['opened', 'synchronize', 'reopened'];
/** A pull request whose base branch was changed lists other files, so it is read again. Any other edit (a title, a description) changes nothing the guard reads. */
const rebased = (payload: Record<string, any>): boolean => payload?.action === 'edited' && typeof payload?.changes?.base === 'object' && payload.changes.base !== null;

/** Said on a held change to the packages. The same words for every site. */
export const NEEDS_JOB = `It changes what the site installs, so it can be approved only once the check named \`${JOB_NAME}\` has passed on this commit.`;

/** What a held check's link carries, sealed. Short keys keep the link short. */
export interface Held {
  /** The repository, as `owner/name`. */
  r: string;
  /** The repository's number. */
  i: number;
  /** The pull request's number. */
  n: number;
  /** The commit the check is on. A yes is for this commit and no other. */
  s: string;
  /** The installation's number. */
  a: number;
}

export function readHeld(value: Record<string, unknown> | null): Held | null {
  if (!value) return null;
  const { r, i, n, s, a } = value;
  if (typeof r !== 'string' || typeof i !== 'number' || typeof n !== 'number' || typeof s !== 'string' || typeof a !== 'number') return null;
  if (!/^[^/\s]+\/[^/\s]+$/.test(r) || !/^[0-9a-f]{40,64}$/.test(s)) return null;
  return { r, i, n, s, a };
}

const outcomeOf = (verdict: Verdict): Outcome =>
  verdict.pass ? 'passed' : verdict.why === 'empty' ? 'held-empty' : verdict.why === 'too-big' ? 'refused-too-big' : verdict.why === 'not-allowed' ? 'refused' : 'held';

/** Judges one pull request's commit and posts the check on it. */
async function review(env: Env, deps: Deps, origin: string, held: Held, startedAt: number): Promise<void> {
  const plan = planFor(held.a);
  try {
    const token = await repositoryToken(env, deps, held.a, held.i);
    const judged = await judge(deps, token, held.r, held.n, held.s, plan);
    if ('moved' in judged) {
      // The head is another commit by now. Its own webhook gets it a verdict, and this one gets none.
      log('webhook.pull_request', held.a, 'moved', deps.now() - startedAt);
      return;
    }
    if ('otherBase' in judged) {
      // Nothing is posted: see judge.ts. If it is pointed at main later, GitHub says so and it is read then.
      log('webhook.pull_request', held.a, 'other-base', deps.now() - startedAt);
      return;
    }
    const { verdict } = judged;
    if (verdict.pass) {
      await postCheck(deps, token, held.r, held.s, { conclusion: 'success', title: verdict.cantRun ? 'Nothing that runs' : 'Content only', summary: explain(verdict) });
      // Looked at once more after the pass is posted. If the pull request is not what was read, the pass is taken back.
      // If the look itself fails, the pass is taken back as well: a pass nobody could look at again doesn't stand.
      const again = await judge(deps, token, held.r, held.n, held.s, plan).catch(() => null);
      if (!again || !sameAnswer(judged, again)) {
        await postCheck(deps, token, held.r, held.s, MOVED).catch(() => postCheck(deps, token, held.r, held.s, MOVED));
        log('webhook.pull_request', held.a, 'moved', deps.now() - startedAt);
        return;
      }
    } else if (!canBeApproved(verdict)) {
      // No link and no button: nothing the guard serves can pass this commit.
      const title = verdict.why === 'too-big' ? 'Too big to check' : 'Not allowed';
      await postCheck(deps, token, held.r, held.s, { conclusion: 'failure', title, summary: summarise(verdict) });
    } else {
      const yesUrl = `${origin}/yes?t=${await seal(env, held)}`;
      await postCheck(deps, token, held.r, held.s, {
        conclusion: 'action_required',
        title: 'Needs your OK',
        // The line for an agent sits on the check too, where an agent reads it before any link is opened.
        summary: `${summarise(verdict)}\n\nIt waits for the site’s owner to approve it. ${changesPackages(verdict) ? `${NEEDS_JOB} ` : ''}${LOOK_FIRST}\n\n[Open the page to approve](${yesUrl})\n\n${AGENT_LINE}`,
        detailsUrl: yesUrl,
      });
    }
    log('webhook.pull_request', held.a, outcomeOf(verdict), deps.now() - startedAt);
  } catch {
    // No check is posted, so the rule on the branch stays unmet and nothing merges.
    log('webhook.pull_request', held.a, 'github-failed', deps.now() - startedAt);
  }
}

export async function handleWebhook(request: Request, env: Env, ctx: Context, deps: Deps): Promise<Response> {
  const startedAt = deps.now();
  const body = await request.arrayBuffer();
  if (!(await webhookSignatureIsGood(env.WEBHOOK_SECRET, request.headers.get('X-Hub-Signature-256'), body))) {
    log('webhook', null, 'bad-signature', deps.now() - startedAt);
    return new Response('Bad signature.\n', { status: 401 });
  }

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    log('webhook', null, 'not-json', deps.now() - startedAt);
    return new Response('Not JSON.\n', { status: 400 });
  }
  const installation = typeof payload?.installation?.id === 'number' ? payload.installation.id : null;

  // GitHub also sends events the app never asked for: installation, ping and check_suite (step G1).
  if (request.headers.get('X-GitHub-Event') !== 'pull_request' || !(ACTIONS.includes(payload?.action) || rebased(payload))) {
    log('webhook', installation, 'ignored', deps.now() - startedAt);
    return new Response(null, { status: 204 });
  }

  const held = readHeld({
    r: payload.repository?.full_name,
    i: payload.repository?.id,
    n: payload.pull_request?.number,
    s: payload.pull_request?.head?.sha,
    a: installation,
  });
  if (!held) {
    log('webhook', installation, 'ignored', deps.now() - startedAt);
    return new Response(null, { status: 204 });
  }

  ctx.waitUntil(review(env, deps, new URL(request.url).origin, held, startedAt));
  return new Response('Accepted.\n', { status: 202 });
}
