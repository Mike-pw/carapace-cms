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

## Configuration

All of these go in `.env.local` (gitignored) for local dev, or your
deployment platform's environment variables for anywhere else. Everything
has a working zero-config default except where noted.

| Variable | Used by | Purpose |
|---|---|---|
| `CONTENT_REPO` | `pull-content.mjs`, MCP server | Git URL or local path to the content repo. Defaults to `../carapace-content` (local sibling checkout) — fine for local dev, **required** (a real URL) for Vercel builds, which can't see a local path. |
| `CONTENT_REPO_TOKEN` | `pull-content.mjs` | Fine-grained GitHub PAT, **Contents: Read-only**, scoped to just the content repo. Embedded into an `https://` `CONTENT_REPO` URL for authenticated cloning — needed because the content repo is private and Vercel's build container has no other credentials. |
| `MCP_PUSH_TOKEN` | MCP server (`publish`/`preview`) | Optional. If set, pushes authenticate as this token instead of ambient git credentials, so the MCP server can push independently of whoever's running it. This is *soft* sole-writer enforcement (audit trail via commit author, not real access control) — see spec §5.5 for why real enforcement needs a separate bot identity (Phase 5 roadmap item), not just a token. |
| `PUBLISH_MODE` | MCP server (`publish`) | `direct` (default) pushes straight to main. `pr` is not implemented yet — needs Phase 5's CI/allowlist-scan to gate it. |
| `VERCEL_DEPLOY_HOOK_URL` | MCP server (`revalidate`, called automatically by `publish`) | A Vercel Deploy Hook URL (Project Settings → Git → Deploy Hooks). `publish` triggers this automatically — no separate step to remember. `revalidate` also stays available standalone, for manual rebuilds or batch-publishing where you want one rebuild at the end rather than one per publish. Only needs to exist wherever the MCP server runs — Vercel doesn't need to know its own hook URL. |
| `MCP_ALLOWED_HOSTNAMES` | MCP server | Comma-separated hostnames for DNS-rebinding protection. Defaults to localhost-only; set this if the server is ever exposed beyond your own machine. |
| `PORT` | MCP server | Defaults to `3939`. |

### Auth (MCP server)

`mcp-server/auth.ts` exports one function, `verifyAuth(request)`, wired in as
HTTP middleware ahead of every tool call. It defaults to a permissive
pass-through (no vendor, solo/local use). Dropping in Clerk, NextAuth,
BetterAuth, or anything else means replacing that one function's body —
nothing else in the server needs to change. See spec §5.6.

## Styling

Plain CSS only. `app/globals.css` holds base styles and CSS custom
properties on `:root` for theming; the `@scope` at-rule scopes
template-level styles (see `app/blog/[slug]/post.css`). `<style jsx>` is
the sanctioned fallback for co-located component styles, not yet needed here.
