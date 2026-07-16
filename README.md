# Carapace

Phase 1 of Carapace — a git-native, MCP-driven blog. This phase is just the
Next.js site: it reads pre-sanitized HTML posts and JSON metadata sidecars
from `content/blog/` at build time. No CMS, no API layer, no MCP server yet
— see `bodyless-blog-spec.md` for the full design and build phases.

## Getting started

```bash
pnpm install
pnpm dev
```

## Content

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
