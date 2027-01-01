import { describe, expect, it, vi } from 'vitest';
import { LOOK_FIRST, LOOK_FIRST_FORK } from '../src/classify.js';
import { AGENT_LINE } from '../src/pages.js';
import { ORIGIN, fixture, send, webhook, world, type World } from './helpers.js';

const code = fixture('pull_request.opened.code');
const SHA = JSON.parse(code).pull_request.head.sha as string;
const NEWER = 'f'.repeat(40);

/** A world where pull request 2 has just been held, and the link from its check. */
async function heldWorld(over: Partial<World> = {}): Promise<{ w: World; yesUrl: string }> {
  const w = world({ files: { 2: [{ filename: 'src/layouts/Site.astro' }, { filename: 'content/a.mdoc' }] }, pulls: { 2: { sha: SHA, changed_files: 2, state: 'open' } }, ...over });
  await send(w, webhook('pull_request', code));
  return { w, yesUrl: w.checks[0].details_url };
}

const get = (url: string): Request => new Request(url);
const stateOf = (yesUrl: string): string => new URL(yesUrl).searchParams.get('t')!;
const callback = (yesUrl: string, signInCode = 'sign-in-code'): Request => get(`${ORIGIN}/callback?code=${signInCode}&state=${stateOf(yesUrl)}`);
/** The sign-in's way back, and the page it is sent on to. A refusal comes back as it is. */
async function signedIn(w: World, yesUrl: string, signInCode = 'sign-in-code', now?: () => number): ReturnType<typeof send> {
  const first = await send(w, callback(yesUrl, signInCode), now);
  if (first.res.status !== 303) return first;
  return send(w, get(first.res.headers.get('Location')!), now);
}
const grantOf = (html: string): string => html.match(/name="grant" value="([^"]+)"/)![1]!;
const approve = (grant: string, headers: Record<string, string> = { Origin: ORIGIN }): Request =>
  new Request(`${ORIGIN}/approve`, { method: 'POST', body: new URLSearchParams({ grant }), headers });

describe('the yes page', () => {
  it('goes straight to GitHub’s sign-in, and shows nothing about the change', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await send(w, get(yesUrl));
    expect(res.status).toBe(302);
    const to = res.headers.get('Location')!;
    expect(to).toContain('https://github.com/login/oauth/authorize?client_id=Iv-client-id');
    expect(to).toContain(`state=${stateOf(yesUrl)}`);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toBe('');
  });

  it('approves nothing by being opened', async () => {
    const { w, yesUrl } = await heldWorld();
    await send(w, get(yesUrl));
    expect(w.checks).toHaveLength(1);
  });

  it.each([
    ['no value', `${ORIGIN}/yes`],
    ['a made-up value', `${ORIGIN}/yes?t=${'A'.repeat(120)}`],
    ['a value that is not base64', `${ORIGIN}/yes?t=%3Cscript%3E`],
  ])('answers 400 to a link with %s', async (_what, url) => {
    const { res } = await send(world(), get(url));
    expect(res.status).toBe(400);
  });

  it('answers 400 to a link changed by one character', async () => {
    const { w, yesUrl } = await heldWorld();
    const sealed = stateOf(yesUrl);
    const changed = sealed.slice(0, 20) + (sealed[20] === 'A' ? 'B' : 'A') + sealed.slice(21);
    const { res } = await send(w, get(`${ORIGIN}/yes?t=${changed}`));
    expect(res.status).toBe(400);
  });
});

