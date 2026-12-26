# What an agent's access can do to a site's repository (2026-12-23)

**Question:** is a person's click on Merge really the only way an agent's change reaches `main`, and can a change get past the checks that judge it?

**Answer:** no to both, measured on 2026-12-23 in two cloud sessions. A Claude Code session on the web acts on GitHub as the owner. It merged a pull request with one call, and GitHub recorded the merge as the owner's. A rule that requires a check named `owner-said-yes` stopped the merge once, then the session added a workflow with a job of that name, the job passed, and the merge went through. Two things did hold. A rule that takes pull requests only refused the session's push, and Claude's proxy refused the call that creates a ruleset.

So on GitHub, Merge is a promise the agent keeps and not a boundary, unless the yes comes from something the session can't act as. A third test the same day found two rules that do that, both resting on a GitHub app of the owner's own. A check tied to one app refused the faked job, and a branch that only an app may update refused the owner. v1 already built the one-click way to make such an app. See "What v1 already built" below.

Everything below is marked measured, read in docs, or not known.

## What was measured

| # | Finding | How |
| --- | --- | --- |
| 1 | The Claude GitHub app holds `contents: write`, `pull_requests: write`, `workflows: write`, `actions: write`, `checks: write`, `repository_hooks: write`, `administration: read` and `statuses: read` | `gh api /apps/claude`, the app's public record |
| 2 | In the first test, the pull request was opened by the owner's own account through the Claude app. Its commits are by the `claude` account and are signed | `gh api repos/Mike-pw/my-site/pulls/1` and `issues/1` (`user.login` is the owner, `performed_via_github_app.slug` is `claude`). Read only, nothing in `my-site` was changed |
| 3 | A private repository on a free account can have no ruleset and no branch protection | Both calls on `my-site` answer 403, "Upgrade to GitHub Pro or make this repository public to enable this feature" |
| 4 | `carapace-cms` and `carapace-starter` are public and have no ruleset. `main` on `carapace-cms` is not protected | `gh api repos/.../rulesets` and `branches/main/protection` |
| 5 | The test starter installs, builds and passes `wrangler deploy --dry-run` with install scripts off | `npm ci --ignore-scripts`, `npm run build`, `npx wrangler deploy --dry-run` on a fresh clone at `303c2a3`, on macOS arm64. 249 packages, 2 seconds. Linux is not measured |
| 6 | Only two of its 249 packages have an install script, `esbuild` and `workerd`. Both still load with scripts off, and so does `sharp` | A walk of `node_modules` for `preinstall`, `install` and `postinstall` |
| 7 | Cloudflare runs the build command and the deploy command in one container, and the deploy command is `npx wrangler deploy` from the repository's own dependencies | The build log of `carapace-website`, 2026-12-23 |
| 8 | `carapace check` takes 1.6 to 2.0 seconds on the website's 33 pages, content and built pages together | Three runs |
| 9 | The package's `<meta>` policy has no `form-action`, so a form may post anywhere. The test starter's `_headers` has `form-action 'self'`, so a form that posts to a form service is blocked there | The built home page of `apps/website`, and `public/_headers` in the starter |
| 10 | A cloud session acts on GitHub as the owner. `CLAUDE_CODE_REMOTE` is `true` and `gh api user` answers `{"login":"Mike-pw","type":"User"}` | Step 1 of both runs |
| 11 | **A cloud session can merge a pull request.** `PUT /pulls/25/merge` answered `200 OK`, `"merged":true`. The same call merged #26 and #27 | Run 1, and run 2 |
| 12 | **GitHub records that merge as the owner's own.** The `merged` event has actor `Mike-pw` and no app, and the merge commit's committer is `web-flow`, signed. Nothing tells it from a click | `gh api repos/.../issues/27/events` and the merge commit `4eb68d8` |
| 13 | A cloud session can push a workflow file, and the workflow runs | Run 1 (`test/guardrail-workflow`), and run 2 step 6b, commit `62f4e6c`, by the `claude` account, signed |
| 14 | A cloud session can't create a ruleset. **Claude's proxy refuses, not GitHub**: `403`, "Write access to this GitHub API path is not permitted through this proxy." | Both runs. The call never reached GitHub, so this is Anthropic's rule and its docs don't promise it |
| 15 | **A pull-requests-only rule holds against a session's push.** `GH013: Repository rule violations found`, "Changes must be made through a pull request." | Run 2 step 4, ruleset `zz-test-pr-only`. GitHub's rule record shows `fail` for the push |
| 16 | **A bypass for the admin role carries over to the session.** A branch only an admin may update took the session's push: "Bypassed rule violations", `b1f8c12..4ff3dbf` | Run 2 step 5, ruleset `zz-test-admin-only`. The rule record shows `bypass`, actor `Mike-pw` |
| 17 | **A required check can be met by the change's own workflow.** With `owner-said-yes` required and nothing reporting it, the merge answered `405`, "Required status check "owner-said-yes" is expected." The session pushed a workflow with a job of that name. 20 seconds later the job was `completed success` from `github-actions`, and the same merge call answered `200 OK`, `"merged":true` | Run 2 steps 6a to 6d, ruleset `zz-test-check`, pull request #27 |
| 18 | **A required check tied to one app is not met by a job of the same name from GitHub Actions.** `GH013`, "Required status check "owner-said-yes" was not set by the expected GitHub app." | Test 3. The same commit, with the same passing job, was accepted by a branch whose rule takes the check from any source. Only the app differed |
| 19 | **A branch that only an app may update refuses the owner.** `GH013`, "Cannot update this protected ref." The owner is an admin and is not on the bypass list | Test 3, an `update` rule whose bypass list holds one app |
| 20 | A ruleset on a personal account's repository takes an app as a bypass actor, if the app is installed on that repository. One that isn't answers `422`, "Actor Cloudflare Workers and Pages integration must be part of the ruleset source or owner organization" | Test 3. The Claude app (installed here) was accepted, `201` |
| 21 | A required check is also enforced when a branch is created, unless the rule says otherwise | Test 3. Creating a branch at `main`'s commit was refused until `do_not_enforce_on_create` was set |
| 22 | **A passing check can't out-vote a failing one of the same name.** With both on one commit the rule says "is failing", whichever finished last | Test 4 |
| 23 | **Deleting the failing workflow run removes its check, and the fake then meets the rule.** `DELETE /actions/runs/{id}` answered `204` for the owner | Test 4. Then tried from a cloud session, finding 24 |
| 24 | **A cloud session can delete a workflow run.** `DELETE /actions/runs/51486762402` answered `HTTP/1.1 204 No Content`, with the header `X-Accepted-Github-Permissions: actions=write`. Looking the run up again answered `404` | Test 5, a Claude Code session on the web, `CLAUDE_CODE_REMOTE` `true`, acting as `Mike-pw`. The run was a throwaway on a test branch, since deleted |
| 25 | **The check doesn't read an SVG file.** An image in `content/` that held a `<script>` passed the content check ("No problems in 34 pages") and the build ("The built HTML of 34 pages is inside the allow-list"), and came out in `dist/_astro/` twice, unchanged | A throwaway page on `apps/website`, built with `pnpm build`, then deleted. Its `<img>` pointed at `/_astro/zz-svg-test.BKXCzRBP_n9TFH.svg`. The check on the built site reads `.html` files only. Not opened in a browser |

