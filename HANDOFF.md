# Carapace handoff (2026-12-22)

For the agent picking this up in the IDE. Read this first, then `SPEC.md`.

## What this is

Carapace is an AI-native CMS: no server, no database, no admin. Content is Markdoc in git, Astro builds plain HTML, and guardrails (a content grammar, checks, skills) keep agent edits safe. `SPEC.md` is the full design and the source of truth. Where this file and the spec disagree, the spec wins.

## Decisions already made (don't reopen without Mike)

- **Built on Astro 7** (not 6: 7 is current and `@astrojs/markdoc` 2.x requires it) as one integration plus a starter, not a custom core and not Next.js.
- **Content is Markdoc only** (`.mdoc`, no plain `.md`): Markdown for prose, Markdoc tags for blocks. No raw HTML in content. It lives in a top-level `content/` folder, not `src/content/`.
- **The core set is 8 blocks plus 3 semantic tags:** `section`, `grid`, `stack`, `card`, `media`, `callout`, `icon`, `form`, plus `figure`, `details`, `aside`. Everything else is an add-on.
- **One block registry** generates the Markdoc schema, the validator, the agent docs and the preview gallery.
- **Static only by default.** A page can opt into server rendering, and `check` lists every one that does.
- **Strict CSP** (hash-based, `strict-dynamic`, `object-src 'none'`, `base-uri 'none'`), also written as a real header by the host adapter. View transitions off.
- **Reuse, don't rebuild:** official Astro integrations and proven libraries first (see the spec's table).
- **Agent tooling:** Chrome DevTools MCP and Astro Docs MCP preconfigured; Playwright powers `carapace inspect --browsers all` only (for Firefox and WebKit), not as an MCP server.
- **Images** live in the repo by default, optimised by Astro, with a size limit; image adapters (Cloudinary, R2, Cloudflare Images) are add-ons. Alt text is required at build and written by agents, never generated during the build.
- **Naming:** project "Carapace", tagline "the AI-native CMS. No server. No database. No admin." Front door: the Get started page and the `carapace-starter` template repo. There is no Carapace installer (decided 2026-12-22); the optional terminal path is Astro’s own `npm create astro -- --template`. Packages under the `@carapace-cms` scope: `@carapace-cms/astro` (integration, with the `astro-integration` keyword), `@carapace-cms/recommended`, `@carapace-cms/skills`, `@carapace-cms/inspect`.
- **TypeScript**, compiled before publish.
- **Existing Astro sites adopt gradually:** content rules apply only in Carapace's `content/` folder; site-wide checks start in warn mode.
- **One monorepo** (pnpm workspaces): `packages/` plus the website at `apps/website`, which uses them directly. Plus a CI job that packs the packages and builds a fresh starter from them.
- **Don't touch the `carapace` repo.** It builds the live carapace-cms.com against v1 (`carapace-cms@1.25.0` on npm) and stays as is while v2 is built. When `apps/website` is ready, the domain moves to it, then `carapace` gets archived.
- **v1 kept** as tag `v1` and branch `v1.x` (done 2026-12-22); `main` starts fresh with one ordinary commit, no force push.
- **Audience: non-technical people who build a site from scratch and keep changing it**, with no developer in the loop. Performance, accessibility, security and CSP come along for the ride. Comparisons are honest about who should choose something else.
- **Getting started runs in the browser, nothing installed:** Get started page, then Cloudflare's Deploy button (creates their repo and hosting from the public `carapace-starter`), then the placeholder site's **Build it with Claude** link (`claude.ai/code?prompt=…&repositories=owner/repo`). People sign in to their own accounts; agents never hold credentials, so the installer's agent mode never signs in or deploys. `npm create carapace` and a Homebrew tap are optional local paths. A minimal test starter is live at `github.com/Mike-pw/carapace-starter` (v1's is tag `v1`, branch `v1.x` there); the spec lists what the click-through has to answer.
- **Building and changing happen through an agent**, Claude on the web first: skills committed in `.claude/skills/`, `CLAUDE.md` imports `AGENTS.md`, a `SessionStart` hook runs `npm install`, branch protection on `main` is required, and an independent agent in GitHub Actions checks every PR's preview with Chrome DevTools MCP.
- **Hosts are options:** Cloudflare Workers with static assets by default (not Pages: the Deploy button only supports Workers; previews, real headers), GitHub Pages as the no-extra-account option (public repos only on the free plan).
- **Separate from Performant.** This is Mike's personal project: personal repo, no links to Performant or its repos.