describe('after the sign-in', () => {
  it('sends the browser on to a page of its own, which a reload opens again', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await send(w, callback(yesUrl));
    expect(res.status).toBe(303);
    const to = res.headers.get('Location')!;
    expect(to.startsWith(`${ORIGIN}/review?g=`)).toBe(true);
    expect(to).not.toContain('code=');
    // GitHub's code works once. The page it leads to opens as often as asked, for ten minutes.
    expect((await send(w, get(to))).res.status).toBe(200);
    expect((await send(w, get(to))).res.status).toBe(200);
    expect(w.checks).toHaveLength(1);
  });

  it('carries the line for an agent, and a policy that allows no script', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await signedIn(w, yesUrl);
    expect(res.headers.get('Content-Security-Policy')).toBe("default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const html = await res.text();
    expect(html).toContain(AGENT_LINE);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('style=');
  });

  it.each([
    ['no value', `${ORIGIN}/review`],
    ['a made-up value', `${ORIGIN}/review?g=${'A'.repeat(120)}`],
  ])('answers 400 to a page address with %s', async (_what, url) => {
    expect((await send(world(), get(url))).res.status).toBe(400);
  });

  it('answers 400 to the link from the check used as the page’s address', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await send(w, get(`${ORIGIN}/review?g=${stateOf(yesUrl)}`));
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain('src/layouts/Site.astro');
  });

  it('runs out after ten minutes', async () => {
    const { w, yesUrl } = await heldWorld();
    const start = Date.now();
    const to = (await send(w, callback(yesUrl), () => start)).res.headers.get('Location')!;
    expect((await send(w, get(to), () => start + 9 * 60 * 1000)).res.status).toBe(200);
    expect((await send(w, get(to), () => start + 11 * 60 * 1000)).res.status).toBe(400);
  });

  it('answers 409 when a newer commit is pushed while the page is open', async () => {
    const { w, yesUrl } = await heldWorld();
    const to = (await send(w, callback(yesUrl))).res.headers.get('Location')!;
    w.pulls[2] = { sha: NEWER, changed_files: 2, state: 'open' };
    const { res } = await send(w, get(to));
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain('name="grant"');
  });

  it('shows the owner what is held, and the button', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await signedIn(w, yesUrl);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('<code>src/layouts/Site.astro</code>');
    expect(html).not.toContain('content/a.mdoc');
    // The kind of file, what it decides and what to look at, in the owner's words.
    expect(html).toContain('<h2>The layout <span class="count">1 file</span></h2>');
    expect(html).toContain('<strong>Look at:</strong> The home page and one other page');
    expect(html).toContain(LOOK_FIRST);
    expect(html).toContain('<form method="post" action="/approve">');
    expect(html).toContain(SHA.slice(0, 7));
    // Asked as the app, with nothing of the person's but their name.
    expect(w.calls.some((call) => call.url.endsWith('/collaborators/octo-owner/permission'))).toBe(true);
  });

  it('posts nothing until the button is pressed', async () => {
    const { w, yesUrl } = await heldWorld();
    await send(w, callback(yesUrl));
    expect(w.checks).toHaveLength(1);
  });

  it.each([
    ['read', 403],
    ['none', 403],
  ])('refuses someone whose access is %s', async (access, status) => {
    const { w, yesUrl } = await heldWorld({ access: { visitor: access }, codes: { 'visitor-code': 'visitor' } });
    const { res } = await send(w, callback(yesUrl, 'visitor-code'));
    const html = await res.text();
    expect(res.status).toBe(status);
    expect(html).not.toContain('src/layouts/Site.astro');
    expect(html).not.toContain('name="grant"');
  });

  it('lets an admin say yes, and nobody with less', async () => {
    const { w, yesUrl } = await heldWorld({ access: { boss: 'admin' }, codes: { 'boss-code': 'boss' } });
    const { res } = await signedIn(w, yesUrl, 'boss-code');
    expect(res.status).toBe(200);
  });

  it('tells someone with write access to ask an owner or an admin', async () => {
    const { w, yesUrl } = await heldWorld({ access: { editor: 'write' }, codes: { 'editor-code': 'editor' } });
    const { res } = await send(w, callback(yesUrl, 'editor-code'));
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('Only an owner or an admin');
  });

  it('starts the sign-in again, once, when the code is wrong, used up or missing', async () => {
    const { w, yesUrl } = await heldWorld();
    for (const first of [callback(yesUrl, 'made-up'), get(`${ORIGIN}/callback?state=${stateOf(yesUrl)}`)]) {
      const { res } = await send(w, first);
      expect(res.status).toBe(302);
      const to = new URL(res.headers.get('Location')!);
      expect(`${to.origin}${to.pathname}`).toBe('https://github.com/login/oauth/authorize');
      const state = to.searchParams.get('state')!;
      expect(state).not.toBe(stateOf(yesUrl));

      // The second try works like the first would have.
      const good = await send(w, get(`${ORIGIN}/callback?code=sign-in-code&state=${state}`));
      expect(good.res.status).toBe(303);
      expect(good.res.headers.get('Location')).toContain('/review?g=');

      // A second miss stops, with a way to start over that is the check's own kind of link.
      const { res: stopped } = await send(w, get(`${ORIGIN}/callback?code=made-up&state=${state}`));
      expect(stopped.status).toBe(400);
      const html = await stopped.text();
      expect(html).toContain('The sign-in didn’t finish');
      expect(html).toContain(AGENT_LINE);
      const link = html.match(/href="(\/yes\?t=[A-Za-z0-9_-]+)"/)![1]!;
      const restart = await send(w, get(`${ORIGIN}${link}`));
      expect(restart.res.status).toBe(302);
      expect(restart.res.headers.get('Location')).toContain('https://github.com/login/oauth/authorize');
    }
  });

  it('does not send someone round again who pressed Cancel on GitHub', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await send(w, get(`${ORIGIN}/callback?error=access_denied&state=${stateOf(yesUrl)}`));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Sign in again');
  });

  it('stops at once when Cancel comes back on the second try', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await send(w, callback(yesUrl, 'made-up'));
    const state = new URL(res.headers.get('Location')!).searchParams.get('state')!;
    expect((await send(w, get(`${ORIGIN}/callback?error=access_denied&state=${state}`))).res.status).toBe(400);
  });

  it('retries the same way when the install visit carries a state this guard sealed', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await send(w, get(`${ORIGIN}/callback?code=made-up&setup_action=install&installation_id=3003&state=${stateOf(yesUrl)}`));
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toContain('https://github.com/login/oauth/authorize');
  });

  it('never approves by a retry: a visitor is still refused after one', async () => {
    const { w, yesUrl } = await heldWorld({ access: { visitor: 'read' }, codes: { 'visitor-code': 'visitor', 'sign-in-code': 'octo-owner' } });
    const { res } = await send(w, callback(yesUrl, 'made-up'));
    const state = new URL(res.headers.get('Location')!).searchParams.get('state')!;
    expect((await send(w, get(`${ORIGIN}/callback?code=visitor-code&state=${state}`))).res.status).toBe(403);
    expect(w.checks.filter((check) => check.conclusion === 'success')).toHaveLength(0);
  });

  it('answers 409 when a newer commit was pushed after the link was made', async () => {
    const { w, yesUrl } = await heldWorld();
    w.pulls[2] = { sha: NEWER, changed_files: 2, state: 'open' };
    const { res } = await send(w, callback(yesUrl));
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain('name="grant"');
  });

  it('answers 409 when the pull request was closed', async () => {
    const { w, yesUrl } = await heldWorld();
    w.pulls[2] = { sha: SHA, changed_files: 2, state: 'closed' };
    expect((await send(w, callback(yesUrl))).res.status).toBe(409);
  });

  it('escapes a path that looks like HTML', async () => {
    const { w, yesUrl } = await heldWorld({ files: { 2: [{ filename: 'x/<img src=x onerror=alert(1)>.js' }] }, pulls: { 2: { sha: SHA, changed_files: 1, state: 'open' } } });
    const html = await (await signedIn(w, yesUrl)).res.text();
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;.js');
  });
});

