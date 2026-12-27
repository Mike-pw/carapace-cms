# Carapace starter

A website you build and change by asking an AI agent. No terminal needed.

It is built on [Carapace](https://carapace-cms.com), which checks every page before it goes live: only the blocks Carapace knows, no stray code, and a strict security policy on every page.

## Start here

The easiest way is to let Claude walk you through it: [carapace-cms.com/get-started](https://carapace-cms.com/get-started/).

Or do it by hand:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Mike-pw/carapace-cms/tree/main/starter)

1. **Click the button.** Cloudflare copies this starter into your own GitHub account and puts it online. Change the name if you like, click Deploy, ignore the rest. You need a free Cloudflare account and a free GitHub account.
2. **Open your new site.** It shows a few kinds of site as buttons. Pick the nearest one, or "Something else".
3. **Tell Claude what your site is for.** Claude opens with the message already written. It asks a few questions, builds your pages and gives you a preview link. When you're happy, you click Merge and it's live.

## Next: build your site

Already deployed? Open your site's address and click one of the buttons, or open [Claude Code on the web](https://claude.ai/code), choose this repository and say: "Build my website. Follow the build-site skill in this repo. My site is for: …"

## Harmless on day one

Two things look like faults on a new site and aren't.

- **A failed "Uploading template" row** in Cloudflare's list of deployments. Cloudflare builds once before the site's files arrive. The build after it is the real one.
- **"vulnerabilities" in the build log.** They are in packages Astro uses while building, not in anything your visitors get. Fixes arrive through normal updates. Don't run `npm audit fix --force`: it downgrades Astro and breaks the site.

## What's in here

| Path | What |
| --- | --- |
| `content/` | Your pages (`.mdoc` files) and `site.json` (name, navigation) |
| `src/styles/custom.css` | Your colours, fonts and any styling of your own |
| `src/layouts/Site.astro`, `src/setup/` | The page around your content, and the "build your site" box a new site shows |
| `carapace.settings.json` | The settings Carapace offers: the layout, forms, embeds and analytics |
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
