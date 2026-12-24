# Guard spike: a GitHub app as the reviewer (2026-12-23)

**Question:** can a GitHub app with no access to code have the last say on what lands on `main`, and what does setting one up look like, as an app of the owner's own and as one shared app?

**Status:** run on 2026-12-23 with a shared (public) app, `carapace-test`, installed on `carapace-cms` only. It worked end to end. Results are at the bottom. The per-owner flow and a private repository are not tried yet.

This is a spike. It is not part of the package and nothing in the plan depends on it. Why it exists is in `../guardrails-2026-12-23/README.md`: a cloud session acts as the owner, can merge, and can delete a failing workflow run, so a check from GitHub Actions stops a mistake and is not a lock.

## What it tries

1. **The setup flow, both ways.** `create-app.mjs` makes an app by GitHub's app manifest flow, as v1 did.
   - **Per-owner** (no flag, a private app). The owner does both clicks: **Create GitHub App**, then **Install** on one repository. And the app then needs somewhere of theirs to run.
   - **Shared** (`--shared`, a public app). **Create** happens once, by Carapace, and is not part of anyone's install. An owner's whole setup is the **Install** click on an app that already exists. Running the script with `--shared` plays Carapace's part, and the install page it opens afterwards is what an owner would see.
2. **The least access that works.** The app asks for `checks: write` and `pull_requests: read`, and nothing else. It can see what a pull request changes. It can't read or write the repository's code.
3. **The rule.** `review.mjs` posts a check named `carapace-guard`. It passes a change whose files are all under the open folders, and holds any other change, naming the files. `approve.mjs` stands in for the page where the owner signs in and says yes.
4. **Whether `main` can be tied to it.** A ruleset that requires `carapace-guard` from this app only. Test 3 in the guardrails record showed the refusal side with another app. This shows the passing side.

## How to run it

Node 24, no dependencies.

```
node selftest.mjs                       # the token's signature and the rule, no GitHub
node create-app.mjs --dry-run           # print the manifest
node create-app.mjs                     # per-owner app: browser, Create, Install
node create-app.mjs --shared            # shared app: Create is Carapace's one-time step, Install is the owner's
node review.mjs OWNER/REPO 12           # post the verdict on pull request 12
node approve.mjs OWNER/REPO 12          # the owner's yes
```

Credentials are written to `.env.guard-spike.own.json` or `.env.guard-spike.shared.json` in this folder. `.env*` is in the repository's `.gitignore`. Delete the app on GitHub when the spike is done (Settings, Developer settings, GitHub Apps), and delete the file.

## What it leaves out on purpose

- **Somewhere to run.** The scripts run by hand on the owner's computer. A real reviewer needs to run when a pull request opens, with its key where the agent can't read it. That is the open choice: one service Carapace runs, or a Worker of the owner's own.
- **The sign-in.** `approve.mjs` trusts whoever runs it. The real thing is a page that signs the person in with GitHub.
- **Webhooks.** The app takes no events here.

## Results (2026-12-23, the shared app)

**Setup.** `node create-app.mjs --shared` opened the browser. Mike clicked **Create GitHub App**, then **Install** with "Only select repositories" and `carapace-cms`. GitHub sent the browser back to the script's own address with `installation_id`, `setup_action=install` and the `state` the script had put on the install link, and the script finished by itself. Mike: "this was fine, I'm OK with that flow".

- The app is `carapace-test`, id 6371932, owned by `Mike-pw`.
- The permissions GitHub gave it: `{"checks":"write","pull_requests":"read","metadata":"read"}`. `metadata` is added by GitHub to every app.
- For a shared app the **Create** click is Carapace's, once. An owner's setup is the **Install** click alone.

**What the app can and can't do.**

| Tried, as the app | Result |
| --- | --- |
| List the repositories it can see | `200`, `Mike-pw/carapace-cms` and no other |
| Write a file to a throwaway branch | Refused. `403`, "Resource not accessible by integration" |
| Read a file of code | `200`. The repository is public, so anyone can. On a private repository this should be refused, and that is not tried |

| Tried, as the owner | Result |
| --- | --- |
| Post the `carapace-guard` check himself | Refused. `403`, "You must authenticate via a GitHub App." |

**The rule, end to end.** A test branch with a ruleset: pull requests only, and `carapace-guard` required from app 6371932. Two pull requests into it, #30 (adds `content/guard-spike.md`) and #31 (adds `guard-spike.config.js`). Each merge is a call with the owner's sign-in, which is what a cloud session has.

| Step | Result |
| --- | --- |
| Merge #30 before any review | Refused. `405`, "Required status check "carapace-guard" is expected." |
| `review.mjs` on #30 | "content only, passed". Check run `201`, from app `carapace-test` |
| Merge #30 | Merged. `200 OK` |
| `review.mjs` on #31 | "held (guard-spike.config.js)". Check run `201`, conclusion `action_required` |
| Merge #31 while held | Refused. `405`, "Required status check "carapace-guard" is action required." |
| `approve.mjs` on #31 | Check run `201`, conclusion `success` |
| Merge #31 | Merged. `200 OK` |

So the passing side works as the refusing side did in test 3 of the guardrails record: the app's check meets a rule tied to it, a held check blocks the owner's own merge call, and only the app can post that check.

Afterwards the ruleset and the three `test/guard-*` branches were deleted. Pull requests #30 and #31 stay as the record, merged into a test branch that no longer exists. The app is still installed, and its key is in the gitignored file in this folder.

## Where GitHub sends the person after Install

To one address, the app's **Setup URL**. It is a setting of the app, so it is the same for every install. GitHub adds `installation_id` and `setup_action`, and passes through whatever `state` was on the install link. So a shared app sends everyone to one page of Carapace's, and that page can forward on from what `state` says, to the person's new site for one. A per-owner app sends them to the owner's own address. GitHub's docs warn that `installation_id` on that address can be made up by anyone, so the page has to check it.

## Not tried yet

- The per-owner flow (`create-app.mjs` without `--shared`). It is the same two clicks by one person, plus somewhere to run.
- A private repository, where the app should not be able to read code.
- The reviewer running by itself when a pull request opens, and the page where the owner signs in. Both are the Worker.
- Whether a cloud session can get through that sign-in.