describe('more than one thing to look at comes one at a time', () => {
  const three = { files: { 2: [{ filename: 'src/layouts/Site.astro' }, { filename: 'src/styles/custom.css' }, { filename: 'src/blocks.mjs' }, { filename: 'content/a.mdoc' }] }, pulls: { 2: { sha: SHA, changed_files: 4, state: 'open' } } };
  const nextOf = (html: string): string => ORIGIN + html.match(/href="(\/review\?g=[^"]+)"/)![1]!;
  const titles = (html: string): string[] => [...html.matchAll(/<h2>([^<]+) </g)].map((found) => found[1]!);

  it('shows one kind on each page, and the button only on the last', async () => {
    const { w, yesUrl } = await heldWorld(three);
    const first = await (await signedIn(w, yesUrl)).res.text();
    expect(first).toContain('There are 3 things to look at, one at a time.');
    expect(first).toContain('<p class="step">1 of 3</p>');
    expect(titles(first)).toHaveLength(1);
    expect(first).not.toContain('name="grant"');
    expect(first).toContain('Nothing is approved yet.');
    expect(first).toContain(AGENT_LINE);

    const second = await (await send(w, get(nextOf(first)))).res.text();
    expect(second).toContain('<p class="step">2 of 3</p>');
    expect(second).not.toContain('There are 3 things');
    expect(second).not.toContain('name="grant"');

    const third = await (await send(w, get(nextOf(second)))).res.text();
    expect(third).toContain('<p class="step">3 of 3</p>');
    expect(third).toContain('<form method="post" action="/approve">');
    expect(third).not.toContain(LOOK_FIRST);
    // Three pages, three different kinds, and every held file was on one of them.
    expect(new Set([...titles(first), ...titles(second), ...titles(third)]).size).toBe(3);
    const all = first + second + third;
    for (const path of ['src/layouts/Site.astro', 'src/styles/custom.css', 'src/blocks.mjs']) expect(all).toContain(`<code>${path}</code>`);
    expect(all).not.toContain('content/a.mdoc');
  });

  it('folds the files away under the words, so a page stays short', async () => {
    const { w, yesUrl } = await heldWorld(three);
    const first = await (await signedIn(w, yesUrl)).res.text();
    expect(first).toMatch(/<details><summary>Show the file<\/summary>\n<ul class="files">/);
  });

  it('approves nothing on the way, and passes the check from the last page', async () => {
    const { w, yesUrl } = await heldWorld(three);
    const first = await (await signedIn(w, yesUrl)).res.text();
    const second = await (await send(w, get(nextOf(first)))).res.text();
    const third = await (await send(w, get(nextOf(second)))).res.text();
    expect(w.checks).toHaveLength(1);
    const { res } = await send(w, approve(grantOf(third)));
    expect(res.status).toBe(200);
    expect(w.checks.at(-1)).toMatchObject({ conclusion: 'success', output: { title: 'Approved by the owner' } });
  });

  it('can’t be skipped: the page’s address is sealed, and a step added to it is a bad link', async () => {
    const { w, yesUrl } = await heldWorld(three);
    const first = await send(w, callback(yesUrl));
    const address = first.res.headers.get('Location')!;
    for (const tried of [`${address}&at=2`, `${address}&step=3`]) {
      const html = await (await send(w, get(tried))).res.text();
      expect(html).toContain('<p class="step">1 of 3</p>');
      expect(html).not.toContain('name="grant"');
    }
  });

  it('still runs out ten minutes after the sign-in, whichever page is open', async () => {
    const { w, yesUrl } = await heldWorld(three);
    const first = await (await signedIn(w, yesUrl)).res.text();
    const later = Date.now() + 11 * 60 * 1000;
    const { res } = await send(w, get(nextOf(first)), () => later);
    expect(res.status).toBe(400);
  });

  it('one kind is still one page, with no count', async () => {
    const { w, yesUrl } = await heldWorld();
    const html = await (await signedIn(w, yesUrl)).res.text();
    expect(html).not.toContain('class="step"');
    expect(html).not.toContain('<details>');
    expect(html).toContain('name="grant"');
  });
});