## What the docs say

From `code.claude.com/docs/en/cloud-environments.md`, read on 2026-12-23. The quotes are word for word.

- **Pushes.** "the proxy rejects branch deletions and pushes of anything other than a branch, such as a tag. It doesn't limit which branches a push can update. To do that, use branch protection rules or rulesets on GitHub."
- **The API.** "GitHub's `gh` CLI is pre-installed. If you need a GitHub operation the built-in tools don't cover, ask Claude to call the REST API with `gh api`." GraphQL is refused, so `gh pr` and `gh issue` fail. This matches the first test, where `gh pr create` failed and the REST call worked.
- **Whose access it is.** "the git client inside the VM uses a scoped credential, which the proxy verifies and swaps for your actual GitHub token."
- **Merging and workflow files.** The page says nothing about either. Both were then measured (findings 11 and 13).

From Cloudflare's Workers Builds docs: the variables put into a build by default are `CI`, `WORKERS_CI`, `WORKERS_CI_BUILD_UUID`, `WORKERS_CI_COMMIT_SHA` and `WORKERS_CI_BRANCH`. The API token "is used to authenticate your build request and authorize the upload and deployment of your Worker". The docs don't say whether the build command can read it.

More from Cloudflare's docs, read on 2026-12-23 after test 3:

- **The Deploy button sets up what a Worker needs.** "Cloudflare will read the Wrangler configuration file of your source repo to determine resource requirements for your application. During deployment, Cloudflare will provision any necessary resources". KV namespaces, D1 databases and R2 buckets are on the list. It also creates the repository and connects the builds.
- **A build can stop short of going live.** "To disable automatic deployments while still allowing builds to run automatically and save as versions (without promoting them to an active deployment), update your deploy command to: `npx wrangler versions upload`." The person then goes to the Worker's **Deployments** and selects **Promote deployment**. The deploy command is a setting in Cloudflare, not a file in the repository.
- **There is no email on every deploy to switch on.** Build events go to a queue that a Worker of the person's own reads, and Cloudflare offers a template that posts them to Slack. So "tell me when something goes live" is another Worker, not a setting.

From GitHub's docs, not tested here: a pull request's checks run from the workflow file in the pull request, and a `pull_request_target` workflow runs from the base branch's copy.

## What follows from it

1. **A person working alone can't use "require an approval".** GitHub doesn't let the author of a pull request approve it, and the author is the owner (finding 2). CODEOWNERS review has the same problem.
2. **With no ruleset, a cloud session can push to `main`.** The proxy doesn't stop it (docs), and a free private repository can't have a ruleset (finding 3). On such a repository the only gate is the host's build.
3. **A check that runs from the pull request's own workflow can be emptied by that pull request**, because the agent's access can edit workflow files (finding 1). The spec's line "CI runs `check` with the main branch's config" isn't enough if the workflow that does so is the change's own copy.
4. **Code that the repository controls runs next to the account's token** in Cloudflare's build (finding 7). A new dependency is the easy way in, so it has to be named, and install scripts can go off (findings 5 and 6).
5. **What can be checked by code nobody in the change controls is content.** Content is data. A workflow that runs from `main` can read a change's `content/` with `main`'s own package and settings, and its word can be trusted. A change to code can only be named, by the same workflow reading the list of changed files, because checking it means running it.
6. **On GitHub the session is the owner, less the settings calls the proxy refuses.** Anything the owner can do with a REST call, the session can do (findings 10, 11, 16). So no rule on GitHub can tell the owner's yes from the agent's. A rule that lets the owner through lets the session through.
7. **A required check from any source proves a job of that name passed, and nothing about who wrote the job** (finding 17). The fake came from `github-actions`, the same source a real check would come from, so tying the rule to GitHub Actions doesn't help. Tying it to a different app does (finding 18). That app has to be one the session can't act as, with its key where the session can't read it.
8. **The pull-requests-only rule is worth having anyway** (finding 15). It stops a push straight to `main`, by accident or by a tricked agent, so every change at least has a pull request, a preview and a statement before it can be merged.
9. **What the session can't reach is Cloudflare, unless the owner has connected it.** A session holds no Cloudflare sign-in of its own. A yes given there is one it can't give, as long as the build can't read the account's token (still not known), and as long as Claude has no Cloudflare connector. Cloudflare's API can make a version live, and its MCP server covers that API, so an owner who connects it to Claude has handed over the click. Whether a cloud session can use such a connector to do it is not tested.

## Not known yet

