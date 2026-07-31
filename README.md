# Carapace

Talk to an LLM, get a webpage. A git-native CMS driven by MCP: full HTML, every change versioned, no database or dashboard.

Carapace is a git-native CMS: with no headless CMS, and API layer between content
and site. Posts are pre-sanitized HTML + JSON metadata sidecars, living in a
separate content repo, pulled in and read straight from disk at build time.
An MCP server (local or a hosted OAuth connector) is the only writer to that
content repo — see `carapace-spec.md` for the full design and build phases,
`carapace-philosophy.md` for the 5-minute is/is-not summary.

## Two things live in this repo

- **`packages/core`** — the engine itself, published to npm as
  [`carapace-cms`](https://www.npmjs.com/package/carapace-cms): the
  sanitizer, content-ops (git-backed locally, GitHub-API-backed remotely),
  schema/tokens/component registries, build orchestrator, both MCP servers,
  and every Worker. This is what an adopter's own site actually depends on.
- **The repo root** — a full, working Carapace site that dogfoods
  `packages/core` via a pnpm workspace link (`"carapace-cms": "workspace:*"`
  in `package.json`) instead of a real npm install. Same shape any adopter's
  own repo has (content pulled from a sibling repo, `site/config.ts`,
  `.env.local`), which is exactly the point — this is the engine's own
  integration test, not a demo.

`create-carapace` (a separate package, `packages/create-carapace`) is what a
new adopter actually runs to scaffold their own repo — it clones from
[carapace-starter](https://github.com/Mike-pw/carapace-starter), a real npm
install of `carapace-cms`, not a workspace link.

## Getting started (working in this repo)

```bash
pnpm install
pnpm dev
```

`predev`/`prebuild`/`prestart` build `packages/core` first automatically.
Copy `.env.example` to `.env.local` if you're pointing at a real content repo
rather than a local sibling checkout.

## Content

Content lives in a separate sibling repo
([carapace-content](https://github.com/Mike-pw/carapace-content) for this
deployment) and is not committed here. `scripts/pull-content.mjs` clones or
pulls it into `content/` before `dev`/`build` (see `CONTENT_REPO`/
`CONTENT_REPO_TOKEN` below).

Content is organized into **collections** and **singles**, each its own
top-level directory in the content repo:

- **`blog`**, **`docs`** — the two built-in entry-style collections.
  Adopters can register their own (e.g. `comparisons`) via the
  `update_single` MCP tool (`name: "collections"`), no code change needed — see `describe_collections`.
- **`tokens`**, **`nav`**, **`site`**, **`collections`**, **`permissions`**,
  **`taxonomies`** — singles (exactly one record, not a list of entries).
  Permissions has its own dedicated `read_permissions`/`update_permissions`
  pair; the other five read/write through `read_single`/`update_single`.
  `tokens` holds design tokens; `nav` the top nav; `site` global identity
  (name/URL/description/social links/OG defaults — falls back to env vars
  below for anything not overridden); `collections` the dynamic-collection
  registry; `permissions` role-based access control for the remote MCP
  server (see [Auth](#auth-mcp-server) below); `taxonomies` user-registrable
  classifications beyond the built-in `category`/`tags`.

Every entry-style collection follows the same shape,
`content/<collection>/slug/`; blog is the example below:

- `index.html` — sanitized on every read via `lib/sanitize.ts` ([sanitize-html](https://github.com/apostrophecms/sanitize-html) — runs in both Node and Cloudflare Workers, unlike the DOMPurify+jsdom it replaced)
- `index.json` — metadata: `title`, `date`, plus optional `draft`, `tags`,
  `excerpt`, `featuredImage`, `seoMetadata` (description/ogImage/canonical
  overrides), `taxonomyValues`, and collection-specific fields (`category`
  and `source` for blog; `order`/`section`/`docs_version` for docs)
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
- **MCP server** (the real interface — an LLM/agent calls these as tools),
  two ways to connect:
  - **Local** (`pnpm mcp`, `packages/core/mcp-server`): a Streamable HTTP
    server at `http://localhost:3939/mcp`, full-access by default
    (solo/interactive use). Also exposes read-only resources for ambient
    context: `carapace://style-guide`, `carapace://tools`,
    `carapace://config`, `carapace://changelog`, `carapace://docs/{slug}`.
  - **Remote** (`workers/mcp-remote`, deployed to Cloudflare): a hosted
    OAuth connector — sign in with a real GitHub identity, no local install.
    Real OAuth Dynamic Client Registration (RFC 7591), so a client like
    Claude's workspace connector self-registers rather than needing a
    manually pre-provisioned client. Role-gated by default (writer/editor/
    designer/dev — configurable via the `permissions` single above); a
    non-collaborator gets zero tools.

Call `describe_collections`/`describe_components`/`describe_taxonomies`
before writing — they're the live introspection surface for what fields,
HTML vocabulary, and taxonomy values already exist, so a calling model
discovers the real grammar instead of guessing and getting rejected.

### Per-entry draft locking

Starting a draft (`create_draft`/`pnpm content branch <slug>`) checks out a
`draft/<collection>/<slug>` branch (`collection` defaults to `blog`) and
refuses a second concurrent draft on the same entry
— it fails with who already holds it and since when. `publish_content` merges
and deletes the branch (releasing the lock); `discard_draft` releases it
without publishing. See spec §5.4 for the full reasoning (prevention over
auto-merge-resolution, since content is prose).

## Images

Upload via `add_image_url`/`add_image_data` (MCP tools, both servers) or
`pnpm content upload-image <slug> <filename> --file <path>` (CLI) — the
target entry must already exist. Images are validated, EXIF/GPS-stripped,
and orientation-normalized (`sharp` locally; a pure-JS format-specific strip
on the remote server, which can't bundle `sharp`) before being committed to
`content/<collection>/<slug>/<filename>`; filenames must be lowercase and
end in `.png`/`.jpg`/`.jpeg`/`.webp`. Reference the upload in the entry's
HTML as a bare `<img src="filename.jpg" alt="...">` — nothing fancier;
`pnpm build` rewrites it at build time into a `<picture>` with AVIF/WebP/
fallback `srcset` tiers, correct `width`/`height`, and `loading="lazy"`.
Deleting an entry (`delete_entry`/`pnpm content delete`) removes its images
along with it. Same per-entry draft-branch lock as editing text content
applies to uploads too.

An `<img>` pointing at an external URL is left untouched — this pipeline only optimizes images that live in the content repo.

## Configuration

All of these go in `.env.local` (gitignored) for local dev, or your
deployment platform's environment variables for anywhere else. Everything
has a working zero-config default except where noted. See `.env.example`
for the authoritative, always-current list — this table covers the ones
worth understanding, not every one.

| Variable | Used by | Purpose |
|---|---|---|
| `CONTENT_REPO` | `pull-content.mjs`, MCP server | Git URL or local path to the content repo. Defaults to `../carapace-content` (local sibling checkout) — fine for local dev, **required** (a real URL) for the Cloudflare Pages build, which can't see a local path. Also set as a Cloudflare Pages project environment variable for the deployed build. |
| `CONTENT_REPO_TOKEN` | `pull-content.mjs` | Fine-grained GitHub PAT, **Contents: Read-only**, scoped to just the content repo. Embedded into an `https://` `CONTENT_REPO` URL for authenticated cloning — needed because the content repo is private and the Cloudflare Pages build container has no other credentials. Also set as a Cloudflare Pages project environment variable. |
| `SITE_URL` / `SITE_NAME` / `SITE_DESCRIPTION` | `site/build.ts`, `site/seo.ts` | Bootstrap/fallback values — real absolute origin, name, and description. Sitemap entries, canonical tags, and OG tags all require an absolute URL — unavoidable on any host. The `site` content single (above) overrides any of these per-field once set, without needing a redeploy; these env vars are what a fresh install has before that single is ever touched. Defaults to `http://localhost:3000`/"Carapace"/a generic description for local dev. |
| `NODE_ENV` | `lib/posts.ts` | Gates draft/archived/future-dated filtering — must be exactly `production` (a Cloudflare Pages project environment variable; Pages does not set this automatically) or draft/scheduled content serves live with no filtering. |
| `MCP_PUSH_TOKEN` | Local MCP server (`publish_content`/`preview`) | Optional. If set, pushes authenticate as this token instead of ambient git credentials, so the MCP server can push independently of whoever's running it. |
| `PUBLISH_MODE` | Local MCP server (`publish_content`) | `direct` (default) pushes straight to main. `pr` pushes the draft branch and opens a real GitHub PR instead — needs `MCP_PUSH_TOKEN` scoped with **Pull requests: Write** in addition to Contents: Write. |
| `CLOUDFLARE_DEPLOY_HOOK_URL` | Both MCP servers (`revalidate`, called automatically by `publish_content`) | Deploy hook URL from the Cloudflare Pages dashboard (project → Settings → Deploy hooks). `publish_content` triggers this automatically — no separate step to remember. |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_PAGES_PROJECT` | Local MCP server (`deploy_status`) | Closes the loop `revalidate`/`publish_content` open, since accepting a POST doesn't prove a build succeeded. `CLOUDFLARE_API_TOKEN` is an **Account API Token**, scoped **Account → Cloudflare Pages → Read**. `CLOUDFLARE_PAGES_PROJECT` is the project's actual **name**, not its `.pages.dev` subdomain. |
| `CLOUDFLARE_S3_ACCESS_KEY_ID` / `CLOUDFLARE_S3_SECRET_ACCESS_KEY` / `CLOUDFLARE_BUCKET_NAME` | `site/build.ts` (image cache) | Optional — persists `.image-cache/` across Pages builds via R2's S3-compatible endpoint. Unset means local-only caching, which still works fine. |
| `MCP_ALLOWED_HOSTNAMES` | Local MCP server | Comma-separated hostnames for DNS-rebinding protection. Defaults to localhost-only. |
| `MCP_TOOL_ALLOWLIST` | Both MCP servers | Comma-separated tool names — a static outer ceiling. Unset registers every tool locally; the remote server's `wrangler.toml` sets a real list. Role-gating (remote only) is a narrower restriction *within* this, not a replacement for it. |
| `PREVIEW_WORKER_URL` | Both MCP servers (`preview`) | The deployed Preview Worker's base URL. Optional — unset means `preview` still pushes the draft branch, just returns no `url`. |
| `PORT` | Local MCP server | Defaults to `3939`. |

### Auth (MCP server)

**Local** (`packages/core/mcp-server/auth.ts`) exports one function,
`verifyAuth(request)`, wired in as HTTP middleware ahead of every tool call.
Defaults to a permissive pass-through (no vendor, solo/local use). Dropping
in Clerk, NextAuth, BetterAuth, or anything else means replacing that one
function's body — nothing else in the server needs to change. See spec §5.6.

**Remote** (`workers/mcp-remote`) uses real GitHub OAuth sign-in, then
resolves a role fresh on every request: an explicit `permissions` single
assignment (GitHub username → role name) wins if one exists; otherwise
GitHub's own collaborator permission on the content repo decides
(`admin`/`maintain` → designer, `write` → writer, anything less → zero
tools). Built-in roles are **writer** (create/edit/draft, can't publish),
**editor** (adds publish/rollback), **designer** (adds tokens/nav/site/
taxonomies/collections management), and **dev** (everything). Fully
extensible — `update_permissions` can redefine any built-in role's tool list
or register a wholly new one; call `read_permissions`/`describe_collections`
to see the live registry.

## Rendering

No framework — `build.ts` (part of `carapace-cms`, spec item 18a) reads
posts via `posts.ts` and renders them with plain TypeScript template
functions straight to static HTML in `dist/`, still nothing to bundle
server-side. Your own `site/templates/*.ts` override the package's defaults
by existing at that same path; nothing there means the package's own
template runs instead. `pnpm build`/`pnpm dev`/`pnpm start` all run via the
`carapace` CLI `carapace-cms` ships (same shape as `next build`/`next dev`)
— `pnpm dev` rebuilds on change and serves `dist/`, `pnpm start` serves an
already-built `dist/` without rebuilding.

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
- An OG share image per post, rendered via `sharp` compositing an SVG (`site/og-image.ts`) — no headless browser, no new dependency; an entry's own `seoMetadata.ogImage` or the `site` single's sitewide `ogImage` override this when set
- A markdown sibling per post (`blog/slug/index.md`, `site/markdown.ts`), linked via `<link rel="alternate" type="text/markdown">` and indexed in `llms.txt`
- Canonical tags, Open Graph/Twitter Card tags, and JSON-LD structured data (Article + BreadcrumbList per entry, Organization on the homepage — with `sameAs` from the `site` single's social links when set — FAQPage for any page with a real Q&A section via `faqJsonLd()` — see the About page for the reference example — `site/structured-data.ts`)

JSON-LD needs an inline `<script>` tag, which the site's Content-Security-Policy doesn't allow by default (`default-src 'none'`, no third-party or unreviewed script ever). `site/headers.ts` resolves this by hashing each page's exact JSON-LD content at build time and writing a per-path `script-src` allowance into the generated `dist/_headers` — still fully static, no `unsafe-inline` anywhere. Cloudflare Pages reads `_headers` automatically; no dashboard config needed.

## Search

Full-text search via [Pagefind](https://pagefind.app/), live in the site's
top nav (`site/templates/layout.default.ts`) — a static index generated at build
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
properties on `:root` for theming (the design-token pipeline, `tokens`
single above, splices generated values into this file at build time);
the `@scope` at-rule scopes template-level styles (see `site/styles/post.css`).
Per-page stylesheets are just additional `<link>` tags in
`site/templates/layout.default.ts`.

## Testing

`pnpm test` runs `packages/core`'s test suite via Node's built-in
`node:test` — no new dependency. Covers `content-ops.ts`/
`content-ops-remote.ts` (the git- and GitHub-API-backed create/edit/delete,
draft-locking, and publish logic), `posts.ts` (the read layer), every
single module (`tokens.ts`/`nav.ts`/`site.ts`/`collections.ts`/
`permissions.ts`/`taxonomies.ts`), `sanitize.ts` (the HTML allowlist — the
actual security boundary), and `lock.ts` (the concurrency queue). Fixtures
use real temp git repos rather than mocking filesystem/git calls, since
git's actual branch/merge/lock behavior is the risk worth testing against.
Coverage reporting comes free via `--experimental-test-coverage`, also
built into Node.

## Hosting

The app repo is deployed to [Cloudflare Pages](https://pages.cloudflare.com/),
connected directly via its git integration — no in-repo CI config needed for
the build/deploy step itself. Project settings: build command `pnpm build`,
output directory `dist`, with `CONTENT_REPO`/`CONTENT_REPO_TOKEN`/`NODE_ENV=production`
set as project environment variables (see Configuration above) and a
`.node-version` file pinning the Node version the build needs. Every push to
`main` triggers a fresh build automatically.

Content lives in a separate repo, so pushing to it doesn't trigger Cloudflare's
git integration on its own — that's what the `revalidate` tool (called
automatically by `publish_content`) is for: it POSTs to a **Deploy Hook**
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

Five Cloudflare Workers live in `workers/` — each deployed separately from
the Pages site. Four have their own `workers/<name>/wrangler.toml`; the
Preview Worker is the one exception, configured by the root `wrangler.toml`.

- **`workers/preview/`** (config: root `wrangler.toml`; `pnpm preview:dev` /
  `pnpm preview:deploy`) —
  hosted draft previews. Renders `/draft/<collection>/<slug>` on demand
  straight from the draft branch via the GitHub Contents API, using the same
  template functions the build uses; entry images are proxied from the
  branch as-is. Pages get `noindex`, and CSS/fonts load from the real
  production origin so previews always reflect current styling. Deliberately
  read-only by construction — it never imports any write-capable module.
  The deployed route is gated by Cloudflare Access (dashboard-configured).
  `PREVIEW_WORKER_URL` is set so the `preview` MCP tool returns real URLs.
- **`workers/scheduler/`** (`pnpm scheduler:dev` / `pnpm scheduler:deploy`)
  — scheduled publishing. Cron-triggered hourly, no HTTP surface at all.
  Future-dated posts are excluded from production builds (same mechanism as
  drafts); this Worker notices when a post's date has arrived since the
  last deployment (read from Cloudflare's own deployments API — no separate
  state store) and fires the deploy hook, only when something is actually
  newly due.
- **`workers/mcp-remote/`** (`pnpm mcp-remote:dev` / `pnpm mcp-remote:deploy`)
  — the hosted OAuth MCP connector described in
  [Editing content](#editing-content) above.
  GitHub App-backed writes (scoped to only the content repo), real Dynamic
  Client Registration, role-gated tool access.
- **`workers/isr/`** — a production-serving sibling of the Preview Worker,
  scoped for now to just the two entry-page route shapes
  (`/blog/<slug>/`, `/docs/<slug>/`), not full parity with the static build.
  Cloudflare's Cache API for edge caching, invalidated on publish.
- **`workers/image-upload/`** — a small standalone Worker serving a
  paste/drop upload page, for turning a clipboard image into a fetchable
  URL a chat-based MCP session can then pass to `add_image_url`.

Worker secrets are set via `wrangler secret put <NAME>` (add `--config
workers/<name>/wrangler.toml` for anything but the root-configured one) — a
separate store from both `.env.local` and Pages' env vars.