describe('straight after Install', () => {
  it('shows what to do next, signs nobody in and calls nobody', async () => {
    const w = world();
    const { res } = await send(w, get(`${ORIGIN}/callback?code=sign-in-code&installation_id=3003&setup_action=install`));
    expect(res.status).toBe(200);
    const first = await res.text();
    expect(first).toContain('Go back to your terminal');
    expect(first).toContain('npx carapace harden<');
    expect(w.calls).toEqual([]);
  });

  it('shows the same page when GitHub adds a state of its own', async () => {
    const w = world();
    const { res } = await send(w, get(`${ORIGIN}/callback?code=sign-in-code&installation_id=3003&setup_action=install&state=not-ours`));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Go back to your terminal');
    expect(w.calls).toEqual([]);
  });

  it('still refuses a state it did not seal on a visit that is not an install', async () => {
    const w = world();
    const { res } = await send(w, get(`${ORIGIN}/callback?code=sign-in-code&state=not-ours`));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('This link doesn’t work');
    expect(w.calls).toEqual([]);
  });
});

describe('the yes', () => {
  it('turns the check to success for that commit', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(200);
    expect(w.checks).toHaveLength(2);
    expect(w.checks[1]).toMatchObject({ name: 'carapace-guard', head_sha: SHA, conclusion: 'success', output: { title: 'Approved by the owner' } });
  });

  it('is refused once the pull request is pointed at another branch', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    w.pulls[2] = { sha: SHA, changed_files: 2, state: 'open', base: 'staging' };
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(409);
    expect(w.checks).toHaveLength(1);
  });

  it('is taken back when the pull request changes while it is being given', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    const asked = w.calls.filter((call) => /\/pulls\/\d+$/.test(call.url)).length;
    // Read twice to judge it, and a third time after the approval is posted.
    w.onPull = (n) => {
      if (n === asked + 3) w.pulls[2] = { sha: SHA, changed_files: 3, state: 'open' };
    };
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(409);
    expect(w.checks.map((check) => check.conclusion)).toEqual(['action_required', 'success', 'failure']);
    expect(w.checks[2]).toMatchObject({ head_sha: SHA, output: { title: 'Changed while it was being read' } });
  });

  it('is refused when the change is not the one the page showed', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    // The same commit, branch and count, and another list. It could still be approved, and the page never showed it.
    w.files[2] = [{ filename: 'carapace.settings.json' }, { filename: 'content/a.mdoc' }];
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(409);
    expect(w.checks).toHaveLength(1);
  });

  it('is taken back when GitHub fails at the look after it', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    const asked = w.calls.filter((call) => /\/pulls\/\d+$/.test(call.url)).length;
    w.onPull = (n) => {
      if (n === asked + 3) w.pullDown = true;
    };
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(409);
    expect(w.checks.map((check) => check.conclusion)).toEqual(['action_required', 'success', 'failure']);
  });

  it('shows no page for a link whose pull request is now into another branch', async () => {
    const { w, yesUrl } = await heldWorld();
    w.pulls[2] = { sha: SHA, changed_files: 2, state: 'open', base: 'staging' };
    const { res } = await signedIn(w, yesUrl);
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain('name="grant"');
  });

  it('ends on a page that goes back to the pull request by itself, from what the link already carried', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    const { res } = await send(w, approve(grant));
    const html = await res.text();
    expect(html).toMatch(/<a class="button" href="https:\/\/github\.com\/octo-owner\/octo-site\/pull\/\d+">Back to the pull request<\/a>/);
    expect(html).toMatch(/<meta http-equiv="refresh" content="0;url=https:\/\/github\.com\/octo-owner\/octo-site\/pull\/\d+">/);
    // The page moves on, not a redirect: the page's policy keeps its form on this site.
    expect(res.headers.get('Location')).toBeNull();
    expect(res.headers.get('Content-Security-Policy')).toContain("form-action 'self'");
  });

  it('can’t be given by opening an address', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    const { res } = await send(w, get(`${ORIGIN}/approve?grant=${grant}`));
    expect(res.status).toBe(404);
    expect(w.checks).toHaveLength(1);
  });

  it('can’t be given with the link from the check, only with what the signed-in page holds', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await send(w, approve(stateOf(yesUrl)));
    expect(res.status).toBe(400);
    expect(w.checks).toHaveLength(1);
  });

  it('is refused from another site', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    const { res } = await send(w, approve(grant, { Origin: 'https://evil.example' }));
    expect(res.status).toBe(403);
    expect(w.checks).toHaveLength(1);
  });

  it('goes through from its own page when the browser sends Origin: null', async () => {
    // What Chrome sent from the guard's own form on 2026-12-24.
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    const { res } = await send(w, approve(grant, { Origin: 'null', 'Sec-Fetch-Site': 'same-origin' }));
    expect(res.status).toBe(200);
    expect(w.checks).toHaveLength(2);
  });

  it('is refused from another site that hides its origin', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    const hidden: Record<string, string>[] = [{ Origin: 'null', 'Sec-Fetch-Site': 'cross-site' }, { Origin: 'null' }, { Origin: ORIGIN, 'Sec-Fetch-Site': 'same-site' }];
    for (const headers of hidden) {
      expect((await send(w, approve(grant, headers))).res.status).toBe(403);
    }
    expect(w.checks).toHaveLength(1);
  });

  it('serves its pages with a referrer policy that keeps Origin on its own form', async () => {
    const { res } = await send(world(), get(`${ORIGIN}/`));
    expect(res.headers.get('Referrer-Policy')).toBe('same-origin');
  });

  it('runs out after ten minutes', async () => {
    const { w, yesUrl } = await heldWorld();
    const start = Date.now();
    const grant = grantOf(await (await signedIn(w, yesUrl, 'sign-in-code', () => start)).res.text());
    expect((await send(w, approve(grant), () => start + 9 * 60 * 1000)).res.status).toBe(200);
    const { w: w2, yesUrl: yesUrl2 } = await heldWorld();
    const grant2 = grantOf(await (await signedIn(w2, yesUrl2, 'sign-in-code', () => start)).res.text());
    expect((await send(w2, approve(grant2), () => start + 11 * 60 * 1000)).res.status).toBe(400);
    expect(w2.checks).toHaveLength(1);
  });

  it('no longer fits once a newer commit is pushed', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    w.pulls[2] = { sha: NEWER, changed_files: 2, state: 'open' };
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(409);
    expect(w.checks).toHaveLength(1);
  });

  it('answers 400 to a made-up or empty form', async () => {
    const w = world();
    expect((await send(w, approve('made-up'))).res.status).toBe(400);
    expect((await send(w, new Request(`${ORIGIN}/approve`, { method: 'POST', headers: { Origin: ORIGIN } }))).res.status).toBe(400);
    expect(w.checks).toEqual([]);
  });
});