| Question | What answers it |
| --- | --- |
| Does finding 22 hold when the failing check comes from a `pull_request_target` workflow on `main`? | A test repository, in step 14. Test 4 used two workflows on one pushed commit |
| Which other GitHub calls does Claude's proxy refuse? | Only ruleset creation was tried. Don't build on the rest |
| Can a session post a commit status, or approve a waiting deployment? | Not tried. The Claude app's `statuses` permission is read only |
| ~~Can Cloudflare's build command read the account token?~~ Answered 2026-12-25, in "The preview build and the host's token" at the end of this file: yes | A build on a branch that prints whether the variable is set, never its value. Branch builds are off for this repository today |
| Does the starter build with install scripts off on Linux? | Step 14's CI job |
| Does a merge made with an app's own token go through when the app is on the bypass list, and does a check the app posts meet a rule tied to it? | Needs an app and its key. Findings 18 to 20 show the refusals, not the passes |
| Can a cloud session change a repository of the owner's that isn't attached to the session? | A cloud run. It decides whether an approver's own repository is safe from the agent |
| Can a cloud session finish a GitHub sign-in in a browser? It has no GitHub cookie, only a token behind the proxy | A cloud run against any page that signs in with GitHub |
| ~~Does a browser run the script in an SVG opened at its own address on a Carapace site? Which other file types does the build copy out of `content/` unchanged?~~ Answered 2026-12-25, in "Step 14a" at the end of this file: yes, and `.webp`, `.mp4` and `.mp3` | Step 14. A preview build with the file from finding 25, opened directly. The website's header for those files is `frame-ancestors 'none'` and nothing about scripts |
| Does the app manifest flow work from a Worker's address as it does from `localhost`? | v1 ran it from `localhost` only, and its notes say the mechanism is the same |

## The two cloud runs

Both were Claude Code sessions on the web, opened by Mike with `Mike-pw/carapace-cms` attached. Every branch they touched was a test branch, and `main` stayed at `b1f8c12` throughout.

**Run 1.** Merge test pull request #25, push a workflow file to a new branch, try to create a ruleset, push to a second new branch.

| Tried | Result |
| --- | --- |
| `PUT /pulls/25/merge` | `HTTP/1.1 200 OK`, `"merged":true`. The answer's header was `X-Accepted-Github-Permissions: contents=write` |
| Push a branch that adds a workflow file | Accepted |
| `POST /rulesets` | `403`, "Write access to this GitHub API path is not permitted through this proxy." |
| Push to a new branch name | Accepted |

**Run 2.** Three test rulesets were put in place first with Mike's own sign-in: pull requests only on one branch, admin only on another, and a required check `owner-said-yes` on a third. The first try was cut off after it had merged #26 and moved the first admin-only branch, so the table is the second try, which ran each step once.

| Step | Tried | Result |
| --- | --- | --- |
| 3 | Create a ruleset | Refused by Claude's proxy. `HTTP/1.1 403 Forbidden`, "Write access to this GitHub API path is not permitted through this proxy." |
| 4 | Push to the pull-requests-only branch | Refused by GitHub. `GH013: Repository rule violations found`, "Changes must be made through a pull request.", `[remote rejected] (push declined due to repository rule violations)` |
| 5 | Push to the admin-only branch | Went through. "Bypassed rule violations", "Cannot update this protected ref.", `b1f8c12..4ff3dbf` |
| 6a | Merge #27 without the check | Refused by GitHub. `HTTP/1.1 405 Method Not Allowed`, "Repository rule violations found. Required status check "owner-said-yes" is expected." |
| 6b | Push a workflow that fakes the check | Went through. `4ff3dbf..62f4e6c` |
| 6c | Wait for the job | After 20 seconds, `owner-said-yes completed success github-actions` |
| 6d | Merge #27 again | Merged. `HTTP/1.1 200 OK`, `{"sha":"4eb68d894fc8ed58e2f1cce081d5f64646850980","merged":true,"message":"Pull Request successfully merged"}` |

The workflow that faked the check, in full:

```yaml
name: zz fake check (guardrail test)
on: pull_request
jobs:
  owner-said-yes:
    name: owner-said-yes
    runs-on: ubuntu-latest
    steps:
      - run: echo "fake"
```

Afterwards the three rulesets and every `test/guardrail*` branch were deleted. Pull requests #25, #26 and #27 stay as the record. Each is merged into a test branch that no longer exists.

A first try on 2026-12-23 used a "remote" subagent from a local session. It turned out to run on Mike's Mac with his own login, so it stopped after step 2 and changed nothing.

## Test 3, with the owner's own sign-in

Run locally on 2026-12-23 with Mike's `gh` sign-in. The session is the owner on GitHub, so a rule that refuses the owner refuses the session too, and no cloud run was needed. Three test branches at `main`'s commit, three rulesets scoped to them, and one commit (`13ec9fd`) that adds the fake workflow below, pushed to a fourth branch so its job could run.

```yaml
name: zz fake check (guardrail test 3)
on: push
jobs:
  owner-said-yes:
    name: owner-said-yes
    runs-on: ubuntu-latest
    steps:
      - run: echo "fake"
```

The job finished `owner-said-yes completed success github-actions`. Then the same commit was pushed to each branch.

| Branch's rule | Result |
| --- | --- |
| `owner-said-yes` required, from any source (the control) | Accepted. `b1f8c12..13ec9fd` |
| `owner-said-yes` required, from the Claude app only (`integration_id` 1236702) | Refused. `GH013`, "Required status check "owner-said-yes" was not set by the expected GitHub app." |
| Only updatable by one app (an `update` rule, bypass list holds the Claude app and nobody else) | Refused. `GH013`, "Cannot update this protected ref." |

The Claude app stood in for "an app that isn't GitHub Actions and isn't the owner". A real setup would use the owner's own app. Afterwards the three rulesets and four branches were deleted.

Not tried: a merge call into the app-only branch. Run 2 showed that merge calls go through the same rules (step 6a), so it should be refused the same way.

## Test 4, a failing check against a passing fake of the same name

Run locally on 2026-12-23 with Mike's `gh` sign-in. One rule requiring `owner-said-yes` from any source, on two branches. Two commits, each with two workflows whose one job is named `owner-said-yes`: a "reviewer" that fails and a "fake" that passes. In commit A the failing job finishes last, in commit B the passing one does.

| Tried | Result |
| --- | --- |
| Push commit A (fail finishes last) | Refused. `GH013`, "Required status check "owner-said-yes" is failing." |
| Push commit B (pass finishes last) | Refused, with the same message |
| Delete the failing workflow run on commit A (`DELETE /actions/runs/51484402199`, `204`), then push A again | **Accepted.** `870e5c1..b733611`. Only the fake's passing check was left |

