# The guard's review: handoff for Mike (2026-12-29)

You said you would do the guard's security review yourself. This is what to read first. A fresh agent read `apps/guard` cold, with no history, and its findings come first. Then what was fixed, what is left for you to decide, and what to try by hand.

## In one minute

- Two reviews. The first agent ranked 9 findings: 1 critical, 1 high, 3 medium, 2 low, 2 notes. A second agent then tried to break the fix and found 5 more.
- 8 of the 14 are fixed in #230 (merged). **It needs a guard deploy to be live.**
- 6 are left, each with a recommendation below. None is urgent for a beta.
- The worst finding was then tried live: real before the fix, closed after it. The table near the end has what was measured.

## What the guard promises, and what it doesn't

**It promises one thing.** On a repository with the rule on, a change to the site's code or settings can't reach the main branch without a person with write access signing in and pressing a button, and a change to Carapace's core can't reach it through the guard at all.

**It doesn't promise:**

- That content is good. Content passes. The site's own `check` reads it.
- That the person who pressed the button is the owner. Anyone with write access can.
- Anything on a repository without the rule, or on a branch other than main.
- Anything against someone who is an admin of the repository. An admin can turn the rule off.

## The findings, as the fresh agent ranked them

| # | How bad | What | Now |
|---|---|---|---|
| 1 | Critical | A pass could be got by opening the pull request into another branch, then pointing it at main | Fixed in #230 |
| 2 | High | The files could be listed for a newer commit than the one the check went on | Narrowed in #230. Closing it is decision A |
| 3 | Medium | A workflow on another branch might post a check named `check` as GitHub Actions | Open. Decision B |
| 4 | Medium | Anyone with write access can approve, and the button asks nothing about who presses it | Open. Decision C |
| 5 | Medium to low | Level 2 gaps: an `.xml` with a script, a nested `AGENTS.md`. And the guard never asks whether `check` passed | First two fixed in #230. Third is decision D |
| 6 | Low | `public/_worker.js/` as a folder was level 3 | Fixed in #230 |
| 7 | Low | A junk sign-in code costs two calls to GitHub, and the link in the check never runs out | Open. Decision E |
| 8 | Note | A recorded webhook can be sent again | Open. No action advised |
| 9 | Note | Every sealed value uses one key with no label for its kind | Open. Small fix, advised |

## What the second agent found in the fix

| # | How bad | What | Now |
|---|---|---|---|
| 10 | High | A base or a head moved away and back between the guard's two readings looked unchanged | Fixed in #230: GitHub's "last changed" time must match, three tries |
| 11 | Medium | GitHub might serve an old file list right after a change of base | Not checked. Covered by 10 if the time moves. Needs one live measurement |
| 12 | Medium | If the look after a pass failed, the pass stood | Fixed in #230: the pass is taken back |
| 13 | Low | The button passed whatever was approvable at that moment, not what the page showed | Fixed in #230 |
| 14 | Low | `AGENTS.override.md`, `CLAUDE.local.md` passed at level 2 | Fixed in #230 |

**Found sound, by both:** the webhook signature, tokens scoped to one repository, the sealing (AES-256-GCM, random start value, expiry), the approval bound to repository, pull request, commit and installation, renames counted under both paths, path tricks falling to the stricter level, too-big refused, the button taking POST only from its own page, no framing, no open redirect, HTML escaped, the cookie's flags, four fixed fields in every log line, no secret in the repository, both rules pinned to the right app with nobody allowed past.

## Decisions for you

**A. Let the app read contents, so files are listed by commit.**
Today the guard lists "the pull request's files" and trusts that the list fits the commit. #230 checks before and after, by commit, branch, count and GitHub's "last changed" time. What is left rests on GitHub moving that time on every push and change of base, which is not proved. Closing it for good means asking GitHub for the commit itself, which needs the Contents: read permission. Every site would have to accept the new permission, and "the guard reads no file" becomes "the guard reads file names and never what is in them".
*Recommendation: not now.* The time does move, on a push and on a change of base (measured), so the gap is closed as far as could be tried without the new permission.

