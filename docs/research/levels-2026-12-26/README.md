# How the levels would have treated the pull requests we made (2026-12-26)

Measured before any design was written down, for the plan in `HANDOFF.md`, "After v0.2: levels of change".

## What was asked

The guard knows two kinds of change today: content passes, and anything else is held with one message and one button. The plan sorts changes into four levels by file path. How often would each level have come up in real work?

## How

`fetch.sh` lists the files of every pull request in `Mike-pw/carapace-website` and in one site made by the installer, with `gh api repos/…/pulls/N/files`. `classify.py` gives each file a level by its path and each pull request the highest level among its files. Both read only. The list of files is not kept here.

## What was found

36 pull requests, 218 files. 35 are the website's, 1 is the test site's.

| Highest level in the pull request | Pull requests | What the guard does today | With the levels |
|---|---|---|---|
| 1. Content (pages and images in `content/`) | 14 | Passes | Passes |
| 2. Files that can't run code (CSS, data, fonts, images, text) | 9 | Held | Passes, once the check reads them |
| 3. The site's own code, and file types the table doesn't know | 7 | Held | One click, with what to look at |
| 4. Packages only (`package.json`, the lockfile) | 1 | Held | One click for an update or an established package, once the check can vouch for it |
| 4. Carapace's core | 5 | Held | Refused, with the reason and a better way |

So today 22 of 36 are held, each with the same words. With the levels 23 of 36 pass by themselves, 7 take one click and 6 are at the top level.

The 5 protection changes were: the first import of the site, the CI workflow, getting the site ready for the guard, the Markdoc config for code colours, and a version file. Each was a developer's change, made on purpose.

## What it leaves open

- One site, and its developer's own work. A site run by someone who is not a developer will ask for other things. The numbers say the levels are not heavy-handed for this site, and nothing about anyone else's.
- The table in `classify.py` is a first draft. Step L2 writes the real one, with a test for every file in the starter.
- `public/_redirects` fell under "file types the table doesn't know". It needs a rule of its own (step L5).

---

# Step L0: the eleven measurements (2026-12-26 and 2026-12-27)

Measured before any code for the levels was written. Test branches, pull requests and one ruleset were made on `Mike-pw/guard-test` and removed afterwards (see "What was left behind" at the end). Nothing was merged there. Versions: Astro 7.5.3, `@carapace-cms/astro` 0.1.7, Node 24.

**Nothing found here stops the plan. Six answers adjust it.** They are listed under "What this changes", and Mike agreed them on 2026-12-27.

## 1. The workflow as a stub

**It works, in about 25 lines.** The stub ran on a pull request on `guard-test` and passed. The whole job took 15 to 22 seconds.

The file checks out the change into `change/` and the pull request's base commit into `main/`, sets up Node from `main/.node-version`, runs `npm ci --ignore-scripts` in `main/`, and then runs one command from `main`'s copy of the package against `change/`. In the test that one command was a stand-in shell step (35 lines with it). With a real `carapace ci` command in the package the file is these 25 lines, and nothing in it has a reason to change:

```yaml
name: check
on: pull_request
permissions:
  contents: read
jobs:
  check:
    name: check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          path: change
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.pull_request.base.sha }}
          path: main
      - uses: actions/setup-node@v4
        with:
          node-version-file: main/.node-version
      - run: npm ci --no-audit --no-fund --ignore-scripts
        working-directory: main
      - run: node main/node_modules/@carapace-cms/astro/bin/carapace.js ci --change "$PWD/change"
```

The command that judges the change is `main`'s. The change's own copy of the package is never run as the judge.

## 2. Headers written by the build

**Cloudflare honours them.** A pull request on `guard-test` deleted `public/_headers` and wrote the same lines into `dist/_headers` from an `astro:build:done` hook. The preview sent `x-content-type-options`, `x-frame-options` and a marker header (`x-l0-from-build: yes`) that existed only in the written file. `/_headers` itself answered 404, so the file is not served. Read with `curl -sI` against the preview address.

## 3. The build config as a stub

**It works.** On a copy of the starter:

