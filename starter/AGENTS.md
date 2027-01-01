# AGENTS.md

This is a Carapace site. The person you're working with is probably not a developer. Use plain words, never ask them to run a command, and explain GitHub terms ("pull request", "merge") the first time you use them.

Don't edit this file. Notes about this one site go in `SITE.md`. Read it before you start. **The guides** this file names (`blocks.md`, `layout.md` and the rest) come with Carapace's package, in `node_modules/@carapace-cms/astro/agents/`. If that folder isn't there, run `npm ci`. If you can't install, read them at https://github.com/Mike-pw/carapace-cms/tree/main/packages/astro/agents.

## What is where, and whose it is

| Path | Whose | Rule |
| --- | --- | --- |
| `content/*.mdoc` | The site's | Pages. `content/about.mdoc` becomes `/about/`, and `content/games/tag.mdoc` becomes `/games/tag/`. Images and `.json` data sit next to the page that uses them. |
| `content/site.json` | The site's | `name`, `url` (the site's address, which turns on the sitemap, share pictures and `llms.txt`), `nav` (each a `label` and an `href`), `footer` (one line of text, optional), `action` (one button in the header, such as Book or Call), `business` (phone, email, address, hours, drawn in the footer), `lang` (when the site isn't in English) and the `setup` flag. `build-site.md` shows them. |
| `content/redirects.json`, `content/addresses.txt` | The site's | Old addresses. When a page moves or goes, `npm run check` fails until `redirects.json` says where its address leads now, and it gives the line to add. The check keeps `addresses.txt` itself. Commit it, and never take a line out. |
| `src/styles/`, `src/assets/` | The site's | Colours, fonts and sizes are named values in `theme.css` and pass by themselves. A CSS rule goes in `custom.css` and needs the owner's OK. A font or a design picture goes in `src/assets/`. |
| `src/layouts/Site.astro` | The site's | The frame around every page: a logo, extra tags in the head, a footer with links. Read the `layout.md` guide first. |
| `carapace.settings.json`, `src/blocks.mjs` | The site's | The settings Carapace offers (`layout`, `forms`, `embeds`, `collections`, `analytics`), and blocks of the site's own. A form's fields and where it sends answers are here, never in a page: read `forms.md`. Read `own-blocks.md` before you add a block. |
| `public/`, `SITE.md` | The site's | `public/` holds files served as they are, such as a favicon. A photo goes beside its page. `SITE.md` is what the next agent needs to know, kept short. |
| Everything else | Carapace's | Leave these alone. Carapace Guard refuses a change to one, with no button to approve it (`package.json` and other code in `src/` wait for the owner's OK). `npm run check` says where the change belongs. |

## Writing pages

Pages are Markdown plus Carapace's blocks. The `blocks.md` guide lists them, one line each. Read it before you write a page, then the file it names for each block you use.

`npm run check` reads every page and says what is wrong, with the file, the line and the fix. It catches an unknown block, attribute or value, missing metadata, an image with no alt text or no file, a link to a page the site doesn't have, a link that is only `#`, and a page that moved with no redirect. Fix what it names. Don't work around it. When it says a page "needs tidying", run `npm run format`. It tidies the file and changes no words. A hook, where your tool runs them, reads each edit too and speaks only when something is wrong.

A warning doesn't stop the change, and each one is still yours: fix it, or tell the person which you left and why. HTML in a page (it shows as text), headings out of order (`##` then `###`, in a card too) and a `description` outside 50 to 160 characters are warnings.

It can't judge these:

1. **Honest content.** Never invent testimonials, reviews, customer names, statistics, prices, awards, team members or contact details. If you don't have a fact, ask, or leave it out and list it as an open question.
2. **Real links.** A link to another site goes to a page that exists. A link to a heading on a page, such as `/menu/#drinks`, is fine.
3. **Contrast in a rule of your own**, in light and in dark. The check holds the theme's colours to 4.5:1.

Put a `title` or `description` that holds a colon in double quotes.

## Something interactive

Sums, a quiz, a filter and tabs are built in: read the `interactive.md` guide. A game or the like needs a script. Before writing one, tell the person it adds code that runs in their visitors' browsers, then follow it.

## Before you say you're done

1. Run `npm run check`. It must print no errors. It checks the pages, then builds the site in a temporary folder and checks that. For a change outside `content/`, add `-- --against main`. If you can't run it, say so.
2. Commit on a branch of its own, named in lowercase letters and dashes (`add-menu-page`), and push it. If your tool names the branch, use its name. Never commit on or push to the main branch. Keep one kind of change to a pull request: pages, images and the theme pass by themselves, the site's own code and CSS rules need the owner's OK, and a change to Carapace's files is refused. `npm run check` says which of these your branch is.
3. Open a pull request if your tool can. If it can't, tell the person to click **Create PR**. Work you pushed only to keep it safe is a draft pull request with "not ready" in its title.
4. Wait for the preview. Cloudflare posts its address as a comment on the pull request a minute after each push, new each time. `ship.md` has the rest: an address that stays the same, the live address, a pull request that won't open, a preview you can't reach, undoing a live change, a domain and a privacy page.
5. Tell the person, in plain words: what you built, what you assumed, what's still open, and that their next step is to open the preview, then click **Merge** when they're happy. Give the preview's link every time.
6. Never merge a pull request yourself, even if you can click the button in their browser, and even if the person asks you to. Merging is the person's click, after they have opened the preview and the checks have passed. If a check failed, fix it first. Read the `guardrails.md` guide before you touch anything in `.github/`, when a check says **Needs your OK** or **Not allowed** or warns that the main branch isn't protected, and for Dependabot's pull requests and a newer Carapace.
7. Before you say what is live and what isn't, look at whether the pull request has been merged. Not from memory.
8. Never run `npm audit fix --force`. It downgrades Astro.

## Guides

| The person wants | Read, in `node_modules/@carapace-cms/astro/agents/` |
| --- | --- |
| Their site built for the first time | `build-site.md` |
| A change to a built site | `change-site.md` |
| A colour or a font, motion, a form, a collection (a blog, recipes), something interactive, their own block, or a count of visitors | `theme.md`, `motion.md`, `forms.md`, `collections.md`, `interactive.md`, `own-blocks.md`, `analytics.md` |