## Where things stand

- `SPEC.md` is complete enough to start v0.1.
- A hand-built proof of concept exists locally at `~/repos/carapace-poc` (Astro 7 + `@astrojs/markdoc`, one `callout` block, one page at `/hello`). Its findings are in the spec under "Proof-of-concept findings": Markdoc wraps pages in `<article>`, its errors point one line off and report one problem at a time, and the two `pages` folders confuse people.
- Carapace v1 (MCP server, Workers, hand-rolled generator) is tag `v1` and branch `v1.x` at `github.com/Mike-pw/carapace-cms`, matching `carapace-cms@1.25.0` on npm. Copy reused pieces (sanitizer, component descriptions, image pipeline, seo and structured data, alt-text backfill) from there; don't fork.
- `main` is the v2 monorepo skeleton (2026-12-22): `packages/astro` (`@carapace-cms/astro`, an integration that registers and does nothing yet), `apps/website` (one placeholder page), `scripts/pack-smoke.mjs` (packs the packages, installs the tarballs into a fresh site with npm, builds it), and CI running both. `pnpm build` and `pnpm test:install` pass.
- AstroDeck study is in `docs/research/astrodeck.md`. It moved the spec to Astro 7 and the allow-list's HTML check from a rehype plugin to a check over the built HTML.
- Images next to `.mdoc` files in a root `content/` folder are optimised in `build` and `dev` (front matter and inline), checked 2026-12-22, so `content/` stays at the root. Details in `docs/research/content-images.md`.
- Positioning was updated after the AstroDeck study: lead with content that can't contain code, upgrades that fix your content, and rules a change can't rewrite. Every marketing claim needs a check or a published measurement behind it (spec, Competition).
- The getting-started flow was run end to end on 2026-12-22 (spec, Getting started): install Claude in Chrome, click one button that opens Claude with a short prompt, Claude walks the person through Cloudflare's deploy form, then the new site's **Build it with Claude** button opens Claude Code on the web with the repo selected. The test starter is `github.com/Mike-pw/carapace-starter` (v1 starter kept as tag `v1` and branch `v1.x`). Test sites `carapace-test` and `carapace-test-claude` exist on Mike's personal Cloudflare account and GitHub and can be deleted. The spec lists what is still untested.
- The live carapace-cms.com still builds from the separate `carapace` repo on v1. Don't change its existing pages. One page was added at Mike's request: `/get-started/` (`public/get-started/index.html`), an unlinked, noindex preview of the setup flow.
- The local `carapace-cms` folder was cleared of v1 leftovers on 2026-12-22 (build output, old `node_modules`, a clone of the content repo). The v1 secrets files moved to `~/carapace-v1-secrets/`, outside any repo.
- The test starter has two skills, `build-site` and `change-site`. The spec's full skills library isn't built.
- Carapace is separate from Performant. Never use the Performant Cloudflare token or account for it.

## First tasks (v0.1)

1. ~~Claim the npm scope~~ (not needed: Mike's npm user is `carapace-cms`, so the `@carapace-cms` user scope is already his). Scoped packages publish private by default, so every package sets `"publishConfig": { "access": "public" }` in its package.json (or the first publish uses `--access public`).
2. ~~Study AstroDeck~~ (done, `docs/research/astrodeck.md`).
3. ~~Tag `v1`, start `main` fresh~~ (done).
4. Build v0.1 as the roadmap describes, starting with the blocks and `check`: content collections and routing (content in a top-level `content/` folder), the block registry (add a `useWhen` line per entry, from the AstroDeck study), the 8 blocks plus 3 tags as Markdoc tags and Astro components, the allow-list (Markdoc schema plus a check over the built HTML), `check` (every problem at once, exact line, a fix line), the plugin interface. Also from day one: canonical Markdoc formatting (`check` flags unformatted content, `carapace format` fixes it) and a committed `.carapace-version` file, because upgrade migrations need both (spec, Upgrades that fix your content).
5. Build the Carapace website with Carapace from day one, at `apps/website`.

## How Mike works

- Plain words, short messages, numbers first. No colons in prose unless a list follows.
- Measure, don't guess. Reproduce before claiming something works.
- Ask before anything hard to undo; otherwise make the sensible call and say what you chose.
- His own writing (essays, README voice) gets typo and grammar fixes only, unless he asks for more.