describe('the rest of the Worker', () => {
  it('serves one stylesheet, a front page, and 404 for anything else', async () => {
    const w = world();
    expect((await send(w, get(`${ORIGIN}/style.css`))).res.headers.get('Content-Type')).toBe('text/css; charset=utf-8');
    expect((await send(w, get(`${ORIGIN}/`))).res.status).toBe(200);
    expect((await send(w, get(`${ORIGIN}/admin`))).res.status).toBe(404);
    expect((await send(w, get(`${ORIGIN}/webhook`))).res.status).toBe(404);
  });

  it('answers 502 with a plain page when GitHub is down during the yes', async () => {
    const { w, yesUrl } = await heldWorld();
    w.down = true;
    const { res } = await send(w, callback(yesUrl));
    expect(res.status).toBe(502);
    expect(await res.text()).toContain('Nothing was changed');
  });
});

describe('a change to Carapace’s core', () => {
  const core = [{ filename: '.github/workflows/check.yml' }, { filename: 'content/a.mdoc' }];

  it('gets no link from its check, so there is no page to open', async () => {
    const w = world({ files: { 2: core }, pulls: { 2: { sha: SHA, changed_files: 2, state: 'open' } } });
    await send(w, webhook('pull_request', code));
    expect(w.checks[0]).toMatchObject({ conclusion: 'failure' });
    expect(w.checks[0].details_url).toBeUndefined();
  });

  // A link made while the change was only the layout, or before the levels were deployed.
  it('shows no button on a link made earlier for the same commit', async () => {
    const { w, yesUrl } = await heldWorld();
    w.files[2] = core;
    const { res } = await signedIn(w, yesUrl);
    const html = await res.text();
    expect(res.status).toBe(403);
    expect(html).toContain('This change is not allowed');
    expect(html).toContain('<h2>How changes are checked <span class="count">1 file</span></h2>');
    expect(html).not.toContain('name="grant"');
    expect(html).not.toContain('<form');
  });

  it('is not passed by the button, even with a grant made for that commit', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    w.files[2] = core;
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('This change is not allowed');
    // Only the first check, the held one. Nothing passed.
    expect(w.checks).toHaveLength(1);
    expect(w.checks.some((check) => check.conclusion === 'success')).toBe(false);
  });

  it('is not passed by the button when the change is too big to list', async () => {
    const { w, yesUrl } = await heldWorld();
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    w.pulls[2] = { sha: SHA, changed_files: 3001, state: 'open' };
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('too big to check');
    expect(w.checks).toHaveLength(1);
  });
});

