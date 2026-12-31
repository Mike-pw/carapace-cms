import type { Env } from './protection.js';

/**
 * Tells Carapace Guard that the check passed, in a way nothing else can copy.
 *
 * The guard lets a change to content through only once this check has passed on it. A check
 * run can be forged by anyone who can push a branch, so the guard doesn't read check runs for
 * that. The job asks GitHub for a signed token, which says which repository, pull request,
 * workflow file and commit the run is for, and none of that can be set by the workflow. The
 * token goes to the guard with codes for what search engines can lose by the change: codes,
 * never a page, a path or a word of the site's.
 *
 * It runs only when a guard is waiting: the guard's own unfinished check on the commit says
 * where to send the proof. A site with no guard sends nothing to anyone. The token is made
 * for that one address, so a check run that points somewhere else gets a token no guard takes.
 *
 * Nothing here fails the check. What it couldn't do is said, with the fix.
 */
export interface ProveOptions {
  repo: string;
  /** The pull request's newest commit, which the guard's check sits on. */
  sha: string;
  env: Env;
  /** Runs `gh` and gives back what it printed. */
  gh: (args: string[]) => Promise<{ code: number; output: string }>;
  /** What search engines can lose by the change, as the check found it. */
  search: string[];
  send?: typeof fetch;
  say: (line: string) => void;
}

const older = 'fix: Copy the newest .github/workflows/check.yml from node_modules/@carapace-cms/astro/workflows/check.yml. The site’s owner does that: it is a file Carapace Guard lets nobody else change.';

export async function prove({ repo, sha, env, gh, search, send = fetch, say }: ProveOptions): Promise<void> {
  const listed = await gh(['api', `repos/${repo}/commits/${sha}/check-runs?check_name=carapace-guard&filter=latest&per_page=100`, '--jq', '.check_runs[] | select(.status != "completed") | .details_url']);
  if (listed.code !== 0) {
    say(`carapace ci couldn’t ask GitHub whether Carapace Guard is waiting for this check. If the site uses the guard, this change stays at "Waiting for the check".\n  ${older}`);
    return;
  }
  // The guard's unfinished check links to where it takes the proof. Anything else is not a guard waiting.
  const waiting = listed.output
    .split('\n')
    .map((line) => {
      try {
        const url = new URL(line.trim());
        return url.protocol === 'https:' && url.pathname === '/proof' ? url.origin : undefined;
      } catch {
        return undefined;
      }
    })
    .find((origin) => origin !== undefined);
  if (!waiting) return;

  const [askAt, askWith] = [env.ACTIONS_ID_TOKEN_REQUEST_URL, env.ACTIONS_ID_TOKEN_REQUEST_TOKEN];
  if (!askAt || !askWith) {
    say(`Carapace Guard is waiting for this check, and the check can’t prove to it that it ran: this workflow may not ask GitHub for a signed token. The change stays at "Waiting for the check".\n  ${older}`);
    return;
  }
  try {
    const asked = await send(`${askAt}&audience=${encodeURIComponent(waiting)}`, { headers: { Authorization: `Bearer ${askWith}` } });
    const token = asked.ok ? ((await asked.json()) as { value?: unknown }).value : undefined;
    if (typeof token !== 'string') {
      say('GitHub gave this run no signed token, so Carapace Guard can’t be told the check passed. A pull request from a fork gets none, and waits for the site’s owner.');
      return;
    }
    const told = await send(`${waiting}/proof`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, search }) });
    const answer = (await told.text()).trim().split('\n')[0]?.slice(0, 300) ?? '';
    say(told.ok ? answer || 'Carapace Guard was told the check passed.' : `Carapace Guard didn’t take the check’s word (${told.status}). ${answer}\n  fix: Run this job again. If it says the same, tell the site’s owner.`);
  } catch {
    say('Carapace Guard couldn’t be reached, so it wasn’t told the check passed.\n  fix: Run this job again.');
  }
}
