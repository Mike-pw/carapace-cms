# The first from-scratch test (2026-12-23)

**Question:** what happens when someone starts a site from nothing with the Get started prompt, then asks for a real site with interactive parts?

**Answer:** it worked, and the result was good. The setup took about 5 minutes and the build about 17. Almost all of the build time went on code outside the content folder, because the starter had no answer for "make it fun". This file is the baseline for the next run.

## Setup

- Mike ran the setup prompt from the Get started page in Claude on the web, with Claude in Chrome driving the browser. The same chat could also clone the repository, run a build and push a branch.
- The starter was the hand-written test starter (`Mike-pw/carapace-starter` at `303c2a3`): Astro 7, `@astrojs/markdoc` and `wrangler`. It does not use `@carapace-cms/astro`, so there was no `carapace check`, no block registry and no allow-list. The test covers the front door and the starter's written rules, not the package.
- The site is a private test repository named `my-site`, on a Cloudflare Worker of the same name. Keep it as it is. It is the "before" of every comparison below.

## The brief

Use the same words next time.

> Build me a website about good Christmas cocktails for hosting guests. Let's make it 5 pages with top nav and footer, and try to include some fun interactive elements. Maybe a little game.

Follow-up requests in the same chat: swap one page for a shopping list that can be copied or downloaded, Christmas colours, and candy cane poles down both sides of the page that turn as the page scrolls.

## What was built

Five pages (Home, Cocktails, Hosting, Shopping List, Play), each with a top menu and a footer, in light and dark. A three-question quiz, ten recipes with filters and an oz/ml switch, a party planner, a shopping list with copy, download and print, a catching game, a snow switch, and the candy cane poles. It went up as one pull request with a preview link, and nothing reached the live address before Merge.

## The numbers

| Measure | This run |
| --- | --- |
| Setup, from opening the Deploy form to a live placeholder | About 5 minutes |
| Build, from the brief to a preview link | About 17 minutes |
| Cloudflare's first build | 1 minute 13 seconds |
| Browser actions on the Deploy form | About 46. 6 were real clicks, about 10 were wasted |
| Question cards | 9 (5 on the form, 4 for the build) |
| Files changed | 24, with 2,325 lines added and 23 removed |
| Lines added outside `content/` | About 1,490 |
| Starter-owned files changed | 3 (`public/_headers`, `src/layouts/Base.astro`, `markdoc.config.mjs`), plus `AGENTS.md` |
| Things learned from source code or by trial, not from the instructions | 4 |
| Script a visitor downloads, per page | 17,907 bytes (6,130 compressed). Play is 30,742 (10,165) |
| CSS a visitor downloads, per page | 11,491 bytes (3,288 compressed) |
| HTML of the heaviest page (Cocktails, which carries the recipe data) | 37,006 bytes |
| Local builds | About 9, at about 2 seconds each |

The compressed figures are the agent's own `gzip -9`, not what Cloudflare sent. `git diff --stat main...HEAD` from the run:

```
 AGENTS.md                         |  16 +
 content/cocktails.mdoc            |  22 ++
 content/drinks.json               | 597 ++++++++++++++++++++++++++++++++++++++
 content/holiday-drinks.svg        |  82 ++++++
 content/hosting.mdoc              |  49 ++++
 content/index.mdoc                |  29 +-
 content/play.mdoc                 |  25 ++
 content/shopping-list.mdoc        |  16 +
 content/site.json                 |  14 +-
 markdoc.config.mjs                |  13 +-
 public/_headers                   |   2 +-
 public/favicon.svg                |   8 +-
 public/js/format.js               |  58 ++++
 public/js/game.js                 | 429 +++++++++++++++++++++++++++
 public/js/site.js                 | 439 ++++++++++++++++++++++++++++
 src/components/DrinkFinder.astro  |  62 ++++
 src/components/Game.astro         |  27 ++
 src/components/Glass.astro        |  54 ++++
 src/components/PartyPlanner.astro |  27 ++
 src/components/Recipes.astro      |  69 +++++
 src/components/ShoppingList.astro |  41 +++
 src/layouts/Base.astro            |  26 +-
 src/styles/festive.css            | 223 ++++++++++++++
 src/styles/site.css               |  20 +-
 24 files changed, 2325 insertions(+), 23 deletions(-)
```

## What worked

- **The written rules.** "Never merge", preview before live, the honesty rule and plain words. The agent said they made it behave better than it would have by default.
- **`AGENTS.md` got the agent moving, not the skills.** It loads into every session. A skill loads only when something triggers it, and the two skills were short procedures that would have worked as sections of the main file.
- **Specific lines were followed.** An exact path, an exact command, a "done when". Everything that slowed the agent down was a question with no answer anywhere in the repository.
- **The access check** (`git push --dry-run origin HEAD:refs/heads/access-check`) settled access in one command.
- **Astro.** Markdoc pages, a tag that renders a component and an image next to a page all worked the first time. Builds took about 2 seconds.
- **Cloudflare's preview builds** posted a preview address on the pull request with nothing to set up.