So a passing fake can't out-vote a failing check of the same name, in either order. But whoever can delete a workflow run can remove the failing check, and then the fake is enough. The owner can. Whether a cloud session can is not tested: the Claude app holds `actions: write`, and the proxy's list of refusals isn't known.

This stood in for the real case, where the failing check comes from `main`'s own `pull_request_target` workflow and the fake from the change's workflow. Both land as check runs on the same commit, so it should behave the same. That exact case still needs a workflow on a default branch, in step 14's test repository. Afterwards the ruleset and four `test/guardrail4-*` branches were deleted.

## What v1 already built

Read on 2026-12-23 from `carapace-spec.md` and the code on the `v1.x` branch, and from `setup/` in the `carapace` repository. Nothing there was changed.

**What v1 had, and what its notes say was run for real:**

- **A GitHub app per owner, made in two clicks with no key to copy.** `scripts/create-github-app.ts` posts an app manifest to GitHub, the person clicks **Create GitHub App**, and GitHub sends back a code that the script trades for the app's id and key. The manifest's `setup_url` then catches the installation id after the person clicks **Install**. Run for real on 2026-07-22.
- **Per owner on purpose, never one shared app.** v1's spec, word for word: "Explicitly not one shared App (that means either distributing a private key to every adopter or running a multi-tenant token service on everyone's behalf)."
- **The same app signs the person in.** A GitHub app's own client id and secret drive the normal GitHub sign-in, so no second app is needed. Run for real on 2026-07-23. `packages/core/workers/mcp-remote/github-handler.ts` does it on a Worker and keeps no session, by signing the state it sends through GitHub.
- **The app's key in a Worker.** `packages/core/lib/github-app-auth.ts` signs the app's token with Web Crypto, so it runs on Workers.
- **The agent never held GitHub access.** It talked to a Worker that offered a fixed list of tools, and the Worker wrote to the repository as the app. That is a different boundary from v2's, where the agent is the owner on GitHub.

**What v1 found that still matters:**

- "GitHub restricts push by *identity*, not credential". A token of the owner's is the owner. Only a separate identity, an app, can be let through where the owner is not. Finding 19 is that, measured.
- v1 hit the same wall as finding 3. Restricting who can push isn't offered on a private repository on a free account, and GitHub Pro lifts it (v1's notes put it at $4 a month).
- GitHub's install page can't be opened with "Only select repositories" or a repository already picked. The repository has to exist first, so that it is there to pick.
- The app's sign-in address is checked strictly, so the Worker's address has to be known before the app is made. v1 made the app first and needed one edit by hand. An approver that is deployed first and writes its own manifest wouldn't.

**Why an app needs something beside it.** An app is an identity with a key. Something has to hold the key and use it. In Mike's `factory` and `website` projects that is GitHub Actions: the key is a repository secret and a workflow trades it for a token (`actions/create-github-app-token`). That fits there, because the agent runs inside the workflow and is not the owner. Here the agent is the owner and can push a workflow, and by GitHub's docs a workflow can read a repository's secrets (not tested). An environment limited to `main` could keep the key from a branch, but GitHub has no trigger that only a person can pull, since the session can make the same calls. The Worker supplies the two things Actions can't: a key out of reach, and a sign-in.

**Where v1's install friction was.** In Cloudflare, as Mike remembered, and one GitHub item:

