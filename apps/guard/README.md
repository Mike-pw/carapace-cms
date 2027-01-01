# The Carapace guard

A Cloudflare Worker that reviews pull requests for a GitHub app. A change that only touches the site's content waits for the site's own check and then passes, or is held when search engines can lose something by it. The site's own files are held until the owner says yes. A change to Carapace's core is refused.

It is built and tested here. It is not deployed by this repository, and no agent holds its keys. It is deployed by hand, and `docs/guard-deploy.md` says how.

## What it answers

| Request | What happens |
| --- | --- |
| `POST /webhook` | Checks GitHub's signature first, 401 if wrong. Answers 202 and then reviews a pull request that was opened, pushed to or reopened, or pointed at another branch. 204 for every other event. |
| `POST /proof` | The site's own check saying it passed, with a token GitHub signed for that run and codes for what search engines can lose. 401 unless GitHub signed the token for this guard, from a `pull_request` run of `check.yml`. A content change then passes, or is held with the codes' sentences. Any other change is left as the webhook answered it. |
| `GET /proof` | A page that says the change is waiting for the site's check. The waiting check links to it, and the check reads the guard's address from that link. |
| `GET /yes?t=…` | The link on a held check. Goes straight to the GitHub sign-in. Shows nothing about the change, and opening it approves nothing. |
| `GET /callback` | Back from the sign-in. Asks GitHub, as the app, what access that person has. With admin it sends the browser on to `/review`, because GitHub's code works once and a reload here would fail. Also serves the visit that comes straight from Install. |
| `GET /review?g=…` | The page with the button. Lists the held paths under the kind of file each is, with what that kind decides and what to look at. When more than one kind is held, or more than one thing search engines can lose, each gets a page of its own with its files folded away, and the button is on the last. Which page is showing is sealed into `g`, so nothing is kept and no script runs. A change to Carapace's core gets the same list and no button. `g` is sealed after the sign-in and runs out after ten minutes, and until then a reload opens the page again. Opening it approves nothing. |
| `POST /approve` | The button. Lists the files again, and posts `success` for that one commit unless the change is one no yes can pass. Its page then goes back to the pull request by itself. Refused from another site, after ten minutes, or once a newer commit is pushed. |
| `GET /`, `GET /style.css` | A front page and the stylesheet. |

## The rules

In `src/classify.ts`, each with a test.

- A change takes the highest level among its files. The table from path to level is `packages/astro/src/levels.ts`, which the package's own `check` reads too. The guard imports the file itself, and it imports nothing.
- A change that would pass waits ("Waiting for the check") until the site's check proves it passed (`src/proof.ts`). From a fork it is held for the owner, since a fork's run gets no token.
- Level 1 passes ("Content only"): a `.mdoc` page, or a `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif` or `.avif` image, inside `content/`.
- Level 2 passes the same way ("Nothing that runs"): the site's name and menu, the theme's named values, fonts and pictures for the design, data files, files served as they are, and notes. The site's check reads each one.
- Level 3 is held ("Needs your OK"), with a link to the page with the button: the settings file, CSS rules, the layout, the site's own blocks and code, `public/_redirects`, and `package.json`.
- Level 4 is refused ("Not allowed"): the check fails, and it has no link. That is `.github/`, the build's config, the host's files, `scripts/`, the instructions agents read, and code or a hidden file at the top of the repository.
- The check's text names the kinds of file and what each decides, from the table. It never names a file of the change.
- A change that touches `package.json` or a lockfile gets the button only when the job named `check`, from GitHub Actions' own app, passed on that commit. This is the one thing the guard reads besides paths: a job's result.
- A rename counts under both paths.
- A change of 0 files is held without listing it. A change of more than 3,000 is refused without listing it ("Too big to check"), because a file of the core could be among the ones GitHub leaves out.

## What it keeps

Nothing. There is no database and no storage binding. After a sign-in the person's own browser holds one cookie for 15 minutes, `__Host-who`, with their GitHub login and account number encrypted in it, so the next approval doesn't ask GitHub to sign them in again. The link on a check and the button's grant are encrypted values that carry the repository's number, the pull request's number and the commit, and they run out.

The token at `/proof` names the repository, the pull request and the login that started the run. The guard reads the repository, the pull request's number and the commit from it, and drops it with the answer. GitHub's public keys are held in memory while the Worker is warm.

## What it logs

`src/log.ts` is the only file that touches the console, and a test fails if another does. A line holds four things: the kind of event, the installation's number, the outcome and the time taken. No payload, token, title, file path or name. `wrangler.jsonc` turns off invocation logs and strips query strings.

## Secrets

Six, set with `wrangler secret put` by whoever deploys it: `APP_ID`, `PRIVATE_KEY` (PKCS#8), `WEBHOOK_SECRET`, `CLIENT_ID`, `CLIENT_SECRET`, `STATE_SECRET`. With one missing, every request but the front page and the stylesheet gets 503.

## Commands

```
pnpm --filter guard typecheck
pnpm --filter guard test
```

The tests use no network. `test/fixtures/` holds seven webhook bodies recorded in step G1, with the names and numbers replaced.