describe('a change to what the site installs', () => {
  const packages = [{ filename: 'package.json' }, { filename: 'package-lock.json' }];
  const passed = [{ status: 'completed', conclusion: 'success' }];
  const world2 = (jobs: World['jobs'][string]) => heldWorld({ files: { 2: packages }, jobs: { [SHA]: jobs } });

  it('says on the check that it needs the check job, and still names no file', async () => {
    const { w } = await world2(passed);
    expect(w.checks[0]).toMatchObject({ conclusion: 'action_required', output: { title: 'Needs your OK' } });
    expect(w.checks[0].output.summary).toContain('can be approved only once the check named `check` has passed on this commit');
  });

  it('gets the button when the check job passed on that commit', async () => {
    const { w, yesUrl } = await world2(passed);
    const { res } = await signedIn(w, yesUrl);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('read every package this change installs, before installing any, and passed');
    const done = await send(w, approve(grantOf(html)));
    expect(done.res.status).toBe(200);
    expect(w.checks.at(-1)).toMatchObject({ conclusion: 'success', output: { title: 'Approved by the owner' } });
  });

  it.each([
    ['failed', [{ status: 'completed', conclusion: 'failure' }], 403, 'refused them'],
    ['was cancelled', [{ status: 'completed', conclusion: 'cancelled' }], 403, 'refused them'],
    ['is still running', [{ status: 'in_progress', conclusion: null }], 409, 'is still running'],
    ['never ran', [], 409, 'hasn’t started'],
    ['passed once and is running again', [...passed, { status: 'queued', conclusion: null }], 409, 'is still running'],
  ])('gets no button when the check job %s', async (_, jobs, status, words) => {
    const { w, yesUrl } = await world2(jobs);
    const { res } = await signedIn(w, yesUrl);
    const html = await res.text();
    expect(res.status).toBe(status);
    expect(html).toContain(words);
    expect(html).not.toContain('name="grant"');
    expect(w.checks).toHaveLength(1);
  });

  it('a check of the same name from another app doesn’t count', async () => {
    const { w, yesUrl } = await world2([{ status: 'completed', conclusion: 'success', app: { id: 999 } }]);
    const { res } = await signedIn(w, yesUrl);
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain('name="grant"');
  });

  it('is not passed by the button when the job failed after the page was opened', async () => {
    const { w, yesUrl } = await world2(passed);
    const grant = grantOf(await (await signedIn(w, yesUrl)).res.text());
    w.jobs[SHA] = [{ status: 'completed', conclusion: 'failure' }];
    const { res } = await send(w, approve(grant));
    expect(res.status).toBe(403);
    expect(w.checks).toHaveLength(1);
  });

  it('with the layout in the same change, still needs the job', async () => {
    const { w, yesUrl } = await heldWorld({ files: { 2: [...packages, { filename: 'src/layouts/Site.astro' }] }, pulls: { 2: { sha: SHA, changed_files: 3, state: 'open' } }, jobs: { [SHA]: [] } });
    expect((await signedIn(w, yesUrl)).res.status).toBe(409);
  });

  it('a change that leaves the packages alone never asks about the job', async () => {
    const { w, yesUrl } = await heldWorld();
    await signedIn(w, yesUrl);
    expect(w.calls.some((call) => call.url.includes('/check-runs?'))).toBe(false);
  });
});

describe('a sign-in is remembered for 15 minutes, in the person’s own browser', () => {
  const HOUR = 15 * 60 * 1000;
  const cookieOf = (res: Response): string => (res.headers.get('Set-Cookie') ?? '').split(';')[0]!;
  const withCookie = (url: string, cookie: string): Request => new Request(url, { headers: { Cookie: `other=1; ${cookie}` } });
  const askedGitHubToSignIn = (w: World): boolean => w.calls.some((call) => call.url.includes('/login/oauth/access_token'));

  it('hands the browser a cookie no script can read, that only this address gets, and that doesn’t show who', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await send(w, callback(yesUrl));
    const cookie = res.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(/^__Host-who=[A-Za-z0-9_-]+; Path=\/; Max-Age=900; Secure; HttpOnly; SameSite=Lax$/);
    expect(cookie).not.toContain('octo-owner');
  });

  it('takes the next link straight to the page with the button, without asking GitHub who it is', async () => {
    const { w, yesUrl } = await heldWorld();
    const cookie = cookieOf((await send(w, callback(yesUrl))).res);
    w.calls.length = 0;
    const { res } = await send(w, withCookie(yesUrl, cookie));
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')!.startsWith(`${ORIGIN}/review?g=`)).toBe(true);
    expect(askedGitHubToSignIn(w)).toBe(false);
    // GitHub is still asked, now, whether they may approve.
    expect(w.calls.some((call) => call.url.includes('/collaborators/octo-owner/permission'))).toBe(true);
    const shown = await send(w, get(res.headers.get('Location')!));
    expect(shown.res.status).toBe(200);
    expect(w.checks).toHaveLength(1);
  });

  it('runs out after 15 minutes', async () => {
    const { w, yesUrl } = await heldWorld();
    const start = Date.now();
    const cookie = cookieOf((await send(w, callback(yesUrl), () => start)).res);
    expect((await send(w, withCookie(yesUrl, cookie), () => start + HOUR - 1000)).res.status).toBe(303);
    const late = await send(w, withCookie(yesUrl, cookie), () => start + HOUR + 1000);
    expect(late.res.status).toBe(302);
    expect(late.res.headers.get('Location')).toContain('https://github.com/login/oauth/authorize');
  });

  it('sends someone who may no longer approve to sign in, and never to the button', async () => {
    const { w, yesUrl } = await heldWorld();
    const cookie = cookieOf((await send(w, callback(yesUrl))).res);
    w.access['octo-owner'] = 'read';
    const { res } = await send(w, withCookie(yesUrl, cookie));
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toContain('https://github.com/login/oauth/authorize');
  });

  it('says the change moved on when it did', async () => {
    const { w, yesUrl } = await heldWorld();
    const cookie = cookieOf((await send(w, callback(yesUrl))).res);
    w.pulls[2] = { sha: NEWER, changed_files: 2, state: 'open' };
    expect((await send(w, withCookie(yesUrl, cookie))).res.status).toBe(409);
  });

  it('is not a link, a link is not it, and a changed one is nobody', async () => {
    const { w, yesUrl } = await heldWorld();
    const first = await send(w, callback(yesUrl));
    const cookie = cookieOf(first.res);
    const value = cookie.slice('__Host-who='.length);
    const grant = new URL(first.res.headers.get('Location')!).searchParams.get('g')!;
    // The cookie's value opens no page and presses no button.
    expect((await send(w, get(`${ORIGIN}/yes?t=${value}`))).res.status).toBe(400);
    expect((await send(w, get(`${ORIGIN}/review?g=${value}`))).res.status).toBe(400);
    expect((await send(w, approve(value))).res.status).toBe(400);
    // A link, a grant and a changed value in the cookie's place are nobody: the sign-in starts as usual.
    for (const other of [stateOf(yesUrl), grant, `${value.slice(0, -2)}AA`, '']) {
      const { res } = await send(w, withCookie(yesUrl, `__Host-who=${other}`));
      expect(res.status).toBe(302);
    }
    expect(w.checks).toHaveLength(1);
  });
});

