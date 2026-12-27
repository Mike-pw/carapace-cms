# The Carapace guard

A Cloudflare Worker that reviews pull requests for a GitHub app. A change that only touches pages and images in `content/` passes. Anything else is held until the owner says yes.

It is built and tested here. It is not deployed by this repository, and no agent holds its keys. Turning it on is step G3 in `HANDOFF.md`.

## What it answers

| Request | What happens |
| --- | --- |
| `POST /webhook` | Checks GitHub's signature first, 401 if wrong. Answers 202 and then reviews a pull request that was opened, pushed to or reopened. 204 for every other event. |
| `GET /yes?t=…` | The link on a held check. Goes straight to the GitHub sign-in. Shows nothing about the change, and opening it approves nothing. |
| `GET /callback` | Back from the sign-in. Asks GitHub, as the app, what access that person has. With write or admin it sends the browser on to `/review`, because GitHub's code works once and a reload here would fail. Also serves the visit that comes straight from Install. |
| `GET /review?g=…` | The page with the button. Lists the held paths. `g` is sealed after the sign-in and runs out after ten minutes, and until then a reload opens the page again. Opening it approves nothing. |
| `POST /approve` | The button. Posts `success` for that one commit. Its page then goes back to the pull request by itself. Refused from another site, after ten minutes, or once a newer commit is pushed. |
| `GET /`, `GET /style.css` | A front page and the stylesheet. |

## The rules

In `src/classify.ts`, each with a test.

- Passes: a `.mdoc` page, or a `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif` or `.avif` image, inside `content/`.
- Held: anything else, anywhere. That includes `.svg`, dot-files and `content/site.json`.
- A rename counts under both paths.
- A change of 0 files, or of more than 3,000, is held without listing it.

## What it keeps

Nothing. There is no database and no storage binding. The link on a check and the button's grant are encrypted values that carry the repository's number, the pull request's number and the commit, and they run out.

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
