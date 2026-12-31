# Deploying the Carapace guard

For whoever runs the guard: Mike for the hosted one, or anyone running a copy of their own. It covers a deploy of new code, and a first setup from nothing.

Three rules hold for both.

- **A person deploys it, by hand.** No agent holds the deploy sign-in, the app's private key or any of the six secrets, and no agent is connected to the guard's Cloudflare account.
- **The Cloudflare account holds nothing else.** Whoever can deploy to a Worker can read its secrets.
- **A secret is typed into `wrangler secret put`, never pasted into a chat, a file in the repo or a shell history.**

## Deploying new code

When a pull request that changes `apps/guard/` has been merged.

```sh
git checkout main
git pull
pnpm install
pnpm --filter guard typecheck
pnpm --filter guard test
cd apps/guard
npx wrangler deploy
```

`npx wrangler whoami` first, if you use more than one Cloudflare account. It has to name the guard's account, not your own.

Then see that it answers. The first four lines below were what the live guard gave on 2026-12-26.

```sh
curl -s -o /dev/null -w "%{http_code}\n" https://carapace-guard.carapace.workers.dev/           # 200
curl -s -o /dev/null -w "%{http_code}\n" https://carapace-guard.carapace.workers.dev/style.css  # 200
curl -s -o /dev/null -w "%{http_code}\n" https://carapace-guard.carapace.workers.dev/yes        # 400, a link with no token
curl -s -o /dev/null -w "%{http_code}\n" -X POST -d '{}' https://carapace-guard.carapace.workers.dev/webhook  # 401, no signature
curl -s -o /dev/null -w "%{http_code}\n" -X POST -d '{"token":"x","search":[]}' https://carapace-guard.carapace.workers.dev/proof  # 401, not a token GitHub signed
```

A `503` on the last two means a secret is missing. The front page and the stylesheet answer without them, so a `200` there proves little.

Last, on a test repository with the app installed: open a pull request that changes one page, and see the `carapace-guard` check pass within a few seconds.

A deploy doesn't change the secrets, the app or anyone's rule.

## First setup

### 1. The Cloudflare account

A new account, used for the guard only. Sign `wrangler` in to it with `npx wrangler login`, and check with `npx wrangler whoami`.

### 2. A first deploy, to get the address

```sh
cd apps/guard
npx wrangler deploy
```

It prints the Worker's address, `https://carapace-guard.<account>.workers.dev`. Every request but the front page answers `503` until the secrets are set.

### 3. The GitHub app

Under the organisation's settings, **Developer settings**, **GitHub Apps**, **New GitHub App**. These are the settings that worked on 2026-12-24.

| Setting | Value |
| --- | --- |
| Callback URL | `https://<the address>/callback` |
| Request user authorization (OAuth) during installation | On |
| Expire user authorization tokens | On |
| Webhook URL | `https://<the address>/webhook` |
| Webhook secret | A long random value. Keep it for step 4 |
| Repository permissions | Checks: read and write. Pull requests: read. Metadata: read (GitHub adds it) |
| Subscribe to events | Pull request |
| Where can this app be installed | Any account |

After creating it: note the **App ID** and the **Client ID**, generate a **client secret**, and generate a **private key**, which downloads as a `.pem` file.

### 4. The six secrets

GitHub's key is in PKCS#1 form and the guard reads PKCS#8, so convert it once.

```sh
openssl pkcs8 -topk8 -inform PEM -outform PEM -nocrypt -in downloaded-key.pem -out guard-key.pkcs8.pem
```

Then set each secret. `wrangler` asks for the value, so it never lands in your shell history.

```sh
cd apps/guard
npx wrangler secret put APP_ID
npx wrangler secret put CLIENT_ID
npx wrangler secret put CLIENT_SECRET
npx wrangler secret put WEBHOOK_SECRET
npx wrangler secret put STATE_SECRET
npx wrangler secret put PRIVATE_KEY < guard-key.pkcs8.pem
```

`STATE_SECRET` is the guard's own, for the links and forms it seals. Make it with `openssl rand -base64 48`.

Delete both key files from your computer when the last command has run. GitHub can make a new key at any time.

### 5. See that it works

Run the `curl` lines from "Deploying new code". Then install the app on one test repository, and open two pull requests: one that changes a page, which should say "Waiting for the check" and pass once the check named `check` has, and one that changes `carapace.settings.json`, which should be held with a link to approve. A change to `astro.config.mjs` is refused with no link, because that file is part of Carapace's core.

### 6. If the app's number is not the hosted one

`carapace harden` writes a rule that takes the check from app `6386376`, the hosted guard. For a copy of your own, pass yours: `npx carapace harden --app-id <your App ID>`.

## Changing a secret

`npx wrangler secret put <NAME>` again. It takes effect at once, with no deploy.

- A new `STATE_SECRET` makes every link on an open check stop working. A new push to each pull request makes a fresh one.
- A new `WEBHOOK_SECRET` has to be set in the app's settings on GitHub at the same moment, or deliveries are refused with `401`.

## What is kept and logged

Nothing is kept. The logs hold four values a line. `apps/guard/README.md` has both lists, and `wrangler.jsonc` is where invocation logs are turned off and query strings stripped. Don't turn either back on: the addresses of `/yes` and `/callback` carry a sealed token and a sign-in code.

## Not written down yet

- A deploy token scoped to this one Worker. The hosted guard was deployed with `wrangler login`, which can't be narrowed.
- What to do when GitHub was down as a pull request opened. No check is posted, and a new push is the only way to ask again.