## What went wrong

1. **No sanctioned way to add interactive parts.** The rules say no HTML, no `<script>` and no inline styles, and the policy allowed no script at all. The owner's first request asked for a game. The agent added `script-src 'self'` to `public/_headers`, three script files in `public/js/` and six components, and registered five Markdoc tags, with nothing to guide it.
2. **Three starter-owned files changed.** An update that replaced any of them would stop the widgets or fail the build.
3. **The agent added a section to `AGENTS.md`**, the file that holds its own rules.
4. **Widget wording ended up in code.** The recipes are in `content/drinks.json`. The quiz questions, planner labels, filter names and result sentences are in components and scripts, so the owner can't change them without reading code.
5. **The recipe file has no checks.** A missing comma breaks the build, and a mistyped unit builds and displays wrongly.
6. **Every page downloads all of `site.js`**, including the shopping list code only one page uses.
7. **The GitHub detour.** The prompt's step 4 and the placeholder page both sent the agent to Claude's app page on GitHub, which asked the owner for a 6-digit code. The agent already had access and could have checked first.
8. **The "Build it with Claude" button was a dead end.** It opens `claude.ai/code`, a page the browser agent couldn't see or click in. The owner had to ask the agent to build in the same chat.
9. **Nine question cards**, asked one at a time, as the prompt and the skill both told it to. Two of the build questions (colour, contact details) were already answered by the brief.
10. **"Click Create PR"** names a button that exists on one surface only. The agent opened the pull request itself.
11. **First-day noise.** The deployment list shows a failed "Uploading template" row, and the first build log says "6 vulnerabilities (3 moderate, 3 high)".
12. **The placeholder page still had the old look.**
13. **The preview address changed with each commit.**

## Explained

- **The failed "Uploading template" row is Cloudflare's.** Its Deploy flow starts two builds a quarter of a second apart. The first runs on the bot's first commit, before the starter's files are in the repository, and fails with `Could not read package.json`. The second succeeds. Nothing on our side changes that.
- **The 6 known issues come from Astro.** `domutils` and `css-what`, through `css-select` and `svgo`, which `astro` depends on. The only fix npm offers installs Astro 5. This repository has the same chain (`pnpm audit` on 2026-12-23: 9 reported, 7 moderate and 2 high). It clears when Astro updates `svgo`.
- **The chat could push because it was also a coding session.** Anthropic's article on the GitHub integration in chat (read 2026-12-23) describes syncing a repository's files as context and says nothing about pushing. The agent's own error text named a Claude Code session. So a visitor's chat may or may not be able to push, and the setup prompt has to check.

## What the agent asked for, most important first

1. A sanctioned path for interactive parts.
2. The checker in the starter. Rules with no enforcement rest on the agent's care.
3. Check for GitHub access before sending the owner to the app page.
4. A handover that works on any surface, and a preview address that stays the same.
5. A few more blocks and a fuller layout (card grid, callout, button, hero image, footer navigation, current-page marking), so a five-page site needs no custom CSS.

Also: say which `site.json` keys the layout reads, add a sitemap and redirects, say whether in-page anchors count as "`#` links", and explain the first-day noise.

## The agent's review of our design

Asked whether scripts in one protected folder, tags with allowed attributes, wording from content, no calls to other hosts, a size limit and Merge as the review would have fitted this site. All four widgets fit. These would not have:

- **Site-wide effects.** The candy canes and the snow switch run on every page from the layout, not from a tag on a page. This limit would have been hit on the owner's second request.
- **Lists.** Ten recipes can't be passed as attributes. A tag has to name a data source, and the build has to render the entries as real HTML.

And these would have slowed it down:

