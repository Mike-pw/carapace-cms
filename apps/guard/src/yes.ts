// The owner's yes. A held check links to /yes, which goes straight to
// GitHub's sign-in. The owner comes back to /review, sees what is held, and
// presses one button. The check then passes for that one commit and the
// browser goes back to the pull request. Nothing is kept between the
// requests: what is held travels in the link, sealed.
//
// Who this protects: the owner, from the agent. It doesn't protect an owner
// from themselves. So the yes is one sign-in and one button, with no captcha,
// no second sign-in and nothing that needs a person's address (the spec,
// "Who the guard protects, and from what").
import { canBeApproved, changesPackages, explain, LOOK_FIRST, LOOK_FIRST_FORK, type Verdict } from './classify.js';
import type { Deps, Env } from './env.js';
import { accessNow, accessOf, isLimit, jobResult, limitBeforeCode, signIn, postCheck, pullNow, repositoryToken, signInUrl, JOB_NAME, type Access, type JobResult } from './github.js';
import { judge, markOf, sameAnswer, MOVED } from './judge.js';
import { log } from './log.js';
import { AGENT_LINE, escapeHtml, go, page } from './pages.js';
import { planFor, type Plan } from './plan.js';
import { seal, unseal } from './seal.js';
import { SEARCH_SAYS, SEARCH_SHOWS, type SearchCode } from './search.js';
import { readHeld, type Held } from './webhook.js';

/**
 * How long a sign-in is remembered in the person's own browser, so approving several changes asks GitHub once.
 * GitHub lets an app sign one person in ten times an hour, and this keeps the guard to four.
 */
const WHO_GOOD_FOR_MS = 15 * 60 * 1000;
/** The cookie that remembers it. `__Host-` makes a browser hold it to this address alone, over https. */
const WHO = '__Host-who';

const forget = `${WHO}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`;

