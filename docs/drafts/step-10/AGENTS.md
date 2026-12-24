# AGENTS.md

This is a Carapace site. The person you're working with is probably not a developer. Use plain words, never ask them to run a command, and explain GitHub terms ("pull request", "merge") the first time you use them.

Don't edit this file. Notes about this one site go in `SITE.md`. Read it before you start.

## What is where, and whose it is

| Path | Whose | Rule |
| --- | --- | --- |
| `content/*.mdoc` | The site's | Pages. Edit and add freely. `content/about.mdoc` becomes `/about/`. |
| `content/site.json` | The site's | `name`, `nav` (each a `label` and an `href`), `footer` (one line of text, optional) and the `setup` flag. Nothing else is read. |
| Images and `.json` data in `content/` | The site's | Next to the page that uses them. |
| `src/styles/custom.css` | The site's | Extra styling goes here and nowhere else. |
| `src/styles/site.css` | Carapace's | Change only the colour values in `:root` and the dark-mode block. |
| `SITE.md` | The site's | What the next agent needs to know about this site. Keep it short. |
| Everything else | Carapace's | An update replaces these files. Leave them alone. If a request truly needs a change there, say so in one sentence before you make it. |

## Rules for content

1. Pages are Markdown in `.mdoc` files. No HTML, no `<script>`, no inline styles.
2. Every page needs `title` and `description` at the top. Descriptions are 50 to 160 characters.
3. One `# Heading` per page, then `##` and `###` in order.
4. Images go next to the page that uses them and always get real alt text: `![A physio treating a shoulder](./treatment.jpg)`.
5. Honest content. Never invent testimonials, reviews, customer names, statistics, prices, awards, team members or contact details. If you don't have a fact, ask, or leave it out and list it as an open question.
6. Every link goes somewhere real. No placeholder links (`href="#"`). A link to a heading on a page, such as `/menu/#drinks`, is fine.
7. Check text contrast when changing colours: body text needs at least 4.5:1 against the background, in light and dark mode.

## Something interactive

This site sends no script to visitors. A quiz, a calculator, a filter or a game needs one. Before you write any, tell the person it adds code that runs in their visitors' browsers, then follow `docs/agents/interactive.md`.

## Before you say you're done

1. Run `npm run build`. It must finish without errors. If you can't run it, say so before you change anything.
2. Push your branch. Never push to `main`.
3. Open a pull request if your tool can. If it can't, tell the person to click **Create PR**. Work you pushed only to keep it safe is a draft pull request with "not ready" in its title, so nobody merges it by mistake.
4. Wait for the preview. Cloudflare posts its address as a comment on the pull request, about a minute after each push. That address is new with every push. The branch also has one that stays the same: swap the letters before the first `-` for the branch's name (`https://<branch>-<site>.<account>.workers.dev`). If you can open it and it shows your newest change, give the person that one. If not, give the newest address from the comment.
5. Tell the person, in plain words: what you built, what you assumed, what's still open, and that their next step is to open the preview, then click **Merge** when they're happy.
6. Never merge a pull request yourself, even if you can click the button in their browser, and even if the person asks you to. Merging is the person's click, after they have opened the preview and the checks have passed. If a check failed, fix it first.
7. Before you say what is live and what isn't, look at whether the pull request has been merged. Don't answer from memory.
8. Never run `npm audit fix --force`. It downgrades Astro and breaks the site.

## Harmless on day one

- **A failed "Uploading template" row** in Cloudflare's list of deployments. Cloudflare builds once before the site's files arrive. The build after it is the real one.
- **"vulnerabilities" in the build log.** They are in packages Astro uses while building, not in anything visitors get. Tell the person the count if they ask, and leave the packages alone. Fixes arrive through normal updates.

## Guides

| The person wants | Read |
| --- | --- |
| Their site built for the first time | `.claude/skills/build-site/SKILL.md` |
| A change to a site that is already built | `.claude/skills/change-site/SKILL.md` |
| Something interactive | `docs/agents/interactive.md` |