**B. A forged `check`.**
The rule requires a check named `check` from GitHub Actions. A workflow pushed to any other branch runs as GitHub Actions too, and may be able to post a check of that name on any commit. Not confirmed.
*Recommendation: test it once.* It needs a workflow file pushed to a side branch of a repository the guard covers, which today means `carapace-website`. That is a step past the leave you gave, so it waits for your word. If it works, the fix is for the guard to hold a change whose `check` didn't come from the workflow on main.

**C. Who may approve.**
Today anyone with write access, including a bot account that opened the pull request. The check says "Approved by the owner" and names nobody (by design: no names).
*Recommendation: require admin access, not write.* One line. A site with one owner sees no change, and an agent's own account can't approve even if it has write. Say if you want write to stay.

**D. Should a level 2 pass need `check` to have passed?**
Level 2 passes because the site's `check` reads those files. The rule requires `check` as well, so today both are needed to merge. The guard doesn't look.
*Recommendation: leave it.* The rule already does this, and making the guard wait for `check` would turn every style change into a second webhook round.

**E. The sign-in retry, and the link that never runs out.**
The retry is the fix for "The sign-in didn't finish". The link holds no power by itself, since it only leads to GitHub's sign-in.
*Recommendation: leave both.*

## Tried against GitHub and the live guard (2026-12-29, evening)

On `carapace-website`, with pull requests that were never merged and are closed (#68, #69), and on `guard-test` (#16).

| What | Result |
|---|---|
| The worst finding, on the guard as it was before #230 | **Real.** A pull request with a change to `astro.config.mjs` and one content line, opened into a side branch, got "Content only". Pointed at main, the pass stayed and GitHub called it mergeable with no click (#68) |
| The same, after #230 was deployed | **Closed.** No guard check while it was into the side branch. Pointed at main, "Not allowed" within 30 seconds (#69). So `edited` does arrive with the change of base |
| GitHub's "last changed" time | Moves on a change of base and on a push. A comment from another app moves it too, which is why the guard tries three times |
| The file list right after a change of base | Current at once, in 4 readings out of 4 |
| A style-only change | Passes with "Nothing that runs" and no click (website #67). First time seen live |
| `guard-test` | Gets no guard check at all, on a push or otherwise. The guard looks not to be installed there any more |

**Still not tried:** whether a workflow on another branch can post a check named `check` (decision B), and moving a base or a head away and back fast enough to land between the guard's two readings.

## Things to try by hand

Each on `carapace-website`, after the guard is deployed with #230.

1. Open a pull request with one style change. It should pass with "Nothing that runs" and no click.
2. Open a pull request into a branch other than main. It should get no guard check at all.
3. Point that pull request at main (Edit, then change the base). A guard check should appear within a few seconds.
4. Open the approve page, push another commit, then press the button. It should say the change has moved on.
5. Sign in as a second account with read access and open an approve link. It should be refused.
6. Open an approve link twice in 15 minutes. The second time should not ask GitHub again.

## The weakest points, in my own view

1. Everything rests on the rule on the main branch. An admin token can switch it off, and the guard can't see that.
2. The guard can't tell which Carapace version a site runs, so it trusts that the site's `check` reads level 2 files.
3. The levels table is a list of names. A host or a tool that reads a new file name is a gap until the table learns it. It fails safe for types it doesn't know (level 3), not for names.

## Where to read, shortest first

- `apps/guard/src/judge.ts` (about 60 lines): when a verdict is given at all.
- `apps/guard/src/classify.ts`: files to verdict.
- `packages/astro/src/levels.ts`, `kindOf`: path to level.
- `apps/guard/src/yes.ts`, `handleApprove`: the one place a held change becomes a pass.
- `apps/guard/src/seal.ts`: the sealed values.