describe('a remembered sign-in that no longer serves is dropped, and the sign-in starts as usual', () => {
  const cookieOf = (res: Response): string => (res.headers.get('Set-Cookie') ?? '').split(';')[0]!;
  const withCookie = (url: string, cookie: string): Request => new Request(url, { headers: { Cookie: cookie } });
  const dropped = (res: Response): boolean => res.status === 302 && res.headers.get('Location')!.includes('https://github.com/login/oauth/authorize') && (res.headers.get('Set-Cookie') ?? '').startsWith('__Host-who=; Path=/; Max-Age=0;');

  it('a login GitHub no longer knows, which was a dead end for the hour', async () => {
    const { w, yesUrl } = await heldWorld();
    const cookie = cookieOf((await send(w, callback(yesUrl))).res);
    w.gone = ['octo-owner'];
    expect(dropped((await send(w, withCookie(yesUrl, cookie))).res)).toBe(true);
  });

  it('a login that another account has taken since', async () => {
    const { w, yesUrl } = await heldWorld();
    const cookie = cookieOf((await send(w, callback(yesUrl))).res);
    w.ids = { 'octo-owner': 9009 };
    expect(dropped((await send(w, withCookie(yesUrl, cookie))).res)).toBe(true);
  });

  it('someone who may no longer approve, here and after signing in again', async () => {
    const { w, yesUrl } = await heldWorld();
    const cookie = cookieOf((await send(w, callback(yesUrl))).res);
    w.access['octo-owner'] = 'read';
    expect(dropped((await send(w, withCookie(yesUrl, cookie))).res)).toBe(true);
    const { res } = await send(w, callback(yesUrl));
    expect(res.status).toBe(403);
    expect(res.headers.get('Set-Cookie')).toMatch(/^__Host-who=; Path=\/; Max-Age=0;/);
  });

  it('a cookie is handed out by the sign-in alone: not by the remembered way in, and not to a name that only looks like it', async () => {
    const { w, yesUrl } = await heldWorld();
    const first = await send(w, callback(yesUrl));
    const cookie = cookieOf(first.res);
    const value = cookie.slice('__Host-who='.length);
    expect((await send(w, withCookie(yesUrl, cookie))).res.headers.get('Set-Cookie')).toBeNull();
    for (const other of [`__Host-who2=${value}`, `x__Host-who=${value}`, `who=${value}`, `__host-who=${value}`, `__Host-who="${value}"`, `__Host-who=${'A'.repeat(5000)}`]) {
      const { res } = await send(w, withCookie(yesUrl, other));
      expect(res.status, other.slice(0, 14)).toBe(302);
    }
    // With two of the name, the first counts, and a bad first one is nobody.
    expect((await send(w, withCookie(yesUrl, `__Host-who=bad; ${cookie}`))).res.status).toBe(302);
  });

  it('someone who signed in for a change that then moved on is still remembered', async () => {
    const { w, yesUrl } = await heldWorld();
    w.pulls[2] = { sha: NEWER, changed_files: 2, state: 'open' };
    const { res } = await send(w, callback(yesUrl));
    expect(res.status).toBe(409);
    expect(res.headers.get('Set-Cookie')).toMatch(/^__Host-who=[A-Za-z0-9_-]+;/);
  });

  it('the remembered way in still ends at the button, and the button still passes the check', async () => {
    const { w, yesUrl } = await heldWorld();
    const cookie = cookieOf((await send(w, callback(yesUrl))).res);
    const lines: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line));
    const to = (await send(w, withCookie(yesUrl, cookie))).res.headers.get('Location')!;
    spy.mockRestore();
    expect(lines.map((line) => JSON.parse(line).outcome)).toEqual(['remembered']);
    expect(lines.join('')).not.toContain('octo-owner');
    const html = await (await send(w, get(to))).res.text();
    expect((await send(w, approve(grantOf(html)))).res.status).toBe(200);
    expect(w.checks.at(-1).conclusion).toBe('success');
  });
});

