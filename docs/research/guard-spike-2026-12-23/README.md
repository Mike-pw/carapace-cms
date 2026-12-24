# Guard spike: a GitHub app as the reviewer (2026-12-23)

**Question:** can a GitHub app with no access to code have the last say on what lands on `main`, and what does setting one up look like, as an app of the owner's own and as one shared app?

**Status:** scripts written, nothing run against GitHub yet. No app exists. Results go at the bottom of this file.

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

## Results

Not run yet.
