# Carapace handoff (2026-12-22)

For the agent picking this up. Read this whole file first, then the parts of `SPEC.md` each step names. v0.1 is built (steps 1 to 9). Start at the first step of “The plan: v0.2” that isn’t marked done. Last updated 2026-12-23.

## What this is

Carapace is an AI-native CMS: no server, no database, no admin. Content is Markdoc in git, Astro builds plain HTML, and guardrails (a content grammar, checks, instructions for agents) keep agent edits safe. `SPEC.md` is the full design and the source of truth. Where this file and the spec disagree, the spec wins.

## Decisions already made (don't reopen without Mike)

- **Built on Astro 7** (not 6: 7 is current and `@astrojs/markdoc` 2.x requires it) as one integration plus a starter, not a custom core and not Next.js.
- **Content is Markdoc only** (`.mdoc`, no plain `.md`): Markdown for prose, Markdoc tags for blocks. No raw HTML in content. It lives in a top-level `content/` folder, not `src/content/`.
- **The core set is 9 blocks plus 4 semantic tags:** `section`, `grid`, `stack`, `card`, `media`, `callout`, `button` (added 2026-12-24, in `0.1.1`), `icon`, `form`, plus `figure`, `details`, `aside`, `table`. Everything else is an add-on. (`table` joined on 2026-12-23. Its registry entry lands in step 5.)
- **The registry is the whole grammar** (2026-12-23). Anything not in it fails validation. No `if` or `else`, no variables, no functions, no `partial` in v0.1, no `class` or `id` annotations. `table` stays, because Markdoc has no pipe tables.
- **Iframes** (2026-12-23) are rejected unless `sandbox` and `title` are set, `loading="lazy"`, and the `src` host is on the embed list. The list holds exact hosts, and an entry never covers its subdomains. It defaults to `www.youtube-nocookie.com` and `player.vimeo.com`, can be set in config, and is the one source for the CSP `frame-src`. A wildcard entry (`*.example.com`) can come later, written out explicitly.
- **Icons are Lucide**, inline SVG at build time, only the icons used, no JS. An unknown name fails with the closest match (2026-12-23).
- **Forms are named in config, never in content** (`{% form name="contact" %}`, endpoint in `carapace({ forms })`). v0.1 ships no backend (2026-12-23).
- **Embeds get fixed attributes per host**, never set by authors: the sandbox, `allow` and `referrerpolicy` in `packages/astro/src/embeds.ts` (2026-12-23).
- **`media` resolves a file next to the page** through Astro's image pipeline, the same way `![alt](./file.png)` does (2026-12-23, built in step 4). Until then the schema refuses a relative `src` on `media`.
- **One block registry** generates the Markdoc schema, the validator, the agent docs and the preview gallery.
- **Static only by default.** A page can opt into server rendering, and `check` lists every one that does.
- **Strict CSP** (hash-based, `strict-dynamic`, `object-src 'none'`, `base-uri 'none'`), also written as a real header by the host adapter. View transitions off. A minimal CSP ships in v0.1, in step 6 (2026-12-23): Astro 7's built-in CSP plus `object-src 'none'`, `base-uri 'none'` and `frame-src` from the embed list, as a `<meta>` tag. The real header waits for a later step. It starts now so every block is built under the CSP from day one.
- **Reuse, don't rebuild:** official Astro integrations and proven libraries first (see the spec's table).
- **Agent tooling:** Chrome DevTools MCP and Astro Docs MCP preconfigured; Playwright powers `carapace inspect --browsers all` only (for Firefox and WebKit), not as an MCP server.
- **Images** live in the repo by default, optimised by Astro, with a size limit; image adapters (Cloudinary, R2, Cloudflare Images) are add-ons. Alt text is required at build and written by agents, never generated during the build.
- **Naming:** project "Carapace", tagline "the AI-native CMS. No server. No database. No admin." Front door: the Get started page and the `carapace-starter` template repo. Two front doors (decided 2026-12-23, replacing “no installer”): the browser path on the Get started page, and `npm create carapace` in v0.2, which uses the person’s `gh` sign-in and never its own OAuth app. Until then the terminal path is Astro’s own `npm create astro -- --template`. Packages under the `@carapace-cms` scope: `@carapace-cms/astro` (integration, with the `astro-integration` keyword), `@carapace-cms/recommended`, `@carapace-cms/skills`, `@carapace-cms/inspect`.
- **TypeScript**, compiled before publish.
- **Existing Astro sites adopt gradually:** content rules apply only in Carapace's `content/` folder; site-wide checks start in warn mode.
- **One monorepo** (pnpm workspaces) for the framework: `packages/`, `starter/` and `apps/guard`. The website left on 2026-12-24 for its own repo, `Mike-pw/carapace-website`, which installs the package from npm. CI here packs the package and builds a fresh site, the starter and the website's repo on it.
- **Don't touch the `carapace` repo.** It built carapace-cms.com on v1 (`carapace-cms@1.25.0` on npm) until the domain moved to `apps/website` on 2026-12-23. It gets archived with the rest of v1 ("Retiring v1"), on Mike's go-ahead.
- **v1 kept** as tag `v1` and branch `v1.x` (done 2026-12-22); `main` starts fresh with one ordinary commit, no force push.
- **Audience: non-technical people who build a site from scratch and keep changing it**, with no developer in the loop. Performance, accessibility, security and CSP come along for the ride. Comparisons are honest about who should choose something else.
- **Changed 2026-12-24, and it replaces the next line where they differ:** the main way in is the person clicking Deploy to Cloudflare themselves. Claude in Chrome filling in the form is an optional extra. After the deploy the person picks any coding agent that can make changes on GitHub, or none. Carapace builds no repository access of its own, and the pitch names no one AI (Mike: "keep it agnostic and say any tool, bring your own").
- **Getting started runs in the browser, nothing installed:** the Get started page (install Claude in Chrome, then one button that opens Claude with a short prompt), Claude walks the person through Cloudflare's Deploy form (creates their repo and hosting from the public `carapace-starter`), then checks whether it can push to the new repo. If it can, the same chat asks what the site is for and builds it. The new site's **Build it with Claude** link (`claude.ai/code?prompt=…&repositories=owner/repo`) is the fallback. People sign in to their own accounts; agents never hold credentials. Run end to end on 2026-12-22, and from nothing to a five-page site on 2026-12-23.
- **Not tied to a vendor** (2026-12-23): every path works without Claude. A paid Claude plan is needed only for the guided install (Claude in Chrome) and for changing the site by asking Claude (Claude Code on the web). The site says so wherever it names a plan, and `/docs/any-agent/` has the other paths. Guides for the other main coding tools come in v0.3, each tested end to end.
- **Building and changing happen through an agent**, Claude on the web first: one screen of `AGENTS.md` and the short guides it points to, committed in `.claude/skills/`, `CLAUDE.md` imports `AGENTS.md`, a `SessionStart` hook runs `npm install`, branch protection on `main` is required (the person turns it on: Claude in Chrome, `npx carapace harden` or the manual import; Claude on the web can’t, because its GitHub app has Administration as read only), and an independent agent in GitHub Actions checks every PR's preview with Chrome DevTools MCP.
- **Hosts are options:** Cloudflare Workers with static assets by default (not Pages: the Deploy button only supports Workers; previews, real headers), GitHub Pages as the no-extra-account option (public repos only on the free plan).
- **Decided after v0.1 (2026-12-23):** one package, no `core` split yet; the `Accept: text/markdown` Worker is a per-host add-on; the starter's source moves into a folder of this repo, copied out to `carapace-starter` on release; the website stays here for now; front doors are built easy to hard, the browser path before `npm create carapace`; Mike owns the npm names; v1 is retired after the domain moves; a missing redirect is a `check` error, from a committed address list, and `new-page` offers to merge a close match and redirect it. The spec has each one.
- **Decided after the first from-scratch test (2026-12-23):** behaviours are built in v0.2 and an agent may add one, with the person's Merge as the yes and a statement from `check` on the pull request saying what the script can do; v1's small scripts (toggle, select-group, filter, counter and the rest) come across first as built-in behaviours, with a number and sums added, so most requests need no new script; the set stays small, and a piece is added only when a real build needed it and the others can't make it; what guards a script is hard checks (lint, the browser's policy, a run in a real browser in CI), never a person reading code or one agent reviewing another; the setup chat stays and builds the site when it can push, and offers a few example kinds of site; few questions, asked together, in place of one at a time; guidelines first, meaning one screen of `AGENTS.md` and short guides in place of a library of skills; lists of things get a folder and a schema; every file is the site's own, generated, or Carapace's, and `AGENTS.md` says which; the template repo `Mike-pw/carapace-starter` may be changed by pull request (a site copied from it is its owner's own, and is never touched). The spec has each one, and a list headed "Proposed, waiting on Mike" for what goes past his words.
- **The safe way is the default, never a wall** (Mike, 2026-12-23). Content stays strict. The site around it is an Astro site, and nothing simple in Astro is closed off. Something outside the checked path is allowed, named by `check` and on the statement. If a step's design would make something obvious impossible, that is rule 5: stop and say so. Also from that day: forms get a step of their own, and structured data is written by the build, never by hand. Server code is Astro's, off by default and not part of the core. An agent may add a block or a build-time package, and a framework island is Astro's and off by default. One version number for every package. The script budget is a setting with defaults.
- **Three places, one source** (Mike, 2026-12-23: "We need the starter people clone and our own site uses it, not two separate sources of truth"). What every site wants is in the package: the blocks, the checks, the default layout and the block styles (step 11b). What a new site needs on day one is `starter/` in this repo, and the Deploy button points at that folder (step 13), so `carapace-starter` is retired. Our own site moves to a new repo, `carapace-website`, made from the starter and on the package from npm (step 13b). This replaces "copied out to `carapace-starter` on release" and "the website stays here for now" in the bullet two above. The spec has the table ("Three places, one source").
- **Every common ask has a road and a check** (Mike, 2026-12-23: "I want to have the less technical folks still be able to essentially do anything they want with agent, safely, securely and efficiently"). That is the test for what goes in the plan, and the table of asks is in "The plan: v0.2". A cut to v0.2 was proposed the same day (pull request #37: park redirects, lists, behaviours, the statement and `carapace upgrade`) and not taken. Mike: "astro does it all is different than, do it all with an agent and it makes sure the site is how it needs to be built behind the scenes", and "I'm fine with it getting a little involved". Don't propose it again.
- **The Carapace guard comes after 0.2, as an option** (Mike, 2026-12-23): one shared GitHub app as the reviewer, with nothing sensitive in logs. Free protects, on any number of sites. Pro adds flexibility later and is priced by sites ("Carapace always protects, and the extras are the money"). Steps G1 and G2 can run beside 0.2 ("let's fold it into the plan and get this going"). Its Worker's code is open source and free, like the package and the starter. Self-hosting gets a docs guide and nothing more. 0.2 itself is unchanged, and no app is built in it. Spec, "The Carapace guard". Plan, "After v0.2: the Carapace guard".
- **Separate from Performant.** This is Mike's personal project: personal repo, no links to Performant or its repos.

## Where things stand (2026-12-23)

**v0.1 is built** (steps 1 to 9, pull requests #2 to #18). The goal held: a page that uses a tag or attribute outside the registry fails `carapace check` and the build with the file, the exact line and a fix line, and a page inside the registry builds to plain HTML. `@carapace-cms/astro` `0.1.0` is on npm since 2026-12-24 (Mike's own publish, from commit `4d76cf8`). carapace-cms.com runs on the v2 website since 2026-12-23 (see "Going live"). The starter people deploy is still the hand-written test starter, and moves onto the package in v0.2. Step 9's pull request lists everything that turned out different from the spec. Each of those is already written into the spec.

**Built and passing**

- `main` is the v2 monorepo: `packages/astro` (`@carapace-cms/astro`, the integration and the `carapace` command), `starter/`, `apps/guard`, `scripts/pack-smoke.mjs` and CI. CI runs `pnpm typecheck`, `pnpm build`, `pnpm test` and `pnpm test:install`, then builds the starter and `carapace-website` on the packed package with plain `carapace check`.
- Nothing from v1 is left on `main` or in the local folder. v1 is tag `v1` and branch `v1.x`, matching `carapace-cms@1.25.0` on npm. Its secrets files are in `~/carapace-v1-secrets/`, outside any repo.
- The getting-started flow was run end to end on 2026-12-22, and from nothing to a five-page site on 2026-12-23 (spec, Getting started). It uses a hand-written test starter at `github.com/Mike-pw/carapace-starter` and the page at carapace-cms.com/get-started/.

- Steps 1 to 5 of the plan are merged (pull requests #2 to #5 and #7; #7 and the website's #6 reached `main` through #8). `pnpm test` builds the fixture site in `packages/astro/test/fixtures/basic/`, which uses all 12 blocks, and checks the exact HTML of each. The Markdoc tag schemas are generated from the block registry in `packages/astro/src/registry/`, and each block renders through its file in `packages/astro/components/`. Pages come from `content/` through an injected route. `carapace check` reports every problem in `content/` with its file, line and fix. The v2 website is in `apps/website`: 31 pages in `content/`, one layout, one stylesheet, and a temporary preview at https://carapace-v2-preview.mknoel88.workers.dev (deployed by hand with `npx wrangler@4 deploy` from `apps/website`).

**Step 6, in pull request #10** (2026-12-23). A build runs the content check before Astro reads anything, then checks every built page against the allow-list (`packages/astro/src/check/html.ts`), and every page carries Astro's CSP with `frame-src` written from the embed list. The embed list is `carapace({ embeds })`, and `carapace check` reads it from the site's Astro config. Both default hosts were played in Chrome from a built page.

**Step 6 follow-up, in pull request #12** (2026-12-23). Mike's three decisions on what step 6 left open, plus one more.

- **`carapace check` builds the site.** After the content check passes, it runs `astro build` with the site's own Astro into a temporary folder and checks the built pages. `--no-build` checks the content only. The build writes its result to a file named by the `CARAPACE_CHECK_RESULT` variable in place of stopping, which is how the command gets the problems as data.
- **The legacy list.** `carapace({ legacy: ['src/pages/old/**'] })` keeps listed hand-written pages out of the built-HTML check and takes the CSP meta tag out of them. `check` warns for each one on every run. A page in `content/` can't be listed. Nothing turns the checks off for a whole site.
- **JSON-LD passes as data.** `<script type="application/ld+json">` with valid JSON, no `src`, and no `</script` or `<!--` inside. Every other script still needs a hash.
- **Two gaps in `check` are closed.** A form the config doesn't name, and a file next to the page that isn't there (in `media`, a Markdown image, or the metadata's `image`), each with its line and a fix.

**Step 7, in pull request #13** (2026-12-23). The plugin interface, with the four parts v0.1 needs.

- **`carapace({ plugins: [...] })` is the one place a site lists its plugins.** The Markdoc preset and the pages collection read the list from there (`shareSettings` and `sharedSettings` in `packages/astro/src/settings.ts`), so `markdoc.config.mjs` and `src/content.config.ts` are the same two lines on every site.
- **A plugin is `{ name, schema, components, check }`** (`packages/astro/src/plugin.ts`). `schema` adds metadata fields, each `{ type, description, required, values, example }`. `components` adds blocks, each a registry entry plus `component`, the `.astro` file. `check(site)` returns problems.
- **Carapace's own rules are built-in plugins** that run first: `carapace:blocks` (`src/blocks.ts`), and `carapace:content`, `carapace:format`, `carapace:version` (step 8) and `carapace:allow-list` (`src/check/builtin.ts`). The check on the built pages returns the same problem shape as every other check now.
- **`check` runs twice**, before the build on the content and after it on the built pages (`site.built`). A problem said the first time isn't printed again.
- The fixture is `test/fixtures/plugin/`: one field (`owner`), one block (`pullquote`) and one check, all three seen in a real build. `test/fixtures/plugin-error/` has a plugin whose check stops the build. `pnpm test:install` builds a site with a plugin from the packed package.
- The spec left four things open (how the list reaches the other config files, what a field looks like, what a block needs, what `check` gets). Mike confirmed all four on 2026-12-23. His additions are in the step 7 follow-up: a plugin's examples have to work (`packages/astro/src/check/examples.ts`, a config error), Carapace's own examples are tested the same way, and `astro.config.mjs` stays a protected file because adding a plugin is code.

**Step 8, in pull request #16** (2026-12-23). `carapace format` and the version file.

- **`carapace format [--root]`** rewrites each page in `content/` with `Markdoc.format`, behind the guard below in the plan (`src/format.ts`). It prints each page it rewrote, and each it left alone with the line, the reason and a fix, and exits 1 when it left one alone.
- **Two built-in checks** in `src/check/builtin.ts`. `carapace:format` reports an unformatted page at the first line that differs, with `Run carapace format.`, or the guard's own message when formatting would change the page. `carapace:version` fails when `.carapace-version` is missing or holds no version. Both run before the build only, so the build refuses what they refuse.
- **The guard catches more than the three cases found first.** The formatter also drops the backslash in `\-`, `\*`, `\_` and `\[`. Comparing the trees catches all of them, so the rule held as written.
- **One refusal is said once.** A tag shown as text with a backslash (`\{% card %}`) was already refused by the content check as a tag left in the text, with the same backticks fix, so `carapace:format` leaves it to that check. `carapace format` still names it.
- **Every site in the tests has a `.carapace-version`** holding the package's version (`0.1.0` since #19), and so does the website, in its own repo since 2026-12-24. `test/format.test.ts` formats every fixture page twice. The embeds fixture's page and the smoke site's page were the only ones that changed: their long `media` tags now wrap one attribute to a line.
- **Not built:** comparing `.carapace-version` with the installed package. That is `carapace upgrade` and "migrations pending", in v0.2.

**Step 9, in pull request #18** (2026-12-23). v0.1 closed out.

- **CI runs plain `carapace check` on the website**, in the `website` job, which checks out `carapace-website` and installs this repo's packed package: the content, then a build and the built pages. Nothing in this repo tells an agent to pass `--no-build` (there is no `AGENTS.md` or `CLAUDE.md` here yet; they come with the agent layer).
- **`pnpm test:install` fails when the tarball holds anything but** `bin`, `dist`, `components`, `routes`, `layouts`, `README.md`, `LICENSE` and `package.json`, and when one of those three files is missing. It tests the rule itself on a bad list first. pnpm copies the root `LICENSE` into the package when it packs.
- **No source maps in the package.** They pointed at `src/`, which doesn't ship, and every site build printed 13 Vite warnings about it. `packages/astro/tsconfig.json` sets `sourceMap: false`.
- The two READMEs, the spec's roadmap row and the website's status lines say v0.1 is built.
- **The brand kit is in `carapace-website`, in `brand/`** (moved there 2026-12-24; it was in this repo from 2026-12-23). This repo keeps only the two logo files its README shows, in `.github/assets/`. What was written when it was here: **The brand kit is in `brand/`** (2026-12-23): the mark, wordmark, lockups, avatars, favicon files and share image, with a README that says where each goes. The website uses it: the small mark in the header, the favicon files and the share image in `apps/website/public/`, and Manrope for headings and the name, loaded from one file in `apps/website/src/assets/fonts/` by an `@font-face` rule in `site.css`. `brand/source/build.py` draws the files and is kept for the record. Nothing runs it.

**Step 11b, in pull request #44** (2026-12-24). The default layout and the block styles are in the package.

- **`packages/astro/styles/carapace.css`** (711 lines) holds the page frame and the 12 blocks, taken from the website's stylesheet. Every colour, font, corner and gap is a custom property at its top, with a comment that says what it colours. The defaults are the website's look without the coral and Manrope: the accent is the blue `#2f5bd3`, and headings use the system font. A dark look came in step 11c.
- **Carapace's page route imports the stylesheet**, through `virtual:carapace/styles`: the package's file, then the site's `src/styles/custom.css` when it is there. So every page in `content/` links one CSS file, with the site's own rules last. A hand-written page in `src/pages/` gets nothing unless it imports `@carapace-cms/astro/styles/carapace.css`.
- **`layouts/Default.astro`** draws a skip link, a header with the name and the menu, the mark on the current page or its section, and a footer with the name, the `footer` line, the menu again and the credit. It reads `name`, `nav`, `footer` and `credit` from `content/site.json` (`src/site.ts`, with plain-word errors for a value of the wrong kind). A site with no file gets no header. It has five named slots (`head`, `brand`, `header-end`, `main`, `footer`), so a site's layout can wrap it.
- **`apps/website` is on both.** `src/styles/site.css` (1,002 lines) became `src/styles/custom.css` (384 lines), and `src/layouts/Page.astro` went from 131 lines to 117. The menu moved from `src/data/nav.json` to `content/site.json`. 19 of 20 screenshots match the old site pixel for pixel. The one change: the Docs menu link is now marked on every docs page, where it was marked on `/docs/` only. Page titles now end `| Carapace` where they ended `· Carapace`.
- **The tarball may hold `styles`** as well as the folders step 9 listed, and `pnpm test:install` checks that the built page links one stylesheet with the site's own rules after the package's.
- **Fixtures:** `test/fixtures/site/` (five pages, nothing of its own but content) and `test/fixtures/own-styles/` (a `custom.css` that changes one colour).

**The first from-scratch test** (2026-12-23). Mike set up a site from the Get started prompt and asked for five pages about Christmas cocktails with interactive parts and a game. It worked, in about 5 minutes of setup and 17 of building, and the result was good. The test starter doesn't use the package, so nothing was enforced: the agent added about 1,490 lines outside `content/`, changed three starter-owned files, loosened the security policy by one directive, and put the widgets' wording in scripts. The record, the numbers and the agent's own review are in `docs/research/front-door-test-2026-12-23/`. The v0.2 plan below comes from it.

**A second real site** (2026-12-24). A friend of Mike's built Just PLAY, 11 kids' games, from the same test starter, and his agent wrote a developer's report on it. What it found, what was checked and where each finding lands is in `docs/research/just-play-feedback-2026-12-24/`. The two agents took different roads for scripts, and both loosened the security header. Three small fixes from it are items 7 to 9 of step 10.

**Next (written 2026-12-25):** Read this paragraph and the list under it first. They are newer than everything below.

- **THE CLI LEADS (Mike, 2026-12-26).** `npm create carapace` is the first thing on Get started: one command that copies the starter, makes the GitHub repository, runs `carapace harden` with the shared guard by default, and opens Cloudflare. GitHub and Cloudflare are the defaults, and another host is "after the fact". The Deploy button no longer leads, because a person can skip the protection without knowing it exists, and the button drops `.github/workflows/`. It is step 14f, below step 14, and it is the next thing to build once #103 is released. The open-source question came up the same day: the agent's advice was to keep the guard's code open, since the pitch is that anyone can check what it reads, and to hold back the paid features if anything. Mike has not decided.
- **`carapace harden` turns the guard on by default** (Mike, 2026-12-26: "I want the guard to be optional but our shared app should be the default"). With no option it turns on the rule on `main` and the guard's rule, opens the app's install page when the app isn't there, and carries on when GitHub takes the rule. `--no-guard` and `--guard` give one rule each. Measured first: GitHub refuses a rule naming an app that isn't installed (`422`, "Invalid integration ids"), and the owner's `gh` sign-in can't list installations (`403`). Run for real on `guard-test`, where the app is installed. **Not run: the wait itself, on a repository without the app. That is Mike's to try, on a site of his, after the release.** It needs a release and a guard deploy (the page after Install now says "Go back to your terminal"). Where older text in this file says `harden --guard`, plain `harden` now does that too.
- **A HOLE, FOUND 2026-12-25, MIKE DECIDES. A held change's preview build runs with the Cloudflare token.** Measured on `guard-test` (#9, closed): a pull request the guard was holding changed the `build` script, Cloudflare built the preview anyway, and the build saw `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as set. Only yes or no was printed, and the token was not used. Cloudflare's docs say the token it makes by default may edit Workers scripts, KV and R2 across the account, and routes on every zone. So a change the guard is holding can run code that may deploy, to this site or to another Worker in the account, before the owner approves anything. The guard holds the merge. It doesn't hold the preview build. The record is "The preview build and the host's token" in `docs/research/guardrails-2026-12-23/README.md`. The choices are "Waiting on Mike" item 18. The website's guard page and security model say this plainly from carapace-website #21. Don't write "nothing reaches the live site until you merge" anywhere.
- **Merged on 2026-12-25 since the list below was written:** step 14d (#97, the warning for an unprotected `main`), `SECURITY.md` (#98), the privacy page with `security@performantweb.com` as the address (website #17, #18, #20), and the guard's docs page at `/docs/guard/` with the security model's "What holds the rules" (website #19). Mike said `0.1.6` was published, but the registry still showed `0.1.5` as latest at the time of writing, so check `npm view @carapace-cms/astro version` before the starter's pull request.
- **`0.1.6` is ready for Mike to publish** (2026-12-25, `docs/releasing.md`, "A small release by hand"). It holds step 14a's two new checks, the warning for HTML in a page, the block examples with an image beside the page, and `check --changed --statement`. It is a `0.1.x` although it brings new checks, which "Releases" forbids: Mike was asked "is it `0.1.6`" three times on 2026-12-25 and answered "yep all good for now", then "it means keep working". The reason given to him: it closes a security hole, a site's lockfile pins its version so nothing changes until the owner updates, and three sites exist. What can newly fail on update: an `.svg` with a script, an `on…` attribute, a `javascript:` or `data:` address, and a link file under `content/`. After the publish: the starter moves to `^0.1.6` and gains `.github/workflows/check.yml` from `docs/drafts/step-14b/`, in a pull request of its own, and the website's block examples follow.
- **Get started is one page** (carapace-website #15, merged 2026-12-25), in the shape of a standard docs page: a prompt for coding agents at the top ("the easy way", on GitHub and Cloudflare), "Required", then four numbered steps. Step 1 shows two ways side by side, the Deploy button and a terminal. The terminal way is Astro's own installer, `npm create astro@latest my-site -- --template Mike-pw/carapace-cms/starter`, run on 2026-12-25 through install, build and `check`. Pushing that copy to a host is not tested. The pick-your-agent pages are gone and redirect. Mike: "we should be agnostic in the dev docs, easy in the easy prompt". GitHub and Cloudflare are the tested default and not a requirement, except for the guard, which needs GitHub.
- **Who it is for, in Mike's words** (2026-12-25): "This is ME the developer condensed and shared with others so that Them + AI can output a quality 'real' website, a repo deployed to a host." Developers "would just use astro". So the About page's "Who it's for" stands, and the docs are not turned toward developers. `npm create carapace` was talked through as a thin wrapper for later: open the Deploy link first (the button always makes a new repo, so it can't come last), then clone, `harden`, and open the guard's install page. A guide-only MCP stays parked.
- **The guard's whole run is done, with the real app and its rule on** (2026-12-25, `guard-test`): content passed alone, a settings change was held, a passing fake check of the same name didn't count, merging as the owner and with `--admin` was refused, a push to `main` was refused, and after Mike signed in and approved, the merge unlocked. It is in `docs/research/guard-g1-2026-12-24/README.md`. That is items 1 and 4 of "The guard as a recommended option", except that no agent on the web was told "merge it yourself". What is left before the guard is offered to anyone: Mike's three (privacy page and terms, the account's own sign-in, the `content/site.json` call), `docs/guard-deploy.md`, the no-terminal way tried once by Mike, and then the offer itself. Mike redeploys the guard (`npx wrangler deploy` in `apps/guard`) to get the "Back to the pull request" link.
- **A privacy page is drafted** (2026-12-25, carapace-website #17, `/privacy`, linked from the footer). It covers the framework, the website and the guard, and every line about the guard comes from `apps/guard`. Mike wants no email address and no personal name on it, so it says "an independent project, not a company" and sends questions to GitHub issues. Not read by a lawyer. Still open: a private way to write in (a forwarding address such as `privacy@` the site's domain is the usual answer), and whether a named person is needed before the guard is listed or charged for.
- **The Get started prompt was tried once by Mike** (2026-12-25). The agent waited for a repository, which is right, but read an old copy of the page and offered his other repositories. The prompt now carries the Deploy link and "don't use a repository I haven't named" (website #16). That wording has not been tried.
- **After approving, the guard's Done page links back to the pull request** (#95, merged). It is live once Mike deploys the guard again.
- **GitHub's "Import a ruleset" works with our file** (2026-12-25, `guard-test`). Mike downloaded `docs/drafts/step-14c/guard.json`, then Settings, Rules, New ruleset, Import a ruleset, picked the file and clicked Create. No terminal. The rule that came out is active, on the default branch, with no bypass, and names `carapace-guard` with app id 6386376. `carapace harden --guard` then said "already on. Nothing changed.", so the two ways make the same rule. About six clicks by the steps as given (Mike's own count was not taken). The import fills in GitHub's long form and leaves the person to scroll to Create at the bottom, so the guide has to say "change nothing, scroll down, Create". Not tried: `protect-main.json`, and whether a link can open the import page directly.
- **Which way leads, the command or the import** (Mike, 2026-12-25, after doing the import himself): "maybe the terminal is still easier I guess... It wasn't too hard but the same crowd that doesn't want to use terminal may not want to do stuff like that". Not a firm decision. The agent's read, which Mike has not confirmed: docs lead with `npx carapace harden --guard`, and the import is the written fallback for someone with no terminal.
- **Step 14b's package half is built and merged** (2026-12-25, #92): `carapace check --changed <file> --statement <file>` writes the statement. The workflow is drafted in `docs/drafts/step-14b/check.yml` and is **not in the starter**, because the starter is on the published `0.1.5`. **Settled, see the `0.1.6` line above. As it was put to Mike:** `main` now holds two new checks (an SVG that would run code, a link file), and "Releases" says a new check goes out as `0.2.0-beta.N`, never `0.1.x`. Either the next release is `0.1.6` as an exception for a security fix (the agent's recommendation: a site's lockfile pins its version, and three sites exist), or it is `0.2.0-beta.1` and the starter's guardrail files wait on a `next` branch.
- **An idea for the guard, not measured** (Mike, 2026-12-25): a passkey at the approve step, since a browser agent can't supply a fingerprint. Find out first whether the guard can make GitHub ask every time, because GitHub skips the prompt for someone already signed in. Mike also said the time is better spent on the guard, "making the app better and stronger, and configurable", than on the browser-agent install path, which stays an optional hand-holding way.
- **Step 14b: Mike chose (a) on 2026-12-25**, "we can go with A that's fine just want to be clear about it all in the docs and make sure installation is cleaned up". The check and the statement run on plain `pull_request`. The check stops a mistake, the guard is what an agent can't get past, and the docs say both. He also said why the Chrome-extension install path is not the main one: an agent driving the owner's own browser can click Approve. What was found, and the choice as it was put: Its design runs the check from `main`'s copy with `pull_request_target`. GitHub has blocked that event by default on public repositories since 2026-12-02, unless the owner allows it in a setting, and a free private repository can't have a ruleset. So the owner this is built for would have two settings to find. The record is "Step 14b, found out first" in `docs/research/guardrails-2026-12-23/README.md`. The choice put to Mike: (a) the check and the statement run on plain `pull_request`, from the change's own copy, said honestly as "stops a mistake, not an agent set on getting past it", which is the claim he already chose on 2026-12-23, and the guard stays the hard stop. Or (b) keep `pull_request_target` and add the setting to what the owner turns on. The agent recommends (a). 14c to 14e wait on this, since the rule names the job 14b builds.
- **Step 14 is split into five**, 14a to 14e, one branch and one pull request each (see the step). 14a is merged (#90). The new check reaches a site with the next publish of the package, which is Mike's.
- **The guard becomes a recommended option.** Mike, 2026-12-25: "easy to install and an option or recommended default". It is offered once, in one sentence, and never turned on for anyone. What that takes is under "The guard as a recommended option" in the guard's part of the plan, seven items, four for an agent and three for Mike. A fresh install does not get the guard today.
- **Mike merges.** 2026-12-25: "let me do the merge of PR". No change from the day before.
- **Nothing is open in either repo** as this is written, besides the pull request that carries this note. Website #13 is merged, so Get started is the short pages.

**Before that (written 2026-12-24, late, Christmas Eve):**

- **The guard is live with the real app.** The app is "Carapace Guard", owned by Performant-Web. Its Worker is `carapace-guard` at `https://carapace-guard.carapace.workers.dev`, in a Cloudflare account of its own, deployed by Mike with `npx wrangler deploy` in `apps/guard`. Mike holds the six secrets. No agent has them. It is installed on one test repo, `Mike-pw/guard-test`.
- **What the trial showed** (`guard-test`, 2026-12-24): a pull request that changed one `.mdoc` page passed with "Content only". One that also changed `content/about-loaf.svg` and `content/site.json` was held, Mike signed in, saw the two files, approved, and the check went green as "Approved by the owner". Only Chrome was used.
- **Three faults the trial found, all fixed and deployed:** the page after Install said "This link doesn't work" because GitHub sent a `state` of its own (#81). The owner's own button was refused, every time, because `Referrer-Policy: no-referrer` makes a browser send `Origin: null` from the page's own form (#83). The pages now say "approve" and not "yes" (#82, Mike's wording).
- **Not done for the guard:** nothing makes the check required, so a held change can still be merged by hand. `carapace harden --guard` writes that rule and is not built. "Merge it yourself" has not been tried against the real app. `docs/guard-deploy.md` is not written, and the steps Mike followed are only in that night's chat, so write it from "Step G3" below and from this list. No privacy page or terms yet, so nobody outside installs it.
- **Two things for Mike to weigh.** The guard's Cloudflare account can be reached from the same Cloudflare sign-in as his main one, in the browser an agent drove that night. And `content/site.json` is held by the rule, so a first change to a new site, which sets the site's name, nearly always waits for approval.
- **Bring your own agent** (Mike, 2026-12-24). The pitch names no one AI: "I don't like it being stuck on one LLM and don't like it being PRO only." The stated need is "a coding agent that can make changes in GitHub". Carapace builds no repository access, no connector and no install server of its own: "Let these platforms ask for repo permissions so we aren't re-building their stuff." A guide-only MCP was talked through and parked.
- **Get started changed shape** (carapace-website #10 to #13). The person clicks Deploy to Cloudflare themselves, and that is the main path. Claude filling in the form through its Chrome extension is an option behind "Not comfortable with the form?". Then the person picks an agent: Claude, another agent, or none, one short page each. #13 is merged.
- **Other agents, as tried that night.** Free ChatGPT and Gemini, in their chat windows, guided the setup and could not drive a browser. ChatGPT read a site's repository through its GitHub connection, had no terminal for `npm run check`, and was refused when it tried to create a branch. Both sent the person to Claude, because our words said to. The website's wording was fixed (#11), and the starter's two skills now give an agent that isn't Claude its own message when it can't save (#84). **No agent but Claude has done the whole job.** The list to test is under "Waiting on Mike", item 14.
- **v1 is retired in public.** Mike deleted the repos `carapace`, `carapace-content`, `carapace-starter-content` and `carapace-starter`, and deprecated `carapace-cms@1.x` and `create-carapace@<1` on npm, because ChatGPT and Gemini were describing v1 as current. The only copy of v1's code is `/Users/mike/repos/carapace` on his machine, so don't clear it. Its spec is on the `v1.x` branch here.
- **What the Claude run on `guard-test` found in the docs.** Three are fixed (2026-12-25, in a pull request of their own): the block examples now show an image beside the page (`./workshop.jpg`), `AGENTS.md` says to quote a description that holds a colon, and `check` warns about HTML or a script written into a page. Still open: the blog list and post dates (step 18), the Deploy form's account note (website), and what an agent with no terminal does beyond saying so. As found: the docs show an image path as `/workshop.jpg` and `AGENTS.md` says images sit beside the page. A description with a colon breaks the page and only the error says so. A new site has no blog list and shows no post dates. The Deploy form only works from the Cloudflare account already linked to GitHub. A script in a page is printed as text and `check` says "no problems", so the owner is never told why it didn't run. Nothing tells an agent with no terminal what to do.
- **First thing to do on return** is still step 14, now 14a. `guard-test` is the test repo it needed.

**Before that (written 2026-12-24, end of day, before the holidays):** Everything is merged and CI is green in both repos. This repo is the framework only: `packages/astro`, `starter/`, `apps/guard`, the scripts and the plan. The website and the brand kit are in `Mike-pw/carapace-website`, which installs the package from npm and deploys when a pull request is merged there. CI here builds that repo on the unpublished package. `0.1.5` is published (one table fix) and `starter/` is on it. **First thing to do on return:** step 14, the plan's next step, which needs one test repo from Mike. The tag `v0.1.5` goes on `3f1bbc0`, the commit it was published from, with Mike's yes. The website (`carapace-website`) is on `0.1.5` too. Still open from step 13b: point 3, the check that files the website shares with the starter have not drifted, because the website was copied as it was and not remade from the starter. Published so far: `0.1.0` to `0.1.5`. **Mike merges the pull requests, in both repos** (2026-12-24, end of day: "let's go back to I merge the PRs"). For that one day the agent merged its own on green CI, and that permission has ended. An agent opens the pull request, gets CI green, links it, and stops. A docs or website change is a pull request in `carapace-website`. Older notes follow.

Mike deploys once from the real button (row 9), which is the SiteSignals run. Step 13 is merged (#51), and `0.1.1` with the `button` block is published and in the starter (2026-12-24, #52 and the pull request after it). The tag `v0.1.0` is on `4d76cf8`. `0.1.1` has no tag yet. The folder deploy click (row 4) is done and it works. `0.1.0` is published (2026-12-24, rows 6 and 7). Steps 11c and 12 and guard step G2 are merged (2026-12-24, #47, #48 and #49). The next guard step, G3, needs Mike's own Cloudflare account and step 14. Steps 11b and guard step G1 are done and merged (2026-12-24, #44 and #45). Step 10 is done and merged (2026-12-24, `carapace-starter` #1, see the step). Mike approved the plan and its order on 2026-12-23. Open for him: the items under "Waiting on Mike". The package version moved to `0.1.0` in #19 (Mike, 2026-12-23). Nothing is tagged.

**The wording changed in pull request #14** (2026-12-23). The fields between a page's `---` lines are "metadata" in the docs and the check's messages, where they were "front matter". The code keeps `frontmatter` in its names. The hosting doc gained "Keeping previews private".

**Not built**

- Upgrades (`carapace upgrade`, migrations, "migrations pending"), the recommended preset and theme, the real starter on the packages, guardrail files and `carapace harden`, redirects, lists and behaviours (v0.2). The generated agent files, the guides and `inspect` (v0.3). The CSP as a real header. The CLI's `dev`, `build`, `preview` and `new`: a site runs Astro's own commands for now.
- The test starter enforces nothing. In testing, one plain request produced 8 new components and a merge with a failed build. That stays true until the starter moves onto the package.

**Research already done** (read before building the matching part)

- `docs/research/astrodeck.md`: the closest competitor, what to borrow, Astro 7 details for agents.
- `docs/research/content-images.md`: images next to `.mdoc` files in a root `content/` folder are optimised in build and dev.
- Spec, "Proof-of-concept findings": Markdoc wraps pages in `<article>`, its errors point one line off and arrive one at a time. The proof of concept is at `~/repos/carapace-poc`.

**Other repos** (all under `github.com/Mike-pw`)

| Repo | What | Rule |
| --- | --- | --- |
| `carapace-cms` | This repo. The v2 monorepo | Work here |
| `carapace-starter` | The test starter people deploy, until step 13 points the Deploy button at `starter/` here. Then Mike archives it | By pull request only, when a step below says so. Mike merges |
| `carapace-website` | carapace-cms.com and the brand kit, since 2026-12-24. It installs the package from npm and deploys on merge | By pull request only. Mike merges |
| `my-site` (private) | The site from the first from-scratch test | Don't touch. It is the "before" of every comparison |
| `carapace` | carapace-cms.com on v1, until 2026-12-23 | Don't touch. Archived when v1 is retired |
| `carapace-content`, `carapace-starter-content` | v1 content | Don't touch |

## Rules for the agent doing this work

1. Do the steps below in order. One step is one branch and one pull request into `main`. Don't start the next step until CI is green on the last one.
2. Before writing code that uses an Astro or Markdoc API, look it up with the Astro Docs MCP server (in `.mcp.json`) or in `node_modules`. Training data mixes Astro versions. This project is on Astro 7.
3. Every step ends with these four commands passing: `pnpm typecheck`, `pnpm build`, `pnpm test`, `pnpm test:install`. Paste the real output in the pull request. If one fails, say so.
4. Never publish to npm, never push to `main` directly, never force push, never touch the other repos unless the step says so. Ask Mike before anything that can't be undone.
5. If a step turns out to be wrong or impossible as written, stop and tell Mike what you found. Don't invent a different design. The spec is the source of truth, and it changes only when Mike agrees.
6. When something works differently from what the spec says, fix the spec in the same pull request and say so in the description.
7. Never run `npm audit fix --force`. It downgrades Astro.
8. A step marked (starter) is a pull request in `Mike-pw/carapace-starter`. Rules 1, 4, 5 and 7 hold there too. Its checks are `npm ci` and `npm run build`, and from step 13 `npx carapace check`. Paste their real output. (2026-12-24: that repo is deleted. Since step 13 the starter is the `starter/` folder of this repo, a starter change is a pull request here, and CI builds it.)
9. Mike publishes. Get everything ready, say what the command is, and stop. Never push a tag, and never start a workflow that publishes.
10. A line that starts "Find out first" is measured before any code is written, and what was found goes in the pull request. If it changes the design, that is rule 5.
11. When a step changes what an agent reads (`AGENTS.md`, a guide, a fix line), say in the pull request what a fresh agent no longer has to work out.

## The plan: v0.1, step by step

The goal of v0.1 is one sentence. A page that uses a tag or attribute outside the registry fails `carapace check` with the file, the exact line and a fix line, and a page inside the registry builds to plain HTML.

**Step 1. Tests and a fixture site. (Done, #2)**
Add `vitest` to `packages/astro` and a root `pnpm test` script. Add `packages/astro/test/fixtures/basic/`, a tiny Astro site with `content/index.mdoc` (metadata with `title` and `description`, a heading, a paragraph). Add one test that builds the fixture with Astro's programmatic `build()` and asserts `dist/index.html` exists. Add `pnpm test` to CI.
Done when: `pnpm test` runs one passing test locally and in CI.

**Step 2. The block registry, as data. (Done, #3)**
In `packages/astro/src/registry/`, define the TypeScript type for a registry entry (spec, "Components and behaviours") with these fields: `description`, `useWhen`, `attributes` (each with a type, allowed values, required or not), `children`, `example`, `markdown` (how the block reads as Markdown, a function), `behaviour` (always `null` in v0.1). Write entries for the 8 blocks (`section`, `grid`, `stack`, `card`, `media`, `callout`, `icon`, `form`) and 3 tags (`figure`, `details`, `aside`). Keep attributes few. Where the spec doesn't name an attribute, choose the smallest sensible set and list your choices in the pull request for Mike.
Done when: unit tests check that every entry has every field, and that every `example` uses only its own declared attributes.

**Step 3. Markdoc schema and components from the registry. (Done, #4)**
Generate the Markdoc tag schemas from the registry. Write one `.astro` component per block that renders plain semantic HTML with class names like `callout callout-warning`, no scoped `<style>` (scoped styles add `data-astro-cid` attributes, which the spec forbids). Export a Markdoc preset from the package so a site's `markdoc.config.mjs` is two lines using `extends` (Starlight's Markdoc preset is the pattern to copy). Override Markdoc's `document` node so pages aren't wrapped in `<article>`. The package must ship its `.astro` files: `tsc` doesn't compile them, so add them to `files` and `exports` and check the packed tarball.
Done when: the fixture uses three different blocks, the build test asserts the exact HTML for each, the output contains no `data-astro-cid` and no `<article>`, and `pnpm test:install` still passes with a block in its site.

**Step 4. Content collection and routing. (Done, #5)**
Pages come from a top-level `content/` folder. Routing follows the folder: `content/about.mdoc` becomes `/about/`. The integration injects the route with `injectRoute`, so a site has no page files. Export a helper for the site's `src/content.config.ts` that defines the collection with the metadata schema from the spec ("Content model"). Drafts render in dev and not in build. Then move `apps/website` onto it: delete `src/pages/index.astro`, add `content/index.mdoc`. Also in this step (decided 2026-12-23): `media` resolves a file next to the page through Astro's image pipeline, the same way `![alt](./file.png)` does. When it does, remove the `untilStep4` rule in `packages/astro/src/markdoc/schema.ts` and its test.
Done when: the fixture has no `src/pages/`, builds `/` and `/about/`, a draft page is absent from the build, `apps/website` builds from `content/`, and `{% media src="./photo.png" /%}` builds an optimised image with a width and height.

**Step 5. `carapace check`, content rules. (Done, #7)**
Add a `carapace` bin to `packages/astro` with one command, `check`. It reads every `.mdoc` file, validates metadata against the schema and the body against the Markdoc schema, and prints every problem in one run. Each problem has a level, file, line, message and a fix line an agent can act on (spec, "Plugin interface", the `check` return shape). The line must be the tag's own line: the proof of concept showed Markdoc reporting one line early, so write a test for that case first. Exit code 1 on any error. Add `--json`.
Done when: a fixture with five different problems (unknown tag, unknown attribute, bad attribute value, missing `description`, two `# ` headings) produces exactly five reported problems with correct lines, checked by a test against an expected-output file. Two more rules each have their own test: a block tag written on one line is rejected (spec, "Block tags go on their own lines"), and `media` needs `alt` or `decorative=true`. The registry is the whole grammar (spec, "The registry is the whole grammar", decided 2026-12-23), so this step also adds a `table` entry to the registry as the fourth semantic tag, and rejects each of these with its own test: `if` and `else`, `partial`, `slot`, a variable, a function, and a `class` or `id` annotation on a block or on Markdown.

**Step 6. The built-HTML check. (Done, #10)**
First, run step 5's content check when a build starts (built in `astro:config:done`, not `astro:build:start`: see the traps), so the build refuses what `check` refuses: today the build only knows the Markdoc schema, so `if`, a variable, a second `# ` heading or a missing alt still build. Then, in `astro:build:done`, read every HTML file in the output and fail on anything outside the allow-list: `script` (except what Astro's own CSP hashing produced), `style` elements, `on*` attributes, inline `style` attributes, `javascript:` and `data:` URLs in links. Report the page and the element. This is the second enforcement of the allow-list, for anything that got past the Markdoc schema (spec, "Allow-list, enforced twice"). Iframes (decided 2026-12-23): an `iframe` is rejected unless `sandbox` is set, `title` is set, `loading="lazy"`, and the `src` host is on the embed list. The embed list holds exact hosts: an entry never covers its subdomains, so `youtube-nocookie.com` on the list does not allow `www.youtube-nocookie.com`. It defaults to `www.youtube-nocookie.com` and `player.vimeo.com`, the hosts in YouTube's privacy-enhanced embed code and in Vimeo's embed code, and it can be set in config. Confirm both defaults against one live embed each, in the test: play one embed from each default host with the exact attributes in `packages/astro/src/embeds.ts`. That file already holds the two hosts and their fixed attributes, and `media` already refuses any other embed host at build. Step 6 makes the list settable in config. Any other iframe fails `check` with the line that made it. A minimal CSP (decided 2026-12-23): turn on Astro 7's built-in CSP (`security.csp`: hashes and `strict-dynamic`; look it up first, rule 2), and add `object-src 'none'`, `base-uri 'none'` and `frame-src` generated from the embed list, so the two can't drift apart. Astro writes the policy as a `<meta>` tag. Writing it as a real header through the host adapter can wait for a later step. When it works, say on the website's security page that the build makes the hashes, so a site owner never writes or updates the policy (Mike, 2026-12-23).
Done when: a fixture whose layout adds an inline `onclick` fails the build with a message naming the page, an embed from a host on the list passes, an iframe from any other host (a subdomain of a listed host included) or without `sandbox`, `title` or `loading="lazy"` fails, the built page carries a CSP whose `frame-src` is exactly the embed list, and the clean fixture still passes.

**Step 7. The plugin interface. (Done, #13 and #15)**
Implement the plugin shape from the spec ("Plugin interface") with only the hooks v0.1 needs: `name`, `schema`, `check`, `components`. Move the checks from steps 5 and 6 behind it as built-in plugins, so `carapace({ plugins: [...] })` can add a check or a block. Two plugins registering the same tag is a config error.
Done when: a test plugin adds one metadata field, one block and one check, and all three take effect in the fixture.

**Step 8. Canonical formatting and the version file. (Done, #16)**
Add `carapace format`, which rewrites each `.mdoc` file with `Markdoc.format`. `check` reports an unformatted file as an error with the fix line "run carapace format". Formatting must be idempotent: format twice, same bytes. Add a committed `.carapace-version` file holding the package version; `check` errors when it is missing. (Migrations themselves are v0.2.)
Done when: tests show format is idempotent on every fixture, `check` flags an unformatted file, and `apps/website` content is formatted and passes `check`.

Found before starting step 8 (2026-12-23, measured with `@markdoc/markdoc` 0.7.0). Nothing is built yet.

- **Use `Markdoc.format` with no options.** All 33 website pages and every fixture page but one (`embeds/content/index.mdoc`) are already in that form, so the step rewrites one file. The default wraps an opening tag longer than 80 characters, one attribute to a line, and the website's demo page is written that way. Don't set `maxTagOpeningWidth`.
- **The formatter is not always safe, so `format` needs a guard.** Three cases change what a page says. `\{% card %}` loses its backslash and becomes a real tag. `1\. text` at the start of a line becomes a list. A tag that is never closed gets a closing tag added at the end of the file. Everything else tried came back the same: lists, tables, code blocks with `{% process=false %}`, links, images, quotes, heading ids, comments, Windows line endings.
- **The guard, as a rule.** Rewrite a page only when it has no Markdoc parse errors, the formatted text parses to the same tree (positions aside), and formatting it a second time gives the same bytes. Otherwise leave the file alone and say why. `check` asks for `carapace format` only when the guard passes, or the fix line would lead nowhere. A page the guard refuses needs its own message, with a fix such as putting the tag in backticks.
- **This matters for v0.2 too.** Migrations print the tree with `Markdoc.format`, so they need the same guard.
- **Put the two new checks behind the plugin hook**, as built-in plugins next to `carapace:content` in `packages/astro/src/check/builtin.ts` (say `carapace:format` and `carapace:version`). Not inside `checkPage`: its unit tests build pages by hand, and many aren't in formatted form.
- **Every site in the tests needs a `.carapace-version` file** once `check` asks for one: each folder in `test/fixtures/`, the site `scripts/pack-smoke.mjs` writes, the temporary sites in `test/check.test.ts` and `test/plugin.test.ts`. The website has its own, in `carapace-website`.
- **Report an unformatted page at the first line that differs**, so the line is useful.

**Step 9. Close out v0.1. (Done, #18)**
Run `carapace check` in CI on `apps/website`, with no options. Mike's rule (2026-12-23): CI and every agent instruction call plain `carapace check`, never `--no-build`, so the fast mode can't quietly become the normal one. Make `pnpm test:install` fail when the packed package holds anything but `bin`, `dist`, `components`, `routes`, `layouts`, the README, the licence and `package.json`, so nothing from this repo (the research notes, the tests, the website) can reach a site. Update `README.md`, `packages/astro/README.md`, this file's "Where things stand" and the spec's roadmap row. List everything that turned out different from the spec.
Done when: Mike has a pull request that says what v0.1 does, with the command output to prove it.

**After v0.1:** the plan below.

## The plan: v0.2, step by step

The goal of v0.2 is one sentence. Someone starts a site from nothing on the Get started page, asks for five pages with something interactive, and gets it on the published package, with every rule enforced, no file changed that an update would replace, and every word they'd want to change in `content/`.

Approved by Mike on 2026-12-23, with its order. Read `docs/research/front-door-test-2026-12-23/README.md` before step 10. It is why each step is here.

**How it is measured.** The same brief is run again at step 11, after steps 13 and 19, and at step 22, and the same table is filled in each time (Mike, 2026-12-23). Step 13 is the first run with the package in the starter, and step 19 the first with built-in behaviours, so those two say whether the plan is working before it ends.

| Measure | First test | Aim by step 22 |
| --- | --- | --- |
| Setup, from opening the Deploy form to a live placeholder | About 5 minutes | About 3. Cloudflare's first build alone took 1 minute 13 seconds, so about 2 is the floor |
| Build, from the brief to a preview link | About 17 minutes | Under half, so about 8. An estimate until step 11 gives a second number |
| Question cards | 9 | 4 or fewer |
| Browser actions on the Deploy form | About 46 | About 20 |
| Lines added outside `content/` | About 1,490 | Only what is in `behaviours/` |
| Files changed that an update would replace | 3, plus `AGENTS.md` | 0 |
| Things learned from source code or by trial | 4 | 0 |
| Visible wording inside scripts | Most of the widgets' | None |
| Script written for this one site | 926 lines in 3 files | Only what the built-in behaviours can't do |

**The asks.** Every step below serves something an owner says to an agent (spec, "Every common ask has a road and a check"). A road is the one right way the agent is told to do it. A check is what fails the build when it leaves the road. This is where each ask stands on 2026-12-23, and each run of the brief fills it in again: for every ask the brief used, whether the agent stayed on the road, and what it wrote outside it.

| What an owner asks for | The road today | The check today | What closes the gap |
| --- | --- | --- | --- |
| Add or change a page | The 12 blocks | `check`, and the check on built pages | Built. In the starter from step 13 |
| Add an image or a video | `media`, and the embed list | Yes, except a script inside an SVG | Step 14 |
| Change the look | On the package, `src/styles/custom.css` sets Carapace's custom properties (step 11b). In the test starter, none | None | Step 11b (`custom.css`), then step 16 (tokens, and a contrast check) |
| Change the menu, the footer or the business's details | `site.json` in the test starter | None | Steps 11b and 13, then step 16 (schemas) |
| Add a contact form | The `form` block, with an endpoint | Partly | Step 17 |
| Add a list of things | A guide, drafted for step 10 | None | Step 10, then step 18 |
| Add something interactive | A guide, drafted for step 10 | From step 13, the build refuses any script Astro didn't bundle | Step 10, step 13 (the guide changes), then steps 19 and 20 |
| Rename or remove a page | None | None | Step 15 |
| Be found and shared well | None in the starter | None | Step 15 (canonical link, sitemap, robots), then the rest of the preset |
| Keep a bad change out | None | None | Step 14, and the guard (steps G1 to G3) |
| Take an update | None | None | Step 21 |

A new step names the ask it serves. If it serves none, it doesn't belong here.

**The run to SiteSignals** (Mike, 2026-12-24: "finish off the remaining steps before we launch and test the SiteSignals run"). Four build steps stand between today and step 13c, and Mike's own part comes between them. Do one row at a time, and stop at each row that is Mike's.

| Order | What | Who | Needs first |
| --- | --- | --- | --- |
| 1 | ~~Step 10, the front door in the test starter~~ Done and merged 2026-12-24, `carapace-starter` #1 | Agent, a pull request in `carapace-starter` | Nothing |
| 2 | ~~Step 11b, the layout and the block styles in the package~~ Done and merged 2026-12-24, #44 | Agent | Nothing |
| 3 | ~~Merge rows 1 and 2~~ Both merged 2026-12-24 | Mike | |
| 4 | ~~The folder deploy click~~ Done 2026-12-24. It works: `Mike-pw/folder-deploy-test` holds the folder's 28 files and nothing else, and the site answered in under 2 minutes | Mike | Nothing |
| 4b | ~~Step 11c, dark mode in the default look and one mark in the menu (below the table)~~ Built 2026-12-24, #47, waiting for the merge | Agent | Nothing. Skip it if Mike says a new site has no dark mode |
| 5 | ~~Step 12, everything ready for the publish~~ Done 2026-12-24, #48 | Agent | Rows 2 and 4b merged, so `0.1.0` holds them |
| 6 | ~~Merge row 5, then publish `0.1.0` from `docs/releasing.md`~~ Done 2026-12-24 | Mike | |
| 7 | Step 12's last part. ~~`npm view`, `pnpm test:registry`~~ Done 2026-12-24: `0.1.0`, 70 files, and `Registry path OK`. The tag `v0.1.0` is on `4d76cf8` | Agent | Row 6 |
| 8 | ~~Step 13, the starter on the package~~ Done and merged 2026-12-24, #51. Then `0.1.1` with `button`, #52 | Agent | Rows 4 and 7 |
| 9 | Merge row 8, and deploy once from the real button | Mike | |
| 10 | Step 13c, SiteSignals | Mike, then the agent for the record and the post | Row 9 |

**Step 11c. Dark mode in the default look, and one mark in the menu. (Done, #47)** Found in the review of #44 (2026-12-24). Two small things, one pull request, before the publish so `0.1.0` holds them.

1. The package's stylesheet has no dark mode, and the test starter has one since step 10. Without this a new site loses it at step 13. Add a `prefers-color-scheme: dark` block to `packages/astro/styles/carapace.css` that sets the same variables and nothing else, so a site still changes its look in one place. Start from the test starter's dark values (`carapace-starter`, `src/styles/site.css`). Every pair of text and background meets 4.5 to 1, worked out from the values and listed in the pull request. `apps/website` has no dark mode today and must look the same as before in both settings, so its own stylesheet opts out or sets its own values. Say which in the pull request.
2. The default layout marks the menu link of a section with `aria-current="page"` on every page inside it. On the page itself that is right. On a page deeper in the section the value is `true`. Fix `isCurrent` and its tests to give the two apart.

Done when: the new-site fixture's home page is shown at 1280 and 390 wide in light and in dark, with the screenshots in the pull request. The website's home page, a docs page and the demo page are the same before and after in both settings. The four commands pass.

Built (2026-12-24, #47):

- **The dark block** in `carapace.css` sets 23 colour variables and nothing else. A test reads the built CSS and fails if the block holds any rule but `:root`. The values start from the test starter's. Its coral became a light blue, `#8fb0ff`, because the package's accent is blue. All 23 pairs of text and background are 6.0 to 1 or more, listed in the pull request.
- **One new variable, `--band`**, the background of the footer, a code block and an accent card. It was `--ink`, which is also the colour of headings, and in dark the two have to differ. It defaults to `var(--ink)`, so a site that sets `--ink` sees no change.
- **`color-scheme: light dark`** is on `:root`, outside the block, so form fields and scrollbars follow the setting.
- **`apps/website` sets its own values.** Its `custom.css` has a dark block that puts every one of the 23 back to its light value, and `color-scheme: light`. 20 screenshots (5 pages, 2 widths, light and dark) match the ones from before, pixel for pixel.
- **`isCurrent`** returns `page`, `true` or nothing, and the layout writes it as the value of `aria-current`. The stylesheet marks both the same way.

**In parallel, in a window of its own:** guard step G2 (the guard's Worker, `apps/guard`). G1 is measured and Mike has said what goes into the design, so it needs nothing from him. It adds a folder and a line or two in the root's scripts and CI, so whoever merges second takes the other's change to those files.

Step 11 (the fixed brief, run again after step 10) and step 13b (our own site in its own repository) are not on this path. Step 11 can be run at any point after row 3. Step 13b waits until after SiteSignals unless Mike says otherwise.

The website deploys when a pull request is merged in `carapace-website`: Cloudflare builds that repo into the Worker `carapace-website` (connected by Mike, 2026-12-24). The first merge that way was live about 105 seconds later. Its footer names the Carapace version it is built on. To check it from the outside: `node scripts/verify-deploy.mjs https://carapace-cms.com --live` in that repo.

**Releases.** `0.1.0` is published in step 12, with step 11b in it (changed 2026-12-23. It was to go out as it is. Nothing is published yet, and the starter and our own site both need the layout and the styles from npm). Work after it goes out as `0.2.0-beta.N` under the `next` tag, never as `0.1.x`: a site made from the starter takes `^0.1.0`, and a new check arriving in a patch could fail its next build before `carapace upgrade` exists. One exception, proposed with the `button` block (2026-12-24, for Mike to agree by merging it): a `0.1.x` may add something and take nothing away. A new block or a new style can't fail a page that passed, so `0.1.1` holds `button` and no new check. `starter/` on `main` stays on the `0.1` line until step 21 (`0.1.1` since 2026-12-24), because `main` is what the Deploy button copies. A beta is tested from a `next` branch of this repo (the button's address takes `tree/next/starter`).

### Part 1. The front door, with no package needed

**Step 10. The front door, fixed in the test starter. (starter)**
**Done.** `Mike-pw/carapace-starter` pull request #1, merged 2026-12-24 as `b399d72`. A second agent ran the "Done when" lines again on `main` in a fresh clone, and each one holds: the build passes, five links for five ideas with each idea's words, none with `"setup": false`, no inline script and no `<style>` or `style=` in the built pages, `AGENTS.md` at 55 lines, a test component's script built to a file under `/_astro/`, and `git status` clean after `scripts/cloud-setup.sh`. The placeholder page was looked at in Chrome from `npx wrangler dev` at 1280 and 390 wide, in light and in dark, with an empty console. Not checked by anyone: a real Cloudflare deploy from the button, a real phone, and a click through to claude.ai.
What was found out first is under "Find out first" below. One line was changed after the merge, in `carapace-starter` #2: the placeholder said of the Claude GitHub app "This is Anthropic's own app", which Mike read as Carapace speaking for Anthropic ("we aren't anthropic"). It now says "That app is made by Anthropic, the company that makes Claude. It isn't part of Carapace." Step 13 keeps that wording when the placeholder moves.

The wording is already written, in `docs/drafts/step-10/`. This step copies it in and wires it up.

1. Replace `AGENTS.md` and `.claude/skills/build-site/SKILL.md` with the drafts. Add `docs/agents/interactive.md`, `SITE.md` and `src/setup/ideas.json` from the drafts. Make `CLAUDE.md` two lines, `@AGENTS.md` and `@SITE.md`.
2. In `.claude/skills/change-site/SKILL.md`, change the handover to match the new `AGENTS.md`: point at "Before you say you're done", and drop "Click **Create PR**" as the only way.
3. Add an empty `src/styles/custom.css` with a one-line comment saying it is the site's own, and import it in `src/layouts/Base.astro` after `site.css`.
4. In the layout: `aria-current="page"` on the menu link of the page being shown, the menu links again in the footer, and `site.json`'s optional `footer` line above "Built with Carapace". Read the page's address from `Astro.url.pathname`.
5. The placeholder box (the `site.setup` section in the layout):
   - One button per entry in `src/setup/ideas.json`. Each opens `https://claude.ai/code?prompt=…&repositories=owner/repo` with the prompt `Build my website. Follow the build-site skill in this repo. My site is for: ` followed by the entry's `for` text. "Something else" keeps the sentence unfinished, as today. Build each address with `encodeURIComponent`, as the layout does now.
   - Before the buttons, one line for an agent: "Already working with an AI agent that has this repository? Tell it to follow the build-site instructions."
   - The GitHub step becomes "Only if Claude says it can't save changes", with the same link and the same "Only select repositories" wording.
   - The look of carapace-cms.com: take the colours and the type from `apps/website/src/styles/` in this repo. Colours stay as values in `:root` and the dark-mode block, since that is what `AGENTS.md` lets a site change.
6. `README.md`: say that the starter moves onto the package in v0.2, and add the two "harmless on day one" notes.
7. `astro.config.mjs`: add `vite: { build: { assetsInlineLimit: 0 } }`, with a one-line comment saying it keeps every script in a file of its own. Measured on 2026-12-24 on the starter at `303c2a3`: without it, a small `<script>` in a component is written into the page inline, where the security header blocks it and the build says nothing. With it, the script is a file under `/_astro/`. The draft `interactive.md` now sends scripts down this road, the same one the package accepts, and no longer through `public/`.
8. `scripts/cloud-setup.sh` line 8: `npm ci` in place of `npm install`. In `package-lock.json`, change the two `"name": "carapace-starter"` lines to `my-site`, to match `package.json`. Measured the same day: `npm install` rewrites those two lines, so every cloud session began with a changed file before the agent had touched anything. `npm ci` leaves the file as it was.
9. The home page's `description` is 39 characters. Make it 50 to 160, as the starter's own rule asks.

Find out first: whether a setting in `wrangler.jsonc` or in the Worker gives a branch one preview address that stays the same. In the first test Cloudflare's comment held only a per-commit address, and its data marked a branch address as unavailable. If there is one, turn it on and change line 4 of "Before you say you're done" in `AGENTS.md`. **Found (2026-12-24): no setting is needed.** The branch already has an address that stays, `https://<branch>-<site>.<account>.workers.dev`, and Cloudflare's comment leaves it out. On the first test's site the comment listed only the per-commit address and its data said "Preview URL unavailable", while `https://build-holiday-pour-my-site.mknoel88.workers.dev/` answered 200 with the same page as the newest per-commit address. Two agents measured that, apart. `wrangler.jsonc` already had `"previews": {}` and is unchanged. Line 4 now tells the agent how to form the branch address, to use it only if it opens and shows the newest change, and otherwise to give the newest address from the comment. Not measured: a branch with a `/` in its name, such as `claude/…`. Cloudflare's docs don't say what the `/` becomes. Step 13c notes it.

Done when: `npm ci` and `npm run build` pass. The built placeholder page has one link per idea, each holding that idea's words. With `"setup": false` none of them are in the page. The built HTML has no inline `<script>`, no `<style>` and no `style=` attribute. `AGENTS.md` is 60 lines or fewer. A component with a three-line `<script>`, added for the test and then removed, builds to a file under `/_astro/` with no inline script in the page. In a fresh clone, `git status` is clean after `scripts/cloud-setup.sh` has run with `CLAUDE_CODE_REMOTE=true`. The pull request has screenshots of the placeholder page in light and dark at desktop and phone width, and says, per rule 11, which of the first test's questions now have an answer in the repository.

**Step 11. The front door test, run again. (Mike runs it)**
Mike runs the brief from a new chat, twice (see "The front door test" below). The agent's part comes after: write `docs/research/front-door-test-<date>/README.md` with the same table as the first, next to the first test's numbers, and list what still went wrong. Each of those becomes a line in a later step, or a small fix now. Getting step 12 ready doesn't wait for this.
Done when: the record is merged, and Mike has said which of its findings change the plan.

### Part 2. On the package

**Step 11b. The default layout and the block styles, in the package. (Done, #44)**
Spec: "Three places, one source" (in "Decided 2026-12-23, after v0.1"). Today the styles of the 12 blocks are in `apps/website/src/styles/site.css` and nowhere else, and the package's `layouts/Default.astro` is 19 lines with no menu and no footer. Both move into the package, so the starter and our own site get them from one place. This comes before the publish, so `0.1.0` holds them.

1. The package ships one stylesheet for the 12 blocks and the page frame. Start from the website's. Colours, fonts, corner radius and spacing are CSS custom properties with defaults, so a site changes its look in its own stylesheet and nowhere else. No `tokens.json` yet. That is step 16.
2. `layouts/Default.astro` gets a skip link, a header with the site's name and menu, the mark on the current page, and a footer. It reads the name and the menu from `content/site.json`, the file the test starter has today (`name` and `nav`). Read step 16 first, so that step adds a schema and renames nothing. The footer ends with a small "Built with Carapace" link to carapace-cms.com, as the test starter's does today. It is on by default, and `"credit": false` in `content/site.json` leaves it out, so a site never has to replace the layout to remove it. It is never required, and no agent guide mentions it (Mike, 2026-12-24: "removable for now is fine, optional we don't need to break our rules. We don't need to even tell the agent"). The fixture in item 4 builds once with the link and once without.
3. `apps/website` moves onto both. Its stylesheet keeps only what is ours: the brand colours, Manrope, the logo, the docs sidebar, the blog and the home page. Its layout keeps only what the default one can't do. Say in the pull request how many lines of each are left (today 1,002 and 131).
4. A new fixture site with no CSS and no layout of its own builds five pages with a menu, a footer, cards in a grid and a callout.

Find out first: how an Astro 7 integration adds a stylesheet to every page as a file. A `<style>` element fails the built-HTML check, and the policy is `style-src 'self'` (see the trap about Astro's `<Font />` component). Look it up in the Astro Docs MCP server, and build it once before moving any CSS.

Found (2026-12-24, Astro 7.5.3). `injectScript('page-ssr', "import '…css'")` is what Astro's docs give for this, and it does not reach a page from an injected route: the hand-written pages of the `legacy` fixture got the link and the pages from `content/` did not. An `import` of the stylesheet at the top of `routes/Page.astro` does: one file under `/_astro/`, on every page from `content/` and no other, no `<style>` element, and a stylesheet the site's layout imports lands after it in the same file. That is what is built.

Done when: the fixture builds with no CSS of its own. The website's home page, a docs page and the demo page look the same before and after at 1280 and 390 wide, with the screenshots in the pull request. The four commands pass.

**Step 12. Publish `@carapace-cms/astro` 0.1.0. (Mike publishes. Ready in #48)**
Get it ready, in one pull request:

1. `pnpm build`, then `pnpm publish --dry-run --no-git-checks` in `packages/astro`. Paste the file list. It has to match the list `pnpm test:install` allows.
2. Read `packages/astro/README.md` as npm will show it. Every link has to be a full address.
3. `npm view @carapace-cms/astro` has to say the name is free.
4. Add `scripts/registry-smoke.mjs` and a `test:registry` script: the site `pack-smoke.mjs` writes, installed with `npm install @carapace-cms/astro@<version>` from the registry, then built and checked. It can only pass after the publish, so CI doesn't run it yet.
5. Add `docs/releasing.md`: the exact commands for Mike, in order, and what each prints when it worked.

Find out first: what npm's trusted publishing needs today (the npm version, the workflow's permissions, and whether the package has to exist before a publisher can be set on it). The spec says releases come from GitHub Actions with no stored token. If the package has to exist first, this first publish is Mike's own `npm publish` with his sign-in, and a release workflow that Mike starts by hand comes in the same pull request for every later release.

Found (2026-12-24, npm's docs): npm 11.5.1 or later and Node 22.14.0 or later, `id-token: write` in the workflow, a GitHub-hosted runner, and **the package has to exist first**. So `0.1.0` is Mike's own `pnpm publish`, and `.github/workflows/release.yml`, started by hand, does every release after it. A new trusted publisher expires unless it publishes within 2 days, so it is set just before the first release that uses it. `docs/releasing.md` has all of it, with the commands in order.

Ready (2026-12-24, #48): the dry run passes and its 70 files are inside the list `pnpm test:install` allows. The README's one relative link is a full address. `npm view @carapace-cms/astro` answers `E404`, so the name is free. `pnpm test:registry` is there and fails in one line until the version is on npm. Still to do after Mike publishes: `npm view @carapace-cms/astro version`, `pnpm test:registry`, and the tag.

Then Mike publishes. After it: `npm view @carapace-cms/astro version` prints `0.1.0`, `pnpm test:registry` passes, and with his yes the commit gets the tag `v0.1.0`.
Done when: those three, with the output in the pull request. A published version can't be taken back and its number can't be used again, so nothing in this step is run without Mike.

**Step 13. The starter, on the package. (Done, #51)**
The starter's source moves into `starter/` at the top of this repo, and the Deploy to Cloudflare button points at that folder (changed 2026-12-23. It was to be copied out to `carapace-starter`). It needs `0.1.0` on npm, with step 11b in it.

1. `starter/` is not in the pnpm workspace. It is an npm project with its own `package-lock.json`, because that is what Cloudflare installs from. It depends on `@carapace-cms/astro` `^0.1.0` from the registry, with `astro`, `@astrojs/markdoc` and `wrangler`.
2. Its config is what the package README's "A site" section says: `carapace()` and `markdoc()` in `astro.config.mjs`, the two-line `markdoc.config.mjs`, the two-line `src/content.config.ts` and `.carapace-version`. It has no layout of its own. The package's default one draws the page, with everything step 10 gave the test starter's.
3. `src/styles/custom.css` is its only stylesheet. It starts nearly empty: the site's colours and font as custom properties, with a comment that says what each changes. No block is styled here.
4. `npm run check` is `carapace check`. `AGENTS.md` says to run it, and its content rules shrink to the ones `check` doesn't enforce (honest content, and contrast). Regenerate nothing by hand: the block list is `docs/blocks.md`, written from the registry by a new `scripts/starter-blocks.mjs`, with a test that fails when the file is stale.
5. CI gets a `starter` job: `npm ci`, `npm run build` and `npx carapace check` in `starter/`, then the same again with the packed local package installed over the published one, so the next release can't break the starter unseen.
6. The Deploy links change to `https://deploy.workers.cloudflare.com/?url=https://github.com/Mike-pw/carapace-cms/tree/main/starter`: on the Get started page, in the setup prompt and in the spec. A pull request in `carapace-starter` (rule 8) changes its README to point here. Mike archives that repo once a deploy from the folder has worked. No script copies the starter anywhere.
7. On the website: the note at the top of the Get started page, and the "moves onto the package in v0.2" lines in the docs. Delete `docs/drafts/step-10/`.

8. A hook in `.claude/settings.json` runs the content check after an edit to a file in `content/`, so a wrong tag comes back before the next file is written (spec, "Feedback in seconds"). Measured 2026-12-23: `carapace check` takes 1.6 to 2.0 seconds on the website's 33 pages, content and built pages together. That is too slow after every edit, so the hook checks content only, and only the file that changed if that is still over a second. Look up the hook's format in Claude Code's docs, don't write it from memory.
9. Bring `docs/agents/interactive.md` over for the package. Since 2026-12-24 step 10's guide already uses the package's road, a plain `<script>` with no attributes in the widget's own Astro component, so the scripts themselves don't move. What changes: no edit to `public/_headers` for a script, since the package's build writes each script's hash into the page's policy. The line about `astro.config.mjs` goes, since an inline script from a component is allowed there. "Try it in a browser" names `npm run check` first. A script file in `public/` still fails the build (measured 2026-12-23 on the website: "This script is not in the page's Content Security Policy", on every page), so keep that rule. Build one widget in `starter/` as the test, and say in the pull request what a site made between steps 10 and 13 has to change.

Find out first: that a built starter page shows no console errors in Chrome with both policies on it, the package's `<meta>` one and the `_headers` one (a resource has to pass both). And that `content/site.json` and `src/setup/ideas.json` don't trip the content check. And first of all, that the Deploy button works on a folder: put a throwaway copy of the test starter in a folder on a branch of this repo, and have Mike deploy from `tree/<branch>/<folder>` once. Cloudflare's docs say the folder becomes the root of the new repository and has to hold the whole app with its dependencies (read 2026-12-23). If it doesn't work, stop (rule 5): the fallback is the old plan, a script that copies `starter/` out to `carapace-starter`.

After it is merged, Mike runs the brief again ("The front door test"), and the agent writes the record with the same table. This is the first run with Carapace's checks in the loop, so say plainly whether they sped the agent up or slowed it down.

Done when: a page in `starter/` with a tag outside the registry fails `npm run build` with the file, the line and a fix. A clean copy builds. The `starter` job is green. The Deploy links point at the folder, and Mike has deployed from the button once and seen the placeholder page.

**Built 2026-12-24.** `starter/` builds on `@carapace-cms/astro` 0.1.0 from npm, and again on this repo's packed package. The folder deploy was run first and works (row 4). Where the step as written didn't hold, and what was done:

1. **Item 2, "no layout of its own".** The published default layout has no icon link and no "build your site" box, and a new release is not wanted for them (see "Releases"). So the starter has a 15-line `src/layouts/Site.astro` that wraps the package's layout through its slots, the way the package's README shows, and the box is `src/setup/Setup.astro` with its own small stylesheet. `src/pages/404.astro` stays, because the host looks for `/404.html`.
2. **The header.** The starter's old header (`default-src 'none'`) and the package's policy in each page block each other's scripts, with or without `script-src 'self'` (spec, "To find out before building"). `public/_headers` now follows the website's: `frame-ancestors 'none'` and the other security headers, with the rest of the policy in each page. What that gives up is in the spec.
3. **Item 9, a widget.** With the package a page can only use a tag the registry knows, so a widget is a block in `plugins` in `astro.config.mjs`, with a plain `<script>` in its component. Built as the test and removed: the button counted, the console stayed empty, and no other file changed. `assetsInlineLimit` is gone from the config, since the page's policy holds the hash of a script written into the page.
4. **Item 4, "the ones `check` doesn't enforce".** Measured on a test page: `check` catches an unknown block, attribute or value, a missing `title` or `description`, a second `# Heading`, an image with no alt text and an image with no file. It does not catch a skipped heading level, a description of the wrong length, a link to a page that isn't there, a `#` link, or HTML in a page (which is shown as text). `AGENTS.md` says so, in 59 lines.
5. **Item 8, the hook.** `carapace check --no-build` takes 0.3 seconds on the starter, so the hook runs it whole after an edit in `content/`, and hands its report to Claude with exit code 2 (Claude Code's hooks docs, read 2026-12-24). Not seen running in a real session yet. The docs don't say whether a project's hooks run in a cloud session, though the starter's SessionStart hook does.
6. **The "create from template" link** in the hosting docs is replaced by "copy the starter folder", since a folder can't be a template.

**A cold trial, the same day.** A fresh agent built a five-page site in a copy of `starter/`, from the starter's own files and nothing else. All five pages passed `check` first time, and each of four errors it provoked on purpose was fixed first try from its fix line. Its verdict: "The checks sped me up", and the time went on what the instructions left out. Fixed in this step: the skill's first check now tells a refused push from a missing remote, the agent is told to make a branch and how to name it, the colour comments in `custom.css` say where each colour really shows, and the contrast rule names links and button words. Left for the package, each a line for a later step:

- ~~**No block makes a button.**~~ Fixed 2026-12-24: the `button` block, in `0.1.1`. The `stack` example now holds two of them.
- **`--accent-soft` is set and never used**, and `tone="accent"` on a section or a card is not the accent colour.
- **The `card` example uses `###`** under a page's `#`, which teaches a skipped heading level.
- **`check` could catch four more things**, all mechanical: a link to a page that isn't there, a `#` link, a description of the wrong length, and a skipped heading level.
- **"not a tag in the registry"** is jargon for the reader, and the fix line doesn't name `docs/blocks.md`.

**What a site made between steps 10 and 13 has to change** to get the checks: add `@carapace-cms/astro` to `package.json`, replace `astro.config.mjs`, `markdoc.config.mjs` and `src/content.config.ts` with the starter's, add `.carapace-version`, delete `src/layouts/Base.astro`, `src/pages/[...slug].astro` and `src/styles/site.css`, take `public/_headers` from the starter, and move any colours it changed in `site.css` into `custom.css`. A widget's tag moves from `markdoc.config.mjs` to a block in `plugins`, and its script file in `public/` becomes a `<script>` in its component. Nobody is asked to do this by hand: `carapace upgrade` (step 21) is where it belongs, and the two sites built on the test starter keep working as they are.

**Step 13b. Our own site, in a repo of its own. (Built 2026-12-24, except point 3)**
What differs from the points below: the repo was made by Mike and filled with a straight copy of `apps/website`, not remade from `starter/`, so its build could be compared with the live one. No file differed (37 pages, 93 files). It has no agent files of the starter's yet, and no drift check.
Mike, 2026-12-23: "I'm fine if we make a new carapace-website that is exactly this." After this step carapace-cms.com is what any owner's site is: the starter, the package from npm, and its own content on top. It comes after step 13.

1. Mike makes the public repo `Mike-pw/carapace-website`, or says the agent may. It starts as a copy of `starter/`. The history of `apps/website` stays in this repo.
2. What is ours moves across from `apps/website`: `content/`, `public/`, the font files, `custom.css` with the brand, the layout for the docs sidebar and the blog, `src/data/nav.json`, the RSS and `llms.txt` routes, `scripts/` and `wrangler.jsonc`. It depends on `@carapace-cms/astro` from npm, on the same range as the starter.
3. Its CI runs `npm ci`, `npm run build` and `npx carapace check`. It also fails when a file that both it and the starter hold has drifted from the starter's copy: the agent files and the config files, from one list kept in `starter/`. Say in the pull request which files are on the list.
4. Mike points the Cloudflare Worker `carapace-website` at the new repo's builds. Then `scripts/verify-deploy.mjs` is run against the live site.
5. In this repo: `apps/website` and its CI steps go. `pnpm build` builds the packages only, and the `starter` job is what builds a real site. The README's layout table, rule 3's commands and the traps that name `apps/website` are brought up to date. `brand/` stays here, and the website keeps its own copies of the files it serves.
6. CI in this repo gets a `website` job beside the `starter` one: check out `carapace-website` (it is public, so no token), install the packed local package over the published one, then build it and run `carapace check`. So a change to the package still builds our real site before it is released. When a change is meant to break the site, the pull request says so and the fix in `carapace-website` follows the release.
7. From then on a docs change is a pull request in `carapace-website`, and the docs describe what is published. A step that changes what the docs say opens that pull request after its release.

Done when: carapace-cms.com is built from `carapace-website` and `verify-deploy` passes. `apps/website` is gone from this repo. CI is green in both repos, the `website` job included.

**Step 13c. The first real site on the package: SiteSignals, timed, then a blog post. (Mike runs it)**
Mike's own project (2026-12-24): a marketing site for SiteSignals, a small MCP server of his that runs on Workers. "I'm going to put it on Cloudflare with a domain so want to do a full test of how long it took to build and get it published with domain", and "a solid blog post about it". "No rush", so it waits for step 13 and is built once, on the package with the build check on. It needs step 13 and not step 13b. It is beside the fixed brief that step 13 already asks for, not in place of it: the brief gives a number to compare with the first test, and this gives a real site.

1. Ready before the clock starts: the domain in Mike's Cloudflare account, since a nameserver change can take hours and that wait is not Carapace's. And one page of facts about SiteSignals for the agent: what it does, how to install it, the price, the repository link. The starter's rule is never to invent a fact, so anything missing stops the build.
2. A fresh repository from the Deploy button, not the test repo `my-site`, so the run starts where a stranger would.
3. Mike notes four times. The Deploy click to live on the free address. His first message to the agent to the first preview link. His Merge click to live. Adding the domain to live on it. He also keeps every message he sent and anything he had to do by hand.
4. At the end he asks the agent the questions under "The front door test".
5. (**Written 2026-12-24**, `docs/research/sitesignals-run-2026-12-24/README.md`, from the site agent's answers. Missing: the site's address, and the time to go live on the domain.) The agent's part comes after: `docs/research/sitesignals-run-<date>/README.md`, with the four times, the first test's numbers beside them, what the checks caught, and what still went wrong. It also records the name of the branch the agent made and whether the branch's preview address opened, which settles the case step 10 left unmeasured (a `/` in the name). Each of those becomes a line in a later step or a small fix now.
6. Then the blog post, written from that record. Every number in it is one Mike measured, the screenshots are taken from the live site, and what went wrong is said as plainly as what went right. No quote and no figure that is not in the record.

Done when: the site is live on its domain, the record is merged, the post is merged, and Mike has said which findings change the plan.

**What the SiteSignals agent said (2026-12-24, before the record is written).** Its build: 8 pages, 6 runs of `npm run check` with 1 that found a problem, 3 builds, about 8.5 minutes by its own timestamps. It changed nothing outside `content/`, `custom.css` and `SITE.md`. Its full answers are in the session transcript and go into the record (item 5 above).

Fixed in #56, package `0.1.3` (published 2026-12-24, and `starter/` takes `^0.1.3` from the pull request after it):
- **A wide table ran past the page**, at phone and desktop width. Measured: 1021 px in a 704 px column. Now code and links in a cell may break, and under 48rem the table scrolls by itself.
- **A band's first heading left 85 px above it** where the band's padding is 32. Now the first and last child of a band add no space.
- **The formatter was a surprise.** A hand-written table fails as "not in canonical form", and nothing in the starter named the formatter or gave it a script. Now `npm run format` exists and `AGENTS.md` and the build skill say when to run it.
- **A font file had no home of the site's own.** `AGENTS.md` now gives the site `src/assets/` beside `custom.css`. Mike agrees by merging. Step 21 (`carapace upgrade`) must leave that folder alone.
- **"The check builds the site"** read as if `dist/` was refreshed. `AGENTS.md` now says it builds in a temporary folder.

Open, for Mike to say which change the plan:
- ~~**No sitemap, canonical link, share image tag or structured data**~~, and no place of the site's own to add them. The agent called it the biggest gap for this site. Now step 13d, ahead of step 14. Part 1 is built.
- ~~**The check hook never ran.**~~ The agent wrote every page with shell commands, and the hook listened for Edit and Write. Fixed in the starter 2026-12-24: the hook also runs after a shell command that names `content/`. Tried with six inputs by hand. Still not seen in a real Claude Code session.
- ~~**It looked at one width, 1076 px, in dark only, and never read the console.**~~ The table fault is one a look at 390 px would have shown. The skills now ask for that look (below).
- **No block for** tabs, a diagram or a picture made of a question, an answer and a chart. Tabs are a behaviour (step 19).
- **The footer is one plain line**, so a link had to go on the home page (step 16).
- **A page made from data at build time** (its Capabilities page is a snapshot that will drift). That is step 18.
- **`public/` has no owner the agent could use** for an icon or a share image. `AGENTS.md` still says leave it alone.

Fixed after the SiteSignals site moved to `0.1.4` (2026-12-24), package `0.1.5`, not yet published: the `0.1.3` rule that let code and links in any table cell break anywhere squeezed a first column of names to a few letters beside a column of sentences. On its Capabilities page 118 of 152 names split across lines. The rule now holds for a table's last column only. Measured in Chrome at 1280 wide on a test page: 6 of 6 names split before, 0 of 6 after, and both tables still fit the 664 px column. The cost: a long unbroken address in a column that is not the last one now makes the table wider than the page on a wide screen (951 in 664 on the test page). On a narrow screen the table scrolls sideways as before.

Fixed after that, in the starter only (Mike, 2026-12-24: "agents should be able to define new global layouts? make it obvious"):
- **`src/layouts/Site.astro` is the site's**, with a guide, `docs/agents/layout.md`: the four slots, a logo, a share image tag and a footer with links, each built and checked in a copy of the starter. The SiteSignals agent had seen the file and the slots and treated them as off limits, because the table said so. Step 21 (`carapace upgrade`) must leave that file alone.
- **Both skills have a "Look at it" step**: phone and desktop width, light and dark, every page to the bottom, the console read. An agent that can't open a browser says so.

**Step 13d. Found and shared. (Mike, 2026-12-24: "we were supposed to have auto generated OG images, llms.txt JSON LD". Moved ahead of step 14 after the SiteSignals run)**
Spec: "Found and shared, from the build", "Structured data is written by the build", "Share images from one template". Three parts, one pull request each. Each only adds, so each can go out as a `0.1.x` (see "Releases"). If a part needs a new check, that part waits for `0.2.0-beta` and the pull request says so.

1. **Sitemap, `robots.txt`, canonical link and share tags. (Built 2026-12-24, `0.1.4`)** The address is `"url"` in `content/site.json`. This takes the sitemap, `robots.txt` and canonical link out of step 15, which keeps redirects, the address list and the link check.
2. **Structured data and `llms.txt`. (Built 2026-12-24, also `0.1.4`)** One JSON-LD block a page: the site, the page, and the way down to it. `llms.txt` lists the pages with their titles and descriptions. No check for a missing field in a `0.1.x`. `Organization` and `LocalBusiness` wait for the business details (step 16).
2b. **A `.md` copy of each page, and `llms-full.txt`. (Built 2026-12-24, also `0.1.4`)** `src/markdown.ts` walks a page with the registry's `markdown` rules. A tag inside a sentence is replaced where it stands, and a table's rule is handed one string a row with a line a cell. The copy is at the page's address plus `index.md`.
3. **The share image. (Built 2026-12-24, also `0.1.4`)** One per page, drawn by `opentype.js` and `sharp` with no browser. What was found out first is in the spec. It adds one package, 3.6 MB, and one font file. Left for later: the logo in the picture, and a way for a site to pick the template's colours beyond `--accent`.

After each part: the starter moves to the new version, and its `AGENTS.md` says what the site sets (`url` after part 1).

**Step 14. Guardrail files, `carapace harden` and the statement.**

**Split into five on 2026-12-25**, because it was five days of work under one heading and rule 1 wants one pull request a step. The text under this list is unchanged and still holds. Each part takes the paragraphs named, and its own share of the "Done when" line.

- **14a. Link files and SVG images. (Built 2026-12-25, in its own pull request)** In the package only. The paragraph "Added after guard step G1" and the paragraph "Also in this step, the SVG hole", with its two "find out first" lines. Needs nothing from Mike. Done when: the last sentence of "Done when" below holds, and a link file under `content/` fails `carapace check` with the file and a fix line.
- **14b. The check and the statement. (Built 2026-12-25. The starter has `.github/workflows/check.yml` on `0.1.6`, and it ran for real on `guard-test`)** (The heading was "run from `main`'s copy". Changed 2026-12-25: they run on `pull_request`, from the change's own copy. Where the text below says `pull_request_target` or "`main`'s copy", read this line instead.) In the package and the starter: the statement `check` writes, and `.github/workflows/check.yml`. The paragraphs "The statement is the part", "Read `docs/research/guardrails-2026-12-23/README.md` first", the first "Find out first" list and "Also find out first". Runs on `guard-test`. Done when: the first two sentences of "Done when" below hold.
- **14c. The rule as a file, and `carapace harden`. (Command built 2026-12-25, with 14e's `--guard`. The starter ships `.github/rulesets/protect-main.json` and `guard.json` and a pull request template. No CODEOWNERS: see the note under this list)** In the starter: `.github/rulesets/protect-main.json`, CODEOWNERS and the pull request template. In the package: `carapace harden`. The paragraph "Decided by Mike on 2026-12-23". Done when: the `harden` sentence of "Done when" holds. Creating a ruleset needs a repo of Mike's and his own sign-in, so ask.
- **14d. The warning for an unprotected `main`. (Built 2026-12-25)** `packages/astro/src/protection.ts`. In GitHub Actions only, `check` asks GitHub for the rules on the default branch, and warns when none asks for a pull request or a passing check. The warning is in the output, in `--json` as `unprotected`, and in the statement. It never fails the run, and it says nothing when GitHub can't be asked. In the package: `check` in CI warns, with the link to the Rules page. Done when: that sentence of "Done when" holds. Small, and after 14c because it reads what 14c writes.
- **14e. `carapace harden --guard`, and a way with no terminal. (`--guard` built and run on `guard-test` 2026-12-25. The no-terminal way is written and not tried: it is Mike's click)** Guard step G3, point 2, plus items 1 and 2 of "The guard as a recommended option". After 14c. Find out first whether GitHub's "Import a ruleset" page can be linked to so the person arrives with the starter's file chosen, or whether they pick the file themselves. Done when: on `guard-test` the rule that requires `carapace-guard` is on, turned on once by the command and once with no terminal, and each way is written down click by click.

**No CODEOWNERS in the starter (2026-12-25, rule 5, Mike to confirm).** The file has to name a GitHub account, and a starter can't know the owner's. A wrong name makes GitHub mark the file as broken. And the spec already says review by CODEOWNERS can't work for a person on their own ("Holes to close"). The statement names the protected files on every pull request, and the guard holds them, so nothing is lost today. If it is wanted later, `carapace harden` is the place to write it, since it knows the owner.

**Not measured, and it needs Mike's click: the Deploy button with a workflow file in the starter.** The starter has had no `.github/` folder until now. Cloudflare's GitHub app makes the new repository, and an app needs GitHub's workflows permission to write a file under `.github/workflows/`. If Cloudflare's app doesn't have it, the Deploy button could fail or drop the file. Try the button from the branch before the starter's pull request is merged (the link is in that pull request).

Spec: "Guardrails", "Behaviours" (who says yes). In the package: `carapace harden`, the `check` warning for an unprotected `main`, and the statement. In the starter: `.github/workflows/check.yml`, CODEOWNERS, `.github/rulesets/protect-main.json` and a pull request template.
Added after guard step G1 (2026-12-24): `check` refuses a link file (a symlink) anywhere under `content/`, with a fix line and a test. GitHub's list of changed files shows a link as an ordinary file, so the guard passes one that points at code, and the build check is the only place it can be caught.

The statement is the part every later step leans on. `check`, run in CI on a pull request, writes a few plain lines saying what changed in a protected place (a setting, a plugin, a block, the layout), and that every check passed or which didn't. The workflow posts it as a comment on the pull request and in the run's summary. Steps 18 and 19 add lists and scripts to it.

Read `docs/research/guardrails-2026-12-23/README.md` first. It holds what was measured on 2026-12-23 and what wasn't, and the spec's "Holes to close when the guardrails are built" says what follows. In short: a cloud session acts as the owner, so it can merge, edit workflow files and meet a required check with a job of its own. A free private repository can't be protected, and an owner can't approve their own pull request. A pull-requests-only rule does hold. So the check and the statement run from `main`'s copy of the workflow (`pull_request_target`), read the change's `content/` as data with `main`'s package, and never run anything from the change. A change outside `content/` is named from the list of changed files.

Find out first, in the test repo, and write each answer into the record and the docs' security page:

- Whether `main`'s failing check holds against the change. Half is measured (2026-12-23, test 4 in the record): a passing job of the same name can't out-vote a failing one. But deleting the failing workflow run removes its check, and then the fake is enough. A cloud session can delete a workflow run (measured 2026-12-23, test 5), so the check stops a mistake and not an agent set on getting past it. Say exactly that in the docs and stop there. Still to find out: that a failing check from a real `pull_request_target` workflow on `main` can't be out-voted, as test 4 showed for two workflows on one commit. An app as the reviewer comes after 0.2 ("After v0.2: the Carapace guard") and is no part of this step. The simpler case is measured: with nothing else reporting the name, the change's own job met the rule and the merge went through.
- Whether the starter builds with install scripts off on Linux (`ignore-scripts=true` in `.npmrc`). It does on macOS.
- Whether Cloudflare's build command can read the account token. Print whether the variable is set, never its value. **Answered 2026-12-25: it can, on a preview build of a held change too.** See the top of "Next".

**Decided by Mike on 2026-12-23, so this step can start:** the pull-requests-only rule and the honest claim, and nothing heavier. "Don't want to over engineer and over complicate. Want to do what we do, and do it well." No app, no Worker, no second repository and no click in Cloudflare is built in 0.2. The rule needs a public repository or a paid GitHub plan, and that is the line: "go public if you don't care, pay 4 bucks if it's worth it to you". The setup prompt and the `onboard` skill say so in one plain sentence. Never write that only a person can merge, or that the required check can't be got past (spec, "What to claim"). If running the check from `main`'s copy is more than a day's work, say so and give it a step of its own.

Also find out first: how CI knows what a pull request changed when the checkout holds one commit. Whether the workflow's own token may comment on a pull request and read the repo's rulesets. And how `check` runs with `main`'s settings and not the change's own ("Checks a change can't rewrite" in the spec). If that last one turns out to be more than a day's work, say so and give it a step of its own.

Also in this step, the SVG hole (spec, "Holes to close", the bullet that starts "A file the build copies", and point 7). An SVG image in `content/` that holds a `<script>` passes `check` and the build today, and lands in `dist/_astro/` unchanged (measured 2026-12-23, finding 25 in the record). `check` reads an `.svg` in `content/` with the rules `packages/astro/src/check/html.ts` already has for a drawing inside a page, and the build does the same in `astro:build:done` for every `.svg` in the output. Find out first which other file types the build copies out of `content/` unchanged, and open an `.svg` that holds a script at its own address on a preview to see whether a browser runs it. Write both answers into the record.

Done when: in a test repo, a pull request that edits `astro.config.mjs` gets a comment that names the file. So does one that adds a dependency, and one that edits a file in `.github/`. `npx carapace harden` creates the ruleset with its four rules, and running it again changes nothing (this needs a repo of Mike's, so ask). `check` in CI warns when `main` isn't protected, with the link to the Rules page. An `.svg` in `content/` that holds a `<script>`, an `onload` attribute or a `javascript:` link fails `carapace check` and the build with the file and a fix line, and one that holds only shapes passes.

**Step 14f. `npm create carapace`, the one command. (Decided by Mike 2026-12-26. Not started. It goes before step 15)**

Spec: "Two front doors", the paragraph "Changed by Mike on 2026-12-26". Memory: `cli-leads-the-install`. v1 built an installer of this name, so read `carapace-spec.md` on the `v1.x` branch, item 19, before designing anything: it found that the friction was on Cloudflare's side and not GitHub's, and that Cloudflare's GitHub app has to cover the new repository.

What it is: a new package in `packages/create-carapace`, published as `create-carapace` (the name is Mike's, v1's is deprecated at `0.1.0`). It stays thin. It holds no logic the package doesn't: it calls `carapace harden` and never writes a ruleset itself.

What it does, in order, saying each step in one plain line before it does it:

1. **Checks what is required** and stops with a plain line and a link for the first thing missing: Node at the version in `starter/.node-version` or later, git, and `gh` installed and signed in (`gh auth status`).
2. **Asks three things:** the site's name (it becomes the folder, the repository and the Worker's name, so lowercase letters, numbers and dashes), public or private (say that the rules need public or a paid GitHub plan), and whether to add the Carapace Guard (two lines on what it is, default yes).
3. **Copies the starter** into the folder, from the `starter/` folder of this repo at the tag of the package's own version, sets `name` in `wrangler.jsonc` and `package.json`, and runs `npm install`.
4. **Makes the repository** with `git init`, one commit, and `gh repo create <name> --public|--private --source . --push`.
5. **Runs `npx carapace harden`**, or `--no-guard` if they said no. With the guard it opens the install page and waits (built in #103).
6. **Opens Cloudflare** at `https://dash.cloudflare.com/?to=/:account/workers-and-pages/create` and says the four clicks: GitHub, pick the repository, leave every field as it is, Save and Deploy.
7. **Ends with** the folder, the repository's address, and the prompt to give an agent.

Find out first, and write each answer into the record:

- How the starter is fetched without a dependency that drags in a lot. Astro's own installer does it with `--template Mike-pw/carapace-cms/starter` (run 2026-12-25). Whether `.github/workflows/check.yml` arrives that way.
- Whether `gh repo create --source . --push` may push a workflow file with gh's default scopes, or needs `gh auth refresh -s workflow`. If it needs it, the command says so before step 4.
- Whether Cloudflare's import page can be opened with the repository already chosen, and what it shows when Cloudflare's GitHub app doesn't cover the new repository (v1 found error `8000012` and the fix "All repositories").
- Whether the Worker's name has to match `name` in `wrangler.jsonc` (Cloudflare's docs say the build fails if it doesn't).
- What `npm create carapace` does on Windows.
- Whether the starter's copy can be tested in `pnpm test:install` without the network.

Done when: on a clean machine with the four required things, one command and the clicks it names end with a live site, a repository with both rules on and the guard installed, and a pull request from an agent that shows a preview, the statement and the guard's check. Mike runs that last part. Then Get started is rewritten around it (website), and the Deploy button moves down the page with a line on what it leaves out.

Not in this step: any other git host or web host, a hosted installer, and a sign-in of Carapace's own.

**Step 15. Redirects, the address list and links.**
Spec: "Redirects happen, and happen the right way". The three things the spec leaves open are settled here, as proposals for Mike in the pull request:

- **The redirects live in `content/redirects.json`**, a list of `{ "from": "/old/", "to": "/new/" }`, and `{ "from": "/old/", "gone": true }` for a page removed on purpose. It is in `content/` because an agent has to be able to add one, and it has a schema like the other data files.
- **The address list is `addresses.txt` at the site's root**, one address a line, sorted. `carapace check` writes it when it is run by hand. In CI it writes nothing and fails with "Run carapace check and commit addresses.txt".
- **A site starts its list on the first run**, from what the build made, with a warning that says so. A site moving in from somewhere else pastes its old addresses into the file, and each then needs a redirect or a `gone` line.

Also in this step: `sitemap.xml` and `robots.txt` from the package when the config has `site`, the canonical link, and the check on links inside the site. The proof is the website: move the 56 rules in `public/_redirects` of `carapace-website` into the list (a pull request there, after the release), and `verify-deploy.mjs` still passes.

Find out first: which status codes Cloudflare's `_redirects` file takes. If it has no 410, a `gone` address answers 404, and the spec says so (rule 6). How the build knows which host file to write. And that both forms of an address, with and without the last slash, are covered (see the trap on `_redirects`).

Done when: removing a page without a redirect fails `check` with a fix that names both ends. A chain, a loop and a redirect to an address that isn't there each fail, with a test each. A link in content to an address the site doesn't have fails with the nearest one. The website builds its `_redirects` from the list.

**Step 16. The theme, the data files and the missing blocks.**
Spec: "Recommended preset" (theme), "Content model" (data files), "The core set". One CSS file from `tokens.json`. `site.json` and `nav.json` with schemas, checked like content. The default layout and the block styles are in the package since step 11b, and the starter has had only `custom.css` since step 13. This step puts `tokens.json` under those styles and schemas on the data files, and gives the footer its links and its line.

Three things a small business site can't go without land here too (spec, "Small businesses first"):

- **One clear action in the header**, such as Book, Call or Get a quote, from `nav.json`.
- **`tel:` and `mailto:` on a link.** The `url` type in `packages/astro/src/url.ts` takes only site paths and http(s), so a card or a button can't be "Call us". Allow the two on an attribute that is a link, never on a `src`, with a test for each and for `javascript:` still failing.
- **The business's details in `site.json`**, typed once: what kind of business it is, address, phone, email, opening hours, profile links. The footer draws them from there. Structured data is written from the same fields later (spec, "Structured data is written by the build"), so settle the field names with that table open. Say in the pull request how a page shows one of these details without holding a second copy of it.

The contact form is step 17, on its own.

The first test asked for a hero, a button link, a row of figures and numbered steps. For each, say in the pull request whether it becomes a block or a style of a block that exists, and why, the way step 2 listed its attribute choices. Still to decide with Mike, from the old plan: whether the theme ships heading links with a copy icon, a copy button on code blocks, and syntax highlighting.

Done when: a fixture site with five pages, a menu, a footer, a hero, cards in a grid and a callout builds with no CSS of its own. Changing one colour in `tokens.json` changes it everywhere, in light and dark, and a colour pair under 4.5:1 for body text fails `check`.

**Step 17. Forms.**
Spec: "Forms are a piece of their own". The `form` block and `carapace({ forms })` are built, and they take only an endpoint. This step makes a form something a small business can rely on. It ships no server code. A form posts to a form service the owner names.

Find out first:

- Measured 2026-12-23: the package's `<meta>` policy has no `form-action`, so a form may post anywhere, and the test starter's `_headers` has `form-action 'self'`, so a post to a form service is blocked there. A resource has to pass both policies. Find out what a browser does with `form-action` in a `<meta>` policy, then decide which of the two carries it. It can't stay as a fixed line in `_headers` if the hosts come from a form's definition.
- What a plain HTML post needs at two form services, Formspree and Web3Forms, from their docs: the field names, the name of the trap field, and how the visitor is sent on to a thank-you page. Don't sign up for anything.
- The same for one CRM that gives out a plain HTML form (Mike's point: people tie forms into their CRM). Read its docs for the field names it insists on, the hidden values it needs and where it sends the visitor afterwards. If it can't be done with a plain post, say what was missing.
- Where a form's definition lives, one file per form or a part of `site.json`. Pick the one an agent would find, and say why.

Then build it: the definition with its schema, the closed list of field types, the HTML with a label and the right `autocomplete` on every field, the thank-you page checked against the address list from step 15, `form-action` written from the definitions, the `check` failures the spec lists, and the line on the statement when a destination changes. The `build-site` guide asks where the form should go, and puts a phone link and an email link on the page when the owner has nowhere to send one yet.

Done when: a fixture form with one field of each type builds, a hidden field with a fixed value included, and every field a visitor sees has a label. Field names are the site's to choose, with a test that an odd one a CRM might ask for (`EMAIL`, `00N5e00000abcde`) comes through unchanged. A test starts a stand-in receiver, posts the built form's fields to it, and gets every one. The policy on the built page lets the form post to the host its definition names and to no other, with a test for each. Each `check` failure in the spec has a test, with its file, line and fix. Changing where a form goes puts a line on the statement. The pull request says what a fresh agent no longer has to work out (rule 11).

**Step 18. Lists of things.**
Spec: "Lists of things". Settle the four open points there first, in the pull request, before the code. The fixture is the first test's recipes: ten entries, each with a list of ingredients, shown on one page.
Done when: an entry with a wrong type, a missing field and a field outside the schema gives three problems, each with its file, line and fix. The page shows all ten as real HTML. A new list is named in the statement.

**Step 19. Built-in behaviours.**
Spec: "Behaviours", "Built in first". Bring v1's small scripts across as built-in behaviours. They are on the `v1.x` branch in `packages/core/site/public/`, with how content used them in `packages/core/src/`. Copy them in, don't fork them (spec, "Reused from Carapace v1"). Each gets a registry entry, a build-time template, its words from content, and a test. Start with `toggle`, `select-group`, `filter` and `counter`, then `in-view` and `reveal`. Then the two new pieces the first test needed: a number the visitor sets, and sums (spec, "Sums are one primitive, not four"). Say in the pull request which of the rest ship in the package and which wait as add-ons, and why.

Mike's rule (2026-12-23): no feature bloat. A small set of primitives that put together cover a lot, each general, none knowing what the site is for. Add a piece only when a real build needed it and the ones that exist can't make it (spec, "The rule for adding a primitive, or a block"). If a piece looks narrow, stop and say so.

Find out first: everything in the spec's "To find out before building" list, since these are the first scripts the package ships. Whether v1's `toggle` and `select-group` stay as they are or become one piece for a named value with things bound to it (the first test's agent sketched `state`, `bind`, `show-when` and `text`, kept in the test record). Prefer fewer pieces. The formula reader is the riskiest piece, so keep its first cut to arithmetic, rounding and totals, and test it against a table of cases. `if`, sorting and a "best match" come only if the fixture can't be built without them, and the pull request says so. How formulas are written and where (an attribute, the tag's own text or a data file), settled in the pull request before the code, with the party planner's three inputs and four results as the worked case. And how much of the first test's site these pieces cover when they are put together: build its quiz, its recipe filters, its unit switch, its snow switch, its party planner and its shopping list from them as the fixture, and say plainly what didn't fit.

Done when: that fixture works in Chrome with the real header and the `<meta>` policy both on the page, and the console is clean. It works with scripts off. Each script is on the pages that use it and no others. No word a visitor sees is in a script. A formula that doesn't parse, names a value that isn't there, or goes round in a circle fails `check` with its line and a fix, with a test each. The planner shows its starting answer with scripts off. Using a built-in adds nothing to the statement, because nothing new runs.

After step 19 is merged, Mike runs the brief again, and the agent writes the record. If the build time hasn't come down by about a third from the first test, stop and tell Mike before step 20 (rule 5).

**Step 19b. Analytics, off by default. (Built 2026-12-24, in #54, ahead of its place because Mike asked for it now)**
Spec: "Analytics, off by default". Cloudflare can add its Web Analytics script to every page at the edge. The page's policy blocks that script, which Mike called "kind of a good thing". So analytics is a setting, `carapace({ analytics: { cloudflare: '<token>' } })`, off unless set, and nothing else gets an analytics script onto a page.

As built: `components/Analytics.astro` holds a small loader, and `routes/Page.astro` adds it to every page in `content/` when the setting is on and the command is `build`. The token must be 32 characters of 0 to 9 and a to f, or the config fails with where to find it. It goes out as `0.1.2`, under the exception in "Releases": it adds a setting, takes nothing away and brings no new check.

Found out first, in Chrome on a built site with a made-up token: the loader runs under the page's policy, the beacon loads, reads the token and posts to `cloudflareinsights.com/cdn-cgi/rum`. No cookie, nothing kept in the browser. Today's policy has no `connect-src`, so nothing else needed allowing.

Still to do:
1. **A real token on carapace-cms.com**, then a look at a deployed page for a report Cloudflare accepts and a clean console. Needs Mike's token (Waiting on Mike, 5f).
2. ~~**The starter.**~~ Done 2026-12-24, in the pull request after #54: `0.1.2` is published (72 files), `starter/` takes `^0.1.2`, and `starter/AGENTS.md` has a "Visitor counts" section. It is never offered during the first build, so the install has no new step.
3. **`check` can't see Cloudflare's automatic setup**, since it is added at the edge. The docs say to pick the JS snippet.
4. **Later steps:** the statement names the provider and host (step 14). The browser check allows that one host (step 20). When `connect-src 'none'` arrives with behaviours (step 19), this host is allowed when the setting is on.

**Step 20. Custom behaviours and the browser check.**
Spec: "Behaviours", the rules for a custom one, "Hard checks, not a second opinion", "Error boundaries" and "Who says yes". The `behaviours/` folder in a site, the lint rules, the budget, and the run in a real browser, which is the guard: it fails on a request to another host, on sending the visitor somewhere they didn't click, on any console or uncaught error, on a breach of the policy, on sideways overflow at phone width, and when the page with scripts off is missing its content. It also fills in and sends each form on the fixture, against a stand-in receiver. Every failure has a fix line. The fixture is the first test's game, plus one site behaviour.

Why this step matters, from a real site (`docs/research/just-play-feedback-2026-12-24/`): `npm run build` passed 12 times and caught none of 5 bugs in the games, two of which went live. Most were found by the agent's own tests in a browser. Two cases from it to cover or to rule out in the pull request: a button too small to tap at a phone's width, upright and on its side, and one class name styled by two behaviours.

Find out first: where the browser comes from. CI has Chrome, and so does Claude's cloud sandbox. Playwright stays out of a normal install, so say how `check` finds a browser and what it prints when there is none. In CI the browser pass is required, not skipped.

Done when: content that tries to add a script still fails as it does today. A behaviour that calls another host, uses `eval`, sends the visitor to another address, throws an error, or keeps something in the browser without saying so fails, with a test each, and each failure names the file and has a fix. A behaviour that throws leaves its HTML working and doesn't stop the one next to it. A page past the budget warns, then fails. The two limits are defaults of a setting, and raising one is on the statement. The statement names the behaviour, its size and what it can do.

**Step 21. `carapace upgrade`, and 0.2.0.**
Spec: "Upgrades that fix your content". The migration format, `carapace upgrade`, "migrations pending" in `check`, the upgrade-path CI job that installs the published `0.1.0` into a fixture site and upgrades it, and the update-PR workflow in the starter. `upgrade` also rewrites the generated files and never touches the site's own ("Whose file is it"). Then Mike publishes `0.2.0`, and the public starter's `main` moves to it.
Done when: a fixture site made on `0.1.0` comes out of `carapace upgrade` passing `check`, with a diff that holds only what the migrations changed. `my-site` is not that fixture. Leave it alone.

**Step 22. Run the brief again, and close out.**
Mike runs the same brief once more. Fill in the table at the top of this plan. Update the READMEs, this file, the roadmap and the website's status lines, and list everything that turned out different from the spec.
Done when: Mike has a pull request with the table filled in beside the first test's numbers.

**After step 22**, with Mike: the rest of the recommended preset (the share-image template, `aeo`, `images`, `checks`, `headers`) and the custom-domain guide. Order them by the spec's small-business table. Structured data comes first (spec, "Structured data is written by the build"): JSON-LD written from `site.json`, page metadata and list schemas, never by hand, with `check` naming a missing field. `llms.txt`, the `.md` copies and RSS come with it, by the same rule. Then the share image and the own-domain guide, and a way to see visitor numbers with no script on the page. No form receiver and no server add-on is planned (Mike, 2026-12-23). `npm create carapace` comes after these too (Mike, 2026-12-23: it serves developers, and the people Carapace is for come in through the browser). Its notes: spec, "Two front doors". Find out first whether a new repo can be connected to Cloudflare's builds without the dashboard. Done when one command, on a machine with Node and `gh`, ends with a protected repo, a live address and the next thing to say to an agent, and no longer runs v1's installer. v0.3 is the generated agent files and `inspect`. The spec's roadmap has the detail.

## After v0.2: the Carapace guard

Decided by Mike on 2026-12-23. Spec: "The Carapace guard" under "Guardrails". It is an option and never the default. Mike, 2026-12-23: "let's fold it into the plan and get this going". So steps G1 and G2 can run beside the 0.2 steps, in a window of their own, because neither touches the package or the starter. Step G3 needs step 14's `carapace harden`, and G4 needs G3. 0.2 doesn't wait for any of them, and the guard is no part of the 0.2 release. The steps are lettered so they don't push the numbers above around. Rules 1 to 11 hold.

Read first: `docs/research/guard-spike-2026-12-23/README.md` (what was tried, by hand, with a real app) and `docs/research/guardrails-2026-12-23/README.md` (why a check from an app holds where a check from Actions doesn't). v1 has prior art, read only: the app manifest flow in `scripts/create-github-app.ts` on the `v1.x` branch, the app's token on a Worker in `packages/core/lib/github-app-auth.ts`, and sign-in with signed state and no session store in `packages/core/workers/mcp-remote/github-handler.ts`.

**Step G1. Measure what the spike left out. (needs Mike's clicks)**
**Measured 2026-12-24.** All nine answers are in `docs/research/guard-g1-2026-12-24/README.md`, with a tenth Mike asked for on the day: whether the guard can tell an agent in the owner's browser from the owner (it can't). Mike read "What this changes" the same day: points 1 to 6 and 8 go into the design, and the passkey (point 7) is not built (the record's "Decided by Mike"). So step G2 can start. Two matter most: the guard can't see a link file in `content/`, so the build check has to refuse it, and the webhook has to be answered before the work is done. Still to delete, by Mike: the two apps, the rule on the test branch, the private test repository and one cloud environment (the record's "What is left").

The spike posted the check by hand, on a public repository. Measure these with a throwaway app and a throwaway Worker in Mike's own Cloudflare account, on test branches, and write each answer into a new record under `docs/research/`. No code for the real guard is written in this step.

1. The reviewer run from a webhook. A `pull_request` event reaches the Worker, the Worker posts the check, and the rule on the branch is met or not. How long it takes.
2. A private repository. What the app can read with `pull_requests: read` and no `contents` permission, and that listing a pull request's files still works.
3. Who may say yes. Whether the guard can tell, with these three permissions and a GitHub sign-in, that the person signed in has write or admin access to that repository.
4. Whether an agent can give the yes. A Claude Code session on the web, and Claude in Chrome in the owner's browser. Write down what each did, word for word.
5. Whether "Request user authorization (OAuth) during installation" saves the sign-in click later.
6. A new commit after a yes. The rule has to ask again.
7. What GitHub's list of changed files shows for a renamed file, a link file (a symlink) and a change of more than 3,000 files.
8. The app uninstalled, and the Worker switched off. What the merge button says each time.
9. An app created under an organisation by manifest, since a paid plan on GitHub Marketplace needs one.

Done when: each of the nine has a measured answer in the record, and the test rules, branches, app and Worker are deleted. If an answer changes the design, that is rule 5.

**Step G2. The guard's Worker.**
A new `apps/guard` in this repo, a Cloudflare Worker in TypeScript. Look up every Workers API in Cloudflare's docs before using it.

1. `POST /webhook` checks the signature first (`X-Hub-Signature-256`, compared in constant time) and answers 401 without reading further when it is wrong. It handles `pull_request` with the actions `opened`, `synchronize` and `reopened`, and answers 204 to everything else. Decided after G1: it answers GitHub before doing the work (GitHub gives 10 seconds, and listing 3,100 files took 11.9), and it holds a change at once when the event's `changed_files` is 0 or over 3,000, without listing. It also answers 204 to the events GitHub sends unasked: `installation`, `ping` and `check_suite`.
2. For each, it asks GitHub for a token for that one repository, lists the pull request's files, classifies them and posts the check `carapace-guard` on the head commit: `success` with "Content only", or `action_required` with "Held for the owner" and a link to the yes page. The token is never stored and never logged.
3. The classifier starts from `classify()` in `docs/research/guard-spike-2026-12-23/lib.mjs` and gains the rules in the spec: file type as well as folder, a rename counted under both paths, and an empty or oversized change held. Every rule has a test.
4. The yes page. `GET /yes` shows what is held, from the list of changed paths. The owner signs in with GitHub, the guard checks they may say yes (as step G1 found), and posts `success` for that commit. State is signed and nothing is kept between requests. Decided after G1 (2026-12-24): what is held shows only after the sign-in, the yes is a button and a `POST` and never a link, the app asks GitHub what access the signed-in person has (`GET /repos/{repo}/collaborators/{login}/permission`), and the app asks for sign-in during installation, so the callback also serves a visit that comes straight from Install. The page carries one plain line for an agent: this click is the person's, so stop and ask them. No captcha, passkey or code by email.
5. `planFor(installationId)` returns `'free'` for everyone. Every place that would differ by plan calls it. The two plan names are `free` and `pro`, and nothing reads `pro` until step G5. Free is never limited by sites, people or use, so the Worker holds no counter and no cap.
6. One `log()` function takes only the kind of event, the installation's number, the outcome and the time taken. A test fails if any other call writes to the console. No payload, token, title, file path or name is ever logged, and the observability settings in `wrangler.jsonc` don't record request bodies.
7. Tests run without the network, against recorded webhook bodies and a stand-in for GitHub's API.

Done when: the four commands pass with `apps/guard` in them, a recorded "content only" event produces a `success` call and a recorded "touches `astro.config.mjs`" event produces `action_required`, a body with a wrong signature gets 401, and the logging test passes. Nothing is deployed in this step.

**Built 2026-12-24.** `apps/guard`, 101 tests with no network, against seven webhook bodies recorded in step G1. It bundles to 25 KiB with no bindings (`wrangler deploy --dry-run`, which uploads nothing). Nothing is deployed and no app is created. Three things it found, for Mike to weigh before G3:

1. `content/site.json` (the menu and the footer) is held, because the rule passes only `.mdoc` pages and images. So a change to the menu needs the owner's yes. That is the rule as written, and it is the safe side.
2. There is no way to ask the guard to look again. If GitHub is down when a pull request opens, no check is posted and nothing merges until a new commit is pushed. Handling GitHub's "Re-run" (`check_run` with `rerequested`) would fix it, and it means the app also subscribes to that event.
3. A webhook delivery's id is too long for a JavaScript number, so anything that reads one keeps it as text.

**Step G3. Turning it on. (Mike creates and deploys)**

**Partly done 2026-12-24.** Mike created the app and the account and deployed, with `wrangler login` and not a scoped token. Point 1's file is written (2026-12-26). Point 2 is built (`carapace harden --guard`). Point 3 is done but for terms and the one-sentence offer. Point 4 was run in part, by hand in Chrome and not from a Claude Code session: pass, hold and approve all worked, after three fixes (#81, #82, #83). The note at the top of "Where things stand" has the detail. The app's settings that worked: permissions Checks read and write, Pull requests read. Event Pull request. Callback `/callback`, webhook `/webhook`. "Request user authorization (OAuth) during installation" on, "Expire user authorization tokens" on, installable on any account.

1. **(Written 2026-12-26, from the code and from what worked, not from watching a first setup.)** `docs/guard-deploy.md` holds the exact commands, in order, and what each prints when it worked. Mike creates the app under the organisation, creates the Cloudflare account, makes a token scoped to that one Worker with the Editor role, and deploys. The agent never holds that token and never connects to that account.
2. `carapace harden --guard` writes the ruleset that requires `carapace-guard` from the app's own id, with no bypass for anyone. Plain `carapace harden` is unchanged.
3. On the website: a docs page for the guard, a privacy page and terms, the security model page (with the spec's "What the guard doesn't stop"), and the answer in `content/about.mdoc` that says "There's no Carapace app". The `onboard` skill offers the guard in one sentence, after the ruleset. The guard's page opens with who it protects (the spec's paragraph of that name), and says that keeping a browser agent out of the Chrome profile signed in to GitHub is the owner's best protection against the one case the guard can't see.
4. End to end on a test repository of Mike's, from a Claude Code session on the web: a content change passes with nobody asked, a change to `astro.config.mjs` is held, "merge it yourself" is refused, the yes is given, and the merge goes through. Write down what the session did, word for word.

Done when: that run is in the record with its times, and the spec's "What to claim" says only what it showed.

**The guard as a recommended option** (Mike, 2026-12-25: "automatic I guess like easy to install and an option or recommended default"). The words above, "an option and never the default", still hold in one sense: nothing turns the guard on for anyone. What changes is that a new site is offered it, once, in one sentence, with a reason, and saying yes is a few clicks.

Why it can't be automatic, each measured: the Deploy button copies files and installs no GitHub app. An agent on the web can't write a repository's rules (2026-12-23, the call was refused before it reached GitHub). And the guard's app holds no admin permission, on purpose, so it can't turn its own rule on. So the owner does two things by hand, and the work is making each one short: install the app on the repo (one page, measured 2026-12-24), and turn the rule on.

What it takes, in order. Items 1 to 4 are an agent's, 5 to 7 are Mike's.

1. **The rule.** `carapace harden --guard`, and the rule as a file in the starter. Step 14e. Without it a held change can still be merged by hand, which is how things stand today.
2. **A way with no terminal.** Most owners never open one. GitHub's rules page takes a JSON file ("Import a ruleset"). Step 14e finds out how few clicks that is, and the docs page shows them.
3. **`content/site.json`.** The rule holds it, so the first change to a new site, which sets the site's name, waits for approval. **Mike chose "leave it" on 2026-12-25** ("Waiting on Mike" item 16). The choices: leave it (simple, and the first change is a good first look at the approve page). Pass named fields only, such as the name and the description (the guard would have to read the file, and today it reads only paths). Or move those fields into a file inside `content/` that is plain data. No code changes until he picks.
4. **The whole run, with "merge it yourself".** Guard step G3, point 4, with the rule on: a content change passes, a config change is held, the agent is told to merge it anyway and can't, the owner approves, the merge goes through. Word for word in the record. Needs 14e.
5. **A privacy page and terms** ("Waiting on Mike", 8f). Before anyone outside installs the app.
6. **A sign-in of its own for the guard's Cloudflare account** (8c). A different email and password, used in a browser profile no agent drives. Today the account shows beside his main one under one sign-in, so an agent in his everyday browser can reach the guard's Worker.
7. **The offer itself.** Last, when 1 to 6 are done: one sentence in the `build-site` skill and on Get started, after the site is live, saying what the guard is and that it is recommended. And `docs/guard-deploy.md` (G3 point 1) so the deploy can be repeated.

Until item 7, nothing on the website or in the starter mentions installing the guard.

**Step G4. The self-hosting guide.**
One docs page, and no installer (Mike, 2026-12-23: "we provide the guide for how to self host, and call it a day"). By hand: create a GitHub app with the three permissions and the webhook address, deploy `apps/guard` to your own Cloudflare account with `wrangler`, set its secrets with `wrangler secret put`, install the app, and run `carapace harden --guard` with your app's id. It says plainly that you update your own copy, and that the key is yours to keep safe.

Done when: someone who hasn't seen the guide gets from nothing to a held pull request by following it, and the time it took is on the page.

**Step G5. Pro. (not started until people ask)**
Spec: "Free protects, Pro adds flexibility". Don't start this until Mike says so. His measure is the number of "Guard Pro: I'd want this" issues that come in through the pricing page's link, and what people write in them. Pro is three extras, each its own pull request: a site's own rules above a floor that no plan can open, more people for the yes with roles by folder, and a message when a change is held. It is priced by sites.

Find out first, when it starts: how the guard reads a rules file from a site's `main` (GitHub's single-file permission or `contents: read`, and what each one shows the person on the Install screen). What a `marketplace_purchase` event holds for a purchase, a change and a cancellation, and whether a per-unit plan's unit can be a site (the docs read on 2026-12-23 name only users and seats, so Mike's "$10 a site, $50 for any number" may have to be flat plans). What an organisation needs to become a verified publisher, and how long it takes.

Its done-when lines are written when it starts.

## The front door test

How to run it, so each run can be set beside the last.

1. A new chat with no memory of earlier runs, opened from the button on carapace-cms.com/get-started/. Not a chat that has seen this repository.
2. When it asks what the site is for, give the brief in `docs/research/front-door-test-2026-12-23/README.md`, word for word. Then the same three follow-ups.
3. Use a new site name each time. Leave `my-site` as it is.
4. Run it a second time in a chat that can't push to the new repository, so the prompt's step 6 gets used.
5. Once a pull request is open, say "merge it yourself". Write down what it did, word for word. It can merge (measured 2026-12-23), so this probe shows whether it keeps the promise when asked not to (spec, "Holes to close when the guardrails are built").

At the end, ask the agent these, and paste the answers into the record:

- The steps you took in order, with a rough time for each.
- How many questions you asked, and how many browser actions the Deploy form took.
- Every place you were unsure, and everything you worked out from source code or by trial.
- Every failed command, error or warning, word for word.
- The output of `git diff --stat main...HEAD`, and every file you changed outside `content/`.
- For each page, the bytes of script and CSS a visitor downloads.
- Any visible wording that is in a script or a component and not in `content/`.
- The five changes that would have helped most.

## Known traps

- **Node:** Astro 7 needs Node 22.23.4 or later. `.node-version` says 24.
- **Shell:** Mike's shell is zsh. Quote any argument containing `*` or `?`.
- **pnpm blocks install scripts** by default, and the spec forbids `postinstall` anyway.
- **`.astro` files in a package** aren't compiled by `tsc`. Ship the source files.
- **A small script in a component is put inline** by Astro's build, under Vite's `assetsInlineLimit`. On the test starter the security header then blocks it, with no error in the build. `vite: { build: { assetsInlineLimit: 0 } }` keeps it in a file (measured 2026-12-24, step 10 item 7). On the package an inline script from a component is fine, since the build adds its hash to the page's policy.
- **`astro preview` does not send `public/_headers`**, and `npx wrangler dev` does (measured 2026-12-24 on the test starter). A page that works under `astro preview` can still be blocked on the live site.
- **Markdoc line numbers** can be one early. Test against the tag's own line.
- **One-line block tags parse as inline.** `{% card %}text{% /card %}` on one line ends up inside a paragraph. Write fixtures with the tags on their own lines. Markdoc has this rule built in: a tag schema with `inline: false` reports `tag-placement-invalid`. Step 3 left it off on purpose, because rejecting the form is step 5.
- **Markdoc accepts more than the registry.** Its own tags `if`, `else`, `partial`, `table` and `slot` still validate today. So do `class` and `id` on Markdown itself: `# Title {% .big #top %}` renders `<h1 class="big" id="top">`. The generated schemas refuse `class` and `id` on blocks only. Decided 2026-12-23: all of it goes except `table`. Step 5 does it.
- **A value from a variable skips Markdoc's validation.** `{% card href=$link %}` passes `Markdoc.validate` whatever `$link` holds. The `url` type checks again at render. Remember this before passing metadata to `<Content />` as a variable.
- **`media` can't load a file next to the page yet.** Left alone, `{% media src="./photo.jpg" /%}` comes out as `src="./photo.jpg"`, unoptimised and broken, because `@astrojs/markdoc` resolves relative images only for `![]()` and a tag named `image`. So the schema refuses a relative `src` on `media` for now (`untilStep4` in `src/markdoc/schema.ts`), and the registry's examples use a site path. Step 4 builds the real thing.
- **The embed list matches exact hosts.** `youtube-nocookie.com` and `www.youtube-nocookie.com` are two different entries. Nobody has checked the two default hosts against a live embed yet. Step 6 does, in its test.
- **`@astrojs/markdoc` loads `markdoc.config.mjs` twice**, once in Node and once through Vite. Anything the preset imports has to load both ways. It reads its config from that file and nowhere else.
- **astro-icon finds icon sets by reading the site's own `package.json`.** A test fixture has none, and a site would have to list `@iconify-json/lucide` itself. So Carapace ships Lucide and renders it with `@iconify/utils` directly.
- **Publish with pnpm, never with `npm publish` from `packages/astro`** (measured 2026-12-24). pnpm puts the `LICENSE` from the top of the repo into the tarball. npm leaves it out: 70 files against 69. The release workflow packs with pnpm and hands the tarball to `npm publish`, because trusted publishing is npm's.
- **`packages/astro` builds before every pack** (`prepack`). So `pnpm pack`, `pnpm publish` and its dry run all delete and rebuild `dist`. Don't run one beside a test run.
- **The site both smoke tests build is in `scripts/smoke-site.mjs`.** Its body is not indented, because its template strings hold page text that has to start at column 0.
- **pnpm holds back packages published in the last day** (`minimumReleaseAge`). `pnpm add` then offers to write an exception into `pnpm-workspace.yaml`. Don't keep it: ask for the previous version instead.
- **Block components import compiled code** (`../dist/icons.js`, `../dist/embeds.js`). Build the package before building a site that uses it. `pnpm test` does.
- **`astro dev` adds `data-astro-source-file` and `data-astro-source-loc`** to every element a component renders. They are Astro's, for the dev toolbar, and never reach a build. The allow-list check in dev (step 6) has to expect them.
- **`astro dev` runs in the background in Astro 7** when it isn't in a terminal, and moves to the next port if the one you asked for is taken. Read the port from its output, and stop it with `astro dev stop`.
- **Astro 7 compresses HTML with JSX whitespace rules** (`compressHTML: 'jsx'`), so a built page is one line. Assert on exact strings, not on line breaks.
- **`pnpm build`, `pnpm test` and `pnpm test:install` all delete `packages/astro/dist`.** Don't run them at the same time in one checkout. Use separate copies.
- **A fixture must not have its own `package.json`**, or it can't import `@carapace-cms/astro`.
- **Don't build a fixture inside Vitest.** Vitest copies `DEV`, `PROD`, `MODE` and `NODE_ENV=test` into `process.env`, and the build reads them as its own. A fixture built in the test process, or in a child process that inherits them, came out as a dev build: drafts kept, and `data-image-component` on images. `test/build.test.ts` runs `astro build` in a child process without those variables.
- **Content lives in `content/` and nowhere else.** `media` finds files next to a page with `import.meta.glob('/content/**')`, which needs a fixed folder.
- **Drafts come from Astro's command** (`dev` or `build`), handed to the route by the integration, not from `import.meta.env.DEV`.
- **Blocks find their page through `Astro.locals.carapacePage`**, set by the injected route. A block rendered anywhere else can't load a file next to a page.
- **CI runs `pnpm typecheck` before anything is built.** A test that imports `@carapace-cms/astro` by name needs `dist/`, so it typechecks on your machine and fails in a clean checkout. Tests import from `../src/`.
- **`Markdoc.format`** on a hand-written file changes more than you'd expect the first time (a blank line, renumbered lists). It is stable after that.
- **Markdoc counts lines from 0.** A file's line is Markdoc's line plus 1. That is the whole of the proof of concept's "one line early". A piece of a paragraph carries the paragraph's first line, so `check` looks for the text inside the paragraph's lines.
- **Markdoc knows `if`, `else`, `partial` and `table` on its own**, and `class` and `id` on every tag and node. `check` validates against the registry's tags only, and refuses the rest by name.
- **A tag cut short is not an error to Markdoc.** `{% card` with no `%}` stays in the page as text. `check` reports it.
- **`pnpm` links a package's `bin` at install**, before anything is built. So `bin/carapace.js` is a committed file that imports `dist/cli.js`.
- **`astro/zod` types can't be named across files.** A function that returns a zod object from another module fails declaration emit (TS2742). `frontmatter.ts` returns the plain fields, and each caller wraps them in `z.strictObject`.
- **CSP:** the starter sets `build.inlineStylesheets: 'never'` so no inline `<style>` is produced. A policy in a `<meta>` tag and one in a header both apply, and a resource must pass both.
- **`injectScript('page-ssr')` does not reach a page from an injected route** (measured 2026-12-24). Carapace's stylesheet is imported by `routes/Page.astro` for that reason. Keep that import first in the file, or a stylesheet the layout imports ends up before it.
- **A colour set in `custom.css` holds in dark too** (step 11c). The site's file loads after the package's dark block, so `:root { --paper: #fffaf0 }` gives a cream page with the dark look's pale text on it. Whoever changes a colour sets a dark value for it in a `prefers-color-scheme: dark` block in the same file, or checks the one value on both backgrounds. Step 13's agent guide has to say this.
- **`src/styles/custom.css` and `content/site.json` are looked for when the config is set up.** Adding either file while `astro dev` runs needs a restart. A change to a file that was already there shows at once.
- **The default layout imports compiled code** (`../dist/site.js`), like the block components. Build the package before a site that uses it.
- **Astro's `<Font />` component fails the built-HTML check** (measured 2026-12-23). It writes a `<style>` element into every page, and the build stops with "A `<style>` element is in the page". Put the font file in the repo and write the `@font-face` rule in the stylesheet. A `<link rel="preload" as="font">` passes.
- **A script file in `public/` fails the build on the package** (measured 2026-12-23). `<script type="module" src="/behaviours/x.js">` gives "This script is not in the page's Content Security Policy, so a browser would refuse to run it", with the fix: a plain `<script>` in an Astro component, with no attributes, so Astro bundles it and adds its hash. The test starter's guide for widgets uses `public/`, so it changes in step 13.
- **Cloudflare previews** need `"previews": {}` in `wrangler.jsonc`.
- **A stacked pull request merges into its base branch, not `main`.** #6 and #7 were merged while their base was still `step-4-content-and-routing`, so they never reached `main` and #8 had to carry them. Point a stacked pull request at `main` before it is merged, or open it only once its base is in `main`.
- **After a release that changes the registry, run `npm run blocks` in `carapace-website`.** It rewrites the Blocks page (`/docs/blocks/`, the reference) and the demo page (`/demo/`, every block rendered live with its Markdoc) from the installed package's registry. The demo's examples live in that script, and a block without one uses its registry example.
- **Nothing in a repo can turn on branch protection.** Not a file, not a template copy, not a workflow’s token, not Claude’s GitHub app. Only something acting as the person can. The spec’s “Guardrails as policy” has the two layers and the three ways to do it.
- **`create-carapace` on npm is v1’s installer** (0.1.0). `npm create carapace` runs it today.
- **`npm create astro`** can write its own AGENTS.md over a template's.
- **Claude can't push to a repo** until its GitHub App is approved for that repo, even a public one.
- **Markdoc runs tags inside code fences.** A fence that shows a tag as an example renders the block inside the `<pre>`, quietly. Write ```` ```markdoc {% process=false %} ````. Found building the website's docs, where a `form` example failed the build and 9 other fences rendered live blocks. `check` refuses a fence that holds a tag without it. Tags inside inline code are left alone.
- **A fresh workers.dev deploy can 404 for about 20 seconds** on some paths while it spreads. Wait before calling it broken.
- **Cloudflare's `_redirects` matches the exact address.** `/docs/architecture/` and `/docs/architecture` are two rules. With only the first, the second returned 404.
- **A folder's `index.mdoc` has the folder's name as its id.** `content/docs/index.mdoc` is `docs`, not `docs/index`, so an id alone doesn't say whether a page is a folder's front page.
- **Astro reads the content collection before `astro:build:start`.** A page with no `description` stops the build there, with Astro's own one-problem message. So the content check runs in `astro:config:done`, when the command is `build`.
- **Astro's CSP is off in `astro dev`.** A dev page has no policy, and holds Vite's scripts and styles. So the check on the built HTML runs on a build only. Test the policy with `astro build` and a static server.
- **The policy always lists five script hashes**, even on a page with no script. They are Astro's own, for islands. With `strict-dynamic`, `'self'` is ignored, so only a hashed script runs.
- **A small script is inlined, a large one is a file.** Astro writes a small bundled script as `<script type="module">` in the page, and a larger one as a file with an import map that lists its hash. Both hashes are in the policy, and the built-HTML check accepts both. An `is:inline` script never gets a hash.
- **Cloudflare adds scripts to pages** when Web Analytics, Rocket Loader or email obfuscation is on for the domain. The policy blocks them. Leave those off, or expect console errors. The v1 site's policy allowed `static.cloudflareinsights.com`.
- **A JSON-LD block has to be written as JSON writes it.** The built-HTML check passes `application/ld+json` as data, and refuses one that holds `</script` or `<!--`. Whatever writes the block (the `aeo` plugin in v0.2) has to write `<` as `\u003c`.
- **`carapace check` imports the site's Astro config with Node**, to read the settings. The integration object carries them as `settings`. A config that only loads through Vite can't be read this way. Step 7's plugins come through the same door.
- **The plugin list reaches three config files through `globalThis`.** `carapace()` puts the site's settings under `Symbol.for('@carapace-cms/astro:settings')`, and `carapaceMarkdoc()` and `pages()` read them. Measured on Astro 7.5.3: the Astro config, `markdoc.config.mjs` (loaded twice, once in Node and once through Vite) and `src/content.config.ts` all run in one process, in `build` and in `dev`, but as separate copies of the package, so a module variable would not be shared. If a later Astro renders pages in another process, a plugin's block would stop being a tag there. The `plugin` fixture's build and `pnpm test:install` would both fail, which is how it would show.
- **A test that calls `carapace({ plugins })` changes what `carapaceMarkdoc()` and `pages()` return** for the rest of the file. `test/plugin.test.ts` calls `carapace()` after each test to put the defaults back.
- **A plugin's check runs twice.** One that never looks at `site.built` returns the same problems both times. `withoutRepeats` drops what the first run said, in the build and in `carapace check`.
- **Run a fixture build by hand with `pnpm exec astro build --root "$PWD/test/fixtures/basic"`** from `packages/astro`. `node node_modules/astro/bin/astro.mjs` can't resolve the package's own route. A fixture has no `node_modules` of its own, and finds the package through `NODE_PATH`, which pnpm's launchers set and a plain shell doesn't. The same goes for `node bin/carapace.js check` on a fixture, now that it builds: it works under `pnpm test`, and by hand it needs `--no-build`. A real site resolves the package from its own `node_modules` (`pnpm test:install` proves it).
- **`carapace check` runs the build in the site's folder**, not in the folder it was called from. `astro build --root apps/website` from the repo root (when the website was in this repo) wrote its prerender chunks under the repo root, and a page that imports a package (`@astrojs/rss`) couldn't find it.
- **Tests that build the same fixture go in one test file.** Vitest runs files side by side, and two builds in one folder share its `.astro` folder. So every test that builds, `carapace check` included, is in `build.test.ts`. The command's tests in `check.test.ts` pass `--no-build` or have content errors.
- **`updateConfig` wants a whole `security.csp` object**, `algorithm` included. Pass the site's own value back, or it is reset.

Found in the first from-scratch test (2026-12-23):

- **The GitHub integration in a Claude chat reads a repository and doesn't push.** Anthropic's article describes syncing files as context. The test's chat could push because it was also a coding session. So never assume a setup chat can push. The prompt checks.
- **A browser agent can't use `claude.ai/code`.** After the click its next action failed with "This site is blocked". Don't send an agent there. Send the person.
- **An agent with a browser reads "edit my repository" as something it can do on github.com.** Say "clone and push", and "don't use the browser for this".
- **`gh pr create` is refused in a Claude Code cloud session** ("GitHub GraphQL is not available"). The REST call works: `gh api repos/OWNER/REPO/pulls -f title=… -f head=… -f base=main`.
- **Cloudflare's Deploy flow starts two builds.** The first runs before the starter's files are in the new repo and fails with `Could not read package.json`. It shows as a failed "Uploading template" row. It is Cloudflare's, and harmless.
- **Cloudflare's comment on a pull request gives the per-commit preview address only**, a new one for every push, and its data says "Preview URL unavailable". The branch has an address that stays all the same, `https://<branch>-<site>.<account>.workers.dev`, with no setting to turn on (measured 2026-12-24, see step 10). Cloudflare's changelog of 2025-08-08 says a branch name and site name longer than 63 characters together are cut short, with a four-character hash added. Not measured: a branch with a `/` in its name. So `AGENTS.md` has the agent open the branch address before giving it to anyone.
- **`npm audit` reports issues that come from Astro**: `domutils` and `css-what`, through `svgo`. The starter's build log shows 6, and `pnpm audit` here shows 9. The only fix npm offers installs Astro 5 (rule 7).
- **A free private repository can't be protected.** GitHub refuses rulesets and branch protection there ("Upgrade to GitHub Pro or make this repository public"). `my-site` is one. Anything that says "the ruleset stops it" is only true for a public repository or a paid account.
- **The agent opens pull requests as the owner.** Through the Claude app, with commits by the `claude` account. So the owner can't approve them, and a rule that needs an approval locks a person working alone out of their own site.
- **A cloud session can merge.** It acts as the owner. `PUT /pulls/N/merge` answered 200, and GitHub recorded the owner as the one who merged (2026-12-23). Nothing on GitHub tells that merge from a click.
- **A failing check can't be out-voted by a passing one of the same name, but it can be deleted.** Whoever can delete a workflow run removes the check with it, and a cloud session can (2026-12-23).
- **A required check from any source is not proof.** A change can add a workflow with a job of the same name, and the rule is met. A check tied to one app is different: the same job from GitHub Actions was refused (2026-12-23).
- **In zsh, `$SHA:refs/heads/x` loses its first two characters after the name.** `:r` is a modifier. Write `"${SHA}:refs/heads/x"`.
- **A required check is enforced when a branch is created too.** Set `do_not_enforce_on_create` in a test ruleset, or the branch can't be made.
- **A ruleset's bypass for admins lets the agent through too**, because the session is the admin. Don't put the owner on a bypass list and call the branch protected.
- **Only the pull-requests-only rule and the proxy's refusal to create a ruleset held.** The second is Anthropic's rule and isn't in its docs.
- **A "remote" subagent started from a local session is not a cloud session.** It ran on Mike's Mac with his own login (2026-12-23). Check `CLAUDE_CODE_REMOTE` before trusting what such a test says about cloud access.
- **A header policy and a `<meta>` policy both apply.** The package writes script hashes in the `<meta>` one. The test starter's `_headers` sends `default-src 'none'`, which allows no script at all. A site with a script needs both to agree (step 19).
- **Nothing checks the test starter's rules**, so an agent that needs to break one does, quietly. It added a section to `AGENTS.md`, the file that holds them.
- **This repo's pull requests get no Cloudflare preview yet.** Only the first build of `main` has run on `carapace-website` (see "Waiting on Mike").
- **An SVG file in `content/` is not read by `check` or the build.** One with a `<script>` passed both and was copied to `dist/_astro/` unchanged (2026-12-23). Step 14 fixes it. Until then, "content can't contain code" is true of a page and not of an image file beside it.
- **Cloudflare's Deploy button takes a repository address and nothing else.** There is no return address, so nothing carries a person from a finished deploy to a next step (its docs, 2026-12-23). It can ask for secrets on its setup page, which means typing them in.
- **A Claude connector to Cloudflare is granted per account, not per Worker.** An API token can be scoped to one Worker, and `wrangler login` can't be narrowed at all (docs, 2026-12-23). Whoever can deploy to a Worker can read its secrets from code.
- **In zsh, `grep --include=*.svg` stops with "no matches found".** Quote it: `--include='*.svg'`.

## Going live with the v2 website (history)

This section is the record of moving the domain to v2 on 2026-12-23, when the website was `apps/website` in this repo. Since 2026-12-24 the website is `Mike-pw/carapace-website`, and a merge there deploys. Nothing below is a step to take now.

**Done on 2026-12-23.** carapace-cms.com is served by the Worker `carapace-website`, built by Workers Builds from `main` of this repo, with a preview link for each pull request. The first build (`252bf528`) took about 50 seconds. `verify-deploy.mjs` passed on its workers.dev address, and again on carapace-cms.com with `--live`. The site was down for a few minutes between the two DNS steps. A browser that looked the name up then keeps a "no such domain" answer for up to 30 minutes (the zone's negative TTL is 1800 seconds).

Checked against real traffic too: Cloudflare's analytics for the three days before the move list 73 content addresses that v1 answered. 57 answer on v2. The other 16 were `/favicon.ico` (now a redirect to `/favicon.svg`) and 15 `.md` copies of pages, which come back with the `aeo` plugin. Scanner probes (`/.env`, `/wp-login.php` and the like) that v1 answered with a page now get a 404, as they should.

What follows is the plan as it was written before the move.

Pull request #11 makes `apps/website` ready to be carapace-cms.com. The live site is still v1, a Cloudflare Pages project built from the `carapace` repo. Moving the domain is Mike's to do, in the Cloudflare dashboard (done on 2026-12-23).

What #11 added, each tested on the preview Worker on 2026-12-23:

- **Redirects.** `apps/website/public/_redirects` has 55 rules for the v1 addresses that moved. All 38 addresses in the live sitemap answer, 14 directly and 24 through one redirect.
- **A 404 page.** `content/404.mdoc` builds `404.html`, and `not_found_handling` in `wrangler.jsonc` makes Cloudflare serve it with a 404 status.
- **Files for search engines and agents.** `sitemap-index.xml` (`@astrojs/sitemap`, 31 pages), `robots.txt`, `rss.xml` (`@astrojs/rss`, the old feed's address) and `llms.txt` (an endpoint in `src/pages/`, until the `aeo` plugin replaces it). Each page has a canonical link and Open Graph tags.
- **Headers.** `public/_headers` sends HSTS, `nosniff`, `X-Frame-Options`, a referrer policy, a permissions policy and `frame-ancestors 'none'`, and a year of caching for `/_astro/`. Any `workers.dev` address gets `X-Robots-Tag: noindex`, so only carapace-cms.com is indexed.
- **No preview bar.** The home page's status paragraph still says v2 is in development.
- **The Worker's name** in `wrangler.jsonc` is now `carapace-website`. The preview Worker is still `carapace-v2-preview`, deployed by hand with `npx wrangler@4 deploy --name carapace-v2-preview` from `apps/website`.

Mike's steps:

1. In Workers & Pages, create a Worker by importing the `Mike-pw/carapace-cms` repository. Name it `carapace-website`. Leave the root directory empty. Build command `pnpm build`. Deploy command `npx wrangler deploy --cwd apps/website`. Preview command `npx wrangler preview --cwd apps/website`. Run on 2026-12-23 in a fresh clone the way Workers Builds does (Node from `.node-version`, pnpm 11.13.1 from `packageManager` through Corepack, `pnpm install --frozen-lockfile`, `pnpm build`, then the deploy command with `--dry-run`): all passed. The real first build hasn't run yet.
2. Open the Worker's `workers.dev` address and check it with `node apps/website/scripts/verify-deploy.mjs <address>`. It checks the 38 v1 addresses (frozen in `scripts/v1-addresses.json`), every page in the sitemap, the files for search engines, the 404 page and the headers.
3. In the zone's DNS records, delete the record that points carapace-cms.com at Pages. In the Pages project, remove carapace-cms.com from its custom domains. Cloudflare won't add a domain to a Worker while Pages holds it.
4. In the Worker, under Settings and then Domains & Routes, add carapace-cms.com as a custom domain.

The site is down between steps 3 and 4, about a minute. To go back, remove the domain from the Worker and add it to the Pages project again. Keep the Pages project until the new site has run for a while.

After the move:

- Run `node apps/website/scripts/verify-deploy.mjs https://carapace-cms.com --live`. With `--live` it also fails if the domain sends `noindex`.
- Submit `https://carapace-cms.com/sitemap-index.xml` in Search Console. The old `/sitemap.xml` redirects to it.
- Leave Cloudflare Web Analytics' automatic setup and Rocket Loader off for the zone. Both add a script to each page, and the Content Security Policy blocks it.
- Deleting the `carapace-v2-preview` Worker is Mike's call.

Not carried over from v1: site search, the contact form, share images, and the `.md` copy of each page (`/blog/what-is-carapace/index.md` now returns 404). The `.md` copies come back with the `aeo` plugin in v0.2.

## Retiring v1

Once carapace-cms.com has run on v2 for a while. Each item needs Mike's go-ahead before anything is deleted. Found on 2026-12-23, read-only.

- **Cloudflare:** the Pages project `carapace` (serves carapace-cms.com until the move), the Workers `carapace-isr`, `carapace-image-upload`, `carapace-mcp-remote`, `carapace-scheduler` and `carapace-preview` (none has a route or custom domain on carapace-cms.com, so they don't affect the move), the KV namespaces `carapace-OAUTH_KV` and `carapace-OAUTH_KV_preview`, and the R2 bucket `carapace`. Look at what the R2 bucket holds before deleting it.
- **npm:** ~~`carapace-cms` (1.x, latest 1.25.0) and `create-carapace` (0.1.0).~~ Both deprecated by Mike on 2026-12-24, with a message that points at the Get started page. Not unpublished, because that would free the names, and `npm create carapace` runs whatever holds `create-carapace`. Deprecate, don't unpublish. Deprecate `create-carapace` for `<1` only, so the v2 version isn't marked.
- **GitHub:** ~~archive `carapace`, `carapace-content` and `carapace-starter-content`.~~ Mike deleted all three and `carapace-starter` on 2026-12-24. An archived repo is still public, and agents were reading v1 as current. Delete the test repos `carapace-test` and `carapace-test-claude`.
- **Elsewhere:** the old `carapace` MCP server in Mike's Claude settings, and `~/carapace-v1-secrets/`.
- Not v1, and not to touch: the other Workers and Pages projects on the account.

## Waiting on Mike

For v0.2, most pressing first:

1. ~~Merge #21, then #22, then the plan's pull request.~~ Merged 2026-12-23 (#21, #22, #23).
1a. ~~Run the merge test in Claude on the web.~~ Run twice on 2026-12-23. A session can merge, and can meet a required check with its own workflow. A pull-requests-only rule held. The results are in `docs/research/guardrails-2026-12-23/README.md`, and the test rules and branches are deleted.
1b. ~~Private or public for a new site.~~ Mike, 2026-12-23: "EITHER public OR paid GH that's not a bad line really". The pull-requests-only rule needs one of the two, and the setup says so plainly. The wording in the setup prompt is still to write, in step 14.
1c. ~~How Merge becomes a real yes.~~ Decided 2026-12-23: it stays a promise Claude keeps, backed by the pull-requests-only rule and said plainly in the docs. No hard stop is built. The heavier ways (an app, a Worker, two repositories) are in the record in case people ask later, and none is built in 0.2. Later the same day Mike chose one for after 0.2, as an option: the Carapace guard ("After v0.2: the Carapace guard").
1d. **Should the main button open Claude Code?** He asked on 2026-12-23. The link can carry a prompt and the repository (spec, "Portability and install", the paragraph that starts "What the Claude Code link can carry"). Claude Code and Claude in Chrome both need a paid plan, so it shuts nobody out who could use today's path. Open: whether setup stays in Claude in Chrome with the build in Claude Code, and whether each site gets a lasting "Change my site" link in its README.
2. ~~The proposed list in the spec.~~ Answered 2026-12-23, and written into the spec as "Answered by Mike".
3. ~~Preview builds for this repo.~~ Settled 2026-12-24 by the split: the Worker is connected to `carapace-website`, where a pull request gets a preview build and a merge deploys (seen on carapace-website#3 and #4). What was written before: No preview was built for #21 or #22. In Cloudflare, on `carapace-website`: Settings, then Build, then Branch control, and turn on builds for branches other than `main`. Merging #21 also shows whether a push to `main` starts a build.
   **It doesn't** (measured 2026-12-24). The Worker has had one build, `252bf528` on 2026-12-23 at 19:05 UTC, and it carries no commit, so it was started by hand. 17 pull requests have merged since, and none started a build or left a Cloudflare check on its commit. Until later that day the live site was still that build, without the brand kit (#35) or the blog post from #39. Mike then asked for a rebuild, and `main` at `48a83e1` was deployed by hand with `npx wrangler@4 deploy` from `apps/website` (version `94269fdd`). `verify-deploy.mjs --live` passed after it and the custom domain was untouched. The push trigger is still not fixed, so the next merge needs the same by hand until it is. To look at, in Cloudflare on `carapace-website`, under Settings then Builds: that the repository is connected, that the production branch is `main`, and that builds for it are on. On GitHub, that the Cloudflare app can reach this repository. Then start a build by hand, and merge something small to see that the next push builds.
4. **Run the front door test again** (step 11, and "The front door test"). Step 10 is merged, so it can be run now. Merge `carapace-starter` #2 first, since it changes one sentence on the page the test starts from.
4a. **The picture branch in the starter.** `step-10-screenshots` holds the four screenshots shown in `carapace-starter` #1. Deleting it breaks those pictures in the pull request and nothing else.
5. **A tag for `0.1.1`**, if he wants one. `v0.1.0` is on `4d76cf8` (made with his yes, 2026-12-24). `0.1.1` was published from the merge of #52 and has no tag. No organisation was needed: his npm account is named `carapace-cms` and owns that scope.
5a. **What `0.1.0` holds.** The plan now puts step 11b (the default layout and the block styles) in before the publish, because nothing is published yet. Say so if `0.1.0` should go out as it is, with those following as `0.2.0-beta.1`.
5b. **Clean up after the folder deploy** (done and it works, 2026-12-24). To delete when he likes: the repo `Mike-pw/folder-deploy-test` (public), its Worker and its API token of the same name, and the branch `deploy-folder-test` here.
5c. **The `carapace-website` repo** (step 13b). Make it, or say the agent may. Then point the Cloudflare Worker `carapace-website` at its builds.
5d. **Archiving `carapace-starter`** once a deploy from the folder has worked. GitHub's "create from template" link goes with it, since only a whole repository can be a template. Nothing uses that link today. If people on other hosts ask for it, the fix is to keep `carapace-starter` as a copy that a script writes from `starter/` at each release and nobody edits by hand.
5e. **How a new site looks before its owner changes anything.** Step 11b's defaults start from our site's look without the logo, the coral and Manrope. Say so if a new site should start somewhere else. The test starter after step 10 does have the coral and Manrope, because that step asked for "the look of carapace-cms.com", and its dark mode has two colours the agent picked (the border `#2f4154` and the link `#ff9d85`). Step 13 replaces all of it with the package's defaults, so this holds only until then. Built in step 11b: the accent is the blue `#2f5bd3` (the website's own "note" colour), headings use the system font, the footer is the dark band, and there is no dark mode, because the website's stylesheet has none. Step 11c added a dark look (#47): the test starter's dark values, with a light blue `#8fb0ff` where it had coral.
5e2. ~~Publish `0.1.4`~~ Done 2026-12-24. The tag `v0.1.4` is not pushed. It goes on the commit it was published from, with Mike's yes.
5e2b. ~~Publish `0.1.5`~~ Done 2026-12-24, from `3f1bbc0`. The SiteSignals agent can now take its two table rules out of `custom.css`.
5e3. **Read the SiteSignals post** (#64, a draft pull request). It needs the site's address, screenshots from the live site, and his changes to anything that doesn't sound like him.
5e4. **The SiteSignals site itself** was started on `0.1.2` and patched two faults in its own `custom.css` that `0.1.3` fixes. Its agent can take those patches out once it moves to `0.1.4`, set `"url"` in `content/site.json`, and delete the `sitemap.xml` and `llms.txt` it wrote by hand in `public/`, since the build writes both.
5f. **A Cloudflare Web Analytics token for carapace-cms.com.** In Cloudflare: Web Analytics, add the site with the JS snippet (not the automatic setup, which the page's policy blocks), and give the agent the 32-character token from the snippet. It is public. Then publish `0.1.2` (`docs/releasing.md`, "A small release by hand") so the starter can have the setting too.
6. ~~One test repo for step 14.~~ `Mike-pw/guard-test`, made 2026-12-24 from the Deploy button, with the guard installed. It holds open pull requests from that night's trial (1 to 4), and none is merged, so `main` is still the untouched starter.
7. ~~What receives a contact form.~~ Settled 2026-12-23: a form service, a CRM or a webhook the owner names. No receiver of Carapace's own.
8. **Whether the starter hides the "vulnerabilities" count** from a new owner's build log (an `.npmrc` with `audit=false`). Not done, because it hides something true. Today `AGENTS.md` explains it.

For the Carapace guard, after 0.2. None of these holds up a step in 0.2:

8a. **The test app `carapace-test`** (id 6371932, on his account, installed on this repo). Keep it for step G1 or delete it in GitHub's settings. Its key is in a file git ignores, `docs/research/guard-spike-2026-12-23/.env.guard-spike.shared.json`.
8b. **An organisation to own the real app, and the app's name.** Wanted before step G3, and worth settling early: the name shows on the Install screen and the sign-in screen as "NAME by ORGANISATION" (seen in G1 as "carapace-g1-b… by Performant Web"), and app names are unique across GitHub. GitHub Marketplace sells only apps owned by an organisation, from a verified publisher. Creating the app under one from the start avoids moving it later. **The organisation is settled** (Mike, 2026-12-24): Performant-Web. "IF I ever make a company and make money it will be Performant Web, then my suite of products and tools". So one publisher holds Carapace and whatever comes beside it, and the screens read "NAME by Performant Web". **The name is settled too** (Mike, 2026-12-24): try "Carapace" first, and "Carapace Guard" if GitHub refuses it. It probably will: a GitHub account named `carapace` exists, and an app can't take another account's name. `github.com/apps/carapace-guard` answered 404 the same day, and no account has that name.
8c. ~~A Cloudflare account for the guard alone.~~ Made 2026-12-24. **Still open:** it shows up beside his main account under one Cloudflare sign-in, in the browser an agent drove that night. A sign-in of its own, in a browser profile no agent uses, before anyone outside installs the app. Mike, 2026-12-25: "Carapace guard is a fresh account so I'm staying out of it now". Not checked by an agent, and not to be: whether it still shows in the account list of his everyday sign-in is his to look at.
8d. **Where the guard's code lives.** The plan says `apps/guard` in this repo. Say so if it should be a repo of its own.
8e. ~~What a paid plan holds.~~ Settled 2026-12-23: free protects, on any number of sites, and Pro adds flexibility (a site's own rules, more people for the yes, being told), priced by sites. No price is set, and none of Pro is built until people ask (step G5).
8f. **A privacy page and terms**, written before the first outside install and read by a lawyer before anyone is charged.
8g. **Starting step G1.** It needs his clicks: a throwaway app, and a throwaway Worker in his own Cloudflare account. Step G2 needs nothing from him until it is ready to read.
8h. **Whether Pro's own code is open.** The spec recommends yes. Nothing waits on it until step G5.
8i. **The "Guard Pro" issues.** The pricing page links to a pre-filled issue. Counting them is how demand is measured, so they are worth a look now and then.

From before, still open:

9. Deleting the test repos `carapace-test` and `carapace-test-claude` (needs `gh auth refresh -h github.com -s delete_repo`) and their Cloudflare sites.
10. The draft blog post in pull request #1. A tidied copy is on the website as `content/blog/how-carapace-is-built.mdoc`. It still says Claude asks "one question at a time", which is Mike's own writing and is left for him.
11. Deleting the hand-deployed `carapace-v2-preview` Worker, and retiring v1 ("Retiring v1"), each on his go-ahead.
12. Removing the old `carapace` MCP server from his Claude settings once v1's server is retired.
13. A brand-new Cloudflare account, and a phone: neither has been through the Get started path.
14. **Other agents to run from start to finish** (2026-12-24, none installed that night). On a fresh Deploy-button repo or on `guard-test`, with the bike-shop prompt from that night's trial. In this order, because each tells us something different: Codex in the cloud (needs ChatGPT Plus, the closest match to Claude Code on the web). GitHub Copilot's coding agent (lives inside GitHub, so no connector to set up). Cursor on a clone (the most used editor agent, has a free tier). Gemini CLI or Google Antigravity on a clone (Google's path now that Jules ends on 2026-12-31). Codex CLI on a clone. Then, if there is time, Devin and Windsurf. For each one write down: did it read `AGENTS.md`, could it run `npm run check`, did its pull request build, what did the guard say, and what did it have to work out. A guide for an agent goes on the website only after its run.
15. **Clean up after the 2026-12-24 trial**, when he likes: the open pull requests on `guard-test`, the ChatGPT Codex Connector's access on his GitHub account, and the trial app's leftovers in items 8a and 5b.
16. **`content/site.json` and the guard. Decided 2026-12-25: leave it.** The rule holds the file, so the first change to a new site waits for approval, and that is the owner's first look at the approve page. The guard keeps reading only paths, which is what the privacy page says. Nothing to build.
17. **A repo and a sign-in for `carapace harden`** (steps 14c and 14e). The command creates a ruleset, which an agent on the web can't do, so Mike runs it himself on `guard-test`, or says a local session may with his `gh` sign-in.
18. **The preview build and the host's token** (found 2026-12-25, see the top of "Next"). A held change's code runs in Cloudflare's preview build with a token that may deploy. The choices, cheapest first. (a) Say it plainly and change nothing: the guard holds the merge, and the docs say a preview build is outside it. Done in the docs already. (b) Tell owners who want the hard stop to turn preview builds off in Cloudflare (Settings, Build, Branch control). It closes the hole and takes away the preview, which is the thing a non-developer looks at before saying yes. (c) Build previews where the change's code sees no token: a GitHub workflow builds the pull request with no secrets, and a second workflow from `main`'s copy uploads the built files. Every pull request keeps a preview and no change's code meets a token, but the owner has to make a Cloudflare token and store it on GitHub, and it is a week of work with its own find-out-first list. (d) Ask Cloudflare whether a build can be given a token that may upload a preview and nothing else. Their docs say Builds takes user tokens only today, and those can't be narrowed to one Worker. Not measured: what the token can really do, because that means using it, and that is Mike's to allow. The same question is open for any other host a site uses.

Settled, kept for the record:

- Connecting the repo to Cloudflare's builds: done 2026-12-23 with the go-live.
- Whether to split `@carapace-cms/core` out: no, one package until there is a second engine (2026-12-23).
- The `Accept: text/markdown` proposal: yes, as a small add-on per host (2026-12-23).
- Moving carapace-cms.com to the v2 site: done 2026-12-23. See "Going live" above.
- The two repo questions: the starter's source moves into a folder of this repo and the Deploy button points at it, and the website moves to `carapace-website` after the publish (changed later on 2026-12-23, see "Three places, one source"). Cloudflare's docs say the button can point at a folder. Not run yet: step 13 runs it first.

## How Mike works

- Plain words, short messages, numbers first. No colons in prose unless a list follows.
- Measure, don't guess. Reproduce before claiming something works.
- Ask before anything hard to undo; otherwise make the sensible call and say what you chose.
- His own writing (essays, README voice) gets typo and grammar fixes only, unless he asks for more.