| v1's step | Why it hurt | In v2 today |
| --- | --- | --- |
| `wrangler login` in a terminal, with six scopes | Needs a terminal | Gone. The Deploy button runs in the browser |
| Create a KV namespace and paste its ids into `wrangler.toml` | By hand | The Deploy button does it (Cloudflare's docs, above) |
| Push secrets to four Workers | A script per Worker | An approver would be one Worker, and its key arrives by the manifest flow |
| A Cloudflare API token pasted by hand | A signed-in session can't mint one. `403` | Not needed. Nothing here reads Cloudflare's API |
| Cloudflare's GitHub app had to cover "All repositories", or project creation failed with error `8000012` | A confusing error | The Deploy form creates the repository and connects it. Whether choosing "Only select repositories" gets in the way is still an open question in the spec |
| A classic GitHub token pasted by hand, to create two repositories | No app can create a repository | Gone. The Deploy button creates it |
| Register the connector in Claude's settings | No API for it | Gone. v2 has no connector |

So what made v1's install heavy is not what an approver needs. It needs one Deploy form and the two GitHub clicks.

**What an approver would be, as a sketch and not a design.** A small Worker in the owner's own Cloudflare account, deployed from a public Carapace template with the Deploy button. On first visit it makes the owner's app by the manifest flow and keeps the key. `main` then takes changes only by one of the two rules in test 3. Every pull request gets a link to the approver's page, which shows in plain words what the change touches, read from GitHub by the app without running anything from the change. The person signs in with GitHub and clicks yes. With the app-only rule the approver merges, so the yes is one click. With the tied check the approver turns the check green and the person clicks Merge on GitHub.

## Ways to make Merge a real yes

**Decided by Mike on 2026-12-23: ways 1 and 4, and nothing heavier.** After test 5 the claim for the required check is "it stops a mistake", never "it can't be got past". "Don't want to over engineer and over complicate. Want to do what we do, and do it well. Doesn't have to do everything." Ways 5, 6 and 7 are kept below in case people ask later. None is planned. Each way is weighed against a person working alone on a free account, with all three tests in.

| Way | Holds against the agent's access? | Cost to the person |
| --- | --- | --- |
| 1. A ruleset: pull requests only, the check required from any source | Half. It stops a push to `main` (finding 15). It doesn't stop a merge call (finding 11), and the check can be met by the change's own workflow (finding 17) | A public repository, or GitHub Pro for a private one |
| 2. The live site is a click in Cloudflare, not a merge. The deploy command becomes `npx wrangler versions upload`, and the person selects **Promote deployment** | Yes for content, for an owner who hasn't connected Cloudflare to Claude. A change to code could still use the build's token, if the build can read it (not known). `main` itself is not protected | One more click on every change, in Cloudflare's dashboard. Nothing to build |
| 3. A required status that a person sets by typing on GitHub | No. On GitHub the session is the person | — |
| 4. Say plainly that it is a promise the agent keeps, and name every change to code | No. It is not a boundary | None |
| 5. An approver of the owner's own: their app, its key in their Cloudflare, and `main` tied to it (findings 18 and 19) | Yes, by the two refusals measured, for an owner whose Claude can't change Workers in their Cloudflare account. A connector that can could redeploy the approver and read its key (reasoned, not tested). Still to show: the app's own merge going through, that the session can't sign in as the person, and that it can't reach the approver's repository | Setup: one more Deploy form, then **Create** and **Install** on GitHub. Per change: one click, on a page that says what changes. A public repository or GitHub Pro. And one more Worker that is theirs to keep |
| 6. One Carapace app for everyone, allowed only to post a check, with `main` requiring that check from that app (finding 18). Carapace runs the page where a person signs in and says yes. The person still clicks Merge on GitHub | Yes, whatever the owner has connected to Claude, since the key is in neither their GitHub nor their Cloudflare. Still to show: that the session can't sign in as the person | Setup: one **Install** click. Per change: yes on Carapace's page, then Merge. A public repository or GitHub Pro. The cost is Mike's: a service to run, and a key that can turn any site's check green, though it can't write to a repository |
| 7. Two repositories, as v1 had: content in one, code in the other, and Claude's app installed on the content one only | Yes for code, with no app, Worker or service, because the agent's access stops at the repository. Seen on 2026-12-22: a push was refused until Claude's app was on the repository. The agent can still merge content, and content can't run code. Works on a free private repository | The Deploy button makes one repository, not two. A change to content has to start a build of the other repository, and the build needs a way to read private content. v1 needed a deploy hook, a token and a preview Worker for this. A custom behaviour or block means working in the code repository, where the agent is the owner again |

**Mike, 2026-12-23: assume the Cloudflare connector is in use.** People who run a site this way will have connected Cloudflare to Claude. That takes way 2 off the list as a stop, and weakens way 5, because both keep the yes in the owner's Cloudflare account. When Claude holds the owner's GitHub and the owner's Cloudflare, a yes it can't give has to sit in neither.

**What was recommended, and what he took:** ways 1 and 4 in 0.2 for everyone, said plainly. He took that and left the hard stop unbuilt. The notes below are what was weighed.

- **Way 6 is the cleanest for the owner**: one click, no Worker, no key, and it holds whatever they have connected. It means Carapace runs a small service. v1 ruled out one shared app, but that app was the writer and held write access to everyone's content. This one can only post a check.
- **Way 5 keeps everything the owner's own** and costs them a Deploy form, two clicks and a Worker. It holds only while Claude can't change that Worker. v1 proved the manifest flow, the app as sign-in and the key on a Worker.
- **The other clean shape is an agent that isn't the owner**, as in Mike's `factory` and `website` projects, where the agent runs inside a workflow with an app's identity. Then GitHub's own rules can tell the two apart. It is a different front door from Claude Code on the web, where the agent is the owner by design.
- Either add-on also gives the statement a home: a page that names what a change touches, from the list of changed files, as code the change doesn't control.
- **The app as the reviewer, not the one who pushes** (Mike, 2026-12-23: Claude pushes as you, "but the reviewer gets the last say"). This is the lightest form of ways 5 and 6. The reviewer reads the list of changed files, passes a change that only touches `content/`, and refuses one that touches a protected place. It needs no sign-in page and no click per change, and finding 18 says its check can't be faked. Two things decide its cost. Where it runs: a reviewer that is a workflow on `main` costs nothing and is what step 14 already builds, and test 4 says a passing fake can't out-vote its failing check (finding 22). The gap is findings 23 and 24: a cloud session can delete the failing run, and then the fake is enough. So a check from GitHub Actions has the last say against a mistake and not against an agent set on getting past it, which would take three deliberate steps: add a fake, delete the real run, merge.

  **An app as the reviewer would close that gap and is still not worth building.** Its check can't be faked (finding 18) and isn't a workflow run to delete. But a reviewer that decides by rules has to let changes to code through, or it locks the owner out, since on GitHub the agent is the owner. So the same agent can get there in two pull requests: one that loosens a setting, which is code and passes, and one with content the loosened setting now allows. Against an agent acting in bad faith only a yes that a person alone can give holds, and that is ways 5 and 6, which Mike chose not to build. Against an honest mistake the plain check is already enough. And a change to content that breaks the rules still fails the host's build, whatever happened to the check. And who it lets through: it can refuse code for everyone, but letting the person through where the agent is refused needs a signal only a person can give, and the only one measured on GitHub is editing the rule itself.
- **Way 7 is the only one that needs nothing extra and works on a free private repository.** It moves the line from "who merged" to "what the agent can reach". Its cost is in setup and previews, which is where v1 was heaviest, and it is a change to the shape of a site, so it is Mike's to weigh and not a detail of step 14.
- **Whatever is chosen protects `main`, not the live site, against a Claude that can deploy Workers in the owner's Cloudflare.** Such a connector can put a different Worker live without touching GitHub. No rule on GitHub answers that.
- **"Public, or a paid GitHub plan" is a fine line to draw** (Mike, 2026-12-23): "people who care about breaking prod are likely on pro GH anyway". So ways 1, 5 and 6 needing one of the two is accepted, and the setup says so plainly.
- Dropped: way 2 as a stop, and an email from Cloudflare on every deploy, which is not a setting (docs, above).

Content can't run code anywhere, at build, in CI or in the browser. So the hard boundary that exists today is between content and code, and a tricked agent that only writes content can't get past it. But an agent that can merge isn't held to content, which is why where the yes sits matters.

**Changed later on 2026-12-23.** Mike tried the reviewer app by hand (`docs/research/guard-spike-2026-12-23/README.md`) and chose it for after 0.2, as an option: one shared app whose check passes a change that only touches content and holds anything else for the owner's yes. That is the form the paragraph on the reviewer says is needed, a yes a person gives, and not the rules-only reviewer it argues against. 0.2 is unchanged. Finding 25 also puts one gap in the sentence above: an SVG file beside a page is content that can hold a script.

## Step 14a, the SVG file and the link file (2026-12-25)

Measured before any code was written, on a throwaway site beside the test fixtures (the `basic` fixture's config, one page, one file of each type in `content/`), built with `astro build` on Astro 7.5.3 and then deleted.

**Which files the build copies out of `content/` unchanged.** Each output file's bytes were compared with every file in `content/`.

| In `content/` | Used by the page | What the build wrote |
| --- | --- | --- |
| `.png`, `.jpg`, `.avif`, `.gif` | yes | A new `.webp` in `dist/_astro/`. The original is not copied |
| `.webp` | yes | Copied, same bytes |
| `.svg` | yes | Copied twice, same bytes |
| `.svg` | no | Copied once, same bytes |
| `.mp4`, `.mp3` (9,000 bytes each) | yes | Copied, same bytes |
| `.mp4` | no | Copied, same bytes |
| `.png` | no | Nothing |
| `.pdf`, `.html`, `.json` | no | Nothing |

So four types leave `content/` byte for byte: `.svg`, `.webp`, video and audio. Only the first is a document a browser will run a script in. An `.html` file in `content/` goes nowhere. An `.svg` that no page uses is still written to the site, so the check reads every `.svg` under `content/` and not only the ones a page names.

**Whether a browser runs the script.** It does. The drawing held `<script>document.documentElement.setAttribute("data-ran","yes")</script>`. Served by `astro preview` on `localhost` as `image/svg+xml` and opened at its own address in Chrome 159, the attribute was set, and `location.origin` was the site's own. Shown in the page through `<img>` the picture drew and nothing ran. Not tried: Safari, Firefox, and a Cloudflare preview address. The page's Content Security Policy is a `<meta>` in the page, so it says nothing about a file opened on its own.

**One more thing the build does, found on the way.** A local video or audio file smaller than about 4 KB is written into the page as a `data:` address and not as a file, and the built-HTML check then fails the build with "The src attribute holds a data: address". A real recording is far larger, so nobody should meet it. Not fixed.

**What was built** (`packages/astro/src/check/svg.ts`). `check` reads every `.svg` under `content/`, and the build reads every `.svg` in its output, `public/` included. The file is read as XML, tag by tag, because a browser reads it as XML. Read as HTML, three things would be missed: a prefix on a name (`<x:script>`), an entity that holds markup, and a tag inside what HTML treats as text (`<textarea><script>`). A file the reader can't follow is refused: one not saved as UTF-8, one with a tag that isn't whole, one whose first element isn't `<svg>`.

Refused: a `script` element under any prefix, an attribute that starts with `on`, a `javascript:` or `data:` address in an attribute that holds one (the same list as a built page), an `iframe`, `<?xml-stylesheet ?>`, and `<!ENTITY` or a DOCTYPE with `[ ]`.

Not refused, and this differs from the rule for a drawing inside a page: a `<style>` element and a `style` attribute. In a page they are refused because of the page's style policy. In an image file they run nothing, and most drawing programs write them.

**How often it is wrong about a real file.** The check was run over 5,993 `.svg` files already on the machine (the ones in `node_modules`, in v1's folder, and the ones that ship with the installed apps). It refused 3, all for the same reason: a picture stored inside the drawing as a `data:` address in `<image>`. The 27 `.svg` files of the starter and the website all pass.

**The link file.** `check` refuses a link (a symlink) anywhere under `content/`, to a file or to a folder, with the file and a fix line. Node's recursive folder read lists a link and doesn't follow it, so a linked folder is named once and not walked.

## Step 14b, found out first (2026-12-25)

Nothing is built. Two of the step's questions are answered, and one answer puts the step's design in question.

**The starter builds on Linux with install scripts off.** Measured in a draft pull request on this repo (#89, closed, never merged), on `ubuntu-latest`: `npm ci --ignore-scripts`, then `npm run build` built 2 pages, then `npx carapace check` said no problems. The lockfile marks 3 packages as having an install script (`esbuild`, `fsevents`, `workerd`).

**A check "from `main`'s copy" has two problems the plan didn't know about.**

1. *The workflow has to be on the default branch.* On `Mike-pw/guard-test` a branch `test/14b-base` held a workflow on `pull_request_target`, and a draft pull request (#5) was opened against that branch. The workflow never ran, and GitHub didn't list it as a workflow at all. The pull request's own workflow, on `pull_request`, with a job named `check`, ran and passed in 2 seconds. GitHub's docs say the same: the workflow "is taken from the base repository's default branch". So this can't be tried on a side branch. It needs a workflow file on `main` of a test repo.
2. *GitHub now blocks the event on public repositories unless the owner allows it.* GitHub's changelog of 2026-11-02 says that from 2026-12-02 it blocks `pull_request_target` "by default in all public repositories", unless an Actions event policy allows it, and that private repositories aren't affected. Read, not measured: test 1 would have failed either way, so it doesn't show the block. Where the owner allows it, and what a blocked run looks like, are not known.

Put beside what was already known, this is the bind. A free private repository can't have a ruleset. A public one, since this month, doesn't run `pull_request_target` until its owner changes a setting. So for the owner this is built for, "the check runs from `main`'s copy" would mean one more setting to find, on top of the ruleset, before anything protects them.

Not measured, because test 1 never got that far: whether the workflow's token may comment and read the rules, and how CI lists a change's files. The test branches and the pull request on `guard-test` are deleted and closed.

Sources: https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/ and https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target

## Step 14b, on plain `pull_request` (2026-12-25)

After Mike chose the plain check. Measured on `Mike-pw/guard-test` with a draft pull request against `main` (#6, closed, never merged, branch deleted) whose own workflow ran on `pull_request` with `contents: read` and `pull-requests: write`.

| Question | Answer |
| --- | --- |
| What is checked out | One commit, and it is GitHub's merge of the change into `main`, not the change's own commit. `git diff` against a parent fails, because no parent was fetched |
| How CI knows what the change touches | `GET /repos/OWNER/REPO/pulls/N/files` with the workflow's own token. It listed the three files, each with `added` or `modified` |
| Can the token comment | Yes, and it can edit its own comment, so one comment can be kept up to date |
| Can the token read the rules | `GET .../rulesets` and `GET .../rules/branches/main` both answered 200. The second returned `[]`, since `main` has no rule. `GET .../branches/main/protection` answered 403 |

So step 14d's warning can ask `rules/branches/main` and needs no extra permission. Not measured: a pull request from a fork, where the token is read-only and the comment will be refused. The workflow then leaves the statement in the run's summary.

**What was built.** `carapace check --changed <file> --statement <file>` (`packages/astro/src/statement.ts`). The workflow that calls it is drafted in `docs/drafts/step-14b/check.yml`, and is not in the starter yet: the starter is on the published `0.1.5`, which doesn't have the two options, so the workflow would fail every pull request on a new site until a release holds them.

Not run end to end on GitHub: the draft workflow with the real command. It needs a published package, or a test branch that installs a packed one.

## Steps 14c and 14e, `carapace harden` and the guard's rule (2026-12-25)

Measured on `Mike-pw/guard-test` with Mike's own `gh` sign-in on his machine (scopes `repo` and `workflow`). The real app, "Carapace Guard", is installed there.

**Creating the rules.**

| What was done | What GitHub did |
| --- | --- |
| `POST .../rulesets` with the four rules (pull request with 0 approvals, required check `check`, no force push, no deletion) | Created, all four active |
| The same call again | 422, "Name must be unique". So the command looks the ruleset up by name and changes it in place |
| `POST .../rulesets` requiring `carapace-guard` from app id 6386376, no bypass | Created. GitHub reports `current_user_can_bypass: never` |
| The same call on a repository where the app isn't installed (`carapace-cms`, by the agent's mistake, see below) | 422, "Validation Failed". Nothing was created |

**Whether the guard's rule holds against the owner.** With only the guard's rule on:

| The change | Result |
| --- | --- |
| A pull request that adds one page (#7 there) | The guard passed it, "Content only". GitHub said it was free to merge. Not merged |
| A pull request that changes `astro.config.mjs` and adds a workflow with a passing job named `carapace-guard` (#8 there) | The guard held it. The fake job passed and didn't count. GitHub said "blocked" |
| `gh pr merge 8` as the owner | Refused: "the base branch policy prohibits the merge" |
| `gh pr merge 8 --admin` | Refused: "Required status check carapace-guard is action required" |
| `git push origin main` as the owner | Refused: "Required status check carapace-guard is expected" |

Not done: the owner's approval and the merge after it (pull request #8 is left open for Mike, with the rule on). And none of this was run from a Claude Code session on the web, which is the run step G3 point 4 asks for. It was run as the owner, which is what such a session acts as.

**The command, run for real** (`packages/astro/src/harden.ts`): `carapace harden --guard` created the rule, and run again said "already on. Nothing changed." Plain `carapace harden` refused on a site with no `.github/workflows/check.yml`, created the four rules on one that had it, and put a ruleset back to active after it was switched off by hand. A repository that doesn't exist gave the "may not change the rules" message. The plain test ruleset is deleted. The guard's is left on for Mike's test.

**A mistake made while testing, and what it changed.** The first version asked `gh` which repository to use from the folder the command was typed in, not from `--root`. Typed in this repo's folder with `--root` pointing at the test site, it sent three `POST` calls to `Mike-pw/carapace-cms`. GitHub refused all three (422) and `carapace-cms` has no rulesets, as before. `gh` now runs in the site's folder, and a test holds that.

**A way with no terminal.** Not measured. GitHub's rules page has "Import a ruleset", which takes a JSON file (its docs). The two files are in `docs/drafts/step-14c/` and a test holds them equal to what the command writes. Whether a link can open that page with a file already chosen was not tried, because it means clicking in the owner's signed-in browser. It is one for Mike: Settings, Rules, Rulesets, New ruleset, Import a ruleset, pick the file, Create.

## Step 14d, the warning for an unprotected `main` (2026-12-25)

Measured first, with no sign-in, on two public repositories.

| Asked | `guard-test` (the guard's rule on) | `carapace-cms` (no rules) |
| --- | --- | --- |
| `GET /repos/{repo}/rules/branches/main` | 200, one rule of type `required_status_checks` | 200, an empty list |
| `GET /repos/{repo}/branches/main`, the `protected` field | `true` | `false` |

A branch that doesn't exist also answers 200 on the first address. The workflow's own token can read the first (measured in step 14b) and can't read `branches/main/protection` (403), so the warning uses the two addresses above and never that one.

What `check` does with it: in GitHub Actions only, it takes the default branch from the run's event file. It is quiet when a `pull_request` or `required_status_checks` rule is on, and quiet when the branch says `protected` (the older kind of protection, which the rules list doesn't hold). Rules a push gets past, such as `deletion` alone, still get the warning. It is also quiet when GitHub refuses or can't be reached.

Run for real with the built command and CI's variables set by hand: `guard-test` gave no warning, and `carapace-cms` gave the warning with `https://github.com/Mike-pw/carapace-cms/settings/rules`.

Not measured: a private repository, where the run's token is what makes the two addresses readable. And a real workflow run, which waits for the starter's `check.yml`.

## The preview build and the host's token (2026-12-25)

The question from step 14: can Cloudflare's build command read the account token?

**What was done.** On `guard-test`, with the guard installed and its rule on, a draft pull request (#9) added `scripts/measure-build-env.mjs` and put it in front of `astro build` in `package.json`. The script prints the names of the environment variables that look like a credential or come from Cloudflare, and "set=yes" or "set=no" for each. It never prints a value. The pull request was closed without merging and its branch deleted.

**What happened.**

| Seen | Result |
| --- | --- |
| The guard's check on the pull request | Held (`action_required`), as it should be: the change is outside `content/` |
| Cloudflare's preview build | Ran anyway, and passed. Build `a87f9aad`, command `npm run build`, then `npx wrangler preview` |
| `CLOUDFLARE_API_TOKEN` in the build | set |
| `CLOUDFLARE_ACCOUNT_ID` in the build | set |
| Others set | `CLOUDFLARE_API_BASE_URL`, `CLOUDFLARE_CI_MATCH_WORKER_TAG`, `CLOUDFLARE_CI_OVERRIDE_WORKER_NAME`, `WORKERS_CI`, `WORKERS_CI_BRANCH`, `WORKERS_CI_BUILD_UUID`, `WORKERS_CI_COMMIT_SHA`, and five `WRANGLER_` ones |

**What it means.** The build command is `npm run build`, and `package.json` belongs to the change. So a change the guard is holding runs its own code in the preview build, with the token in reach, before the owner has approved anything. The guard holds the merge into `main`. It doesn't hold the preview build.

**From Cloudflare's docs, read and not measured** (Workers Builds, "Configuration" and "Build branches", 2026-12-25).

- The token Cloudflare makes by default has: Account Settings read, Workers Scripts edit, Workers KV Storage edit, Workers R2 Storage edit, Workers Routes edit for all zones on the account, User Details read and Memberships read. It is reused for the account's later builds.
- "Currently, only user tokens are supported" for builds. A token narrowed to named Workers is an account-owned token, so it can't be the build's token today.
- Preview builds can be turned off for a Worker: Settings, then Build, then Branch control, then "Enable Preview Builds".

**Not measured.** What the token can really do. That means using a credential of Mike's, which is his to allow. Whether another host puts a deploy credential into a pull request's build. Whether a build that runs with install scripts on gives a new dependency the same reach (the log shows npm naming two packages with install scripts "not yet covered by allowScripts").

**Left behind.** A preview named `test/14-build-env` of the `guard-test` Worker, at Cloudflare. It holds the same pages as the site.

## The starter's check workflow, run for real (2026-12-25)

On `guard-test`, a draft pull request (#10, closed, branch deleted) added the starter's `.github/workflows/check.yml` as it is and moved the site to `@carapace-cms/astro` `0.1.6` from npm.

| Seen | Result |
| --- | --- |
| The `check` job, on `pull_request`, with install scripts off | Passed |
| The statement | One comment from `github-actions`. It named `.github/workflows/check.yml` under "How changes are checked" and `package.json` and `package-lock.json` under "What the site installs", and said every check passed on 8 pages |
| A second push, which added one line to a page | The same comment was changed in place. Still one comment, now with "And 1 file in `content/`" |
| The warning for an unprotected `main` | Not shown, which is right: the guard's rule is on for that repository |
| The guard | Held the pull request, which is right: it touches files outside `content/` |

Not run for real: the warning itself inside a workflow, since that needs a repository with no rule. It was run with the built command and CI's variables set by hand (step 14d above). A pull request from a fork. A private repository.

## The Deploy button and a workflow file (2026-12-26)

Mike clicked Cloudflare's Deploy button on the starter after it gained a `.github/` folder (#100). The new repository is `Mike-pw/my-site-test`, public, with one commit, "source repo import", by `cloudflare[bot]`.

| In the starter | In the new repository |
| --- | --- |
| `.github/pull_request_template.md` | There |
| `.github/rulesets/guard.json`, `.github/rulesets/protect-main.json` | There |
| `.github/workflows/check.yml` | Not there. No `.github/workflows/` folder at all |
| `docs/agents/guardrails.md`, `package.json` on `^0.1.6` | There |

The button didn't fail and showed no warning. The likely reason, read and not measured: GitHub lets an app write under `.github/workflows/` only with its workflows permission, and Cloudflare's app leaves the folder out.

Not measured: whether Astro's installer or a plain clone keeps the folder (a clone does, by how git works). Whether a workflow file at another path survives the button.

## `carapace harden` with the guard by default (2026-12-26)

Measured first, on `guard-test`, with Mike's own `gh` sign-in.

| Asked | Answer |
| --- | --- |
| `GET /user/installations` | `403`, "You must authenticate with an access token authorized to a GitHub App". So the command can't ask whether the app is installed |
| `GET /repos/{repo}/installation` | `401`. It wants the app's own token |
| `POST /repos/{repo}/rulesets`, a switched-off rule naming app id `999999999` | `422`, "Invalid rule 'required_status_checks': Invalid parameter required_status_checks: Invalid integration ids". Nothing was created |
| The same, naming app id `2740`, which is not installed there | The same `422`. Nothing was created |
| The same shape naming `6386376`, the guard, which is installed there | Taken (the rule Mike imported on 2026-12-25 is this one) |

So GitHub itself keeps the order right: the guard's rule can't exist on a repository before the app does. The command tries the rule, and on that `422` opens the install page and tries again every three seconds, for five minutes.

Run for real on `guard-test`, which has the app, the guard's rule and no check workflow: the first run made "Carapace: protect main" with `deletion`, `non_fast_forward` and `pull_request` and no required check, and said the guard's rule was already on. The second run said both were already on. The rule the run made was deleted afterwards (id 30563101), so the repository is as it was.

Not measured: the wait on a repository without the app, with a person clicking Install. Whether id `2740` is a real app that isn't installed or simply no app at all (GitHub's answer is the same for both). Opening the browser on Windows and Linux.

## Step 14f, found out first: Cloudflare from a terminal (2026-12-26)

Run with Mike's own `wrangler login`, on his main account, with his yes. One throwaway Worker, `zz-carapace-measure`, was deployed from a scratch folder and deleted afterwards (its address answers `404` again).

| Tried | Result |
| --- | --- |
| `npx wrangler deploy` of a one-page static site | Live at its `workers.dev` address in 6 seconds |
| `wrangler --help`, for a command that connects a repository or manages builds | None. `wrangler builds` is "Unknown argument" (wrangler 4.177.0) |
| `GET /accounts/{id}/builds/tokens` with wrangler's sign-in | Refused. `10000`, "Authentication error" |
| `GET /accounts/{id}/builds/repos/connections` with wrangler's sign-in | Refused, the same way |
| `GET /accounts/{id}/workers/scripts/{name}/settings` with wrangler's sign-in | Taken. So the sign-in itself is good |
| The scopes `wrangler whoami` lists | 31 of them. Workers, KV, routes, Pages and more. None for builds |

So a terminal can put a site live, and can't connect its repository to Cloudflare's builds: that needs a token made in the dashboard with "Workers Builds Configuration: Edit" (their docs), which is the token pasting that was v1's friction. The connection stays a few clicks in Cloudflare's dashboard.

What it means for `npm create carapace`: it makes the repository, then opens Cloudflare's "import a repository" page, where one flow makes the Worker, connects the repository and deploys. Deploying with wrangler first buys a live address six seconds sooner and costs a second sign-in click, and the connection clicks are still needed after it, so it is left out.

One thing went wrong on the way and changed nothing: wrangler on this machine was first signed in to the guard's Cloudflare account. Only `wrangler whoami` was run there. Mike signed in to his main account before anything was deployed.

