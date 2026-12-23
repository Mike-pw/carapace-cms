# Carapace

**The AI-native CMS. No server. No database. No admin.** Just git, your agents, and guardrails.

Content is Markdoc in git, Astro builds plain HTML, and guardrails (a content grammar that can't contain code, checks on every change, skills for agents) keep agent edits safe.

**Status:** v2 is being rebuilt as an Astro integration. Nothing here is ready to use yet. v1 (MCP server, Workers, `carapace-cms@1.x` on npm) is on the [`v1.x` branch](https://github.com/Mike-pw/carapace-cms/tree/v1.x).

- [SPEC.md](SPEC.md): the design and the source of truth
- [HANDOFF.md](HANDOFF.md): where things stand and what's next

## Repo layout

| Path | What |
| --- | --- |
| `packages/astro` | `@carapace-cms/astro`, the integration |
| `apps/website` | carapace-cms.com, built with Carapace |
| `scripts/pack-smoke.mjs` | Packs the packages and builds a fresh site from the tarballs, to test the real install path |

## Working in this repo

```bash
pnpm install
pnpm build          # packages, then the website
pnpm dev            # website dev server
pnpm test           # builds the package, runs its tests
pnpm test:install   # pack, install into a fresh site, build
```

Requires Node 22.23.4 or later.

## Licence

MIT
