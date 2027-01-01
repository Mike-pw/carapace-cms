<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img src=".github/assets/logo-light.svg" alt="Carapace" width="218" height="42">
  </picture>
</p>

# Carapace

**The AI-native CMS. No server. No database. No admin.** Just git, your agents, and guardrails.

Content is Markdoc in git, Astro builds plain HTML, and guardrails (a content grammar that can't contain code, checks on every change, instructions for agents) keep agent edits safe.

**Status:** v2 is an Astro integration. 0.2 is in beta on npm's `next` tag, on the way to 1.0, and `npm create carapace@next` starts a site on it. The integration renders pages from `content/` with 30 blocks, `carapace check` and the build refuse anything outside the block registry with the file, the line and a fix, every built page is checked against an allow-list and carries a strict Content Security Policy, and plugins can add a block, a metadata field or a check. It is on npm as `@carapace-cms/astro`, and the [starter](starter/) is built on it. v1 (MCP server, Workers, `carapace-cms@1.x` on npm) is on the [`v1.x` branch](https://github.com/Mike-pw/carapace-cms/tree/v1.x).

- [SPEC.md](SPEC.md): the design and the source of truth
- [HANDOFF.md](HANDOFF.md): where things stand and what's next

## Repo layout

| Path | What |
| --- | --- |
| `packages/astro` | `@carapace-cms/astro`, the integration and the `carapace` command ([README](packages/astro/README.md)) |
| `packages/create-carapace` | `npm create carapace`, the installer ([README](packages/create-carapace/README.md)) |
| `starter` | The site the installer copies |
| `apps/guard` | The guard, a Worker that checks pull requests ([README](apps/guard/README.md)) |
| `docs` | Releasing, deploying the guard, moving a site to 0.2, ideas for after 1.0, and the research behind decisions |
| `scripts/pack-smoke.mjs` | Packs the packages and builds a fresh site from the tarballs, to test the real install path |

## Working in this repo

```bash
pnpm install
pnpm build          # the packages
pnpm test           # builds the package, runs its tests
pnpm test:install   # pack, install into a fresh site, check and build it
```

The website, carapace-cms.com, is in its own repo, [carapace-website](https://github.com/Mike-pw/carapace-website). It installs the package from npm like any other site, and holds the brand kit (the logo, favicon, avatars and share image). CI here also builds it against this repo's unpublished package, so a change can't break the real site unseen.

Requires Node 22.23.4 or later.

## Licence

MIT