- **Build-time markup.** A script-only component leaves the page blank without scripts and makes it jump when they load. Each tag needs a build-time template next to its script.
- **Styling.** A component that carries its own `<style>` is blocked by `style-src 'self'` (the agent's belief, untested). Widget styling needs a named home. This run's was 223 lines.
- **Shared code.** Two widgets shared a number formatter.
- **Wording with numbers.** "1 guest, 2 guests" needs a plural rule, or it ends up in code again.
- **Browser storage.** Used for the best score, the shopping list picks and the units. The rules should say whether it is allowed.
- **Merge as review.** "An owner who can't read code is consenting, not reviewing." The owner never opened the pull request. The statement on it should say what the script can do, and that the checker passed.
- **Size.** It suggested a warning at 25 KB of compressed script per page and a refusal at 50 KB. That is its opinion, not a measurement. A script-only limit would also miss the 37 KB of recipe data in the Cocktails page's HTML.

The content files it wished it could have written are in the conversation record: a `quiz` tag with `question` and `answer` children and a `words` tag for every visible phrase, a `list` tag with `filter` children reading one `.mdoc` file per drink, and a `calculator` tag reading a YAML file. It called the calculator the weak example, because its formulas are logic sitting in a content file.

## The agent's list of primitives

Asked afterwards what built-in pieces would have saved it the most. Its answer, kept here as input to step 19, not as the design. The spec's rule decides what is built: a piece has to have shown up in a real build, and the existing ones must not be able to make it.

"Looking at what my code actually did, almost all of it was the same dozen behaviours."

| Group | Pieces |
| --- | --- |
| State and binding | `state` (a named value with a type, a start value, limits and "remember in this browser"), `bind` (ties an input, a stepper or a group of buttons to a value), `show-when` (shows or hides on a condition), `text` (writes a worked-out value into the page with a format) |
| Sums | Formulas with `+ − × ÷`, brackets, `min`, `max`, `round`, `ceil`, `floor`, `clamp`, comparisons, `if`, `and`, `or`. No loops and no definitions, read by a small parser because `eval` is blocked |
| Lists | Count, sum, group, sort, the top few, and a "best match" score. The quiz is a best match, and the shopping list is a grouped sum |
| Formats, from tables in content | Plurals, fractions (½), unit conversion (oz to ml), "round whole items up", joining a list. "This is where visitor-facing words hide in code today" |
| Triggers, a closed list | Press, change, submit, a named key, scroll progress, enters view, a timer, page load, and the visitor's motion or dark-mode setting |
| Actions, a closed list | Set, toggle, add, remove, step, reset, copy text, download text as a file, print, scroll to, focus, announce to screen readers |
| Site-wide | A setting that hands the scroll position to CSS as a variable, and decorative switches such as snow, with reduced motion respected |
| The way out | A custom component whose wording and settings come from content, which sends events such as "score" and "finished", and keeps things through Carapace, not in browser storage itself |

Its own estimate of what that covers: the filters and scaling, the quiz, the planner, the snow and the candy canes fully. The shopping list mostly, since the grouped sum fits but turning "lemon juice" into "4 lemons" doesn't. The game not at all: a frame loop, drawing and collision checks need a real script, 12.8 KB in its build.

Where it would stop: no general scripting in content. It called the formula reader "the riskiest piece", the most work and the easiest to get subtly wrong. And it said to build the guarantees into every piece (works without script, keyboard, announces changes, no network calls), because "I had to do each of those by hand, and a fresh agent in a hurry may not."

Its sketch of a recipe filter and scaler:

```markdoc {% process=false %}
{% state name="show" start="all" /%}
{% choice bind="show" value="warm" %}Warm{% /choice %}
{% list from="drinks" show-when="show = all or style = show" /%}

{% stepper bind="servings" min=1 max=60 /%}
{% text value="qty * servings / serves" format="measure" /%}
```

## What a site can't go without, by size

Also asked afterwards, and answered "from general experience, not this session". The spec's "Small businesses first" table sets each need against the plan.

- **A small business** needs to be found, to be contacted and to be easy to keep current. Pages for Home, Services or Products, About and Contact, often Pricing or a Menu, FAQ, a Gallery and a privacy policy. A contact form that works, a phone number that dials when tapped, an email, an address with a map, opening hours, and one clear action in the header. A title and description per page, a sitemap, a share image, and business details in the form search engines read. Real photos and real reviews. Their own domain, simple visitor numbers, and quick edits such as holiday hours or a notice.
- **A larger business adds** content at scale (a blog with authors, case studies, careers), lead capture into a customer database, tag managers and A/B tests, languages, and a workflow with roles and scheduling. Its advice: "That's a different product, and I'd treat it as a later decision, not a feature list to grow into."
- **Missing from the starter today**, in its view: a contact form with somewhere to post to, a map and hours, structured business details, a sitemap and redirects, a guided path to a domain and to visitor numbers.

## The test scripts

The agent wrote these to test its own work, and they ran in its Linux sandbox. They are kept as written. The Chrome path (`/usr/bin/google-chrome`) and the output folder (`/tmp/srv`) are fixed to that sandbox, so they won't run elsewhere unchanged.

| File | Does |
| --- | --- |
| `serve.py` | Serves the built `dist/` folder on `127.0.0.1:8787` with the starter's security policy as a real header |
| `shots.py` | A screenshot of each page in light or dark, with any console errors |
| `interact.py` | Clicks through the quiz, filters, planner and shopping list (copy, download, print, reload), and plays the game for about 14 seconds |
| `extra.py` | Phone size, dark mode and touch, with a test for sideways overflow |
| `cane.py` | Scrolls and checks that the candy canes turn |

Worth reusing on any site, as a first cut of `inspect`: serve the built site with its real headers, then for every page look for console errors, look for sideways overflow at phone width, and take screenshots in light and dark. The click-through steps are specific to this site. They show what a behaviour's own test looks like.

Not tested in the run: a real phone, Safari or Firefox, a screen reader, and touch-dragging in the game.

## Rerun

1. Open a new chat with no memory of this one, from the button on carapace-cms.com/get-started/.
2. Give it the brief above, word for word, when it asks what the site is for.
3. Ask for the same three follow-ups.
4. Fill in the table above again. Ask the agent for the counts at the end, with the questions in `HANDOFF.md` under "The front door test".
5. Run it a second time in a chat that can't push to the repository, so the GitHub access step gets exercised too.