describe('why a sign-in missed is in the log, as one of a fixed few words', () => {
  const outcomes = async (work: () => Promise<unknown>): Promise<string[]> => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line));
    try {
      await work();
    } finally {
      spy.mockRestore();
    }
    return lines.map((line) => JSON.parse(line).outcome as string);
  };
  const refusal = (status: number, headers: Record<string, string> = {}): Response => new Response(JSON.stringify({ message: 'No.' }), { status, headers });

  it('a code GitHub refuses is asked about once more after half a second, and the log says the second ask worked', async () => {
    const { w, yesUrl } = await heldWorld({ notYet: 1 });
    let res!: Response;
    expect(await outcomes(async () => ({ res } = await send(w, callback(yesUrl))))).toEqual(['miss-code', 'second-ask', 'may']);
    expect(res.status).toBe(303);
    expect(w.waits).toEqual([500]);
  });

  it('a code that is wrong or used is refused twice, and then the sign-in starts again, once', async () => {
    const { w, yesUrl } = await heldWorld();
    let res!: Response;
    expect(await outcomes(async () => ({ res } = await send(w, callback(yesUrl, 'a-used-code'))))).toEqual(['miss-code', 'miss-code', 'sign-in-again']);
    expect(res.status).toBe(302);
    expect(w.waits).toEqual([500]);
  });

  it('a good code is asked about once, with no pause', async () => {
    const { w, yesUrl } = await heldWorld();
    expect(await outcomes(() => send(w, callback(yesUrl)))).toEqual(['may']);
    expect(w.waits).toEqual([]);
    expect(w.calls.filter((call) => call.url.includes('/login/oauth/access_token'))).toHaveLength(1);
  });

  it('GitHub saying to slow down once: the same code is asked about again after a second, and the person never sees it', async () => {
    const { w, yesUrl } = await heldWorld({ limited: 1 });
    let res!: Response;
    expect(await outcomes(async () => ({ res } = await send(w, callback(yesUrl))))).toEqual(['miss-limit-429', 'second-ask', 'may']);
    expect(res.status).toBe(303);
    expect(w.waits).toEqual([1000]);
  });

  it('GitHub saying to slow down twice: asked a third time, two seconds after the second', async () => {
    const { w, yesUrl } = await heldWorld({ limited: 2 });
    expect(await outcomes(() => send(w, callback(yesUrl)))).toEqual(['miss-limit-429', 'miss-limit-429', 'second-ask', 'may']);
    expect(w.waits).toEqual([1000, 2000]);
  });

  it('GitHub saying to slow down every time: three asks, then the page, and the person is not sent round again', async () => {
    const { w, yesUrl } = await heldWorld({ limited: true });
    let res!: Response;
    expect(await outcomes(async () => ({ res } = await send(w, callback(yesUrl))))).toEqual(['miss-limit-429', 'miss-limit-429', 'miss-limit-429', 'no-sign-in']);
    expect(w.calls.filter((call) => call.url.includes('/login/oauth/access_token'))).toHaveLength(3);
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('GitHub is limiting sign-ins for the moment.');
    expect(html).toContain('Sign in again');
    expect(w.waits).toEqual([1000, 2000]);
  });

  it('the person couldn’t be read, and an ordinary 403 is not a limit', async () => {
    for (const status of [401, 403]) {
      const { w, yesUrl } = await heldWorld({ user: refusal(status) });
      expect(await outcomes(() => send(w, callback(yesUrl)))).toEqual(['miss-user', 'sign-in-again']);
    }
  });

  it('a 403 that carries GitHub’s own sign of a limit is one', async () => {
    for (const headers of [{ 'retry-after': '60' }, { 'x-ratelimit-remaining': '0' }] as Record<string, string>[]) {
      const { w, yesUrl } = await heldWorld({ user: refusal(403, headers) });
      // The person's token was made, so the code is spent and is not asked about again.
      expect(await outcomes(() => send(w, callback(yesUrl)))).toEqual(['miss-limit-user', 'no-sign-in']);
      expect(w.waits).toEqual([]);
    }
  });

  it('an answer with a login and no account number is nobody', async () => {
    const { w, yesUrl } = await heldWorld({ user: new Response(JSON.stringify({ login: 'octo-owner' }), { status: 200 }) });
    expect(await outcomes(() => send(w, callback(yesUrl)))).toEqual(['miss-user', 'sign-in-again']);
  });
});

describe('a content change from a fork, at the page and on the approved check', () => {
  const content = fixture('pull_request.opened.content');
  const head = JSON.parse(content).pull_request.head.sha as string;

  it('says why it waits, and the approved check says content and not “outside the site’s content”', async () => {
    const w = world({ files: { 1: [{ filename: 'content/g1-note.mdoc' }] }, pulls: { 1: { sha: head, changed_files: 1, state: 'open', fork: true } } });
    await send(w, webhook('pull_request', content));
    const { res } = await signedIn(w, w.checks[0].details_url);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('It comes from a copy of the repository');
    expect(html).not.toContain('GitHub now lists nothing in this change');
    // No check can comment on a pull request from a fork, so the owner is sent to the check itself.
    expect(w.checks[0].output.summary).toContain(LOOK_FIRST_FORK);
    expect(html).toContain(LOOK_FIRST_FORK);
    expect(html).not.toContain(LOOK_FIRST);
    const done = await send(w, approve(grantOf(html)));
    expect(done.res.status).toBe(200);
    const last = w.checks.at(-1);
    expect(last).toMatchObject({ conclusion: 'success', output: { title: 'Approved by the owner' } });
    expect(last.output.summary).toContain('only touches the site’s content, and it comes from a copy of the repository');
    expect(last.output.summary).not.toContain('outside the site’s content');
  });

  it('a change to the site’s own files still says so when it is approved', async () => {
    const { w, yesUrl } = await heldWorld();
    const { res } = await signedIn(w, yesUrl);
    await send(w, approve(grantOf(await res.text())));
    expect(w.checks.at(-1).output.summary).toContain('This change touches something outside the site’s content.');
  });
});
