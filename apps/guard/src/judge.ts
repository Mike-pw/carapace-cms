// One pull request's commit, judged. Every verdict the guard gives comes from here.
//
// A check sits on a commit, and the list of changed files belongs to a pull
// request: it depends on the branch the pull request is into, and on where
// its head is at the moment it is asked for. So a verdict is only given when
// the two are known to fit (the guard's review, 2026-12-29):
//
// - The pull request is into the repository's default branch. The same commit
//   in a pull request into any other branch lists other files, and a "passed"
//   from there would sit on the commit and count for the one into main.
// - Its head is the commit being judged, before the files are listed and
//   again after, with the same count of files. A head that moved in between
//   gets no verdict, and its own webhook gets it one.
// - GitHub's own "last changed" time for the pull request is the same before
//   and after. A head or a base that was moved away and back in between
//   leaves the commit and the branch as they were, and moves that time. A
//   comment moves it too, so the reading is tried three times before giving up.
//
// A pull request into another branch gets no check at all, not a failed one.
// The same commit can also be the head of a pull request into main, and a
// check posted for the other one would land on that commit and hide the real
// answer. With no check, the rule on main stays unmet, which is the safe side.
import { classify, verdictFromCount, type Verdict } from './classify.js';
import type { Deps } from './env.js';
import { listFiles, pullNow } from './github.js';
import type { Plan } from './plan.js';

export type Judged =
  /** `fork`: its branch is in another repository, where the site's check can't prove itself to the guard. */
  | { verdict: Verdict; fork: boolean }
  /** The head is another commit now, or the pull request is closed. Nothing is said about this commit. */
  | { moved: true }
  /** The pull request is into a branch that isn't the default one. */
  | { otherBase: true };

export async function judge(deps: Deps, token: string, repo: string, number: number, sha: string, plan: Plan): Promise<Judged> {
  for (let tries = 1; ; tries++) {
    const judged = await once(deps, token, repo, number, sha, plan);
    if (judged !== 'touched') return judged;
    if (tries === TRIES) return { moved: true };
  }
}

const TRIES = 3;

async function once(deps: Deps, token: string, repo: string, number: number, sha: string, plan: Plan): Promise<Judged | 'touched'> {
  const before = await pullNow(deps, token, repo, number);
  if (before.sha !== sha || !before.open) return { moved: true };
  if (!before.intoMain) return { otherBase: true };
  // An empty change and one too big to list are answered at once, without listing.
  const early = verdictFromCount(before.changedFiles);
  if (early) return { verdict: early, fork: before.fork };
  const files = await listFiles(deps, token, repo, number);
  const after = await pullNow(deps, token, repo, number);
  if (after.sha !== sha || !after.open || after.changedFiles !== before.changedFiles) return { moved: true };
  if (!after.intoMain) return { otherBase: true };
  if (after.updated !== before.updated) return 'touched';
  return { verdict: classify(files, before.changedFiles, plan), fork: before.fork };
}

/** A short mark of one verdict, sealed into the approve page so the button passes only what the page showed. */
export async function markOf(verdict: Verdict): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(verdict)));
  return [...new Uint8Array(hash).slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Whether two answers are the same answer: used to look again after a check is posted. */
export const sameAnswer = (a: Judged, b: Judged): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Said on a commit that changed while it was being read, when a check had already been posted on it. */
export const MOVED = {
  conclusion: 'failure' as const,
  title: 'Changed while it was being read',
  summary: 'This pull request changed while Carapace Guard was reading it, so what it read no longer fits this commit. Push again, or close and reopen the pull request, and it is read afresh.',
};
