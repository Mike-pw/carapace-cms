# Carapace

Carapace is a git-native blog with no headless CMS and no API layer between
content and site. Posts are pre-sanitized HTML + JSON metadata sidecars,
pulled from a separate content repo and read straight from disk at build
time — no MCP server yet, see `bodyless-blog-spec.md` for the full design
and build phases.

## Getting started

```bash
pnpm install
pnpm dev
```

## Content

Content lives in a separate sibling repo ([carapace-content](https://github.com/Mike-pw/carapace-content))
and is not committed here. `scripts/pull-content.mjs` clones or pulls it into
`content/` before `dev`/`build`:

- `CONTENT_REPO` — git URL or local path to the content repo. Defaults to
  `../carapace-content` for local dev.
- `CONTENT_REPO_TOKEN` — optional GitHub token, appended to an `https://`
  `CONTENT_REPO` URL for authenticated cloning (needed in CI/Vercel, since the
  content repo is private and the build container can't see a local path).

Each post is a pair of files in `content/blog/`:

- `slug.html` — sanitized on every read via `lib/sanitize.ts` (DOMPurify + jsdom)
- `slug.json` — metadata: `title`, `date`, optional `draft`, optional `tags`

Posts with `"draft": true` are visible in development but excluded from
production builds and 404 at their URL in production (`lib/posts.ts`).

## Styling

Plain CSS only. `app/globals.css` holds base styles and CSS custom
properties on `:root` for theming; the `@scope` at-rule scopes
template-level styles (see `app/blog/[slug]/post.css`). `<style jsx>` is
the sanctioned fallback for co-located component styles, not yet needed here.
