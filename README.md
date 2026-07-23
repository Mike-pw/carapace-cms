# Carapace

Carapace is a git-native blog with no headless CMS and no API layer between
content and site. Posts are pre-sanitized HTML + JSON frontmatter sidecars,
living in a separate content repo, pulled in and read straight from disk at
build time. An MCP server is the only writer to that content repo — see
`carapace-spec.md` for the full design and build phases.

## Getting started

```bash
pnpm install
pnpm dev
```

Copy `.env.local` (see [Configuration](#configuration)) if you're pointing at
a real content repo rather than a local sibling checkout.

## Content

Content lives in a separate sibling repo ([carapace-content](https://github.com/Mike-pw/carapace-content))
and is not committed here. `scripts/pull-content.mjs` clones or pulls it into
`content/` before `dev`/`build` (see `CONTENT_REPO`/`CONTENT_REPO_TOKEN` below).

Content is organized into **collections** — `blog` (posts), `docs`, and `tokens` (site-wide design values, a singleton, not a list of entries) — each its own top-level directory in the content repo. Every entry-style collection follows the same shape, `content/<collection>/slug/`; blog is the example below:

- `index.html` — sanitized on every read via `lib/sanitize.ts` ([sanitize-html](https://github.com/apostrophecms/sanitize-html) — runs in both Node and Cloudflare Workers, unlike the DOMPurify+jsdom it replaced)
- `index.json` — frontmatter: `title`, `date`, optional `draft`, optional `tags`
- any uploaded images live alongside those two files, in the same directory (see [Images](#images) below)

One self-contained directory per entry — everything about it lives in one place, so it's a single `rm -r`/`cp -r`/`mv` away from being moved or removed as a unit.

Entries with `"draft": true` are visible in development but excluded from
production builds and 404 at their URL in production (`lib/posts.ts`).

## Editing content

Two ways to exercise `lib/content-ops.ts` (create/edit/delete, draft
branches, publish, rollback — all allowlist-validated, all git-committed):

- **CLI** (manual/scripting use): `pnpm content <command> ...` — e.g.
  `pnpm content list`, `pnpm content branch my-post`, `pnpm content publish my-post`.
  Run `pnpm content` with no arguments to see the full command list.
- **MCP server** (the real interface — an LLM/agent calls these as tools):
  `pnpm mcp` starts a Streamable HTTP server at `http://localhost:3939/mcp`
  exposing the same operations as MCP tools. It also exposes read-only
  resources for ambient context while authoring: `carapace://style-guide`
  (allowed tags/attributes/classes, so a calling model can read the grammar
  before writing instead of guessing and getting rejected), `carapace://tools`,
  `carapace://config`, `carapace://changelog`, and `carapace://docs/{slug}`
  (a docs page's frontmatter + content by slug, drafts included).

### Per-entry draft locking

Starting a draft (`create_branch`/`pnpm content branch <slug>`) checks out a
`draft/<collection>/<slug>` branch (`collection` defaults to `blog`) and
refuses a second concurrent draft on the same entry
— it fails with who already holds it and since when. `publish_content` merges
and deletes the branch (releasing the lock); `discard_draft` releases it
without publishing. See spec §5.4 for the full reasoning (prevention over
auto-merge-resolution, since content is prose).

## Images

Upload via `upload_image` (MCP tool) or `pnpm content upload-image <slug> <filename> --file <path>` (CLI) — the target entry must already exist. Images are validated, EXIF/GPS-stripped, and orientation-normalized through `sharp` before being committed to `content/<collection>/<slug>/<filename>`; filenames must be lowercase and end in `.png`/`.jpg`/`.jpeg`/`.webp`. Reference the upload in the entry's HTML as a bare `<img src="filename.jpg" alt="...">` — nothing fancier; `pnpm build` rewrites it at build time into a `<picture>` with AVIF/WebP/fallback `srcset` tiers, correct `width`/`height`, and `loading="lazy"`. Deleting an entry (`delete_entry`/`pnpm content delete`) removes its images along with it. Same per-entry draft-branch lock as editing text content applies to uploads too.

An `<img>` pointing at an external URL is left untouched — this pipeline only optimizes images that live in the content repo.

## Configuration

All of these go in `.env.local` (gitignored) for local dev, or your
deployment platform's environment variables for anywhere else. Everything
has a working zero-config default except where noted.

| Variable | Used by | Purpose |
|---|---|---|
| `CONTENT_REPO` | `pull-content.mjs`, MCP server | Git URL or local path to the content repo. Defaults to `../carapace-content` (local sibling checkout) — fine for local dev, **required** (a real URL) for the Cloudflare Pages build, which can't see a local path. Also set as a Cloudflare Pages project environment variable for the deployed build. |
| `CONTENT_REPO_TOKEN` | `pull-content.mjs` | Fine-grained GitHub PAT, **Contents: Read-only**, scoped to just the content repo. Embedded into an `https://` `CONTENT_REPO` URL for authenticated cloning — needed because the content repo is private and the Cloudflare Pages build container has no other credentials. Also set as a Cloudflare Pages project environment variable. |
| `SITE_URL` | `site/build.ts` | The site's real absolute origin. Sitemap entries, canonical tags, and OG tags all require absolute URLs — unavoidable on any host, not a repeat of the old GitHub-Pages-era `BASE_PATH`/`CUSTOM_DOMAIN` subpath workaround. Defaults to `http://localhost:3000` for local dev; **must** be set as a real Cloudflare Pages project environment variable in production, or these URLs silently point at localhost. `SITE_NAME`/`SITE_DESCRIPTION` are optional cosmetic overrides alongside it (default to "Carapace" and a generic description). |
| `MCP_PUSH_TOKEN` | MCP server (`publish`/`preview`) | Optional. If set, pushes authenticate as this token instead of ambient git credentials, so the MCP server can push independently of whoever's running it. This is *soft* sole-writer enforcement (audit trail via commit author, not real access control) — see spec §5.5 for why real enforcement needs a separate bot identity (Phase 5 roadmap item), not just a token. |
| `PUBLISH_MODE` | MCP server (`publish`) | `direct` (default) pushes straight to main. `pr` pushes the draft branch and opens a real GitHub PR instead — needs `MCP_PUSH_TOKEN` scoped with **Pull requests: Write** in addition to Contents: Write (a separate fine-grained PAT permission). Not yet gated by the content-repo allowlist scan as a required check, and the default stays `direct` until it is (spec §10 item 9). |
| `CLOUDFLARE_DEPLOY_HOOK_URL` | MCP server (`revalidate`, called automatically by `publish`) | Deploy hook URL from the Cloudflare Pages dashboard (project → Settings → Deploy hooks). `publish` triggers this automatically — no separate step to remember. `revalidate` also stays available standalone, for manual rebuilds or batch-publishing where you want one rebuild at the end rather than one per publish. Only needs to exist wherever the MCP server runs. |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_PAGES_PROJECT` | MCP server (`deploy_status`) | Three separate pieces, all required — closes the loop `revalidate`/`publish` open, since accepting a POST doesn't prove a build succeeded. `CLOUDFLARE_API_TOKEN` is an **Account API Token** (not a User API Token — see gotcha below) scoped **Account → Cloudflare Pages → Read**. `CLOUDFLARE_PAGES_PROJECT` is the project's actual **name**, not its `.pages.dev` subdomain — Cloudflare can append a disambiguating suffix to the subdomain (`carapace-52x.pages.dev`) while the project name stays clean (`carapace`); using the subdomain form here 404s. |
| `CLOUDFLARE_S3_ACCESS_KEY_ID` / `CLOUDFLARE_S3_SECRET_ACCESS_KEY` / `CLOUDFLARE_BUCKET_NAME` (+ `CLOUDFLARE_ACCOUNT_ID` above) | `site/build.ts` (`pullImageCache`/`pushImageCache`) | Optional — persists `.image-cache/` across Pages builds, which otherwise start from a fresh checkout every time and re-encode every image from scratch. Unset means local-only caching, which still works fine. Get the key pair from **R2 → Manage R2 API Tokens → Create API Token** (Object Read & Write, scoped to the bucket) — a different page than the Account API Token above. **Gotcha, confirmed directly:** R2 object-level operations (get/put/list individual files) don't work through Cloudflare's native REST API *at all*, regardless of token permissions — only R2's S3-compatible endpoint (AWS-style signed requests, hand-rolled here, no new dependency) supports them. The native API only covers R2 bucket *management*, not object contents. |
| | | **Gotcha, applies to both rows above:** Cloudflare has two separate token systems both called "API tokens" — **User API Tokens** (tied to your login) and **Account API Tokens** (tied to the account itself). Always use an Account API Token for automated/service use like this; Cloudflare's own UI recommends it too, and it's what both rows above assume. |
| `MCP_ALLOWED_HOSTNAMES` | MCP server | Comma-separated hostnames for DNS-rebinding protection. Defaults to localhost-only; set this if the server is ever exposed beyond your own machine. |
| `MCP_TOOL_ALLOWLIST` | MCP server | Comma-separated tool names. Unset registers every tool (normal use). Set to restrict a server instance to a subset — a caller structurally cannot call an unregistered tool, regardless of its own tool-approval settings. |
| `PREVIEW_WORKER_URL` | MCP server (`preview`) | The deployed Preview Worker's base URL (see Workers section). Optional — unset means `preview` still pushes the draft branch, just returns no `url`. |
| `PORT` | MCP server | Defaults to `3939`. |

### Auth (MCP server)

`mcp-server/auth.ts` exports one function, `verifyAuth(request)`, wired in as
HTTP middleware ahead of every tool call. It defaults to a permissive
pass-through (no vendor, solo/local use). Dropping in Clerk, NextAuth,
BetterAuth, or anything else means replacing that one function's body —
nothing else in the server needs to change. See spec §5.6.

## Rendering

No framework — `build.ts` (part of `@carapace/core`, spec item 18a — see
below) reads posts via `posts.ts` and renders them with plain TypeScript
template functions straight to static HTML in `dist/`, still nothing to
bundle server-side. Your own `site/templates/*.ts` override the package's
defaults by existing at that same path; nothing there means the package's
own template runs instead. `pnpm build`/`pnpm dev`/`pnpm start` all run via
the `carapace` CLI `@carapace/core` ships (same shape as `next build`/
`next dev`) — `pnpm dev` rebuilds on change and serves `dist/`, `pnpm start`
serves an already-built `dist/` without rebuilding.

The one piece of real client-side JavaScript is site search (below) —
everything else on a page (JSON-LD, Speculation Rules) is an inert data
island, not executable.

Every interpolated string that isn't already-sanitized post content goes
through `escapeHtml()` (`site/html.ts`) — titles, dates, tag text. Post
HTML itself is injected raw, because `lib/sanitize.ts` already guarantees
it's safe; that's the one trust boundary in `site/templates/post.ts` worth
knowing about before touching it. `site/images.ts::processPostImages()` runs
before that injection, rewriting local `<img>` tags into responsive
`<picture>` markup — see [Images](#images).

## SEO & AI discoverability

Generated at build time, all in `site/`, no runtime cost:

- `sitemap.xml`, `robots.txt` (with explicit `Allow` directives for GPTBot/ClaudeBot/PerplexityBot/Google-Extended/CCBot — deliberately welcoming, not blocking), and `llms.txt` (`site/seo.ts`)
- An OG share image per post, rendered via `sharp` compositing an SVG (`site/og-image.ts`) — no headless browser, no new dependency
- A markdown sibling per post (`blog/slug/index.md`, `site/markdown.ts`), linked via `<link rel="alternate" type="text/markdown">` and indexed in `llms.txt` — a static file at a known URL, not `Accept`-header content negotiation, which would need per-request compute this site otherwise never has
- Canonical tags, Open Graph/Twitter Card tags, and JSON-LD structured data (Article + BreadcrumbList per entry, Organization on the homepage, FAQPage for any page with a real Q&A section via `faqJsonLd()` — see the About page for the reference example — `site/structured-data.ts`)

JSON-LD needs an inline `<script>` tag, which the site's Content-Security-Policy doesn't allow by default (`default-src 'none'`, no third-party or unreviewed script ever). `site/headers.ts` resolves this by hashing each page's exact JSON-LD content at build time and writing a per-path `script-src` allowance into the generated `dist/_headers` — still fully static, no `unsafe-inline` anywhere. Cloudflare Pages reads `_headers` automatically; no dashboard config needed.

## Search

Full-text search via [Pagefind](https://pagefind.app/), live in the site's
top nav (`site/templates/layout.ts`) — a static index generated at build
time (`site/build.ts`, after every page is written), zero runtime
infrastructure. Only elements marked `data-pagefind-body` get indexed
(post/docs/reference/about pages; the home page, docs index, and 404 are
pure link listings or non-content, so they're excluded automatically rather
than indexed and filtered after the fact). The search box (`public/search.js`)
is a small hand-rolled UI over Pagefind's low-level runtime API — not its
prebuilt `pagefind-ui` bundle — so results are styled with this site's own
design tokens. The Pagefind runtime (WASM + index) only loads on first
interaction, not on every page view. Not rendered by the Preview Worker
(the index reflects `main` at last build, and loading it cross-origin from
`*.workers.dev` isn't worth a CORS carve-out for a preview-only case).

**CSP note if this ever needs touching:** Pagefind requires both
`'wasm-unsafe-eval'` in `script-src` (it compiles WebAssembly) and
`connect-src 'self'` (its search backend runs in a Web Worker that does its
own `fetch()` calls for the index files — not covered by `script-src`'s
`'self'`). Both are easy to accidentally remove in a future CSP tightening
pass without realizing search depends on them; see `site/headers.ts` for the
full reasoning.

## Styling

Plain CSS only. `site/styles/globals.css` holds base styles and CSS custom
properties on `:root` for theming; the `@scope` at-rule scopes
template-level styles (see `site/styles/post.css`). Per-page stylesheets are
just additional `<link>` tags in `site/templates/layout.ts`.

## Testing

`pnpm test` runs `lib/`'s test suite via Node's built-in `node:test` — no
new dependency. Covers `content-ops.ts` (the git-backed create/edit/delete,
draft-locking, and publish logic), `posts.ts` (the read layer), `sanitize.ts`
(the HTML allowlist — the actual security boundary), and `lock.ts` (the
concurrency queue). Fixtures use real temp git repos rather than mocking
filesystem/git calls, since git's actual branch/merge/lock behavior is the
risk worth testing against. Coverage reporting comes free via
`--experimental-test-coverage`, also built into Node.

## Hosting

The app repo is deployed to [Cloudflare Pages](https://pages.cloudflare.com/),
connected directly via its git integration — no in-repo CI config needed for
the build/deploy step itself. Project settings: build command `pnpm build`,
output directory `dist`, with `CONTENT_REPO`/`CONTENT_REPO_TOKEN`/`NODE_ENV=production`
set as project environment variables (see Configuration above) and a
`.node-version` file pinning the Node version the build needs. Every push to
`main` triggers a fresh build automatically.

Content lives in a separate repo, so pushing to it doesn't trigger Cloudflare's
git integration on its own — that's what the MCP server's `revalidate` tool
(called automatically by `publish`) is for: it POSTs to a **Deploy Hook**
(`CLOUDFLARE_DEPLOY_HOOK_URL`, generated in the Pages project's Settings →
Deploy hooks), which triggers the exact same build against the latest content.

Custom domains are attached entirely through the Cloudflare dashboard (Pages
project → Custom domains) plus DNS — no build-time file or env var involved.
`dist/` itself is plain static output with nothing Cloudflare-specific baked
in, so it stays portable to any other static host if that's ever useful.

Cloudflare Pages also gives every *app-repo* branch/PR its own free preview
deployment automatically — useful for reviewing template/code changes before
merging. That's a different thing from **content** draft previews, which have
their own dedicated mechanism (below).

## Workers

Two Cloudflare Workers live in `workers/` — both deployed and live,
separately from the Pages site:

- **`workers/preview/`** (config: root `wrangler.toml`; `pnpm preview:dev` /
  `pnpm preview:deploy`) — hosted draft previews. Renders
  `/draft/<collection>/<slug>` on demand straight from the draft branch via
  the GitHub Contents API, using the same template functions the build uses;
  entry images are proxied from the branch as-is. Pages get `noindex`, and
  CSS/fonts load from the real production origin so previews always reflect
  current styling. Deliberately read-only by construction — it never imports
  any write-capable module. The deployed route is gated by Cloudflare Access
  (dashboard-configured, Include rule on the owner's email) — a logged-out
  request bounces to Access login rather than serving the draft.
  `PREVIEW_WORKER_URL` is set so the `preview` MCP tool returns real URLs.
- **`workers/scheduler/`** (config: `workers/scheduler/wrangler.toml`;
  `pnpm scheduler:dev` / `pnpm scheduler:deploy`) — scheduled publishing.
  Cron-triggered hourly, no HTTP surface at all. Future-dated posts are
  excluded from production builds (same mechanism as drafts); this Worker
  notices when a post's date has arrived since the last deployment (read
  from Cloudflare's own deployments API — no separate state store) and fires
  the deploy hook, only when something is actually newly due.

Worker secrets are set via `wrangler secret put <NAME>` (add
`--config workers/scheduler/wrangler.toml` for the scheduler) — a separate
store from both `.env.local` and Pages' env vars. Both Workers share one
credential for `GITHUB_TOKEN`: a fine-grained PAT, Contents: Read-only,
scoped to the content repo. The scheduler additionally needs
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_DEPLOY_HOOK_URL` (same values as
`.env.local`'s). Deploying Workers requires the Cloudflare API token to have
**Account → Workers Scripts → Edit** (and User → Memberships → Read) — a
Pages-scoped token can't deploy Workers.
