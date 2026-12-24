# What an agent's access can do to a site's repository (2026-12-23)

**Question:** is a person's click on Merge really the only way an agent's change reaches `main`, and can a change get past the checks that judge it?

**Answer:** no to both, measured on 2026-12-23 in two cloud sessions. A Claude Code session on the web acts on GitHub as the owner. It merged a pull request with one call, and GitHub recorded the merge as the owner's. A rule that requires a check named `owner-said-yes` stopped the merge once, then the session added a workflow with a job of that name, the job passed, and the merge went through. Two things did hold. A rule that takes pull requests only refused the session's push, and Claude's proxy refused the call that creates a ruleset.

So on GitHub, Merge is a promise the agent keeps and not a boundary. A person's yes that the session can't give has to sit somewhere its access doesn't reach.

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

## What the docs say

From `code.claude.com/docs/en/cloud-environments.md`, read on 2026-12-23. The quotes are word for word.

- **Pushes.** "the proxy rejects branch deletions and pushes of anything other than a branch, such as a tag. It doesn't limit which branches a push can update. To do that, use branch protection rules or rulesets on GitHub."
- **The API.** "GitHub's `gh` CLI is pre-installed. If you need a GitHub operation the built-in tools don't cover, ask Claude to call the REST API with `gh api`." GraphQL is refused, so `gh pr` and `gh issue` fail. This matches the first test, where `gh pr create` failed and the REST call worked.
- **Whose access it is.** "the git client inside the VM uses a scoped credential, which the proxy verifies and swaps for your actual GitHub token."
- **Merging and workflow files.** The page says nothing about either. Both were then measured (findings 11 and 13).

From Cloudflare's Workers Builds docs: the variables put into a build by default are `CI`, `WORKERS_CI`, `WORKERS_CI_BUILD_UUID`, `WORKERS_CI_COMMIT_SHA` and `WORKERS_CI_BRANCH`. The API token "is used to authenticate your build request and authorize the upload and deployment of your Worker". The docs don't say whether the build command can read it.

From GitHub's docs, not tested here: a pull request's checks run from the workflow file in the pull request, and a `pull_request_target` workflow runs from the base branch's copy.

## What follows from it

1. **A person working alone can't use "require an approval".** GitHub doesn't let the author of a pull request approve it, and the author is the owner (finding 2). CODEOWNERS review has the same problem.
2. **With no ruleset, a cloud session can push to `main`.** The proxy doesn't stop it (docs), and a free private repository can't have a ruleset (finding 3). On such a repository the only gate is the host's build.
3. **A check that runs from the pull request's own workflow can be emptied by that pull request**, because the agent's access can edit workflow files (finding 1). The spec's line "CI runs `check` with the main branch's config" isn't enough if the workflow that does so is the change's own copy.
4. **Code that the repository controls runs next to the account's token** in Cloudflare's build (finding 7). A new dependency is the easy way in, so it has to be named, and install scripts can go off (findings 5 and 6).
5. **What can be checked by code nobody in the change controls is content.** Content is data. A workflow that runs from `main` can read a change's `content/` with `main`'s own package and settings, and its word can be trusted. A change to code can only be named, by the same workflow reading the list of changed files, because checking it means running it.
6. **On GitHub the session is the owner, less the settings calls the proxy refuses.** Anything the owner can do with a REST call, the session can do (findings 10, 11, 16). So no rule on GitHub can tell the owner's yes from the agent's. A rule that lets the owner through lets the session through.
7. **A required check proves a job of that name passed, and nothing about who wrote the job** (finding 17). The fake came from `github-actions`, the same source a real check would come from, so tying the rule to that source doesn't help. Only a check from an app the session can't act as would, and that means a service somebody runs.
8. **The pull-requests-only rule is worth having anyway** (finding 15). It stops a push straight to `main`, by accident or by a tricked agent, so every change at least has a pull request, a preview and a statement before it can be merged.
9. **What the session can't reach is Cloudflare.** It holds no Cloudflare sign-in. A yes given there is one it can't give, as long as the build can't read the account's token (still not known).

## Not known yet

| Question | What answers it |
| --- | --- |
| When `main`'s own workflow reports a required check as failed, does a passing job of the same name in the change win? | A test repository, in step 14. It needs a `pull_request_target` workflow on the default branch. Finding 17 covers the simpler case, where nothing else reports the name |
| Which other GitHub calls does Claude's proxy refuse? | Only ruleset creation was tried. Don't build on the rest |
| Can a session post a commit status, or approve a waiting deployment? | Not tried. The Claude app's `statuses` permission is read only |
| Can Cloudflare's build command read the account token? | A build on a branch that prints whether the variable is set, never its value. Branch builds are off for this repository today |
| Does the starter build with install scripts off on Linux? | Step 14's CI job |
| Can Cloudflare tell the owner by email each time a version goes live? | Cloudflare's notification settings, read when way 2 below is weighed |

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

## Ways to make Merge a real yes

Not decided. It is Mike's call, and step 14 waits for it. Each way is weighed against a person working alone on a free account, with the runs in.

| Way | Holds against the agent's access? | Cost to the person |
| --- | --- | --- |
| 1. A ruleset: pull requests only, the check required | Half. It stops a push to `main` (finding 15). It doesn't stop a merge call (finding 11), and the required check can be met by the change's own workflow (finding 17) | A public repository, or GitHub Pro for a private one |
| 2. The live site is a click in Cloudflare, not a merge. `main` uploads a version, and the person makes it live | Yes for content, since the session has no Cloudflare sign-in. A change to code could still use the build's token, if the build can read it (not known) | One more click on every change, in a second place |
| 3. A required status that only a person typing on GitHub can set | No, as first drawn. The check can be faked from the same source (finding 17). It would hold only from a GitHub app the session can't act as, which means a service Carapace runs | A comment before Merge, and a service to trust |
| 4. Say plainly that it is a promise the agent keeps, and name every change to code | No. It is not a boundary | None |

**Recommended, for Mike to accept or change:** ways 1 and 4 for everyone, and way 2 as a setting for whoever wants a hard stop.

- The default is the pull-requests-only rule, the statement, the preview, and the plain sentence that Claude is told to leave Merge to the person and that GitHub can't force it. The required check stays in the ruleset, because it stops an honest mistake, and the docs don't call it proof.
- Way 2 is the one real boundary on offer. As a default it adds a click in a second place to every change and ends "merge and it's live". As a setting it costs nothing to those who don't turn it on.
- Way 3 means a service that somebody runs and every site trusts. Nothing else in Carapace needs one.
- Cheap and worth finding out: an email from Cloudflare each time a version goes live, and Cloudflare's own rollback to an earlier version (in its docs, not tried here). Neither stops a merge. Both sit where the session can't reach, so a merge the person didn't make is seen and undone.

Content can't run code anywhere, at build, in CI or in the browser. So the hard boundary that exists today is between content and code, and a tricked agent that only writes content can't get past it. But an agent that can merge isn't held to content, which is why where the yes sits matters.