/** Whoever a browser was handed after a sign-in here, if it still holds one that hasn't run out. */
async function remembered(request: Request, env: Env, deps: Deps): Promise<{ login: string; id: number } | null> {
  const held = (request.headers.get('Cookie') ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${WHO}=`));
  const opened = held ? await unseal(env, deps, held.slice(WHO.length + 1)) : null;
  // `k` keeps this apart from a link and from a grant, which are sealed with the same secret.
  return opened?.k === 'who' && typeof opened.w === 'string' && typeof opened.u === 'number' && typeof opened.exp === 'number' ? { login: opened.w, id: opened.u } : null;
}

async function remember(response: Response, env: Env, deps: Deps, who: { login: string; id: number }): Promise<Response> {
  const sealed = await seal(env, { k: 'who', w: who.login, u: who.id, exp: deps.now() + WHO_GOOD_FOR_MS });
  response.headers.append('Set-Cookie', `${WHO}=${sealed}; Path=/; Max-Age=${WHO_GOOD_FOR_MS / 1000}; Secure; HttpOnly; SameSite=Lax`);
  return response;
}
/** How long the guard waits before it asks GitHub about a refused sign-in code a second time. */
const CODE_AGAIN_AFTER_MS = 500;
/** The waits before each further ask when GitHub said to slow down. */
const ASK_AGAIN_AFTER_MS = [1000, 2000];

/** How long the page with the button stays good. */
const YES_GOOD_FOR_MS = 10 * 60 * 1000;
/** The most paths the page lists. */
const SHOWN_AT_MOST = 100;

/**
 * Who may say yes. On the free plan: an admin of the repository, which on a personal account is its owner
 * and nobody else (Mike, 2026-12-30). Write access is what an agent's own account holds, so it is not enough.
 * Pro adds more people, by folder (step G5).
 */
export function maySayYes(access: Access, _plan: Plan): boolean {
  return access === 'admin';
}

const agents = `<p class="agents">${escapeHtml(AGENT_LINE)}</p>`;
const again = '<p>Open the link from the check on the pull request again.</p>';

/**
 * `GET /yes?t=…`. The link on a held check. It goes straight to GitHub's
 * sign-in, and shows nothing about the change. Opening it approves nothing:
 * the yes is the button on /review.
 */
export async function handleYes(request: Request, url: URL, env: Env, deps: Deps): Promise<Response> {
  const startedAt = deps.now();
  const sealed = url.searchParams.get('t');
  const held = readHeld(await unseal(env, deps, sealed));
  if (!held) {
    log('yes.page', null, 'bad-link', deps.now() - startedAt);
    return page('This link doesn’t work', again, 400);
  }
  // Someone who signed in here in the last 15 minutes isn’t sent to GitHub again. GitHub is still asked, now, whether
  // they may approve changes to this site. Anyone else, and anyone who may not, signs in as before.
  const who = await remembered(request, env, deps);
  if (who) {
    const token = await repositoryToken(env, deps, held.a, held.i);
    const now = await accessNow(deps, token, held.r, who.login);
    // The login must still be the account that signed in: a name can be given up and taken by someone else.
    if (now && now.id === who.id && maySayYes(now.access, planFor(held.a))) {
      const ready = await toReview(url, env, deps, held, token);
      log('yes.page', held.a, ready.status === 303 ? 'remembered' : 'stale-commit', deps.now() - startedAt);
      return ready;
    }
  }
  log('yes.page', held.a, 'shown', deps.now() - startedAt);
  const start = go(signInUrl(env, url.origin, sealed ?? ''));
  // A remembered sign-in that didn't serve is dropped, so it can't stand in anyone's way for the rest of its 15 minutes.
  if (who) start.headers.append('Set-Cookie', forget);
  return start;
}

/** What is held: a line above, one box for each thing to look at, and sometimes a line below. */
interface HeldParts {
  intro: string;
  boxes: string[];
  outro: string;
}

/** `fold` puts a kind's files behind one line the owner can open, for a page that shows one box at a time. */
function heldParts(verdict: Verdict, codes?: readonly SearchCode[], fold = false, fork = false): HeldParts {
  // Held for what search engines can lose: said in the guard's own words, since no page was ever sent to it.
  if (verdict.pass && codes) {
    return {
      intro: '<p>This change only touches the site’s content, and search engines can lose something by it.</p>',
      boxes: codes.map((code) => {
        const { name, why, look } = SEARCH_SHOWS[code];
        return `<section class="kind">
<h2>${escapeHtml(name)}</h2>
<p>${escapeHtml(SEARCH_SAYS[code])} ${escapeHtml(why)}</p>
<p class="look"><strong>Look at:</strong> ${escapeHtml(look)}</p>
</section>`;
      }),
      outro: '\n<p>If you meant that, approve it. If not, close this tab and tell whoever made the change.</p>',
    };
  }
  // Content from a fork: nothing in it needs a yes, and the site's check could not vouch for it.
  if (verdict.pass && fork) return { intro: '<p>This change only touches the site’s content. It comes from a copy of the repository, where the site’s check can’t prove that it ran, so it waits for you. If you know who sent it and you want it, approve it.</p>', boxes: [], outro: '' };
  if (verdict.pass) return { intro: '<p>GitHub now lists nothing in this change that needs your approval. Approving lets it through as it is.</p>', boxes: [], outro: '' };
  if (!('sorted' in verdict)) return { intro: `<p>${escapeHtml(explain(verdict))}</p>`, boxes: [], outro: '' };
  // Each kind of file, with what it decides and what to look at. The paths are shown here, after the sign-in, and nowhere else.
  let left = SHOWN_AT_MOST;
  const boxes = verdict.sorted.all.map(({ kind, paths }) => {
    const shown = paths.slice(0, left);
    left -= shown.length;
    const more = paths.length - shown.length;
    const count = paths.length === 1 ? '1 file' : `${paths.length} files`;
    const files = `<ul class="files">${shown.map((path) => `<li><code>${escapeHtml(path)}</code></li>`).join('')}${more > 0 ? `<li>And ${more} more.</li>` : ''}</ul>`;
    const look = kind.look ? `\n<p class="look"><strong>Look at:</strong> ${escapeHtml(kind.look)}</p>` : '';
    // One box for each kind: its name and how many files, what it decides, the files, and what to look at, set apart.
    return fold
      ? `<section class="kind">
<h2>${escapeHtml(kind.name)} <span class="count">${count}</span></h2>
<p>${escapeHtml(kind.decides)}</p>${look}
<details><summary>${paths.length === 1 ? 'Show the file' : `Show the ${paths.length} files`}</summary>
${files}
</details>
</section>`
      : `<section class="kind">
<h2>${escapeHtml(kind.name)} <span class="count">${count}</span></h2>
<p>${escapeHtml(kind.decides)}</p>
${files}${look}
</section>`;
  });
  return { intro: `<p>It changes ${verdict.held.length === 1 ? 'this file' : `these ${verdict.held.length} files`} outside the site’s pages and images.</p>`, boxes, outro: '' };
}

function heldList(verdict: Verdict, codes?: readonly SearchCode[], fork = false): string {
  const { intro, boxes, outro } = heldParts(verdict, codes, false, fork);
  return boxes.length > 0 ? `${intro}\n${boxes.join('\n')}${outro}` : intro;
}

/** The page for a change no yes can pass. It has no button. */
function notAllowed(verdict: Verdict): Response {
  if (!('sorted' in verdict)) return page('This change is too big to check', `<p>${escapeHtml(explain(verdict))}</p>\n${agents}`, 403);
  return page(
    'This change is not allowed',
    `${heldList(verdict)}
<p>These files are Carapace’s core, so there is no button to approve this. Ask for the change to be made again without them.</p>
<p class="small">If you mean to leave Carapace’s protection, turn off the guard’s rule on the Rules page of the repository’s settings.</p>
${agents}`,
    403,
  );
}

/**
 * The page for a change to the packages whose check job hasn't passed. Null when it has, or when
 * the change leaves the packages alone. The guard reads the job's result and nothing of its text.
 */
function packagesNotPassed(job: JobResult): Response | null {
  if (job === 'passed') return null;
  if (job === 'failed') {
    return page(
      'This change is not allowed',
      `<p>It changes what the site installs, and the check named <code>${JOB_NAME}</code> read those packages and refused them. So there is no button to approve it.</p>
<p>The check’s comment on the pull request says which package and why. Ask for the change to be made again.</p>
${agents}`,
      403,
    );
  }
  return page(
    'The check hasn’t finished yet',
    `<p>This change is to what the site installs. It can be approved once the check named <code>${JOB_NAME}</code> has passed on this commit, and it ${job === 'running' ? 'is still running' : 'hasn’t started'}.</p>
<p>Wait for it on the pull request, about half a minute, then open the link from the Carapace Guard check again.</p>
<p class="small">If the pull request never shows a check named <code>${JOB_NAME}</code>, the site has no check workflow. Run <code>npx carapace harden</code> in the site’s folder, which writes it.</p>
${agents}`,
    409,
  );
}

/** The way to the page with the button, for someone who may approve: the change must still be the one the link was made for. */
async function toReview(url: URL, env: Env, deps: Deps, held: Held, token: string): Promise<Response> {
  const now = await pullNow(deps, token, held.r, held.n);
  if (now.sha !== held.s || !now.open || !now.intoMain) {
    return page('This change has moved on', '<p>It was changed again, closed, or pointed at another branch after this link was made. Open the link from the newest check on the pull request.</p>', 409);
  }
  const grant = await seal(env, { ...held, yes: true, exp: deps.now() + YES_GOOD_FOR_MS });
  // GitHub's code works once, so a reload of the callback's address would fail. The page
  // with the button has an address of its own, which a reload can open again.
  return go(`${url.origin}/review?g=${grant}`, 303);
}

/**
 * `GET /callback`. GitHub sends the browser here after a sign-in, with the
 * link's sealed value back as `state`. It also sends people here straight
 * after Install, because the app asks for sign-in during installation
 * (step G1). That visit carries `setup_action`, and its `state` is absent or
 * is a value of GitHub's own that this guard never sealed (seen 2026-12-24
 * with the real app). A `state` this guard did seal always wins.
 */
export async function handleCallback(url: URL, env: Env, deps: Deps): Promise<Response> {
  const startedAt = deps.now();
  const state = url.searchParams.get('state');
  const opened = state ? await unseal(env, deps, state) : null;
  const held = readHeld(opened);
  if (!held && (!state || url.searchParams.has('setup_action'))) {
    const installation = Number(url.searchParams.get('installation_id'));
    log('install.callback', Number.isInteger(installation) && installation > 0 ? installation : null, 'installed', deps.now() - startedAt);
    return page(
      'Carapace Guard is installed',
      `<p>Go back to your terminal. If <code>npx carapace harden</code> is running there, it carries on by itself.</p>
<p>If it isn’t, the guard does nothing yet. In your site’s folder, run:</p>
<p><code>npx carapace harden</code></p>
<p>From then on, a change to your content, or to a file that can’t run code, passes by itself. Anything else waits for your approval.</p>
<p class="small">You can close this tab.</p>`,
    );
  }

  if (!held) {
    log('yes.callback', null, 'bad-link', deps.now() - startedAt);
    return page('This link doesn’t work', again, 400);
  }
  const code = url.searchParams.get('code');
  let found = code ? await signIn(env, deps, code) : { miss: 'miss-code' as const };
  // GitHub has been seen to refuse the first ask with "slow down" and take the next (2026-12-29). It is not the
  // hourly limit, and why is not known. A limit met before the code was read leaves the code unused, so the same
  // code is asked about again, twice at most, a second and then two seconds later. The log says which ask worked.
  for (let asked = 0; code && 'miss' in found && asked < ASK_AGAIN_AFTER_MS.length; asked += 1) {
    const limited = limitBeforeCode(found.miss);
    if (!limited && !(found.miss === 'miss-code' && asked === 0)) break;
    log('yes.callback', held.a, found.miss, deps.now() - startedAt);
    await deps.wait(limited ? (ASK_AGAIN_AFTER_MS[asked] as number) : CODE_AGAIN_AFTER_MS);
    found = await signIn(env, deps, code);
    if ('login' in found) log('yes.callback', held.a, 'second-ask', deps.now() - startedAt);
  }
  const who = 'login' in found ? found : null;
  const login = who?.login;
  if (!who || !login) {
    // Why, as one of a fixed few words, so the next person to read the log doesn't have to guess.
    if ('miss' in found && code) log('yes.callback', held.a, found.miss, deps.now() - startedAt);
    // GitHub's code works once. A reload, a restored tab, or a tool in the browser that asks for the
    // address a second time uses it up, and the person sees a dead end though nothing is wrong. So
    // the sign-in is started again, once: `again` is sealed in the state, and the second miss stops.
    // Someone who pressed Cancel on GitHub comes back with `error`, and is not sent round again.
    // When GitHub says to slow down, asking again at once only adds to the count.
    if (opened?.again !== true && !url.searchParams.has('error') && !('miss' in found && isLimit(found.miss))) {
      log('yes.callback', held.a, 'sign-in-again', deps.now() - startedAt);
      return go(signInUrl(env, url.origin, await seal(env, { ...held, again: true })));
    }
    log('yes.callback', held.a, 'no-sign-in', deps.now() - startedAt);
    // The link starts a sign-in for the same held change. It approves nothing, as the check's link doesn't.
    const limited = 'miss' in found && isLimit(found.miss);
    return page(
      'The sign-in didn’t finish',
      `<p>Nothing was approved. ${limited ? 'GitHub is limiting sign-ins for the moment. Wait a few minutes, then start it again from here.' : 'You can start the sign-in again from here.'}</p>
<p><a class="button" href="/yes?t=${escapeHtml(await seal(env, held))}">Sign in again</a></p>
${agents}`,
      400,
    );
  }

  const plan = planFor(held.a);
  const token = await repositoryToken(env, deps, held.a, held.i);
  if (!maySayYes(await accessOf(deps, token, held.r, login), plan)) {
    log('yes.callback', held.a, 'may-not', deps.now() - startedAt);
    const no = page('You can’t approve changes to this site', '<p>Only an owner or an admin of the site’s repository can. Ask them to approve it.</p>', 403);
    no.headers.append('Set-Cookie', forget);
    return no;
  }

  const ready = await remember(await toReview(url, env, deps, held, token), env, deps, who);
  log('yes.callback', held.a, ready.status === 303 ? 'may' : 'stale-commit', deps.now() - startedAt);
  return ready;
}

/**
 * `GET /review?g=…`. The page with the button, for someone who has signed in
 * and may approve. `g` is sealed here after the sign-in and runs out after
 * ten minutes. Opening this page approves nothing.
 */
export async function handleReview(url: URL, env: Env, deps: Deps): Promise<Response> {
  const startedAt = deps.now();
  const sealed = url.searchParams.get('g');
  const grant = await unseal(env, deps, sealed);
  const held = readHeld(grant);
  if (!held || grant?.yes !== true || typeof grant.exp !== 'number') {
    log('yes.review', null, 'bad-link', deps.now() - startedAt);
    return page('This page has run out', again, 400);
  }
  const token = await repositoryToken(env, deps, held.a, held.i);
  const judged = await judge(deps, token, held.r, held.n, held.s, planFor(held.a));
  if (!('verdict' in judged)) {
    log('yes.review', held.a, 'stale-commit', deps.now() - startedAt);
    return page('This change has moved on', '<p>It was changed again, closed, or pointed at another branch after this link was made. Open the link from the newest check on the pull request.</p>', 409);
  }
  const { verdict } = judged;
  if (!canBeApproved(verdict)) {
    log('yes.review', held.a, 'refused', deps.now() - startedAt);
    return notAllowed(verdict);
  }
  const stopped = changesPackages(verdict) ? packagesNotPassed(await jobResult(deps, token, held.r, held.s)) : null;
  if (stopped) {
    log('yes.review', held.a, stopped.status === 403 ? 'refused' : 'job-not-done', deps.now() - startedAt);
    return stopped;
  }

  // One thing to look at is one page, as it always was. More than one come one at a time, so nobody is handed a wall
  // of text with a button under it (Mike, 2026-12-31). Which one is showing is sealed into the page's own address,
  // so nothing is kept and no script runs, and the button is only ever on the last.
  const where = `<p class="where">Pull request ${escapeHtml(held.n)} in <code>${escapeHtml(held.r)}</code>, commit <code>${escapeHtml(held.s.slice(0, 7))}</code>.</p>`;
  const { intro, boxes, outro } = heldParts(verdict, held.c, true, judged.fork);
  const last = boxes.length - 1;
  const at = boxes.length > 1 && typeof grant.at === 'number' && Number.isInteger(grant.at) ? Math.min(Math.max(grant.at, 0), last) : 0;
  if (boxes.length > 1 && at < last) {
    log('yes.review', held.a, 'step', deps.now() - startedAt);
    const next = await seal(env, { ...grant, at: at + 1 });
    return page(
      'Approve this change?',
      `${where}${at === 0 ? `\n${intro}\n<p>There are ${boxes.length} things to look at, one at a time.</p>` : ''}
<p class="step">${at + 1} of ${boxes.length}</p>
${boxes[at]}
<p><a class="button" href="/review?g=${escapeHtml(next)}">I’ve looked. Next</a></p>
<p class="small">Nothing is approved yet. The button to approve is on the last one. To refuse, close this tab.</p>
${agents}`,
    );
  }

  log('yes.review', held.a, 'shown', deps.now() - startedAt);
  // "Look at this first" is for a page that shows everything at once. After the steps there is no first left.
  const packages = changesPackages(verdict) ? `The check named <code>${JOB_NAME}</code> read every package this change installs, before installing any, and passed. ` : '';
  return page(
    'Approve this change?',
    `${where}
${boxes.length > 1 ? `<p class="step">${boxes.length} of ${boxes.length}</p>\n${boxes[last]}${outro}` : heldList(verdict, held.c, judged.fork)}
${packages || boxes.length <= 1 ? `<p>${packages}${boxes.length > 1 ? '' : escapeHtml(judged.fork ? LOOK_FIRST_FORK : LOOK_FIRST)}</p>\n` : ''}<form method="post" action="/approve">
<input type="hidden" name="grant" value="${escapeHtml(await seal(env, { ...grant, saw: await markOf(verdict) }))}">
<button class="button" type="submit">Approve this change</button>
</form>
<p class="small">Your approval is for this commit only. If the change is edited afterwards, it is held again. To refuse, close this tab.</p>
<p class="small">You signed in so Carapace Guard could ask GitHub whether you may approve changes to this site. It keeps nothing afterwards. Your browser remembers the sign-in for 15 minutes, so the next approval doesn’t ask again.</p>
${agents}`,
  );
}

/** `POST /approve`. The button. A yes is never a link, so opening an address can't give one. */
export async function handleApprove(request: Request, env: Env, deps: Deps): Promise<Response> {
  const startedAt = deps.now();
  const url = new URL(request.url);
  // A form on another site can't press the button: a browser says where a POST came from.
  // `Sec-Fetch-Site` is read first, because `Origin` alone isn't enough: a page
  // served with `Referrer-Policy: no-referrer` makes a browser send `Origin: null`
  // from its own form (seen 2026-12-24 with the real app, where the owner's own
  // button was refused). Without `Sec-Fetch-Site`, `Origin` has to match.
  const site = request.headers.get('Sec-Fetch-Site');
  const origin = request.headers.get('Origin');
  const fromHere = site !== null ? site === 'same-origin' : origin === null || origin === url.origin;
  if (!fromHere) {
    log('yes.approve', null, 'bad-link', deps.now() - startedAt);
    return page('This approval didn’t come from this page', again, 403);
  }
  let grantText: unknown = null;
  try {
    grantText = (await request.formData()).get('grant');
  } catch {
    // Not a form. Handled as a bad link below.
  }
  const grant = await unseal(env, deps, grantText);
  const held = readHeld(grant);
  // `saw` is what the page with the button showed. A value without it never came from that page.
  if (!held || grant?.yes !== true || typeof grant.exp !== 'number' || typeof grant.saw !== 'string') {
    log('yes.approve', null, 'bad-link', deps.now() - startedAt);
    return page('This approval has run out', again, 400);
  }

  const token = await repositoryToken(env, deps, held.a, held.i);
  const judged = await judge(deps, token, held.r, held.n, held.s, planFor(held.a));
  if (!('verdict' in judged)) {
    log('yes.approve', held.a, 'stale-commit', deps.now() - startedAt);
    return page('This change has moved on', '<p>It was changed again, closed, or pointed at another branch after the page was opened, so this approval no longer fits it. Open the link from the newest check.</p>', 409);
  }
  // The button never passes a change to Carapace's core, even with a link made before the levels.
  const { verdict } = judged;
  if (!canBeApproved(verdict)) {
    log('yes.approve', held.a, 'refused', deps.now() - startedAt);
    return notAllowed(verdict);
  }
  if ((await markOf(verdict)) !== grant.saw) {
    log('yes.approve', held.a, 'stale-commit', deps.now() - startedAt);
    return page('This change has moved on', '<p>It is not the change this page showed, so the approval no longer fits it. Open the link from the newest check.</p>', 409);
  }
  // Asked again at the button: the job may have failed since the page was opened.
  const stopped = changesPackages(verdict) ? packagesNotPassed(await jobResult(deps, token, held.r, held.s)) : null;
  if (stopped) {
    log('yes.approve', held.a, stopped.status === 403 ? 'refused' : 'job-not-done', deps.now() - startedAt);
    return stopped;
  }
  // Why it was held, so the approved check doesn't say a content change touched something else.
  const why = !verdict.pass
    ? 'This change touches something outside the site’s content.'
    : held.c
      ? 'This change only touches the site’s content, and search engines can lose something by it.'
      : 'This change only touches the site’s content, and it comes from a copy of the repository.';
  await postCheck(deps, token, held.r, held.s, {
    conclusion: 'success',
    title: 'Approved by the owner',
    summary: `${why} It was held, and the owner signed in and approved this commit.`,
  });
  // Looked at once more after the approval is posted. If the pull request is not what was approved, the approval is taken back.
  const after = await judge(deps, token, held.r, held.n, held.s, planFor(held.a)).catch(() => null);
  if (!after || !sameAnswer(judged, after)) {
    await postCheck(deps, token, held.r, held.s, MOVED).catch(() => postCheck(deps, token, held.r, held.s, MOVED));
    log('yes.approve', held.a, 'stale-commit', deps.now() - startedAt);
    return page('This change has moved on', '<p>It changed while it was being approved, so the approval was taken back. Open the link from the newest check.</p>', 409);
  }
  log('yes.approve', held.a, 'yes', deps.now() - startedAt);
  // The link carries the repository and the pull request, so the way back needs nothing stored.
  // The page goes there by itself, with the link for a browser that doesn't. It is not a
  // redirect: the page's policy keeps its form from sending anyone to another site.
  const back = `https://github.com/${held.r.split('/').map(encodeURIComponent).join('/')}/pull/${held.n}`;
  return page(
    'Approved',
    `<p>The check on commit <code>${escapeHtml(held.s.slice(0, 7))}</code> now passes. Taking you back to the pull request.</p>
<p><a class="button" href="${escapeHtml(back)}">Back to the pull request</a></p>
<p class="small">Merge it there when you are ready.</p>`,
    200,
    `\n<meta http-equiv="refresh" content="0;url=${escapeHtml(back)}">`,
  );
}