- `astro.config.mjs` became 2 lines: one import from the package and `export default site(import.meta.url)`. The package's function reads `carapace.settings.json` from the site's root.
- `markdoc.config.mjs` became 1 line that re-exports a module of the package. It has to stay a file: Astro's Markdoc integration takes its config only from `markdoc.config.mjs|js|ts` at the root (Astro docs, looked up through the Astro Docs server).
- The built files were byte for byte the same as before (`diff -r`), and `carapace check` passed.
- `site`, `embeds` and `forms` worked from the settings file (a `frame-src` for the embed host was in the page's policy, and the sitemap was written).
- A plugin that ships in an installed package can be turned on by name. Code colours were turned on that way: the package resolved Prism from the site's root (`createRequire(root).resolve`) and imported it, and the built page had the token classes.

What can't move into the settings file: `legacy`, and a plugin of the site's own (it is code, so it is level 3 wherever it sits). The website also sets `build.inlineStylesheets: 'never'` and uses `@astrojs/sitemap`. Each has to become a default of the package or a named setting before the website can use the stub.

## 4. Files the build loads by itself

Each file was added to a copy of the starter with one line that prints its own name, then `npm run build` was run and the output read.

| Ran | Did not run |
|---|---|
| `postcss.config.cjs`, `postcss.config.mjs`, `postcss.config.js`, `.postcssrc.cjs` | `.postcssrc.json` (data, not code) |
| `markdoc.config.js`, even with `markdoc.config.mjs` present | `markdoc.config.ts` while `.mjs` exists |
| `src/content.config.mjs`, even with the `.ts` present | `astro.config.ts`, `.js`, `.mts`, `.cjs` while `.mjs` exists |
| `src/middleware.ts` | `vite.config.js`, `.mjs`, `.ts` |
| `src/pages/*.js` and `src/pages/*.astro` (already level 3) | `babel.config.js`, `.cjs`, `.babelrc.cjs`, `.swcrc` |
| | `tailwind.config.js`, `.cjs`, `svelte.config.js` |
| | `tsconfig.node.json`, `eslint.config.js`, `prettier.config.js`, `src/env.d.ts` |

`.env` is read: a `PUBLIC_` value and a value with no prefix both reached a page's HTML when a page asked for them. `.browserslistrc` and `.npmrc` are settings with no code in them and were not tried.

**Level 4 by name:** every `postcss.config.*` and `.postcssrc*`, every `markdoc.config.*`, every `astro.config.*`, every `src/content.config.*`, and `.env*`. `src/middleware.*` runs in the build like a page does, so it is level 3 with the build scan of step L6. A name in the "did not run" column still gets its level from the fallback (a file at the root that can run is level 4), because adding a package can make one of them start to run.

## 5. Install scripts in Cloudflare's build

**They run.** A pull request on `guard-test` added `"postinstall": "echo L0-POSTINSTALL-RAN"` to `package.json`. The preview build's log shows `npm clean-install --progress=false`, then `> guard-test@0.0.1 postinstall` and the word. So a change to `scripts` in `package.json` runs in Cloudflare's build of the preview, before anyone has approved anything, with whatever that build can reach. Only `check.yml` passes `--ignore-scripts`.

The same log has a line from npm about packages the site depends on: "2 packages have install scripts not yet covered by allowScripts" (esbuild and workerd). Whether those two ran was not measured.

This is the case steps L4 (a changed build script is refused) and L8 (build with nothing to steal) are for. It is one more reason for L4 to come early.

## 6. `check` from GitHub Actions only

**A ruleset takes it.** `{"context": "check", "integration_id": 15368}` was accepted on a test branch of `guard-test`. With the rule on:

- A commit status named `check`, posted by hand as success with the owner's token, left the pull request blocked.
- The real job from GitHub Actions made the same kind of pull request mergeable.

15368 is the id the API gives for the GitHub Actions app (`gh api apps/github-actions`). No GitHub docs page states the number. The docs describe the field as "The optional integration ID that this status check must originate from."

What it stops is a look-alike status. It doesn't stop a change that rewrites the workflow. The guard does (the workflow is level 4).

## 7. Text from a job to the guard

**It comes through whole.** A step printed `::notice title=…::` and `::warning title=…::` lines. They came back from `GET /repos/{owner}/{repo}/check-runs/{id}/annotations` with the title and the message. A message of 357 characters was not cut.

Read with the owner's token. Not read as the guard's app, because the agent doesn't hold that app's key. By GitHub's docs the call needs Checks read, and the guard already has Checks write to post its own check, so it should need no new permission. Step L4 confirms that on the first deploy.

## 8. What a second `npm ci` adds

**About 5 seconds.** In the stub's run on `guard-test` (9 pages), the install of `main`'s copy took 5 seconds, the install of the change took 5 seconds, and `carapace check` took 2. No cache was used. The job as a whole stayed under 25 seconds, so it is still billed as 1 minute (point 11).

## 9. False alarms

`scan.mjs` in this folder holds the first draft of the patterns. `node scan.mjs selftest` runs made-up values in each format through it (26 of 26 come out as they should: 14 refused, 3 warned, 9 passed). It never prints a key.

**What it was run over:** `starter/`, `packages/`, `apps/` and `docs/` in this repository, `Mike-pw/carapace-website` at `main`, the built starter (2 pages) and the built website (43 pages), and the lines added by all 39 pull requests in the three site repositories (228 files, 6,720 added lines; the 36 counted at the top of this page plus 3 opened since).

**Refusals: 0 hits anywhere.** No key in a known format, no `.env` or key file, no program or archive, no link file, no submodule, no direction mark.

**Warnings:**

| Warning | Hits | What they were |
|---|---|---|
| A long random value given to a name like `key` or `token`, in source | 2 | Both made-up values in tests (`packages/astro/test/build.test.ts`, `apps/guard/test/helpers.ts`) |
| The same, in built pages (first draft) | 43 of 43 pages | Every one was the Cloudflare analytics token, which is public by design. **Noise.** Dropped: built pages are read for keys in a fixed format only |
| A line over 5,000 characters, in source | 0 | |
| The same, in built files (first draft) | 54 | Every built page and stylesheet is minified. **Noise.** Dropped: source files only |
| A test key, a password or card field, a redirect to another host, a hidden site, many pages deleted, a photo with a location | 0 | |
| An image over 500 kB | 0 | The website's largest source image is 430 kB, and its largest built one 200 kB. Over 200 kB: 3 in source, 0 built. Over 100 kB: 7 in source, 2 built |

**The formats, and where each service publishes its own.** Read on 2026-12-27. Quotes passed through a summarising reader, so read the page again before printing any of them.

| Service | Refused | Published at | Passes |
|---|---|---|---|
| GitHub | `ghp_`, `gho_`, `ghu_`, `ghr_` and 36 characters. `ghs_` with no fixed length (it changes shape from 2026-04-27). `github_pat_` (no length is published) | docs.github.com, "About authentication to GitHub", and github.blog, "Behind GitHub's new authentication token formats" | `YOUR-TOKEN` |
| Stripe | `sk_live_`, `rk_live_`, `sk_org_live_`, `whsec_` | docs.stripe.com/keys and /webhooks. No length is published | `pk_live_` and `pk_test_` ("safe to expose"). `sk_live_...`, `sk_test_123`. A real `sk_test_` key is a warning |
| AWS | `AKIA` and `ASIA` with 16 more characters | IAM User Guide, "IAM identifiers" | `AKIAIOSFODNN7EXAMPLE` and anything ending `EXAMPLE` |
| Cloudflare | `cfk_`, `cfut_`, `cfat_`, `cfoat_`, `cfast_` with 40 or more characters | developers.cloudflare.com, "Token formats", and its blog of 2026-04-14 | No example is published |
| Slack | `xoxb-`, `xoxp-`, `xapp-`, `xwfp-`, `xoxe-` and the rotating forms. A webhook address | docs.slack.dev, "Tokens", "Token rotation", "Incoming webhooks" | `xoxp-111-222-333-d6bc76…`, and the webhook with `T00000000/B00000000/XXXX…` |
| A private key | A `-----BEGIN … PRIVATE KEY-----` line followed by a key | RFC 7468, OpenSSL's `pem.h`, OpenSSH's `sshkey.c`, RFC 4880 | The line with no key after it, as a how-to page prints it |
| Direction marks | U+202A to U+202E and U+2066 to U+2069, in a code file | The Trojan Source paper, table 1, and Rust's advisory for CVE-2021-42574 | U+200E, U+200F and U+061C are not in the list. In a content file the nine are a warning, since Arabic and Hebrew text can use them |

**What can't be a refusal:**

- **A Google API key (`AIza…`).** Google's own Firebase docs say these keys "are OK to include in code or checked-in config files". A Maps key in a page is normal too. So it is a warning that names the key and says to restrict it. `GOCSPX-` (an OAuth secret) appears in no Google doc, so it is a warning as well.
- **A Cloudflare token made before April 2026**, and an AWS secret key on its own. Neither has a prefix. Each is 40 ordinary characters, so only the "long random value" warning can see one.

**Photos.** A JPEG with a made-up location and camera name was put in `content/` and in `public/`, and the site was built.

| Where | In the built site | Location still in it |
|---|---|---|
| `content/`, either way it is written | The `.webp` the page uses | No. The build strips it |
| `content/`, written as `![](./photo.jpg)` | The original `.jpg` is also left in `dist/_astro/`, with a hashed name no page links to | **Yes** |
| `public/` | Copied as it is | **Yes** |

The website draws its photos with the image block and has no original in its built files. So the warning is for a JPEG under `public/`, and for an original left in `dist/_astro/`. The second is better fixed than warned about: the package can delete or strip originals no page uses.

## 10. GitHub's free checks from `harden`

`carapace harden` uses the owner's `gh` sign-in. Its scopes on Mike's machine are `repo`, `workflow`, `gist` and `read:org`.

**On a public repository, both work** (tried on `guard-test`, and put back):

- `PUT /repos/{owner}/{repo}/vulnerability-alerts` answered 204, and `GET` then answered 204 (on). `DELETE` answered 204, and `GET` answered 404 (off), as before the test.
- `GET /repos/{owner}/{repo}` shows `security_and_analysis` to an admin. On `guard-test` and on the website it reads `secret_scanning: enabled` and `secret_scanning_push_protection: enabled`, which nobody turned on by hand. `PATCH` on the same address can change them.

**On a private repository: from the docs only.** The agent has no private repository it may change. GitHub's plans page lists Dependabot alerts under GitHub Free with no split by visibility, and the same `PUT` is the call. Secret scanning on a private repository is sold with GitHub Team or Enterprise, so on a free private repository `harden` can only say that it is not on. `harden` has to treat a refusal as a line of advice, as step L3 already says.

## 11. A check that can't run

**How long.** The check's job on GitHub, from the last 40 runs of each repository: the website averages 26 to 27 seconds (longest 48), `guard-test` 23 seconds (longest 31). `carapace check` alone takes 2.1 seconds on the website's 43 pages.

**What that allows.** GitHub Actions is free on a public repository. On a private one, GitHub's billing docs now give the free amount in money: 12 US dollars a month on GitHub Free, and a standard Linux runner costs $0.006 a minute, which is 2,000 minutes. Each job is rounded up to a whole minute. So a private site gets about 2,000 runs of the check a month. At 4 runs for a pull request (3 pushes and the build on `main`) that is about 500 pull requests a month. With no payment method "usage is blocked" once the amount is used, until the next billing cycle.

**What a pull request shows when Actions is off.** Tried on `guard-test`: Actions was switched off (`PUT /repos/{owner}/{repo}/actions/permissions`, `enabled: false`), a commit was pushed to a pull request whose rule required `check` from GitHub Actions, and Actions was switched back on.

- The commit got no `check` at all. Cloudflare's build still ran and passed. The pull request's state was `BLOCKED`.
- Switching Actions back on did **not** start the check for that commit. The pull request stayed blocked until a new commit was pushed, and then it passed.
- GitHub's words, from its page on troubleshooting required status checks: the check shows as "Expected" with "Waiting for status to be reported". The merge box itself was not read in a browser (the browser at hand was signed out).
- The switch is under Settings, Actions, General, "Actions permissions".

For the docs page: "check: Expected, waiting for status to be reported" means the check never ran. Turn Actions on (or wait for next month's free amount, or add a payment method), then push any commit or close and reopen the pull request.

## What this changes

**Mike agreed all six on 2026-12-27 ("LGTM").** The spec's table of default checks and steps L2 and L5 in `HANDOFF.md` now hold them. None is built yet.

1. **A Google key is a warning, not a refusal.** The spec's table lists it under "Refused". Google says some of its keys belong in a page.
2. **The "long random value" and "long line" warnings read source files only.** On built pages each fired on every page.
3. **A private key is refused only with a key after its header.** A header alone is what a how-to page prints.
4. **Direction marks are refused in a code file and warned about in content.** The spec's table says "characters that make code read differently", so this is the same rule, said more exactly.
5. **The build should not leave an original photo in the built site.** Found by the photo test. It is a fix in the package, and until then a warning.
6. **`middleware`, `postcss`, `markdoc` and `content.config` files join the level table by name** (point 4), and `protect-main.json` can require `check` from GitHub Actions (point 6), so step L5 point 8 goes ahead.

Also worth knowing: Cloudflare's preview build runs a changed `postinstall` before anyone approves it (point 5). Nothing in the free guard can stop that. Step L4 refuses the change, and step L8 is what removes the risk.

## What was left behind

Nothing. On `Mike-pw/guard-test`: pull requests #11 to #14 are closed and were never merged, the four `l0-` branches are deleted, the test ruleset is deleted, Actions is on with all actions allowed, and Dependabot alerts are off, all as before. The repository's own ruleset ("Carapace: guard"), its 3 older open pull requests and `main` were not touched. The preview deployments those four pull requests made in Cloudflare are still listed there.
