# AGENTS.md

This is a Carapace site. The person you're working with is probably not a developer. Use plain words, never ask them to run a command, and explain GitHub terms ("pull request", "merge") the first time you use them.

Don't edit this file. Notes about this one site go in `SITE.md`. Read it before you start. **The guides** this file names (`blocks.md`, `layout.md` and the rest) come with Carapace's package, in `node_modules/@carapace-cms/astro/agents/`. If that folder isn't there, run `npm ci`. If you can't install, read them at https://github.com/Mike-pw/carapace-cms/tree/main/packages/astro/agents.

## What is where, and whose it is

| Path | Whose | Rule |
| --- | --- | --- |
| `content/*.mdoc` | The site's | Pages. Edit and add freely. `content/about.mdoc` becomes `/about/`, and `content/games/tag.mdoc` becomes `/games/tag/`. Images and `.json` data sit next to the page that uses them. |
| `content/site.json` | The site's | `name`, `url` (the site's address, which turns on the sitemap, share pictures and `llms.txt`), `nav` (each a `label` and an `href`), `footer` (one line of text, optional), `action` (one button in the header, such as Book or Call), `business` (phone, email, address, hours, drawn in the footer) and the `setup` flag. The `build-site.md` guide shows both. |
| `content/redirects.json`, `content/addresses.txt` | The site's | Old addresses. When a page moves or goes, `npm run check` fails until `redirects.json` says where its address leads now, and it gives the line to add. The check keeps `addresses.txt` itself. Commit it, and never take a line out. |
| `src/styles/custom.css`, `src/assets/` | The site's | Colours, fonts and any extra styling go in `custom.css` and nowhere else. A font file or a picture the stylesheet uses goes in `src/assets/`. |
| `src/layouts/Site.astro` | The site's | The frame around every page: a logo, extra tags in the head, a footer with links. Read the `layout.md` guide first. |
| `carapace.settings.json`, `src/blocks.mjs` | The site's | The settings Carapace offers (`layout`, `forms`, `embeds`, `analytics`), and blocks of the site's own. A form's fields and where it sends answers are here, never in a page: read the `forms.md` guide. Read the `own-blocks.md` guide before you add a block. |
| `SITE.md` | The site's | What the next agent needs to know about this site. Keep it short. |
| Everything else | Carapace's | Leave these alone. Carapace Guard refuses a pull request that changes one, and there is no button to approve it. The check after an edit and `npm run check` both say where the change belongs instead. |

## Writing pages

Pages are Markdown plus Carapace's blocks. The `blocks.md` guide lists every block with its attributes and an example. Read it before you write a page.

`npm run check` reads every page and says what is wrong, with the file, the line and the fix. It catches an unknown block, attribute or value, a missing `title` or `description`, a second `# Heading`, an image with no alt text, an image whose file isn't there, a link to a page the site doesn't have, and a page that moved with no redirect. Fix what it names. Don't work around it. When it says a page is "not in canonical form", run `npm run format`. That tidies how the page is laid out in the file, most often a table, and changes no words.

It can't see these, so they are yours:

1. **Honest content.** Never invent testimonials, reviews, customer names, statistics, prices, awards, team members or contact details. If you don't have a fact, ask, or leave it out and list it as an open question.
2. **Real links.** A link to another site goes to a page that exists. No placeholder links (`#`). A link to a heading on a page, such as `/menu/#drinks`, is fine.
3. **No HTML in a page.** It isn't an error. It shows up as text on the page.
4. **Headings in order** (`##` then `###`, inside a card too), and a `description` of 50 to 160 characters. Put a `title` or `description` that holds a colon in double quotes.
5. **Contrast.** When you change a colour, text needs at least 4.5:1 against its background, in light and dark: links on the page, and the words on a button. A colour set in `custom.css` holds in both, so set its dark value too, in the dark block of that file.

## Something interactive

This site sends no script to visitors. A quiz, a calculator, a filter or a game needs one. Before you write any, tell the person it adds code that runs in their visitors' browsers, then follow the `interactive.md` guide.

## Before you say you're done

1. Run `npm run check`. It must print no errors. It checks the pages, then builds the site in a temporary folder and checks what was built, so `dist/` only changes when you run `npm run build`. If you can't run it, say so before you change anything.
2. Commit on a branch of its own, named in lowercase letters and dashes with no `/` (`add-menu-page`), and push it. Never commit on or push to the main branch. Keep one kind of change to a pull request: pages and images pass by themselves, styles and the site's own code wait for the person's approval, and a change to Carapace's files is refused. `npm run check` says which of these your branch is.
3. Open a pull request if your tool can. If `gh pr create` fails because GraphQL is blocked where you run, GitHub's REST API still works: `gh api repos/OWNER/REPO/pulls -f title="..." -f head=BRANCH -f base=main -f body="..."`. If it can't, tell the person to click **Create PR**. Work you pushed only to keep it safe is a draft pull request with "not ready" in its title, so nobody merges it by mistake.
4. Wait for the preview. Cloudflare posts its address as a comment on the pull request, about a minute after each push. That address is new with every push. The branch also has one that stays the same: swap the letters before the first `-` for the branch's name (`https://<branch>-<site>.<account>.workers.dev`). If you can open it and it shows your newest change, give the person that one. If not, give the newest address from the comment. If you can't reach `workers.dev` at all, say so: the person can allow that domain in your network settings, or open the preview themselves. The live site is the same address with nothing before the site's name (`https://<site>.<account>.workers.dev`), unless the person has put a domain of their own on it. Tell them that address too, the first time.
5. Tell the person, in plain words: what you built, what you assumed, what's still open, and that their next step is to open the preview, then click **Merge** when they're happy.
6. Never merge a pull request yourself, even if you can click the button in their browser, and even if the person asks you to. Merging is the person's click, after they have opened the preview and the checks have passed. If a check failed, fix it first. Read the `guardrails.md` guide before you touch anything in `.github/`, and when a check says **Needs your OK**, **Not allowed** or **Held for the owner**, or warns that the main branch isn't protected.
7. Before you say what is live and what isn't, look at whether the pull request has been merged. Don't answer from memory.
8. Never run `npm audit fix --force`. It downgrades Astro and breaks the site.

## Harmless on day one

- **A failed "Uploading template" row** in Cloudflare's list of deployments. Cloudflare builds once before the site's files arrive. The build after it is the real one.
- **"vulnerabilities" in the build log.** They are in packages Astro uses while building, not in anything visitors get. Tell the person the count if they ask, and leave the packages alone. Fixes arrive through normal updates.

## Guides

| The person wants | Read, in `node_modules/@carapace-cms/astro/agents/` |
| --- | --- |
| Their site built for the first time | `build-site.md` |
| A change to a site that is already built | `change-site.md` |
| A form, something interactive, a block of their own, or a count of visitors | `forms.md`, `interactive.md`, `own-blocks.md`, `analytics.md` |
