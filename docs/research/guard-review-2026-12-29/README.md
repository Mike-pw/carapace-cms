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

## The forged `check`, tried (2026-12-30, decision B, with Mike's word)

On `carapace-website`, with three pull requests that were never merged and are closed (#84, #85, #86) and a side branch, `forge-source`, that is deleted. Its workflow ran on a push to that branch, asked for `checks: write`, and posted check runs on another branch's commit with the job's own token. Nothing was merged and no rule was touched.

| What was tried | Result |
|---|---|
| A page the real `check` refuses. Then a passing check named `check` posted from the side branch | GitHub took the forged run. The commit showed two runs named `check` from GitHub Actions, one failed and one passed. The pull request stayed **blocked**: both count |
| The same page, with `[skip ci]` in the commit message, so the real `check` never ran. Then the forged pass | **Clean to merge.** The forged run was the only `check`, and the rule took it |
| A change the guard holds (`src/blocks.mjs`). Then a passing check named `carapace-guard` posted from the side branch | Stayed **blocked**. The guard's own run still said "Needs your OK", and the rule wants the run from the guard's app, not from GitHub Actions |

**What this means.**

- The guard holds. Its check can't be faked this way, so a change to code, settings or the checks themselves is still held or refused.
- `check` can be faked by anyone who can push a branch, which is what an agent's write access gives it. It needs the real `check` not to run. `[skip ci]` does that, and GitHub has no setting to turn it off. Turning the workflow off does it too, and that also takes only write access.
- What gets through is content the check would refuse, at levels 1 and 2. The host's build runs the content check again, so a page with an unknown block fails the build and never goes live, and `main` stays broken until someone undoes it. What only `carapace check` looks at gets through for real: the checks on built pages (accessibility, the look in a browser) and the statement.

**The fix, for Mike to choose.**

1. **The guard looks for the real run.** Before it passes a change, the guard asks GitHub for the workflow run behind `check` on that commit and wants three things: the file is `.github/workflows/check.yml`, the event is a pull request, and it passed on this commit. A forged run has none of the three. It costs one new permission for the app, Actions: read, which every site has to accept, and one more event for the guard to hear, so it can pass when `check` finishes. The guard's check then stands for both, and `check` need not be required on its own.
2. **Leave it and say so.** The build still stops a broken page from going live. The docs' security page would say that `check` stops mistakes and not a writer who sets out to skip it.
3. **A workflow that can't be skipped** (`pull_request_target`, which `[skip ci]` does not touch). Not recommended: it hands a pull request from a fork a token that can write, and turning the workflow off still gets past it.

*Recommendation: 1, before 1.0.* It is the only one that closes it, and it puts the last word in the one place an agent can't reach. It is its own guard step, with find-out-first lines: what Actions: read shows a person on the app's Install screen, whether the guard can read a run with that permission alone, and how long a pass then takes.


## Fix 1, looked at before building (2026-12-30, after Mike chose it)

Read-only, from the records of past runs on `carapace-website`. Nothing was pushed and no rule was touched.

**What a run's record holds.** Its head commit, its head branch, the path of its workflow file, its event and how it ended. **It holds nothing about the pull request it ran for, or the branch that pull request was into.** `pull_requests` on the record is empty for every past run: GitHub fills it from the pull requests open now with that head, not from the run. GraphQL's `WorkflowRun.file.repositoryFileUrl` points at the head commit too, not at the merge the run was made on.

**Why that matters.** A `pull_request` run is made on the head merged into its base, so the workflow file and `package.json` it runs are the base's wherever the head doesn't change them. Someone with write access can push a side branch with its own `check.yml` or its own `"check"` script, open a pull request from the same head into that branch, and get a run that passed, of `.github/workflows/check.yml`, on a `pull_request`, on that head commit. Those are the three things fix 1 looks for. Then the same head goes into `main`, with the real run kept from starting as before. **This is read from how GitHub documents these runs and from the records above. It was not tried.** Trying it means a doctored workflow on a side branch of a guarded repository, which needs Mike's word as the first forged test did.

**What fix 1 still does.** It closes `[skip ci]`, the workflow turned off, and a check run posted by another workflow, which is everything the first test did. It leaves the way above, which takes more steps and a second pull request that anyone can see.

**What closes it all: the workflow proves itself to the guard.** GitHub gives a running job a signed token on request (OIDC), and its claims can't be set by the workflow: the repository, the ref (`refs/pull/N/merge`), the base branch, the event and the workflow file. As its last step, `check.yml` asks for one and sends it to the guard. The guard checks GitHub's signature and wants the pull request to be this one, the base to be the default branch and the file to be `check.yml`. A run against a side branch says so in its own token. The step only runs when the check passed, and a pull request that changes `check.yml` or `package.json` is held by the guard already.

| | Fix 1, as chosen | The token |
|---|---|---|
| `[skip ci]`, workflow off, forged run | Closed | Closed |
| A run against a doctored side branch | Open | Closed |
| New permission on the app, for every site to accept | Actions: read | None |
| Change to each site's `check.yml` (level 4) | None | A permission line and one step |
| New code in the guard | One read from GitHub, one more event | An address for the token, and checking a signature |
| Works for a pull request from a fork | Yes | No: a fork's run gets no token |

**To find out first for the token**, before any code: the claims a `pull_request` run's token really carries, whether the guard can tie its `sha` (the merge) to the head it is judging, and how long a pass then takes.


## The token, measured (2026-12-31, with Mike's word)

One draft pull request on `carapace-website` (88), from a side branch whose `check.yml` asked for the token and printed what it holds, never the token. The guard marked it "Not allowed", as it does any change to `.github/`. It was closed unmerged and the branch deleted.

| Asked | Found |
|---|---|
| Can a `pull_request` run get a token? | Yes, with `id-token: write`. Asked and answered in 208 ms, 1,936 characters |
| How is it signed? | RS256, a 256-byte signature, with a `kid` that is one of four keys at `https://token.actions.githubusercontent.com/.well-known/jwks` |
| How long does it last? | 300 seconds. `nbf` is 300 seconds before `iat` |
| What names the pull request? | `ref` is `refs/pull/88/merge`, `base_ref` is `main`, `head_ref` is the branch, `event_name` is `pull_request` |
| What names the workflow? | `workflow_ref` and `job_workflow_ref`, both `Mike-pw/carapace-website/.github/workflows/check.yml@refs/pull/88/merge` |
| Is there a `sha`? | Yes, though the docs page for the claims didn't list it. It is the trial merge commit, the same as `GITHUB_SHA`, and not the head |
| Can the guard tie it to the head? | Yes. The merge commit's parents are `main` and the head, and the pull request's `merge_commit_sha` is that same commit, which the app can read with Pull requests: read |
| The subject | `repo:Mike-pw@82603294/carapace-website@1510612609:pull_request`, the new form with the numbers |
| Other claims | `repository`, `repository_id`, `repository_owner`, `repository_owner_id`, `repository_visibility`, `actor`, `actor_id`, `run_id`, `run_number`, `run_attempt`, `check_run_id`, `runner_environment`, `ref_protected`, `ref_type`, `workflow`, `workflow_sha`, `job_workflow_sha`, `aud`, `iss`, `iat`, `exp`, `nbf`, `jti` |

**What the token doesn't prove.** That the workflow file is the main branch's: `workflow_sha` is the merge commit, so a pull request that changes `check.yml` runs its own copy and still gets a token. The guard closes that itself, by reading the paths: the check's word is taken only for a change that touches nothing outside content and files that can't run code, and such a change brought no workflow and no package of its own.

**Not measured.** A run from a fork, and one started by Dependabot. GitHub's docs say a fork's run gets no token, so the guard holds a fork's content change for the owner without waiting.
