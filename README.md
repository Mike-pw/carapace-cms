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

Each post is a pair of files in `content/blog/`:

- `slug.html` — sanitized on every read via `lib/sanitize.ts` (DOMPurify + jsdom)
- `slug.json` — frontmatter: `title`, `date`, optional `draft`, optional `tags`

A post with images also gets a `content/blog/slug/` directory holding the originals (see [Images](#images) below).

Posts with `"draft": true` are visible in development but excluded from
production builds and 404 at their URL in production (`lib/posts.ts`).

## Editing content

Two ways to exercise `lib/content-ops.ts` (create/edit/delete, draft
branches, publish, rollback — all allowlist-validated, all git-committed):

- **CLI** (manual/scripting use): `pnpm content <command> ...` — e.g.
  `pnpm content list`, `pnpm content branch my-post`, `pnpm content publish my-post`.
  Run `pnpm content` with no arguments to see the full command list.
- **MCP server** (the real interface — an LLM/agent calls these as tools):
  `pnpm mcp` starts a Streamable HTTP server at `http://localhost:3939/mcp`
  exposing the same operations as MCP tools. It also exposes a
  `carapace://style-guide` resource — the allowed tags/attributes/classes as
  JSON, so a calling model can read the grammar before writing instead of
  guessing and getting rejected.

### Per-post draft locking

Starting a draft (`create_branch`/`pnpm content branch <slug>`) checks out a
`draft/<collection>/<slug>` branch (`collection` defaults to `blog`) and
refuses a second concurrent draft on the same post
— it fails with who already holds it and since when. `publish` merges and
deletes the branch (releasing the lock); `abandon_draft` releases it without
publishing. See spec §5.4 for the full reasoning (prevention over
auto-merge-resolution, since content is prose).

## Images

Upload via `upload_image` (MCP tool) or `pnpm content upload-image <slug> <filename> --file <path>` (CLI) — the target post must already exist. Images are validated, EXIF/GPS-stripped, and orientation-normalized through `sharp` before being committed to `content/<collection>/<slug>/<filename>`; filenames must be lowercase and end in `.png`/`.jpg`/`.jpeg`/`.webp`. Reference the upload in the post's HTML as a bare `<img src="filename.jpg" alt="...">` — nothing fancier; `pnpm build` rewrites it at build time into a `<picture>` with AVIF/WebP/fallback `srcset` tiers, correct `width`/`height`, and `loading="lazy"`. Deleting a post (`delete_post`/`pnpm content delete`) removes its images along with it. Same per-post draft-branch lock as editing text content applies to uploads too.

An `<img>` pointing at an external URL is left untouched — this pipeline only optimizes images that live in the content repo.

## Configuration

All of these go in `.env.local` (gitignored) for local dev, or your
deployment platform's environment variables for anywhere else. Everything
has a working zero-config default except where noted.

| Variable | Used by | Purpose |
|---|---|---|
| `CONTENT_REPO` | `pull-content.mjs`, MCP server | Git URL or local path to the content repo. Defaults to `../carapace-content` (local sibling checkout) — fine for local dev, **required** (a real URL) for the GitHub Actions build, which can't see a local path. |
| `CONTENT_REPO_TOKEN` | `pull-content.mjs` | Fine-grained GitHub PAT, **Contents: Read-only**, scoped to just the content repo. Embedded into an `https://` `CONTENT_REPO` URL for authenticated cloning — needed because the content repo is private and the Actions build container has no other credentials. |
| `MCP_PUSH_TOKEN` | MCP server (`publish`/`preview`) | Optional. If set, pushes authenticate as this token instead of ambient git credentials, so the MCP server can push independently of whoever's running it. This is *soft* sole-writer enforcement (audit trail via commit author, not real access control) — see spec §5.5 for why real enforcement needs a separate bot identity (Phase 5 roadmap item), not just a token. |
| `PUBLISH_MODE` | MCP server (`publish`) | `direct` (default) pushes straight to main. `pr` is not implemented yet — needs Phase 5's CI/allowlist-scan to gate it. |
| `GITHUB_REPO` | MCP server (`revalidate`, called automatically by `publish`) | `owner/repo` of the app repo, e.g. `mikenoel/carapace`. Tells `revalidate` which repo's Actions workflow to dispatch. |
| `GITHUB_ACTIONS_TOKEN` | MCP server (`revalidate`, called automatically by `publish`) | Fine-grained GitHub PAT, **Actions: Read and write**, scoped to just the app repo. `publish` triggers this automatically — no separate step to remember. `revalidate` also stays available standalone, for manual rebuilds or batch-publishing where you want one rebuild at the end rather than one per publish. Only needs to exist wherever the MCP server runs. |
| `CUSTOM_DOMAIN` | `site/build.ts` | Optional (e.g. `blog.example.com`). If set, written into `dist/CNAME` so GitHub Pages serves the site there instead of the default `<user>.github.io` URL. |
| `MCP_ALLOWED_HOSTNAMES` | MCP server | Comma-separated hostnames for DNS-rebinding protection. Defaults to localhost-only; set this if the server is ever exposed beyond your own machine. |
| `PORT` | MCP server | Defaults to `3939`. |

### Auth (MCP server)

`mcp-server/auth.ts` exports one function, `verifyAuth(request)`, wired in as
HTTP middleware ahead of every tool call. It defaults to a permissive
pass-through (no vendor, solo/local use). Dropping in Clerk, NextAuth,
BetterAuth, or anything else means replacing that one function's body —
nothing else in the server needs to change. See spec §5.6.

## Rendering

No framework — `site/build.ts` reads posts via `lib/posts.ts` and renders
them with plain TypeScript template functions (`site/templates/`) straight
to static HTML in `dist/`. There's no client-side JavaScript today, so
there's nothing to bundle; `node site/build.ts` runs directly via Node's
built-in TypeScript support, same as the MCP server. `pnpm dev` rebuilds on
change (`site/dev.ts`) and serves `dist/` with a small built-in static
server (`site/dev-server.ts`); `pnpm start` serves an already-built `dist/`
without rebuilding.

Every interpolated string that isn't already-sanitized post content goes
through `escapeHtml()` (`site/html.ts`) — titles, dates, tag text. Post
HTML itself is injected raw, because `lib/sanitize.ts` already guarantees
it's safe; that's the one trust boundary in `site/templates/post.ts` worth
knowing about before touching it. `site/images.ts::processPostImages()` runs
before that injection, rewriting local `<img>` tags into responsive
`<picture>` markup — see [Images](#images).

## Styling

Plain CSS only. `site/styles/globals.css` holds base styles and CSS custom
properties on `:root` for theming; the `@scope` at-rule scopes
template-level styles (see `site/styles/post.css`). Per-page stylesheets are
just additional `<link>` tags in `site/templates/layout.ts`.

## Hosting

The production build (`NODE_ENV=production pnpm build`) is deployed to
GitHub Pages via `.github/workflows/deploy.yml`, which builds `dist/` and
uploads it as a Pages artifact. The workflow runs on push to `main` and on
`workflow_dispatch` — the MCP server's `revalidate` tool (called
automatically by `publish`) dispatches it via GitHub's Actions REST API
using `GITHUB_REPO`/`GITHUB_ACTIONS_TOKEN` (see Configuration above).

For a custom domain, set `CUSTOM_DOMAIN` — `site/build.ts` writes it into
`dist/CNAME`, which GitHub Pages reads automatically (HTTPS is handled for
you). Point your domain's DNS at GitHub Pages: an apex domain needs `A`/`AAAA`
records to GitHub's IPs, a `www` subdomain just needs a `CNAME` record
to `<user>.github.io`.

Without a custom domain, GitHub Pages serves a project repo at
`https://<user>.github.io/<repo>/`, not the root — so `dist/`'s links and
asset paths need that `/<repo>` prefix. `site/build.ts` reads a `BASE_PATH`
env var for this (empty = root, e.g. local dev); the workflow computes it
automatically (empty when `CUSTOM_DOMAIN` is set, `/<repo-name>` otherwise),
nothing to configure by hand.

Draft previews are local-only for now: `preview` pushes the draft branch,
but there's no hosted preview URL yet — check out the branch and run
`pnpm build`/`pnpm dev` locally to view it. A hosted preview-subpath
workflow is a real future item, not built yet.
