# Carapace starter

A website you build and change by asking an AI agent.

It is built on [Carapace](https://carapace-cms.com), which checks every page before it goes live: only the blocks Carapace knows, no stray code, and a strict security policy on every page.

## Start here

This repository is a site. Open it in the AI agent you use and say: "Build my website. Follow the build-site instructions in this repo. My site is for: …"

The agent asks a few questions, builds your pages and gives you a preview link. When you're happy, you click Merge and it's live.

To make a new site, [carapace-cms.com/get-started](https://carapace-cms.com/get-started/) has the one command that sets up the repository, the hosting and the protection.

## Harmless on day one

One thing looks like a fault on a new site and isn't.

- **"vulnerabilities" in the build log.** They are in tools that build and deploy the site, most often under `wrangler`, not in anything your visitors get. Fixes arrive through normal updates. Don't run `npm audit fix --force`: it downgrades Astro and breaks the site.

## What's in here

| Path | What |
| --- | --- |
| `content/` | Your pages (`.mdoc` files) and `site.json` (name, navigation) |
| `src/styles/theme.css` | Your colours, fonts and sizes. A change here goes live with no approval |
| `src/styles/custom.css` | CSS rules of your own. A change here waits for your approval |
| `src/layouts/Site.astro`, `src/setup/` | The page around your content, and the "build your site" box a new site shows |
| `carapace.settings.json` | The settings Carapace offers: the layout, forms, embeds, collections and analytics |
| `astro.config.mjs`, `markdoc.config.mjs`, `src/content.config.ts`, `.carapace-version` | The four small files that plug Carapace in. They have no reason to change |
| `AGENTS.md`, `.claude/` | Instructions for AI agents. The longer guides come with the package |
| `SITE.md` | Notes about your site, kept by the agents that work on it |
| `wrangler.jsonc` | Cloudflare settings: a static site, no server code |

The layout, the blocks, their styles and the security headers are not in here. They come from the `@carapace-cms/astro` package, so an update brings fixes without touching your files.

## Working locally (optional)

```bash
npm install
npm run dev      # the site, as you edit
                 # and /_carapace/blocks/ shows every block in your colours and fonts
npm run check    # every page checked, then the built site checked
```

Requires Node 22.23.4 or later.

## Licence

MIT
