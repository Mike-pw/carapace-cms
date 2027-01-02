# Moving a site from 0.1 to 0.2

For a site made before `0.2.0-beta.1`. A new site has all of this already.

In 0.2, the files that protect a site moved into the package, so there is less in the site to break and less for an agent to change. A site that only updates the package keeps working. The move below is worth doing once, because the newer checks come through the new workflow file.

It takes two pull requests, in this order.

## 1. Update the package

```
npm install @carapace-cms/astro@^0.2.0-beta.1
npx carapace check
```

`check` names the value `.carapace-version` should have. Open a pull request with `package.json`, `package-lock.json` and `.carapace-version`, and merge it.

This one goes first. The new workflow runs the main branch's copy of the package, so the main branch has to have a copy that knows the command.

## 2. Move the files

| File | What to do |
| --- | --- |
| `.github/workflows/check.yml` | Replace it: `cp node_modules/@carapace-cms/astro/workflows/check.yml .github/workflows/check.yml` |
| `public/_headers` | Delete it, if you never changed it. The build writes the same headers. If you did change it, keep it: the build leaves a site's own file alone and says so. |
| `astro.config.mjs` | Make it the two lines below. |
| `carapace.settings.json` | New, at the site's root. What was in `carapace({ ... })` goes here. |
| `docs/agents/`, `docs/blocks.md` | Delete them. They are in `node_modules/@carapace-cms/astro/agents/`. |
| `AGENTS.md`, `.claude/skills/` | Take the new ones from [the starter](https://github.com/Mike-pw/carapace-cms/tree/main/starter). They point at the guides in the package. |
| `markdoc.config.mjs`, `src/content.config.ts` | Leave them. |

The config:

```js
import site from '@carapace-cms/astro/config';
export default site();
```

The settings, with only the ones your site uses:

```json
{
  "layout": "./src/layouts/Site.astro",
  "forms": { "contact": { "endpoint": "https://..." } },
  "embeds": ["www.youtube-nocookie.com", "player.vimeo.com"],
  "analytics": { "cloudflare": "<token>" }
}
```

- **`plugins` move to `src/blocks.mjs`:** `export const plugins = [widgets];`. They still work in the config, but the guard refuses a change to the config, and a change to this file takes one click.
- **`legacy` stays in the config:** `export default site({ legacy: [...] });`
- **A config with more in it** than `markdoc()` and `carapace()`, such as another integration, keeps its own shape. Move only the settings.
- **A setting made in both places** is an error that names both.

- **Names that changed** are errors from `check`, each with the new one as its fix: `"lists"` is `"collections"`, `entries` is `collection`, `media`, `stats`, `people`, `plans` and `tabs` have a block each in their place, and `tone="accent"` on a card is `tone="dark"` (in a stylesheet of the site's own, `.card-accent` is `.card-dark`). Named values (colours, fonts, sizes) move from `src/styles/custom.css` to `src/styles/theme.css`, where a change to them passes by itself.

Then run `npx carapace check` and `npm run build`, open the pull request, and look at the preview.

### If the Carapace guard is on

The guard holds the first pull request, because it changes `package.json`. Open the link on the check, read what is held, and approve it.

It refuses the second one, because it changes `astro.config.mjs`, and there is no button. The owner turns the rule named "Carapace: guard" off in the repository's settings (Settings, Rules, Rulesets), merges the move, and runs `npx carapace harden`, which turns it on again.

## When a pull request waits for `check` and nothing happens

The pull request says something like **check: Expected, waiting for status to be reported**, and can't be merged. The check never ran. It didn't fail.

| Why | What to do |
| --- | --- |
| GitHub Actions is off for the repository | Settings, Actions, General, "Actions permissions": allow actions. |
| A private repository used up its free Actions minutes this month | Add a payment method, or wait for the next month. A check takes about half a minute and is counted as one. A public repository is never counted. |
| `.github/workflows/check.yml` isn't there | Run `npx carapace harden`, which writes it and prints what to do next. |

**Then push any commit to the pull request.** Turning Actions back on doesn't start a check for a commit that was already there.

This is on purpose. A site whose check can't run lets nothing through, because the other way round would let everything through.
