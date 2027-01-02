# Carapace spec

Dec 22, 2026 · @Mike

**Carapace: the AI-native CMS.**

**No server. No database. No admin.** Just git, your agents, and guardrails.

Further than headless: git is the database, agents are the editor, guardrails are the admin. Content lives in git, plain HTML comes out, and the checks nobody has to remember run on every change. (Not “serverless”: that means functions on someone else’s server. Carapace is plain files on a CDN.)

## The problem

AI builds websites fast, and unchecked it builds them badly. The evidence (gathered 2026-12-22):

- **Accessibility:** AudioEye gave five AI coding tools (OpenAI, Anthropic, Google, xAI, Lovable) the same brief to build WCAG 2.2 AA sites; all 15 sites failed, with the same faults each time: links with no description, unlabelled buttons and form fields ([study](https://krdo.com/stacker-ai/2026/10/14/study-ai-coding-tools-do-not-write-accessible-code/)). Homepage accessibility declined in 2026 for the first time in six years, which WebAIM attributes partly to AI-assisted coding. Of sites that got an accessibility complaint, 71% said AI was involved in the page ([VentureBeat](https://venturebeat.com/ai/we-asked-five-ai-tools-to-build-accessible-websites-all-15-sites-failed)).
- **SEO and structure:** agencies are rebuilding AI-built sites whose pages “look professional but are structurally broken for search engines” ([Celestia Studio](https://dev.to/celestia_studio/vibe-coding-wont-replace-web-agencies-but-it-will-replace-lazy-ones-1lfd)).
- **The small things:** missing social metadata, so a shared link shows a broken image or “Vite App” ([Atarim](https://atarim.io/?p=452)).
- **Legal risk** from inaccessible sites ([Smashing Magazine](https://smashingmagazine.com/2026/12/accessibility-debt-vibe-coding/)).

Every one of these is a check in the recommended preset. **Carapace’s answer is guardrails as policy, run as a loop:** the agent gets the context it needs up front (the block reference, skills, current Astro docs), every check failure comes back as a fix the agent can apply, and the loop repeats before anything merges. Problems are caught while the agent is still working, not after a visitor finds them.

**The launch proof:** run the AudioEye brief through Carapace and publish the result. The goal is the same brief with zero automated accessibility errors.

**Complaints about Astro itself are minor** and mostly hidden by Carapace: forgetting hydration directives (authors never write islands), scripts and scoped CSS in `.astro` files (authors never touch them), dev and build differences (measurements run on the built site), and some concern about Cloudflare bias (static output tested on two hosts).

## Principles

1. **Strict about quality, loose about taste.** Security, accessibility, performance and search plumbing are on by default and checked on every change. Colours, type, layout and blocks are swappable.
2. **Content declares, modules execute, the browser enforces.** Content, written by a person or an agent, chooses from approved components and never holds code. Code lives apart from content, and a change to it needs the owner's yes.
3. **Git first, hub second, host anywhere.** Content is Markdown files in git, and the site is a folder of HTML. Leave any time and take everything.
4. **Stand on giants for the plumbing; build only what’s new.** Astro does routing, builds, the dev server and adapters. Carapace is one Astro integration that adds the blocks, guardrails, preset and agent layer, and its own preset is built from the same plugin interface anyone can use.
5. **Plain output.** Readable HTML, one CSS file from tokens, and one small script per behaviour, loaded only where used. No generated class names, no framework runtime.
6. **Agents and humans alike.** Anything a person can’t follow by reading the files is too clever. Agent instructions are generated from the same source the checks enforce, so they never drift.
7. **Every feature rides an existing primitive** (from Carapace v1): git, the static build, a plugin or the host. Never a new subsystem.
8. **A solid, simple start beats solving everything.** Ship the core, then grow.
9. **The safe way is the default, never a wall** (Mike, 2026-12-23: no trade-off that makes something obvious and simple impossible). The strict part is content, which can never hold code. The site around it is an Astro site, and anything Astro can do stays possible: a page of the site’s own, an endpoint, an adapter, another integration. Stepping off the checked path is a visible choice. `check` names it, it goes on the statement on the pull request, and Carapace’s promise stops covering that piece and nothing else. A design that would close off something simple in Astro is the wrong design.

## Built on Astro

Carapace is an **Astro integration plus a starter**, not a framework of its own. Decided 2026-12-22, over Next.js and a custom core. Astro 7 (7.0.0 shipped 2026-06-22; `@astrojs/markdoc` 2.x requires it), not 6 as first written; see `docs/research/astrodeck.md`.

|  | Astro | Next.js |
| --- | --- | --- |
| JS shipped by default | None | The React runtime on every page |
| Markdown content with schemas | Built in (content collections) | Add-ons |
| Safe blocks in content | Markdoc integration, no code execution | MDX only, which runs code |
| Interactive parts | Islands from any framework | React only |
| Plugin system | Official integrations API with lifecycle hooks | Config wrappers |
| CSP | Built in (Astro 7) | Manual |
| Built for | Content sites | Apps |

A custom core would mean re-learning every edge case Astro already fixed: encoding, asset hashing, CSS bundling, image sizing, routing. Agents would create those bugs and then have to debug them. Carapace spends its effort on the part nobody has built.

**Astro provides:** file routing, layouts, content collections, the dev server, builds, image handling, CSP, host adapters, islands.

**Carapace adds:** the block registry and its generated validator and docs, the allow-list, the guardrails, the recommended preset, the agent layer, and `inspect`.

```js
// astro.config.mjs, the whole setup
import { defineConfig } from 'astro/config';
import carapace from '@carapace-cms/astro';

export default defineConfig({
  integrations: [carapace()],   // everything on; options turn parts off
});
```

In v0.1 a site also needs `markdoc()` next to `carapace()` in its integrations, a two-line `markdoc.config.mjs` that extends Carapace’s Markdoc preset (`@carapace-cms/astro/markdoc`), and a two-line `src/content.config.ts` that defines the `pages` collection with `pages()` from `@carapace-cms/astro/content`. `@astrojs/markdoc` reads its config only from that file, and Astro reads collections only from that one, so the integration can’t supply either.

Inside, `carapace()` uses Astro’s hooks: `astro:config:setup` adds Markdoc and sitemap, the allow-list, CSP, and the llms.txt and `.md` routes; `astro:config:done` runs the content check on a build, before Astro reads any content; `astro:routes:resolved` notes which routes come from a file on the legacy list; `astro:build:done` checks the rendered HTML against the allow-list, runs the checks and writes the agent files.

**Trade-offs, and how they’re handled**

| Trade-off | Handled by |
| --- | --- |
| Blocks in Markdown need MDX, which runs code | Markdoc instead: `{% card %}` tags, schema-checked, no code execution |
| Scoped styles add `data-astro-cid` attributes | Blocks use global CSS from tokens; a check flags scoped styles in blocks |
| Islands make JS easy, maybe too easy | Islands only from the protected `behaviours/` folder, plus a JS budget in `check` |
| Following Astro’s major versions | One Astro major per Carapace major; a thin integration keeps upgrades small |
| Agents mix Astro versions from training | The generated block reference and AGENTS.md pin the current APIs |
| Cloudflare owns Astro | MIT and open source; static output tested on two hosts in CI |
| Astro can do much more (server rendering, live data) | The preset is static-only; anything dynamic is a deliberate opt-in |

## Reuse, don’t rebuild

Most parts already exist, well tested. Carapace composes, configures and enforces them; maybe 80% of its code is glue around proven packages.

| Need | Existing solution Carapace uses |
| --- | --- |
| Sitemap, RSS | `@astrojs/sitemap`, `@astrojs/rss` (official) |
| Blocks in content | `@astrojs/markdoc` (official) |
| Images, fonts, CSP | Built into Astro 7 |
| Meta tags, robots | Community integrations (for example `astro-seo`, `astro-robots-txt`) |
| OG images | `astro-og-canvas`, or Satori directly, behind one configurable template |
| Icons, search | Lucide through Iconify’s tools (`@iconify-json/lucide`, `@iconify/utils`, what `astro-icon` is built on), Pagefind |
| llms.txt, Markdown copies | Community integrations, or a few lines of Carapace; Cloudflare’s Markdown for Agents where the host offers it |
| Accessibility, performance, links | axe-core, pa11y, Lighthouse CI, linkinator |
| Browser and docs for agents | Chrome DevTools MCP, Astro Docs MCP |
| Interactivity | Islands: any npm library |

One limit on fonts, measured 2026-12-23 on the website. Astro’s `<Font />` component writes a `<style>` element into the page, and the built-HTML check refuses a `<style>` element, so a site that uses it fails its build. A font file in the repo with an `@font-face` rule in the site’s stylesheet passes, and so does a `<link rel="preload">` for it. That is how the website loads its heading font. Whether the check should let Astro’s own font styles through is not decided.

**What’s genuinely new, the 20%:**

1. **One contract for content:** a single registry generates the Markdoc schema, the validator, the agent docs and the preview gallery, so the instructions agents read come from the same source the build enforces.
2. **Guardrails as policy, in a loop:** one `check` that runs everything from the main branch’s rules, with protected folders and loud opt-outs, and every failure written as a fix an agent can apply.
3. **The agent workflow:** instructions and guides with “done when”, the dev-server state file, `inspect` evidence, Workbench putting screenshots and numbers in the PR.
4. **A curated, versioned set:** the right integrations, configured well, tested and upgraded together through `npm update`. Knowing which tools and which settings is the marketing web developer’s experience, packaged.

**Who does what.** Carapace’s job is narrow: make an agent’s edit fast, safe and checked. Everything else belongs to something that already does it well.

| Job | Who does it |
| --- | --- |
| Routing, builds, images, fonts, sitemap, RSS, CSP hashes | Astro and its official integrations |
| Creating the repo, hosting, preview links, custom domains | The host (Cloudflare by default) and GitHub |
| Walking the person through setup and making the changes | The agent (Claude first) |
| What content may contain, and saying no when it doesn’t | Carapace: the block registry and the allow-list |
| Telling the agent exactly what to fix | Carapace: `check`, every problem at once, each with a fix line |
| Keeping the agent quick | Carapace: one screen of instructions that loads every time, short guides for the occasional jobs, a generated block reference, one command that proves the work |
| Proof for the person | Carapace: `inspect` evidence and the independent check on the pull request |
| The right integrations with the right settings, upgraded together | Carapace: the recommended preset and `carapace upgrade` |

If a feature isn’t one of the Carapace rows, the first question is which existing integration to configure, not what to build.

## The parts

Astro is the engine; Carapace is the core on top. Everything else plugs into Carapace.

| Part | What it is | Ships with Carapace | People add their own |
| --- | --- | --- | --- |
| **Engine** | Astro: routing, builds, dev server, images, adapters | Astro 7, pinned per Carapace major | Any Astro integration |
| **Core** | The Carapace integration: block registry, allow-list, checks, agent files | `@carapace-cms/astro` | No: fixed on purpose |
| **Plugins** | Blocks, checks and tools registered with Carapace | The recommended preset | New blocks, an image CDN, forms, search |
| **Tools** | CLI commands people and agents run | `dev`, `build`, `check`, `preview`, `inspect`, `new` | Any command a plugin registers |
| **Tokens** | Colour, type, spacing, radius as data | A default theme | Their own brand |
| **Agent layer** | AGENTS.md, guides, block reference | Generated on every build | Their own guides, and `SITE.md` |

The **starter template** (the `starter/` folder of this repo, with a Deploy to Cloudflare button that points at the folder, since step 13; before it the test repo `carapace-starter`; `npm create carapace` copies the same folder from a terminal, see “Two front doors”) is the thinnest site that works: a few config files, a placeholder page, the agent and host files and a stylesheet of the owner’s own. The blocks, the checks, the default layout and the block styles live in versioned packages, not the template, so `npm update` brings new checks and fixes to every site.

The default layout's footer ends with a small “Built with Carapace” link. It is on by default and one field in `site.json` turns it off (`"credit": false`). It is never required and never a paid extra (Mike, 2026-12-24: “optional, we don't need to break our rules”). The pricing page says no feature gates, and this would be one. Just PLAY, a kids' site that promises no links to other websites, is the case for turning it off.

## Content and rendering

**Content model**

- Pages are content-collection entries in a top-level `content/` folder (not `src/content/`), written in Markdoc (`.mdoc`) only. A prose-only page is a `.mdoc` file with no tags, so a page can gain a block later without being renamed.
- Metadata is checked against a schema: `title`, `description`, `seoTitle`, `image`, `date`, `updated`, `draft`, `noindex`, `shape`, `order`, plus fields a plugin adds. Any other field fails the build. Metadata is the fields between the two `---` lines at the top of a page, which Markdown tools call front matter. The docs and the check’s messages say “metadata”, the plainer word (Mike, 2026-12-23), and the code keeps `frontmatter` in its names.
- **Routing** follows the content folder: `content/about.mdoc` becomes `/about/`, `content/guides/cron.mdoc` becomes `/guides/cron/`. Carapace injects the route, so the starter has no page files to maintain. An `index.mdoc` is its folder’s page: `content/guides/index.mdoc` becomes `/guides/`. `content/404.mdoc` is the page for an address that has no page: Astro writes it as `404.html` at the top of the output, which is the file static hosts serve with a 404 status (built and tested 2026-12-23).
- **Layouts:** one Astro layout per collection, from the theme; a page can name another in its metadata. In v0.1 there is one layout for every page: Carapace’s plain one, or the site’s own through `carapace({ layout: './src/layouts/Page.astro' })`. It gets the page entry and its headings as props, and the page as its slot. Since step 11b (2026-12-24) Carapace’s own layout draws a skip link, a header with the site’s name and menu from `content/site.json`, and a footer, and a site’s layout can wrap it and fill its named slots (`head`, `brand`, `header-end`, `main`, `footer`). Every page in `content/` links one stylesheet: the package’s, then the site’s `src/styles/custom.css` when the file is there. The package’s stylesheet has a dark look since step 11c: one `prefers-color-scheme: dark` block that sets the colour variables again and nothing else. Naming a layout in metadata comes with the theme (v0.2).
- **Data files:** `site.json` (name, URL, social links, and a business’s details: what kind it is, address, phone, email, opening hours), `nav.json`, `tokens.json`, each with a schema. The business details are typed once and drawn from there (see “Structured data is written by the build”).
- Drafts render in `dev` and never in `build`.

**Collections** (called "Lists of things" until 2026-12-29; direction decided 2026-12-23, after the first from-scratch test; designed and built in v0.2). Recipes, menu items, events, team members, products. In the test, ten recipes went into one 597-line JSON file that nothing checked: a missing comma broke the build, and a mistyped unit built and displayed wrongly.

- **A collection is a folder in `content/` with one `.mdoc` file per entry**, such as `content/drinks/hot-toddy.mdoc`. The fields are the entry’s metadata and the body is its prose, so an entry is edited the same way a page is. The docs, the settings and the block all say “collection”. A list is a Markdown list.
- **Each collection has a schema**, declared with the site’s other settings and written in the same field shape a plugin’s `schema` uses (type, description, required, values, example). Collections need two things fields can’t do yet: a field that holds several values, and a group of fields (an ingredient has an amount, a unit and a name).
- **`check` validates every entry**, every problem at once, each with its file, line and fix.
- **The `collection` block shows one on a page.** It names the collection (`from="drinks"`) and the build renders every entry as real HTML. Filtering and sorting in the browser are a behaviour on top of that HTML (see Behaviours). Ten recipes can’t be passed as attributes, so a behaviour that needs data names a collection too.
- **Each collection says whether its entries get pages of their own** (`/drinks/hot-toddy/`) or only appear where a block shows them.
- **Adding a collection is a change to the settings**, a protected file, so it is named in the statement on the pull request (see Guardrails). An agent may add one.

(The paragraphs from here to "Blocks in content" were written on 2026-12-28, when a collection was called a list. The setting and the block in them have their new names.)

**The four open points, settled in step 18 (2026-12-28, by the agent under Mike's permission of that day, for him to overrule).**

1. **Where the schema lives: `"collections"` in `carapace.settings.json`**, by the name of the list's folder. It is with the site's other settings, as the plan said, it is JSON an agent already edits for a form, and it is a protected file, so a new list is named in the statement with no new rule. A file for each list was the other choice, and it would have needed a new kind of protected file.
2. **How a list's folder is kept apart from the pages: by its name, inside the one `pages` collection.** `content/drinks/` is the list `drinks` because the settings name it. Every `.mdoc` file in it is an entry, but the folder's own `index.mdoc`, which is the page that shows the list. A collection for each list would have meant a change to `src/content.config.ts` on every site, a file an agent is not allowed to change. The build's one schema can't tell which folder a file is in, so it takes each list field as optional and of any type, and the check, which runs first and knows the folder, is the one that holds an entry to its list.
3. **The block's name: `collection`**, as in `{% collection from="drinks" /%}`. It was `entries` until 2026-12-29. One word now names the setting, the block and the guide.
4. **How one entry is drawn: a card the package draws**, from the entry's title, description, picture and date, with the list fields the page names. A site that wants its own drawing writes a block of its own. (The block is the next pull request of this step.)

**As built, first part (2026-12-28).** A list is `{ "pages": true or false, "fields": { ... } }`. A field has a `type` (the five a plugin's field has), and may have `description`, `required` and `values`. Two things are new, as the plan asked: `"many": true` for several values, written as a YAML list, and `"fields"` in place of `type` for a group, one level deep. A list can't use the name of a field every page has. An entry has the page fields and its list's, and a page that is no entry can't use a list's field. The check says where a problem inside a field is: `'ingredients', item 2: 'unit' must be one of: ml, g, tsp, whole.`, on the line of that item. An entry of a list with `"pages": false` gets no page, is left out of menus and trails, needs no `#` heading and may not have one. The statement on a pull request names a new list, with its folder, its fields and whether its entries have pages, and says when a list loses a field, turns its pages off or goes. The fixture is ten drinks, each with ingredients, and two people with no pages (`test/fixtures/lists`). The recipes of the first test were never in this repository, so these were written for it.

**As built, second part (2026-12-28).** The block is `{% collection from="drinks" show="serves, minutes" /%}`, the 28th of the core. `from` is the list. `show` names the list's fields to put on each card. `sort` is `title` (the default), `newest` (by `date`, an entry with none last) or `order`. `limit` keeps that many from the top, and is 1 or more. `columns` is 2, 3 or 4, and `heading` is 2 or 3, for a list under a `##`. A card always has the title, the description, the picture and the date when the entry has them. It is drawn like a `card` in a `grid`: with pages, the whole card is a link to the entry's page, and with none, the entry's own words are drawn in it. No script is sent. A field's value is read before a label: the field's `"label"` in the settings, or its name with a capital (`cookTime` reads "Cook time"). Several plain values are one line with commas, and a group of several is a line for each ("50 ml whisky"). The check refuses a `from` the site has no list for and a `show` name the list lacks, each with the names it does have. The Markdown copy of the page holds the same entries in the same order: each under a heading that links to its page, then its date, description, fields and, with no pages, its words. The page of every block shows the site's first list, or says the site has none. Three limits, each on purpose. An entry with no page holds words only (paragraphs, lists, links, pictures), and the check refuses a heading or a block in it: two entries with the same heading would put one id on the page twice, an `embed` block would look for its file beside the page that shows the list, and a list inside its own entry would never end. An entry that needs those gets a page. Every entry is in the page's HTML unless the block splits the list (below). And there is no filter or search: a behaviour of step 19 can add one on top of the HTML.

**As built, third part: a list over several pages (2026-12-28).** `perPage=12` on the block splits the list. The page is built once for each share: `/drinks/`, `/drinks/2/`, `/drinks/3/`, each a real page of HTML with no script. Under the list is a `<nav>` with the page before, each page by number and the page after, in the site's words (`pages`, `previous`, `next`, `page`). The address is the number alone, since a word in it would be English on every site. A later page has "(Page 2)" after its title and its description, in the head and in the data block, so no two pages share either, and its canonical address is its own: each page holds entries the others don't, so pointing them all at the first would hide those from a search engine. Every page is in the sitemap. The Markdown copy is one file, the first page's, with every entry, and each later page points to it. `llms.txt` names the page once. The check holds it to three rules: `perPage` is a whole number of 1 or more, never beside `limit`, and one split list to a page, because the address can count only one. A content file named only with a number beside such a page (`content/drinks/2.mdoc`) is an error, since the list uses that address. A list that fits on one page has no row of links. Not done, on purpose: `rel="prev"` and `rel="next"` links in the head, which Google stopped reading in 2019, though the links in the row carry them for whatever still does.

**A template for a collection (proposed 2026-12-29, built 2026-12-30 on `collection-template`, ahead of the release candidate by Mike's word. Mike: "groups of components that get applied to members of a collection for consistent layout", and "clear simple naming").**

Today an entry with a page of its own is drawn from its own file and nothing else. Its fields show on the cards of the `collection` block and not on its page, so ten recipes look alike only if someone wrote the same blocks ten times. A template fixes that: the blocks every entry's page is drawn with, written once.

1. **One file, by its name: `content/<collection>/_template.mdoc`.** No setting. It is Markdoc like any page, so it is content, it can't run code, and an agent edits it the way it edits a page. A file whose name starts with `_` is never a page and never an entry.
2. **One new tag and one rule, and only a template takes them (decided by Mike 2026-12-30, to stay with standard Markdoc).**
   - **A `$` name is a field of the entry, wherever it appears.** `{% $title %}` prints it in a heading or a sentence, and `value=$serves` hands it to a block's option. Both are Markdoc's own way to write a variable, so there is no tag to learn. Carapace hands each field over already as words: a date in the site's language, a list with commas between. A field the entry doesn't set prints nothing.
   - `{% body /%}` is where the entry's own words go. A template has exactly one.
3. **Every other block works in a template as it does on a page**: `hero`, `section`, `grid`, `stat`, `callout`. That is the whole idea. A template is a page with holes in it.
4. **An entry under a template holds its fields and its words.** It needs no `# ` heading of its own when the template draws the title. `shape` is set once, in the template's metadata, and every entry gets it.
5. **A collection with no template is drawn as today.** Nothing changes for a site that doesn't add one.
6. **The check holds it.** The template is read like a page. A `$` name the collection doesn't have is an error with the nearest name. A `$` name anywhere but a template is an error, as today. A missing or second `body` is an error. Every entry is built through the template, so the checks on built pages read what a visitor gets. A problem in an entry's own words is still reported at the entry's file and line.
7. **The level is content (1).** A template can't run code, and what it changes is how content is laid out, which an agent can already do page by page.
8. **The statement says so** when a template is added, changed or removed, with how many pages it redraws: "The template for recipes changed. 14 pages are drawn with it."

An example, `content/recipes/_template.mdoc`:

```markdoc
---
shape: article
---

# {% $title %}

{% grid columns=3 %}
{% stat value=$serves label="Serves" /%}
{% stat value=$minutes label="Minutes" /%}
{% /grid %}

{% body /%}

{% callout %}
Made it? Tell us how it went.
{% /callout %}
```

**Decided 2026-12-30:** there is no `field` tag. The first draft had one, with `label=true` and a choice still open on how a block's option takes a field. Mike chose Markdoc's own `$name` for both, for one rule across the template and no clash with the website's own block called `field`. The findings below were written before that choice and still speak of a `field` tag. What they say of it holds for a printed `$name`.

**Found out first (2026-12-30, on a copy of the website with `0.2.0-beta.12`, Astro 7.5.3 and `@astrojs/markdoc` 2.1.7. Nothing from the trial is in the package).**

1. **Astro can draw an entry inside a template, and an error keeps the entry's file and line.** `render()` gives each file its own `Content`, and what the page route hands to `Content` reaches the blocks when the page is drawn (the package already passes the image component this way). In the trial the route drew the template's `Content` and the template's `body` tag drew the entry's `Content`. One blog post came out with one `h1` from the template, its date, its own nine sections with their links, the template's callout after its words, and one contents list holding the entry's headings. A wrong tag put in the entry's own words was named at the entry by both tools: Astro's build at `content/blog/sitesignals-first-real-site.mdoc:85`, and `carapace check` at line 86 of the same file. Each file is still read by itself, so nothing about a template moves an error.
2. **The loader's pattern alone does not keep `_template.mdoc` out.** The pattern is `**/*.mdoc`. A file with that name was built as `/blog/_template/`, and it was in `sitemap.xml`, `llms.txt` and `content/addresses.txt`, with a warning that no page links to it. So the step has to leave a `_` file out in each place that lists pages: the route's paths, the check's list of pages, the sitemap, `llms.txt`, the Markdown copies and the address list. The template still has to be loaded, since the route draws it.
3. **Two tags are enough for the blog.** All 11 posts repeat the same two things, a `# ` heading equal to `title` and `sectionLinks: true`. A template of `# {% field name="title" /%}`, a line with the date, `{% body /%}` and one callout covers them, and each post loses its heading line.

Four things the trial showed that the step has to hold:

- **`field` has to give its words when the page is put together, not from a component.** Drawn by a component, the heading came out as `<h1 id>` with an empty id, because a heading's id is made from its words before any component runs. Read from what the route passes in, it is a plain word by then.
- **`field` is an inline tag**, since it sits in a heading or a sentence. The list of inline tags is fixed today (`icon`, `badge`, `output`), and Astro's build refused the trial tag in a heading with "tag should be block" until it was on that list.
- **The check's rule that a page has one `# ` heading has to know about templates.** An entry under a template that draws the title has none, and today that is an error at the entry.
- **The name `field` is taken on one site already.** The website has a block of its own called `field` in `src/blocks.mjs`. A plugin that registers a name Carapace has is refused today, so a core tag called `field` would break that site until its block is renamed. Mike picks: keep `field` and rename the website's, or another name.

**Tried after the choice (2026-12-30, same copy of the website):** a printed `$name` in a heading gives the heading its words and its id. `# Written in {% $carapaceLang %} today` was built as `<h1 id="written-in-en-today">`, a `## ` heading with one got its id and its section link, and one in a sentence printed in place. In a block's option, `{% stat value=$carapaceLang label="Language" /%}` was drawn the same way. All of it is Astro's build with no new code, from a value the route already passes in. `carapace check` refuses every one today ("Variables are not allowed"), so the step allows a `$` name in a template only, and only a name the collection has. This also settles the first two of the four points above: a printed `$name` is filled in when the page is put together, and it needs no place on the list of inline tags.

**As built (2026-12-30), and where it differs from the eight points above:**

- **The names a template can print** are `title`, `description`, `date`, `updated` and the collection's own fields. `image` and the rest of a page's fields are not among them. A group prints as one line.
- **The metadata of a template takes `shape` and `sectionLinks` and nothing else.** An entry that sets either itself keeps its own, so one entry can differ.
- **A field the entry leaves out prints nothing, and the check warns at the entry** ("The collection's template shows 'minutes', and this entry doesn't set it, so that place is empty on its page."). Point 2 said only the first half. Without the warning the page reads "Published ." and nothing says why. It is a warning, as every new check is in a beta.
- **A heading of the template that prints a field is left out of the contents list.** Its words aren't known until the page is drawn. The title is the usual case and was never in the list. The headings of the template that are plain words are in it, around the entry's own, in the order the page has them.
- **The entry's Markdown copy is the page as drawn**: the template with each field written out, and the entry's words where `body` is. `llms-full.txt` holds the same.
- **`body` is a name no block can take.** It is the one tag that is not in the registry, so it has no page in the library and no component. A plugin that registers it is refused like any name Carapace has.
- **Any other file whose name starts with `_` is not built, and the check says so** with a warning at the file. A folder whose name starts with `_` is a folder like any other.
- **An entry of a collection counts no `_` file**: the `collection` block, the count in the statement and the entries a page shows all leave it out.
- **The statement has three lines**, under "The site's collections": "The template for recipes changed. 14 pages are drawn with it.", "The collection recipes has a template now. …" when the default branch has none, and "The template for recipes was removed. 14 pages are drawn from their own files again."
- **A block used only in a template counts the template** where an edit to a block says which files use it.
- **Not held by a test:** the dev server redrawing an entry when its template is saved. Astro reloads the content store on a save, and it was not tried in a browser.

**Tried on a copy of the website (2026-12-30, with this build in place of `0.2.0-beta.12`):** `blog` made a collection with pages, a template of `# {% $title %}`, a line with `$date` and `{% body /%}`, and the `# ` line and `sectionLinks: true` taken out of all 11 posts. `carapace check` passed on 92 pages with the same 7 warnings as before and none new, and the browser pass found nothing. Each post came out with one `h1` with its id, its section links, its contents list and a Markdown copy that starts with the title. No `/blog/_template/` in the built site, the sitemap or `llms.txt`. The date printed as "July 25, 2026", the site's language being `en`, while the website's own layout writes "25 July 2026" by hand, so that site would leave the date to its layout. The settings change is level 3, so on the real site it is a pull request Mike approves.

**Not in this step:** a small template used inside pages, such as a call to action written once and placed on six pages. It is the same idea at a smaller size, and it waits until the first one has been used on a real site.

**Blocks in content**

Prose is Markdown; structure is Markdoc tags, each mapped to an Astro component:

```markdown
---
title: Pricing
description: Simple plans for small sites.
image: ./pricing.png
---

# Pricing

Every plan includes the same checks.

{% grid columns=3 %}
{% card href="/start" %}
**Starter.** For one site.
{% /card %}

{% card href="/team" %}
**Team.** For a few people.
{% /card %}
{% /grid %}
```

**Block tags go on their own lines.** Markdoc reads `{% card %}text{% /card %}` on one line as inline text inside a paragraph, which would put a block element inside a `<p>` (found 2026-12-22). The schema marks every block tag as a block, so the build and `check` both reject that form, and `check` adds a fix line that says to put the opening and closing tags on their own lines. `icon` is the exception, since it belongs inside text.

**The registry is the whole grammar** (decided 2026-12-23). Anything that isn’t in it fails validation. That switches off what Markdoc adds on its own:

- **`if` and `else`, variables and functions** are out. They are logic, and content never holds logic.
- **`partial`** is out for v0.1. It may come back later as a protected `content/partials/` folder.
- **`class` and `id` annotations** (`{% .big %}`, `{% #top %}`) are out, on blocks and on Markdown alike. Styling comes only from blocks, and heading anchors are generated. **Changed 2026-12-30 (agreed by Mike, after the second outside review): the five blocks that lay a page out take a name.** `section`, `grid`, `stack`, `card` and `hero` accept Markdoc's own class shorthand, `{% section .intro %}`, or `class="intro"`, and the block is drawn with that class beside its own. The review restyled a whole site from `custom.css` and found it could not style one section and not the rest without writing rules against Carapace's own class names, which may change. A name is small letters, digits and hyphens, and the check refuses one that Carapace's own stylesheet uses, read from that stylesheet (`.reveal-wait` would hide the block). It is Markdoc as it is, not a new syntax, and `carapace format` leaves it as written. Still out: a class on any other block or on Markdown, and an id anywhere. `theme.md` says to style the site's own names and the tags inside them, never Carapace's classes. `build-site.md` now asks how the site should look and invites anything as an answer (sites they like, screenshots, a logo, colours, fonts, a few words), and tells the agent to design the site, not only colour it.
- **`table`** stays, as the fourth semantic tag. Markdoc has no pipe tables, so without it there would be no tables at all. It is Markdoc's own tag and syntax: a list per row, an item per cell, `---` between rows, and the first row is the header. It has a registry entry like any block and no component, because Markdoc builds the rows and cells itself.
- **`slot`** is out. No block has slots.

**Code blocks need `process=false` to show a tag** (found 2026-12-23, building the website). Markdoc runs tags inside a code fence, so an example of a block renders as the real block inside the `<pre>`. A fence that shows a tag is written ```` ```markdoc {% process=false %} ````. `check` rejects a fence that holds a tag without it. A tag inside inline code is left alone.

**Code blocks are coloured at build** (2026-12-28, Mike asked for it on the library's pages). Each piece of a fence gets one of seven kinds (`keyword`, `string`, `number`, `name`, `attribute`, `comment`, `mark`) as a class, `code-keyword` and so on, and the stylesheet gives each class one of the theme's colours, `--code-keyword` and the rest. The page holds no `style` and no script for it, so the security policy is as it was, and a theme changes the colours like any other token. The theme check holds each colour to 4.5:1 on `--band`. Shiki reads `astro`, `css`, `html`, `js`, `json`, `jsonc`, `md`, `sh`, `ts` and `yaml`, with its engine written in JavaScript, which is made without waiting and needs no WebAssembly file. Shiki has no grammar for Markdoc, so `src/highlight.ts` reads that one itself: a tag's name, its attributes and their values, and a heading's line. A language that isn't one of these is drawn plain. Nothing is ever refused for its language, since colour is a help and not the point. A fence without `process=false` is coloured after Markdoc has run it, so a variable in it shows its value, and an `id` or a class on the fence is kept. A site that changes `--band` and leaves the seven colours alone gets a warning for each that no longer reads, not an error, since a site with no code on it has nothing to fix. A colour the site set itself is held like any other.

**What `check` reports** (the content part built in step 5, the build part after step 6). `carapace check` does two things, in order. First it reads every `.mdoc` file in `content/` and prints every problem in one run, by file and line, each with a fix line. That part reads files and nothing else, so it gives the same result on a laptop and in CI. Then, when the content has no errors, it builds the site with the site’s own Astro into a temporary folder, and checks every built page against the allow-list (below). So an agent gets both in its loop: `dev` shows the page, `check` proves it. `--no-build` checks the content only, which is faster and proves less. CI, the pre-commit hook, `AGENTS.md` and the skills all call plain `carapace check`, never `--no-build`, so the fast mode can’t quietly become the normal one (decided 2026-12-23). The site’s settings (the forms, the embed list, the legacy list) come from its Astro config, which the command imports the way Node does, without starting Astro. A config that needs Vite to load can’t be read that way, and the command says so. It exits with 1 on any error, and when the build fails for a reason of its own. `--json` prints `{ pages, errors, warnings, problems, built }`, where each problem is `{ level, file, line, message, fix }` and `built` is `{ pages, problems, legacy }`, or `null` when nothing was built.

```
content/index.mdoc:11  error  'card' has no attribute 'colour'.
  fix: Remove it, or use one of: href, tone, span.
```

- **Metadata:** it is there and is valid YAML, `title` and `description` are set, each field has the right type, and no field is outside the schema. The build and `check` share one schema.
- **The registry:** an unknown tag (with the nearest name), an unknown attribute, a value outside the allowed ones or of the wrong type, a missing required attribute, an address that isn't safe, and an icon Lucide doesn't have.
- **The grammar:** `if`, `else`, `partial`, `slot`, a variable, a function, and a `class` or `id` on a block or on Markdown.
- **Structure:** a block tag on one line, a tag that isn't closed or was never opened, a tag cut short (which would show as text), a tag in a code block, and a table that holds something other than rows.
- **One `# ` heading per page**, its title. None and two are both errors.
- **Alt text:** `embed` needs `alt`, and a Markdown image needs alt text.
- **Embeds:** an `embed` of a page whose host is not on the site’s embed list. The address of a YouTube or Vimeo watch page gets the embed address to use.
- **Forms:** a `form` whose name the site’s config doesn’t have, with the names it does have.
- **Files next to the page:** an `embed` file, a Markdown image or the metadata’s `image` that isn’t there, with where it was looked for. A picture in an `embed` is an error, with the Markdown to write in its place.
- **The legacy list:** a warning for every page on it, on every run, and for an entry that matches no file (see “Existing Astro sites adopt gradually”).

**The build runs the same check** (built in step 6). `astro build` stops before anything is built, with the same report, when `check` finds an error. So the build refuses what `check` refuses: `if`, a variable, a second `# ` heading or a missing alt would all build under the Markdoc schema alone. It runs in `astro:config:done`, not `astro:build:start`, because Astro reads the content collection in between and stops at the first page whose metadata is wrong.

A `form` whose name the config doesn’t have and an `embed` file that isn’t next to the page used to fail one at a time, when the page rendered. Both are in `check` now (decided 2026-12-23), because “every problem at once” is the promise. The components still refuse them at render, as a second line.

One mistake gives one problem. A number in quotes is reported once, not as a wrong type and again as a value outside the list.

**Allow-list, enforced twice**

- **Markdoc schema:** an unknown tag, attribute or value fails the build with the file, the line and what to change. Markdoc can’t run code. The schema is generated from the registry, so a block takes only the attributes its entry declares. That includes `class` and `id`, which Markdoc would otherwise accept on every tag.
- **Addresses:** an attribute of type `url` (a card’s `href`, an embed’s `src`) takes a site path, a relative path or an http(s) address. Everything else is refused, `javascript:` and `data:` included. It is checked twice: when the page is validated, and again when it renders, because Markdoc doesn’t validate a value that comes from a variable.
- **Rendered HTML:** a check over the built HTML (in `astro:build:done`) compares every HTML file in the output against the allow-list, and fails the build with the page and the element. A problem a layout puts on every page is printed once, with the pages it is on. In v0.1 it runs on a build only, not per request in `dev`: a dev page holds Vite’s own scripts and styles, and Astro’s CSP is off in dev. Not a rehype plugin: Astro 7’s default Markdown processor only runs rehype plugins when switched, and Markdoc content doesn’t pass through it. There is no raw HTML in content at all: the few semantic elements Markdown lacks (`figure`, `details`, `aside`, `table`) are built-in tags like any other block. HTML is written only inside block components, in the protected folders.
- Always rejected: `script`, `style`, `on*` attributes, `javascript:` and `data:` URLs, inline `style`. The addresses are read the way a browser reads them (`JaVa<tab>ScRiPt:` is `javascript:`), in every attribute that holds one: `href`, `src`, `srcset`, `action`, `formaction`, `poster`, `data`, `ping`, `cite`, `background`, `manifest`, and the `to`, `from` and `values` an animation in a drawing sets one with. Each page is read twice, as a browser with scripts on and as one with scripts off, because each reading can hold what the other hides inside `<noscript>`.
- **The one script that passes** is a script whose hash is in the page’s own Content Security Policy. Astro puts it there for every script it bundles, so a plain `<script>` in a site component passes, and an `is:inline` script and a script from another site do not. A page with two policies needs the hash in both, as a browser does.
- **A data block passes with no hash** (decided 2026-12-23): `<script type="application/ld+json">`, and nothing else with a script tag. The type has to match exactly, there is no `src`, the body parses as JSON, and it holds neither `</script` nor `<!--` (written as JSON writes them, `\u003c`, they pass). A browser never runs it, so the CSP needs no change. Only Carapace writes one, from metadata and the page’s data. Content still can’t hold raw HTML, so content can’t add one. The `aeo` plugin (v0.2) will write them, and the check won’t need to change.
- **Iframes** (decided 2026-12-23) are rejected unless all of these hold: `sandbox` is set, `title` is set, `loading="lazy"`, and the host of `src` is on the embed list. The embed list holds exact hosts, and an entry never covers its subdomains. It defaults to `www.youtube-nocookie.com` and `player.vimeo.com`, the hosts in YouTube’s privacy-enhanced embed code and in Vimeo’s embed code, and it can be set in config. Exact matching is the safe default. A wildcard entry (`*.example.com`) can come later if someone needs it, and it has to be written out. The CSP `frame-src` is generated from the same list, so the two can’t drift apart. Since 2027-01-01 each built page's `frame-src` is cut down to the hosts that page's own frames come from, and a page with no frame gets `frame-src 'none'`: Astro writes one policy for the whole site, and once the pages are built the build rewrites that one directive in each. So the list says what the site may frame, and a page can frame only what it does frame. Only a policy that holds the site's whole list word for word is touched, so one a site wrote itself stays. `astro dev` keeps the whole list. Any other iframe fails `check` with the line that made it. An iframe with `srcdoc` is rejected too: `srcdoc` wins over `src`, and its page runs as part of the site. In v0.1 the list is `carapace({ embeds: ['player.vimeo.com'] })`, which replaces the default. An entry that isn’t one exact host (a wildcard, an address, a port) is a config error. Both default hosts were played in Chrome on 2026-12-23 from a built page, with the fixed attributes and under the policy.

**CLI** (thin wrappers over Astro, plus Carapace’s own tools)

| Command | Does |
| --- | --- |
| `carapace dev` | `astro dev`, showing drafts |
| `carapace build` | `astro build`, then the checks and agent files |
| `carapace check` | Every check: the content, then a build and the built pages. The same result locally and in CI |
| `carapace preview` | Serves the built site |
| `carapace new <path>` | Creates a page with the required metadata |
| `carapace format` | Rewrites content in canonical Markdoc form (see Upgrades) |
| `carapace upgrade` | Runs pending content migrations after a version update, then `check` |
| `carapace inspect <page>` | Opens the page in a headless browser and reports, as plain text: screenshots (desktop and mobile), console errors, every network request (flagging unexpected domains), Lighthouse, accessibility (axe) and page weight. `--browsers all` adds Firefox and WebKit. |

`inspect` is how agents get full context: before and after a change they see what a person would see, plus what the browser saw. Chromium on every change; all three engines on the final pass, since checking is the expensive part.

## Plugin interface

A plugin is a plain JS module that returns an object. Every hook is optional.

```js
export default function sitemap(options) {
  return {
    name: 'sitemap',
    schema: {},            // metadata fields this plugin adds
    transform(page) {},    // change a page before render
    generate(site) {},     // return extra files: sitemap.xml, llms.txt
    check(site) {},        // return problems; any error fails the build
    components: {},        // blocks it registers (see Components)
    tools: {},             // CLI commands it adds: carapace <name>
  };
}
```

- Plugins run in config order. Two plugins registering the same tag is a config error.
- `check` returns `{ level: 'error' | 'warn', file, line, message, fix }`. The `fix` line is written for an agent to act on.
- No plugin touches the network during `build` unless its options name a host. That keeps builds reproducible.
- A preset is just a plugin list: `export default [seo(), aeo(), images(), checks()]`.

Carapace plugins register with Carapace, and Carapace wires them into Astro’s hooks. Any existing Astro integration also works alongside, under the same checks.

**What v0.1 has** (built in step 7, 2026-12-23): `name`, `schema`, `components` and `check`. `transform`, `generate` and `tools` come with the plugins that need them. The spec above left four things open, and this is how each was settled. Mike confirmed all four on 2026-12-23, with the additions under the list.

- **One list, in one place.** A site lists its plugins in `carapace({ plugins: [...] })` and nowhere else. The Markdoc preset (`markdoc.config.mjs`) and the pages collection (`src/content.config.ts`) need the same list, so the integration keeps the site’s settings where they can read them. Measured on Astro 7.5.3: Astro loads all three files in one process, in `build` and in `dev`, so one process-wide value reaches them. The two files stay the same two lines on every site. A list can hold lists, which is how a preset goes in.
- **`schema` is a list of fields, not zod types.** Each field is `{ type, description, required, values, example }`, with `type` one of `string`, `number`, `boolean`, `date` or `url`. The build’s schema, the check and the fix line are all written from it, the same way a block’s are written from its registry entry. A zod type can’t say how the field is written, and the fix line needs that. `example` is the line as an author writes it (`owner: Dana`). A field can’t hold a list yet, so `tags` has to wait.
- **A block in `components` is a registry entry plus `component`**, the `.astro` file that renders it: a path from the site’s root, or a file in a package. The entry is the same shape as Carapace’s own, so the tag is checked the same way. What the component writes goes through the check on the built HTML like everything else.
- **`check(site)` runs twice.** Before the build, on the content: `site` has `root`, `registry` (every block) and `pages` (each with `file`, `source` and the metadata as `data`). After the build it runs again with `site.built` set (`dir`, `base`, and `pages` with `file`, `address` and `html`), and returns what is wrong with the built pages. Pages on the legacy list are left out of `site.built`. A problem the first run already reported isn’t printed again. A problem that isn’t whole (no fix line, say) stops the run and names the plugin, because the fix line is the promise. `check` returns its list directly for now. It can’t wait on anything, which fits “no network during build”.

Added with the confirmation (2026-12-23):

- **Adding a plugin is code.** The list is in `astro.config.mjs`, which stays a protected file (CODEOWNERS). Content can never add a plugin or turn one off.
- **A site's own blocks have a file of their own** (built 2026-12-27). `src/blocks.mjs` exports `blocks`, an object of tag to block, and `plugins`, a list from packages. Carapace reads it beside the config's list, so the config never has to change to add a block. Carapace's own blocks are locked: a site can add a block, build one on Carapace's (`...registry.card`), or bring one in from a package, and it can't replace or remove one of the 13. A change to this file is level 3, and the guard says to look at a page that uses the block before approving.
- **A clash fails `check`, naming both plugins.** Two plugins with one name, or two that register the same tag or add the same field, stop `carapace check` and the build when the config is read.
- **The schema stays as strict as before.** Carapace builds the zod schema from the fields itself, as a strict object, so a field nobody declared still fails.
- **An enum is `values`.** A `string` or `number` field with `values: [...]` takes only those. There is no separate type for it, the same as a block’s attributes.
- **Every example has to work.** An example is what the generated docs teach an agent, so a broken one teaches broken pages (the lesson from `media`, whose first example wouldn’t build). A block’s example has to pass `check` as a page of its own, and a field’s example has to be a line the field takes. Carapace’s own examples are held to this in its tests. A plugin’s are held to it when the config is read, as a config error that names the plugin, because Carapace can’t run a plugin’s tests for it.

Carapace’s own rules go through the same hooks, as built-in plugins that run first: `carapace:blocks` (the 13 blocks, as `components`), `carapace:content` (the check on each page), `carapace:format` and `carapace:version` (step 8, see Upgrades) and `carapace:allow-list` (the check on the built HTML, and the legacy list’s warnings). So the check on the built pages now returns the same shape as every other check: `{ level, file, line, message, fix }`, with the element at the start of the message. In `carapace check --json`, `built.problems` changed to match.

Config errors, each naming the plugins involved: two plugins that register the same tag, a plugin that registers one of Carapace’s own tags or one Markdoc keeps (`if`, `else`, `partial`, `slot`), two plugins that add the same metadata field or one Carapace has, a block with no component or whose file isn’t there, a field with no type or no example, a plugin with no name, two plugins with one name, and a name that starts with `carapace:`.

## Components and behaviours

A component is one registry entry, and everything else is generated from it: the sanitizer rules, the agent reference, a preview gallery page and the rendered HTML.

```js
card: {
  description: 'A bordered box for one idea: title, text, optional link.',
  attributes: { href: { type: 'url' }, tone: { enum: ['plain', 'accent'] } },
  children: 'flow',
  render: (attrs, inner) => html,  // plain semantic HTML out
  behaviour: null,                 // or './card.js', loaded only where used
  example: '{% card href="/pricing" %}…{% /card %}',
}
```

In Astro, each block is its registry entry plus one Astro component. The Markdoc tag schema is generated from the entry, so the allowed attributes, values and defaults are written once. The component is the entry’s `render`: one hand-written `.astro` file per block in the package’s `components/` folder, shipped as source, and a test fails when the entries and the files don’t match. Class names follow the block and its values (`callout callout-warning`, `grid grid-3`, `card card-accent card-span-2`). The three semantic tags render as the bare element. Block styles come from tokens as global CSS, never Astro’s scoped styles, so the output has no generated attributes.

**The core set: 9 tags**

| Tag | For |
| --- | --- |
| `section` | A full-width band of the page |
| `grid` | Columns of equal or spanned items |
| `stack` | Items in a row or column, with spacing |
| `card` | One idea in a box |
| `embed` | A video, an audio clip or a page of another site, by reference only. It was `media`, which also took a picture, until 2026-12-29 |
| `callout` | A note, tip, warning or error. `error` joined on 2026-12-28 with its three colours (`--error`, `--error-soft`, `--error-line`), and `badge` takes it as a tone |
| `button` | A link drawn as a button, for the one thing a page wants people to do (added 2026-12-24) |
| `icon` | An icon from the Lucide set |
| `form` | A contact or signup form, posting to an endpoint named in the site config |

Plus 4 semantic tags, for elements Markdown lacks: `figure`, `details`, `aside` and `table`.

Everything else is a behaviour or an add-on plugin. The small interactive pieces most sites ask for (show and hide, pick one of several, filter a list, count up) are built-in behaviours (see “Behaviours”). Heavier ones (a carousel, a marquee, image compare, search) are add-on plugins.

**Asked for in the first from-scratch test** (2026-12-23): a hero, a button link, a row of figures and numbered steps, plus a footer with navigation and a mark on the current page’s menu link. With none of them the agent wrote 223 lines of its own CSS. The theme step in v0.2 decides which become blocks and which are a style of a block that exists, and the layout gets the footer and the current-page mark. The core set stays small on purpose, so each addition has to earn its place by showing up in a real build. **`button` earned its place on 2026-12-24** (Mike: “let's fix it right”). It was asked for in the first test, and again in the cold trial of the starter, where the agent wanted a call to action in the brand colour and had no way to write one. It is a block and not a style of a row of links, so it is in the block list an agent reads, `check` validates its address, and it works on its own, in a card or in a row. It takes `href`, `label` and `tone` (`accent`, or `plain` for a quieter second one), and as Markdown it is a plain link.

**Icons, forms and embeds** (decided 2026-12-23).

- **Icons are Lucide** (ISC licence, about 2,300 icons in one style). An icon is inlined as SVG at build time, only the ones a page uses, with no JS. The `icon` block takes a name, and a name Lucide doesn’t have fails with the closest match. Carapace ships the set and renders it with `@iconify/utils`, the library `astro-icon` is built on. `astro-icon` itself finds icon sets by reading the site’s own `package.json`, so every site would have to list the set as its own dependency (found 2026-12-23).
- **Forms are named in config, never in content.** The site config holds named forms (`forms.contact.endpoint`), and the `form` block picks one by name (`{% form name="contact" type="contact" %}`). Content never holds a URL, so an agent can’t point a form somewhere new by editing a page. v0.1 ships no backend. A form whose name has no endpoint fails, with a fix line saying where to set it. A host adapter can supply an endpoint later, for example a Cloudflare Worker with Turnstile. In v0.1 the config is `carapace({ forms })`, until `site.json` exists. What v0.2 adds is under “Forms are a piece of their own” below.
- **Embeds get fixed attributes per host**, never set by authors: `sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"` (players need scripts, and `allow-popups` is for the “watch on YouTube” link), `allow="fullscreen; picture-in-picture; encrypted-media"`, `referrerpolicy="strict-origin-when-cross-origin"` (YouTube’s embed refuses to play without a referrer) and `loading="lazy"`. `allow-scripts` with `allow-same-origin` is safe here only because the frame is on another origin, and the embed list makes sure it always is.

**Forms are a piece of their own** (2026-12-23, Mike: forms have to be more than an afterthought, and nothing Astro already does gets built again). A small business site exists to be contacted, so a form that looks right and sends nowhere is the worst thing it can ship. What the first cut holds:

- **A form is written once.** One definition per form, in a data file checked like content. It holds the fields, each with a name, a label, a type from a closed list (text, email, phone, long text, choice, tick box, number, date, and a hidden field with a fixed value) and whether it is required, then the words on the button, the page shown after sending, and where it goes. The `form` block picks it by name. The page, the checks and a receiver all read that one definition, so they can’t disagree.
- **A fixed value left as a placeholder is a warning** (a fresh agent's review, 2026-12-31: the guide's `<key>` was left in a Web3Forms form and the check passed, though the form would deliver nothing). `<key>`, `...`, `YOUR_KEY` and the like in a hidden field, in the form or its fallback. A warning in the beta, as new checks are.
- **It is plain HTML that works with scripts off.** A real `<form method="post">`, a label on every field, the browser’s own checks for a required field and an email address, the right `autocomplete` for each type, and a thank-you page of the site’s own after sending. A built-in behaviour can later send it without leaving the page, and the form works without it.
- **Where it goes is a setting, and changing it is named.** The destination is never in a page. A change to it goes on the statement on the pull request in plain words (“Contact form submissions now go to …”), because pointing a form somewhere new is how customer details leak. The policy’s `form-action` is written from the same setting, the way `frame-src` is written from the embed list, so a form can post only where the settings say.
- **`check` fails** a form block that names no form, a form with nowhere to go, a field type outside the list, two fields with one name, and a thank-you page that isn’t in the address list. Each has its file, line and fix.
- **No form is better than one that goes nowhere.** When the owner has nowhere to send a form yet, the `build-site` guide puts a phone link and an email link on the page and says so. Since step 17 the `forms.md` guide first suggests Web3Forms to an owner with no form service (Mike, 2026-12-27: an easy default that can be overridden at will). It is a suggestion in the guide and nothing in the code: the owner gets the key, and any other service works the same way.
- **Spam** gets a hidden trap field where the receiver understands one. A challenge that loads a script from another host stays off by default, since the policy blocks it.
- **Nothing is kept.** Carapace stores no submissions, and a form sets nothing in the visitor’s browser.

**As built (step 17, 2026-12-27).**

- **A form's definition is a part of `carapace.settings.json`**, under `forms`, by name, and not a file of its own. That file is already where a form's address lives, where the check and the fix lines send an agent, and the one settings file at level 3, so a new destination always needs the owner's click. `content/site.json` is level 2 and is meant to pass with no click one day, so a destination can't live there.
- **What a form holds:** `endpoint`, `fields`, `submit`, `thanks`, `thanksField` and `trap`. A field holds `name`, `label`, `type`, `required`, and `options` (a choice), `value` (a hidden field or a checkbox) or `autocomplete` where they apply. The types are `text`, `email`, `phone`, `long-text`, `choice`, `checkbox`, `number`, `date` and `hidden`.
- **A field's name is the receiver's to choose.** Only spaces, quote marks and angle brackets are refused, so `EMAIL` and `00N5e00000abcde` come through unchanged.
- **`form-action` is in each page's own policy tag**, with the rest of the policy, written from the definitions. Measured in Chrome on 2026-12-27: the rule in a `<meta>` policy is enforced exactly as it is from a header. It also holds the address a form service sends the visitor on to after the post. So the rule is `'self'`, the host of each form's `endpoint`, and the site's own address (for a preview, which is on another host than the one the service sends the visitor back to). A site with no forms gets `form-action 'self'`.
- **The thank-you page** is `thanks`, a page of the site, and the check fails after the build when the site has no page there. A service that reads the page's address from a field gets it through `thanksField`, as a whole address made from `url` in `content/site.json`.
- **The trap** is a text field in a block that sits off the page, named by `trap`. Carapace knows no service by name. What each one needs is in the `forms.md` guide, from the service's own docs.
- **The check says every problem in one run**, each with the settings file, the line and the fix. The build stops with the same words.
- **The statement** gets a heading of its own, "Where the forms send what visitors type", when a change adds a form, removes one, moves its `endpoint`, changes a hidden field's fixed value or changes its thank-you page. A hidden value is named because at some services (Web3Forms' `access_key`) it is what decides whose inbox the answers reach.
- **A form's fallback** (step F1, built 2026-12-28, agreed with Mike that day). `"fallback": { "endpoint", "fields" }` in a form's definition names a second place for the message: a second service, or a second account at the same one. Its fields are hidden ones only, the fixed values the second place asks for. A form with a fallback is sent by a script, `src/form-send.ts`, the only script a form has, and a form without one sends none, so the block's default is still plain HTML. The script sends what the plain form would, as `application/x-www-form-urlencoded`, with `Accept: application/json`, and takes the message as sent on an answer a script can read as a yes: a 2xx that is JSON and names no failure (`"success": false`, `"ok": false`, `"error"`, `"errors"`), a 204, or a redirect, which is how a service answers a plain form it took. Anything else, a page of HTML included, counts as not taken, because a message that arrives twice costs less than one that is lost. When the main address refuses or doesn't answer within 15 seconds, the same fields go to the fallback, without the main address's hidden values, with the fallback's own, and with `carapace_note`, a sentence for the owner that the main form may not have taken the message. "May", because a service that takes a message and answers in a way a script can't read looks the same as one that is down. When both fail, the visitor reads so under the form and what they typed stays. A message with the trap filled in is never passed on. After a sending the visitor goes to `thanks`, or reads "Thank you. Your message was sent." With scripts off the form posts the plain way. **The policy** now has `connect-src` on every site: `'self'`, both hosts of each form that has a fallback, and Cloudflare's beacon host when the count of visitors is on. So a script on a page can call no other host, which was a rule of the `interactive.md` guide and is now the browser's. The check refuses a fallback with no address, with an address that isn't https, with a field a visitor would fill in, with a fixed value under a name the form already uses, or that is the same place as the form (the same address and no fixed value of its own). The script reads the form only through the methods of its type, since a field named `action` or `reset` shadows the form's own. The button is never disabled while sending, so the keyboard keeps its place, and the line under the form is on the page from the start and takes the focus once it has words, so a screen reader reads them. A browser without `AbortSignal.timeout` (before 2022) is left to post the plain way. A separate review found these, ten in all, and each has a test. The statement names a fallback that is added, moved or removed, and a change to its fixed values. **Measured in Chrome on 2026-12-28, with Mike's own Web3Forms key**: a browser's post with that header gets `200 {"success":true,...}` and no redirect, a wrong key gets `400 {"success":false,...}`, and a post from a server gets `403`, so the service can't be tried from a terminal. With a wrong key and a fallback that didn't exist, the page said the message wasn't sent and kept the words. Left out, Mike's call: a warning for a form with no phone or email beside it, a monthly test message, and a button that opens the visitor's mail app.
- **A form from before 0.2**, with an `endpoint` and no `fields`, still builds, with the fields of the block's `type`. The block's `type` and `submit` are now optional.

What receives it:

1. **A form service, in 0.2.** The owner signs up for one, and its address goes in the form’s definition. Formspree and Web3Forms are two that take a plain HTML post. It is what most static Astro sites do and what v1 did, and it needs no server code at all. The cost is one more account.
2. **A receiver of Carapace’s own isn’t planned** (Mike, 2026-12-23: follow what Astro sites usually do, and add an integration later if it is needed). Kept for that day: it would post to the site’s own address, built from the Cloudflare adapter, one route added by the integration (`injectRoute` with `prerender: false`), `astro/zod` and Astro’s own refusal of a form posted from another site (`security.checkOrigin`). What sends the email is the open part. Cloudflare’s email sending has been in beta since April 2026, and third-party reports say its free plan sends only to the account’s own verified addresses.

**What Astro already has for forms** (looked up 2026-12-23, Astro 7 docs). Astro Actions are functions on the server that a page calls, and Astro reads the form and checks it against a schema for you. They are the right tool for a developer, and they don’t settle this alone, for three reasons:

- An Action is server code in `src/actions/`, and server code is off by default (see “Server code is Astro’s”).
- It needs a server adapter, and calling one from a plain form with no script needs the page itself rendered on request. A Carapace page is a file.
- It still has to hand the message to something that sends email.

So a Carapace form posts as plain HTML. A site that has turned server code on can point a form at an Action of its own.

**The form doesn’t pick the tool** (Mike, 2026-12-23: people want forms their way, tied into the CRM and the rest of their sales and marketing tools). Carapace owns the HTML, the checks and the policy, and has no opinion on what receives the post. Three things keep that open:

- **Any address that takes a plain HTML post can receive it.** A form service, a CRM’s own form address or a webhook. The owner sets the field names, because a CRM often insists on its own, and a hidden field with a fixed value carries the key or list id such tools ask for. Those values sit in the form’s definition and never in a page.
- **A tool that only comes as a widget goes in a frame.** A booking calendar or a CRM’s hosted form loads as an `embed` from a host on the site’s embed list, which is a setting and is named when it changes. Its script runs inside the frame, on its own origin, so the page’s policy holds.
- **Anything else is still Astro** (principle 9). A site can add a receiver of its own, and `check` names it.

What stays closed is a third-party form script loaded into the page itself, since that is what the policy is there to keep out.

**Beyond contact.** A booking request, a quote request, an RSVP and a sign-up are the same piece with other fields. File uploads and payments are not in it. Each needs storage or a payment provider, and would be a shipped add-on of its own.

**A block of the site’s own, a package, or an island** (decided 2026-12-23. The test agent asked to add blocks, and Mike asked whether importing what exists is the better way). Three cases, and the line between them is whether a script reaches the visitor:

- **A block of the site’s own: yes, and an agent may add one.** It is an Astro component with a registry entry and no script. What it draws goes through the same built-HTML check as content, and a new one is named on the statement.
- **A package used at build: yes.** A component can import a library that only runs while the site is built, such as a date formatter or a chart drawn as SVG. Only HTML comes out, and the check reads the HTML whatever made it. The new dependency is named on the statement, because code that runs at build can read what the build can.
- **An island from a framework (React, Vue, Svelte with `client:`): Astro’s, and off by default.** It ships a framework to the visitor, which principle 5 keeps out of the preset. A site can add the integration under principle 9. Its scripts then count against the page budget and must pass the policy, and the statement names it.

A ready-made component that needs its own script is a behaviour, and follows the behaviour rules.

**`embed` and files next to the page** (decided 2026-12-23 for `media`, which `embed` replaced on 2026-12-29). `embed` takes a site path, an http(s) address or a file next to the page. What it draws follows from the address: mp4 and webm are a video, mp3, m4a, ogg and wav are audio, and anything else is a page in a frame, at an https address on the embed list. A picture next to the page is Markdown, `![alt](./file.png)`, with `{% figure %}` around it for a caption, and it goes through Astro’s image pipeline.

**Behaviours: the safety model** (revised 2026-12-23, after the first from-scratch test; built in v0.2)

The first thing the test’s owner asked for was a game. The starter had no answer, so the agent loosened the security policy by hand and wrote about 1,490 lines outside `content/`, with the quiz’s questions and the planner’s labels inside scripts. So behaviours move up to v0.2, and an agent may add one (Mike, 2026-12-23). What keeps that safe is what kept it safe before: content can’t hold script, and the one place scripts come from is small, named and watched.

**Built in first** (Mike, 2026-12-23). Most of what people ask for is small: show and hide something, pick one of several, count up, filter a list, do something when a part of the page scrolls into view. v1 shipped these as 13 small scripts (about 43 KB in all, before minifying), each a general piece that content puts together with allowed attributes. They come across as built-in behaviours, written and tested once in the package, ahead of anything custom:

| From v1 | Is |
| --- | --- |
| `toggle` | One on-or-off state: show and hide, a menu drawer, a modal, a dismissible banner, and copy, share, print or scroll on a click. It can remember the visitor’s choice |
| `select-group` | One of several: tabs, a unit switch, an answer to a question |
| `filter` | Search and filter over a list of cards |
| `counter` | A number that counts up |
| `in-view`, `reveal` | Act, or fade in, when something scrolls into view |
| `scrollspy`, `back-to-top`, `code-copy` | Site furniture |
| `marquee`, `image-compare`, `search`, `contact-form` | Heavier pieces, as add-ons |

**A small set, and no bloat** (Mike, 2026-12-23). The built-in pieces are primitives, not features. Each does one general thing and knows nothing about recipes, menus or prices, so the same few serve a quote form, a quiz, a packing list or a price table. They fall into three jobs:

| Job | Pieces | New |
| --- | --- | --- |
| Hold something the visitor sets | `toggle` (on or off), `select-group` (one of several), a number (a field, a stepper or a slider) | The number |
| Work something out from it | Sums: add, subtract, multiply, divide, round, and adding up a list | Sums |
| Show the result | Text that carries a value, show or hide on a condition, `filter`, `counter`, `reveal` | |

**Sums are one primitive, not four.** A value has a name and a formula over other named values, written the way a spreadsheet cell is: `guests * (hours + 1)`. This replaces the earlier “no formulas in content”. A formula is arithmetic and nothing else. It has numbers, the four operations, brackets, comparisons, a few functions (round up or down, the smaller or larger of two, the total or count of a list) and the names of other values. It can’t loop, call anything, touch the page or reach the network, and it is read by a small parser in the package, never by `eval`. So it keeps the promise content makes: the worst a wrong or poisoned formula can do is show a wrong number, the same class of harm as a wrong word.

- **`check` reads every formula at build**: one that doesn’t parse, names a value that isn’t there, or goes round in a circle fails with the line and a fix, like any other content.
- **The build works the result out once**, from the starting values, and writes it into the page. With scripts off the page shows that answer, and with them on it follows the visitor.
- **Adding up a list** is the same primitive: the total of a field across the entries the visitor picked, grouped by a key where that is wanted. The first test’s shopping list (the same ingredient from three recipes, added together) is that, and so is an order total.
- **Numbers are shown the way the visitor’s language writes them**, with a unit and a plural form that come from content.

**What a formula can hold, as built** (`packages/astro/src/formula.ts`, 2026-12-29). Numbers with digits and one point. `+ - * /` and brackets. `= != < <= > >=`, one comparison at a time. `and`, `or`, `not`, where 0 is false and anything else is true, and a comparison gives 1 or 0. Five functions: `round(a)`, `roundup(a)`, `rounddown(a)`, `min(a, b)`, `max(a, b)`. The names of other values, which are a lower-case letter and then lower-case letters, digits or `_`, since `-` is minus. Nothing else: no text, no dot, no call to anything but the five, no `%`, `^` or `? :`. A formula is at most 200 characters with brackets at most 20 deep. The build reads it into steps in the order a stack works them (`guests * (hours + 1)` is `guests hours 1 + *`), and only the steps go into the page, where `formula-run.ts` works them out. A sum with no answer, such as a division by zero or a value that isn't a number, gives no number and throws nothing, and what shows it decides what a visitor sees. No answer anywhere in a sum is no answer for the whole of it, so `not missing` is never a confident 0, and only a number counts as a value, so text from a field can't be joined where it should be added. Rounding is a spreadsheet's: `round` sends a half away from zero, `roundup` goes away from zero and `rounddown` towards it. Equal means equal to nine places, so `0.1 + 0.2 = 0.3` is true. One page takes at most 500 formulas. `total` and `count` take the name of a list, and are in "The tags for sums, as built" below.

**The tags for sums, as built** (2026-12-29, names agreed with Mike, who wanted the browser's own words where they exist). Three blocks and one option.

| Piece | What it is | What the build draws |
| --- | --- | --- |
| `input` | A value the visitor sets: `name`, `label`, `type`, `value` (where it starts), and `min`, `max`, `step` or `options` by its type | The browser's own control with its label, drawn off and holding its start. The script turns it on |
| `calc` | A value worked out: `name` and `formula`. Also a number written once, such as `formula="14"` | Nothing a visitor sees. The formula's steps wait in a `<template>` |
| `output` | A value in a sentence: `value` (the name) and `format` (`number` or `percent`) | An `<output>` holding the answer for the starting values |
| `visible` | An option on `section`, `card` and `callout`: a formula, and the block shows only while it is true | The block, with `hidden` when the formula is false at the start |

- **With scripts off** the page shows the answers for the starting values, the fields are off and show those values, and a block whose `visible` is false stays out. The Markdown copy reads the same way.
- **One script**, `sums-run.ts`, on a page that has an `input`. A page with `calc` and `output` alone sends none, since no answer can change.
- **A name is the page's**: every `input` and `calc` on a page has a name of its own, and a formula can use one written further down. The build numbers the formulas in the order to work them.
- **`<output>` is the browser's own element** for a result, and it tells a screen reader when its words change. The script writes it only when the answer changed.
- **A number is written the page's language's way**, with at most two decimals. No answer shows as a dash. A field with nothing typed gives no answer, and a number outside `min` and `max` is worked out at the limit.
- **The check** refuses a name that isn't one, two values with one name, a formula that can't be read, a name nobody has, a circle, an `output` of a name nobody has, and limits that can't hold the start.
- **A block that comes into the page is read out.** The script copies its first 200 characters into one line nobody sees, with `role="status"`, made at the first change. A block that goes says nothing.
- **Beside a search box** (`filter` on a `grid` or a `stack`): the sums hide a card with `hidden`, and the search marks a card that has `visible` with `data-out`, so neither undoes the other. A card the sums keep out is not counted.
- **A picture inside a block that is out at the start** is never the page's first picture, so it doesn't load ahead of the one a visitor sees.
- **The check also refuses** a label with no words, a start that steps from `min` don't reach (a browser marks such a field as wrong), and a function a formula doesn't have, by name.
- **A phone's decimal keypad** is asked for only when `min` is 0 or more, since that keypad has no minus key.
- **Known and left:** a heading inside a section that is out at the start is still in the list of the page's headings. A number typed outside the limits stays in the field while the sum uses the limit. The search box's count is not said again when a sum changes which cards show.
- **Four kinds of `input`, each by the browser's own word** (2026-12-29). `number` is the field, and the one drawn when no `type` is written. `range` is a slider, and needs both `min` and `max`. `checkbox` is a tick box, 1 when ticked and 0 when not, so `wrap * 3` adds 3 for the wrapping and `visible="wrap"` shows a block while it is ticked. `select` is one of several, written `options="Small: 8, Large: 12"`: the words a visitor reads, a colon, and the number the formulas get, with commas between. Two choices may share a number, so a question can have one right answer and several wrong ones. It starts at the first choice, or at the first whose number is `value`. The check refuses a select with no choices or one, choices it can't read, a start no choice has, a tick box that starts at anything but 0 or 1, a slider with an end missing, and an option its kind doesn't take. The Markdown copy writes a tick box as `[ ]` or `[x]` and a select as its start and then every choice, in no words of its own. A slider shows no number by itself: an `output` of its name beside it does.
- **The total and the count of a list** (2026-12-29). A list is every value on the page whose name starts the same way: `basket_bread`, `basket_milk` and `basket_cake` are the list `basket`. `total(basket)` adds them, and `count(basket)` is how many are not 0. With tick boxes, which are 1 or 0, `total(packed)` is how many are ticked. Both work in a `calc` and in `visible`. The build writes a list out as the steps that add its values, so the browser's half is unchanged and never learns what a list is. `total` and `count` alone are still names a value can have, since a name followed by a bracket was never anything else. The check refuses a list with nothing in it and anything in the brackets but one name, and a value that is in the list it adds up is a circle. One empty field in a list is no answer for its total, as anywhere in a sum. Not built: a total grouped by a key, such as one ingredient across three recipes, which waits for a site that needs it.
- **Not built yet:** a money format (it needs the site's currency), and a unit and its plural.

**A notice a visitor can close** (2026-12-29). `close=true` on a `callout`. The build draws the callout whole with a hidden button, named by the site's word for Close, and a script of 50 lines shows it. A press takes the notice out of the page and remembers it in the visitor's own browser (`localStorage`), under a number worked out from the notice's words. So it stays closed on every page and on the next visit, and a notice with new words shows again. Nothing is sent anywhere and no cookie is set. With scripts off the notice stays and there is no button. Where storage is refused, a press closes it for that page. After a press from the keyboard, focus is on what came after the notice. A closed notice is taken out and not hidden, so a `visible` on the same callout can't bring it back. Only a page with such a callout sends the script.

**Every built-in piece keeps the same promises, so nobody has to remember them.** It works with scripts off. It can be reached and used from the keyboard. It tells a screen reader when something changed. It makes no network call. Its motion stops for a visitor who asked for less motion. In the first test the agent did each of these by hand, and a fresh agent in a hurry may not.

**Triggers and actions are closed lists, never handlers written in content.** A trigger is one of a few named things (a press, a change, coming into view). An action is one of a few (set a value, step it up or down, copy some text, download it as a file, print, scroll to a place). Content picks from the lists. Each list starts with what the first test used and grows by the rule below.

**Effects that follow scrolling are styling.** A built-in site behaviour hands the scroll position to CSS as a variable, switched on in the site’s settings, so an effect like the first test’s turning candy canes needs no script of its own.

**Where it stops.** No general scripting in content. Formulas and the closed lists are the limit. Anything that needs a loop or a handler of its own, such as a game, is a custom behaviour.

**The rule for adding a primitive, or a block.** It has to have shown up in a real build, and the pieces that exist must not be able to make it when put together. One general piece is preferred to several narrow ones, and a narrow one (a “recipe scaler”) is never added. Everything is unstyled apart from the tokens, takes its words from content, and has no opinion about what the site is for.

An agent reaches for these first. Using one adds no new script, so it needs no yes from anyone: it is content, checked like content. A custom behaviour is for what they can’t do, because people can ask for anything, and the first test’s owner asked for a game. Read against that test, and not yet tried: the quiz, the recipe filters, the oz/ml switch and the snow switch are the pieces from v1 put together, the party planner and the shopping list are those plus the number and sums, and the candy canes need no script (CSS can follow the scroll position in the browsers that support it, and they stand still in the rest). Only the game is custom. Which pieces ship in the package and which as add-ons is settled in the step.

The rules for a custom behaviour:

- **A behaviour is a folder in `behaviours/`**, and a script comes from nowhere else. The folder holds a registry entry (the tag, its attributes, a description, an example), a build-time template, a script, a stylesheet if it needs one, and a test.
- **The template renders real HTML at build, and the script adds to it.** The page works with scripts off and doesn’t jump when they load. The script is a custom element that takes over the HTML already on the page.
- **Two kinds.** A block behaviour is a tag on a page (`{% quiz %}`). A site behaviour runs on every page (a snow switch, an effect while scrolling) and is listed in the site’s settings, because no page asks for it. The test hit this on the owner’s second request.
- **Content can only use a behaviour’s tag with allowed attribute values.** Even a prompt injection in content produces only allowed tags, so the worst case is wrong words, never code.
- **Every word a visitor sees comes from content**: the tag’s own text and attributes, or a collection (see “Collections”). A script holds no sentences. Wording with a number in it uses a plural rule written in content (`{n} guest|guests`), so “1 guest, 2 guests” doesn’t end up in code.
- **What a script may not do.** Load or call another host, use `eval`, write content with `innerHTML` (it uses `textContent`), or keep anything in the browser unless its entry says `storage: true`, and then only through the package’s own store, so what is kept has a name and the statement can list it. The policy enforces what a browser can (`connect-src 'none'`, scripts from the site only, no inline, Trusted Types), and lint in `check` covers the rest. A script may import other files in `behaviours/`, so two behaviours can share code. An npm library is a change to `package.json`, a protected file, and counts against the budget.
- **Loaded only where used.** A page gets the scripts of the behaviours on it and no others. The test sent one 16 KB file to every page, 6 KB of it code that only the shopping list page uses.
- **A budget on the whole page**, compressed: HTML, CSS and script. `check` warns past one line and refuses past a second. Starting values for script, to tune on real sites: a warning at 25 KB a page and a refusal at 50 KB. They are defaults of a setting (Mike, 2026-12-23), and raising one is named on the statement like any other loosened rule. The test’s heaviest page carried 10 KB of script, and its heaviest HTML was 37 KB because of the recipes in it, which a limit on script alone would miss.
- **Styles go in the behaviour’s stylesheet**, which joins the site’s one CSS file. No `<style>` in a component and no inline styles, as everywhere else.
- **Third-party or custom apps** go in a sandboxed iframe through `embed`, never on the page itself.

**Hard checks, not a second opinion** (Mike, 2026-12-23). What guards a script is automatic and runs on every change, so nobody has to think about it. No step depends on a person reading code, or on a second agent’s opinion of the first one’s work. Three layers, each of which fails the change with a fix line the agent can act on in its own loop, before the person sees anything:

1. **Before the build, on the source.** Lint over everything in `behaviours/`, for the rules above.
2. **In every visitor’s browser, by policy.** Scripts from the site only, no inline, no `eval`, no calls to another host.
3. **In a real browser, in CI, and in `check` wherever a Chrome is found.** Every page that carries a behaviour is loaded and watched. It fails on a request to another host, on the page sending the visitor somewhere they didn’t click, on a console error or an uncaught error, on a breach of the policy, on sideways overflow at phone width, and when the page with scripts off is missing its content. This layer judges what the script does, not what its source looks like, so it holds against code written to look harmless. It is the first cut of `inspect`, and the first test’s own scripts (`docs/research/front-door-test-2026-12-23/`) are the pattern. **Built 2026-12-29 (step L7, `src/browser.ts`), as warnings first.** Nothing is installed for it: `check` starts a Chrome, a Chromium or an Edge that is already on the machine (or the one `CARAPACE_CHROME` names) and speaks to it over a pipe with the browser’s own protocol. Every built page that carries a script is opened at 390 px, once with scripts on and once with them off. No request leaves the machine: the site’s own files are answered from the built folder, a host the page’s policy lists gets an empty answer, and any other host is a finding. The browser is also started with the network shut (no name resolves, and everything else goes to a proxy that isn’t there), for what the request hook can’t see, such as a WebSocket. The page’s clock is run forward three seconds, so a script that waits first is still seen. With no browser, `check` says so in one line and carries on. `--no-browser` turns it off. Not built yet: filling in and sending each form, and the size of a thing to tap. **Four findings refuse, from 2026-12-30 (decided by Mike, after the betas from `beta.11` showed no false alarm on the website's 92 pages or the test sites):** a script that throws, something the page's own policy stopped, a request to a host the settings don't list, and the page sending its visitor away. Each is a page that is broken for a visitor, or one doing what nobody approved. **Three stay warnings:** an error a script writes to the console and carries on from (split from a thrown one for this, with its own words), sideways scroll at a phone's width, and a page that is empty with scripts off. A page whose script never lets go is a warning too. Where no browser is found the pass is skipped with a line that says so, so the refusal is CI's, where there always is one. **Every page is looked at, from 2026-12-30 (asked for by the first outside review, which hid every page of a site with one line of CSS and passed the check).** Measured first: the website's 92 pages, each read four ways, took under two seconds on top of what the pass already took. So every built page is opened, not only the ones with a script, and each is read at a phone's width (390 px) and a computer's (1280 px), in light and in dark, without being opened again. Two new findings refuse: **a page that shows no words at all** (it holds forty characters or more and none can be seen), and **words nobody can see** (a contrast under 1.5 against what is behind them). Two are warnings: words that are hard to read (under 3, WCAG's least for any text) and sideways scroll at a computer's width. The colour behind a piece of text is worked out from the page as the browser drew it, so a colour set by hand in the site's own stylesheet is caught, which the theme's check of named colours can't do. Text over a picture or a gradient is left alone, and so is text with a picture laid behind it by position. A page with no script is opened once, since it is the same with scripts off. The first run over the website found a real fault in Carapace's own stylesheet: a `####` heading in an accent card was dark on dark. It is fixed in the same change. Not looked at yet: part of a page hidden while the rest shows, which needs the main branch's page to compare with. **Part of a page hidden (2026-12-30).** A page with everything hidden is refused by its own look. A page with one section hidden can only be told against the page as it was, since a page hides words on purpose too (a closed details, a tab, a step). So where the check has the main branch's built site (`carapace ci`, and `check --against`), it opens main's pages as well and warns when text went from seen to unseen: a visitor sees less than on main, and the page holds that much more out of sight. Words that were cut say nothing, and a closed details that is new says nothing. The amount has to be 40 characters and a twentieth of what main's page shows. Words drawn with no size (a font size of 0, a box squeezed to nothing) now count as unseen everywhere. Tried on a real site: a style that hid two cards and a section was found (380 characters shown where main shows 593), and a style that hid nothing said nothing. A warning, as every new check is in its first beta.

**Error boundaries.** A behaviour that fails leaves the build-time HTML as it was, so the page still reads and works without it. Each behaviour starts inside a guard that catches its own errors, and one behaviour failing never stops another. The browser pass fails the change on any error, so it is fixed before it ships.

**Who says yes** (decided 2026-12-23). `behaviours/` is a protected folder. A change there can come from an agent, and the person’s Merge is the yes. An owner who can’t read code is consenting, not reviewing, and in the test the owner never opened the pull request. So the yes has to rest on something other than the code, and other than the agent’s own words, because a tricked agent can write anything. `check` writes a statement on the pull request from what it measured:

```
This change adds code that runs in your visitors' browsers.

  game   new   12 KB   can't contact other sites   keeps a best score in the browser

All checks passed.
```

The agent tells the person to read it before they merge. Where there is no CI, the same lines are in `carapace check`’s output and in the host’s build log. The statement also names every other change to a protected place: a new list, a plugin, a setting (see Guardrails).

**What this stops, and what it doesn’t.**

- **A script hash in the policy stops a script the build didn’t make.** Code injected into a live page doesn’t run.
- **It doesn’t stop a script an agent was tricked into writing**, because the build hashes that one like any other. The one folder, the statement and the limits above are for that case. A poisoned page of text can’t add a script at all.
- **A script that passes every rule can still change what its own page shows and where it sends the visitor.** No browser policy stops a script from sending the visitor to another address. A Carapace site has no logins and holds no visitor data (see Non-goals), which limits the harm. It doesn’t remove it, and the docs say so.

**To find out before building** (HANDOFF rule 2 applies to each):

- **How the real header allows a script.** The package writes script hashes into a `<meta>` policy. A host’s header is a second policy, and a script has to pass both. One header per page with that page’s hashes won’t scale on Cloudflare, whose `_headers` file has a limit on rules (100 in its docs, to be confirmed). **Measured in step 13 (2026-12-24), on the starter with package 0.1.0:** a header with `default-src 'none'` blocks every script the package allows, and adding `script-src 'self'` to it doesn’t help. A small script is written into the page, which that header refuses. A script kept in a file comes with a small inline list of file hashes (`<script type="importmap">`), which that header also refuses, and then the page’s own policy refuses the file because its hash was in that list. So the header carries `frame-ancestors 'none'`, which a `<meta>` policy can’t set, and the other security headers, and the page’s `<meta>` policy carries the rest. carapace-cms.com has run that way since it went live, and the starter does from step 13. What it gives up: the page’s policy has no `default-src`, so it doesn’t limit where an image, a font or a `fetch` may come from. Closing that is the headers plugin’s job.
- **Whether Astro can be told never to put a small script in the page.** Today it inlines a small one and writes a large one as a file, and a header that says `script-src 'self'` refuses the inline form. Step 13 found the file form is refused too (above), so this no longer matters for the header.
- **Trusted Types** next to Astro’s own scripts.
- **A custom element over HTML that is already there**, without shadow DOM, so the site’s one CSS file styles it.

A framework island (React, Vue, Svelte) inside a behaviour can come later. It counts against the budget like anything else.

### The core, first version (agreed with Mike, 2026-12-27)

What a site can be built from without a block of its own. Mike's bar: a use that 2 to 5% of sites have is reason enough, and a piece found in two or three of the leading libraries is one we want. This replaces "it has to have shown up in a real build" in the rule for adding a primitive above. The rest of that rule stands: general over narrow, words from content, no opinion about what the site is for. Whatever is added is done Carapace's way, and has to work with every other part.

Read for it, from each library's own docs: Mantine, Chakra UI, shadcn/ui, daisyUI, Bootstrap 5.3, WordPress's core blocks, Starlight, Docusaurus and Squarespace. Tailwind Plus, Flowbite and Webflow couldn't be read.

**Blocks, 28**, as they are since 2026-12-29 (see “The block grammar, simplified”).

| Group | Blocks, most used first |
|---|---|
| Layout | `hero`, `section`, `grid`, `stack`, `aside` |
| Input | `button`, `form` |
| Text | `card`, `callout`, `details`, `tabs`, `tab`, `steps`, `badge`, `icon` |
| Media | `figure`, `gallery`, `carousel`, `embed`, `logos` |
| Data | `table`, `stat`, `plan`, `timeline`, `collection`, `business` |
| Social | `person`, `quote` |

New in 0.2: `hero`, `gallery`, `carousel`, `stat`, `steps`, `quote`, `logos`, `timeline`, `person`, `plan`, `collection`, `business`, `badge`. `tab` came with step 19 (see its row below).

**The block grammar, simplified (2026-12-29, agreed with Mike).** A layout block holds items, and an item is a block of its own. Five decisions:

1. `plans`, `people` and `stats` are gone. A `plan`, a `person` or a `stat` (new, with `value`, `label` and `count`) sits straight in a `grid`, a `stack` or a `carousel`, or anywhere else on a page. No rule says where.
2. `entries` is now `collection`, and the `lists` setting is now `collections`.
3. `media` is now `embed`, for video, audio and pages of other sites. A picture is Markdown, `![alt](./file.jpg)`. A picture with a caption is a `figure`.
4. `callout` and `aside` stay two blocks. A `callout` is a point the reader must not miss. An `aside` is a remark the page makes sense without. Each one's `useWhen` names the other.
5. A name is clear and the same everywhere, for a person and for an agent.

The old names were warnings through the betas and are errors from 2027-01-01 (Mike's word, the same day): each use fails `check`, with the new way to write it as the fix. Their components, styles and own rules came out the same day: the registry holds only today's blocks, and `oldNames` holds each old name with its fix, which is all the check needs to say what to write. They are left out of the block list and the guides. Paragraphs dated before this one describe the blocks as they were on their day.

**The group is a field of the registry entry (step C4b, built 2026-12-28; the groups renamed the same day).** `group` is one of `layout`, `input`, `text`, `media`, `data`, `social`, and `blockGroups` holds their titles, their order, and the order of Carapace's blocks inside each, from the most used to the least. The first names said what a page uses a block for ("Showing things", "Making a case"), and Mike found they had to be translated. These are the nouns Chakra UI and Mantine use, so nobody learns ours. The list an agent reads (`agents/blocks.md`), the page that shows every block in dev, and the library on carapace-cms.com are all written under these groups, in this order, from that one field. A site's own block may name a group, and is listed under "This site's own" when it names none. A group that isn't one of the six is an error that lists them.

`business` shows the phone, email, address and hours from `content/site.json`, and offers a map. It was called `contact` when it was proposed, and that is the name most sites give their form, so it takes the name of the data it draws. An FAQ is a group of `details`. A call-to-action band is a `section` in the accent colour. `carousel` is a row that scrolls sideways and snaps, with every slide in the page, no autoplay, and no script needed. Left out, and possible as a site's own block: dialog, tooltip, toast, drawer, rating, countdown, chat bubble, mockups. One that is added later uses the browser's own `<dialog>` and popover.

**Behaviours, 6.** The only scripts Carapace ships: `tabs`, `copy` (a code block), `filter`, `toggle`, `reveal` and `sum`. As built: `tabs`, `copy`, `filter` and `reveal` are in, with a figure that counts up, `toggle` is `details` (no script), and `sum` is still to come. Each works as plain HTML first: with scripts off, tabs are sections one under the other, and a filter shows everything.

**A Copy button on a code block, and a search box over a list (step 19, fourth part, built 2026-12-28).** Both are added to what a page already has, and neither is a block.

- **Copy.** A code block on a page gets a bar above the code with a Copy button at its end (Mike, 2026-12-28: a button over the code covers it, so it goes in a bar of its own). The build draws the bar and the button hidden, and a script shows them. The button is a picture of two pages, with the site's word (`copyCode`) as its name and its tooltip (Mike, 2026-12-30: the two pages are what people know, with a tick after a press). A press copies the code as plain text, the pages give way to a tick for 1.6 seconds, and a line for a screen reader says the site's word for it (`codeCopied`). With no script, or in a browser that won't copy, there is no button and no bar. A page with no code block doesn't get the script.
- **A title.** ` ```sh {% title="In your site's folder" %} ` puts a line in that bar, before the button: the file the code goes in, or the folder a command is run from. A line under the bar sets it apart from the code, so nobody takes it for part of a command. It is drawn by the build, so it shows with scripts off and on paper, and the Markdown copy has it as a line above the code. It is the one attribute a code block takes besides Markdoc's own, and `check` knows it.
- **Search.** `filter="Search the services"` on a `grid`, a `stack` or a `collection` draws a search box above it, hidden, and a script shows it. The box and its list sit in one wrapper, so they stay together inside a grid. On paper every item prints. The value is the box's label, so the words are the page's own. Typing hides the items that don't hold every word typed, in any order, with capitals and accents ignored, and words inside a closed `details` count. A line beside the box says how many are left ("2 of 4", the site's `countOf`) or that nothing matches (`filterNone`). With no script there is no box and every item shows. `collection` can't have both `filter` and `perPage`, since the box would search one page of the list, and `check` says so. Choosing by a category is not built: it needs a named value, which comes with the sums.

**Fading in and counting up (step 19, fourth part, second half, built 2026-12-28).** Two attributes, both decoration, both off unless written.

- **`reveal=true`** on a `section`, a `grid` or a `figure`. A script gives a block that is below the screen when the page opens the class `reveal-wait`, and `reveal-in` when it scrolls into view. Carapace's stylesheet fades it in and lifts it 1 rem, over four times `--speed`. A grid's items come in one after the other. A block already on the screen when the page opens is never hidden, so nothing flashes. A site that wants another way in restyles those two classes.
- **`count=true`** on a `stat`. The figure counts up from 0 in 1.2 seconds when it scrolls into view, and ends exactly as written. The page holds the real figure until then, so a search engine, a screen reader before the scroll and the Markdown copy all have it. It reads "1,200", "4.9", "$60" and "38%". A figure it can't read, such as "24/7", stays as written.
- **Nothing is hidden unless something is watching to show it again.** With no script, in a browser without the watcher, and for a visitor who asks for less motion, neither does anything. On paper a block that was waiting prints.
- v1's `in-view` is the shared watcher inside this script and not a piece content can name. Its countdown to a date and its looping counter are not carried over: nothing has asked for them, and a loop never stops.

**Theme tokens.** They stay custom properties, in `src/styles/theme.css` since 2026-12-30 (in `src/styles/custom.css` before, where they still work), each with a light and a dark value. No `tokens.json`. Groups: brand colour (accent, text on accent, accent for links), surfaces (page, raised, text, quiet text, line), status (info, success, warning, danger), type (heading font, body font, one scale), shape (radius, border width, shadow), space (one scale) and motion (speed, easing). The check holds text to 4.5:1 in light and dark.

**Motion (step C13, built 2026-12-28).** Built in, all from the two motion tokens, and none of it for a visitor who asks for less: links, buttons and cards fade their colour and border under the pointer, a `details` in a page fades open, one page fades into the next, a `carousel` glides, and the main button lifts under the pointer, which is the one attention style. Nothing on a page moves by itself. Any other motion is the site's to write in `custom.css`, and the `motion.md` guide says how. The check warns, and never fails, on a time written as a number in a file with no reduced-motion rule, on animating a size or a position, and on motion that loops for ever. Carapace's own stylesheet passes all three, so a `details` fades and does not glide open by its height. `tabs` and `reveal` are behaviours and come with step 19. The rule that sets `--speed` to `0s` for a visitor who asks for less is marked `!important`: a site's stylesheet loads after Carapace's, so without it a site that set a speed of its own would have switched motion back on for them. The first warning reads a speed set as a name too (`--slow: 400ms`), takes a time of 0 and a delay as no motion, and reads a rule that holds rules of its own. `transition: all` counts as a size.

**`details` options (2027-01-02, Mike: "slightly slower but not too slow, maybe double", "an option to only allow one open at a time", "alternate open/close icons in different positions").** The fade takes twice the motion token's time, since at the token's own speed it read as a jump. `open=true` starts one open. `group="faq"` on several makes them one set: opening one shuts the others. That is the browser's own `name` on `details`, so there is no script, and a browser that doesn't know it leaves the others open. `marker` is `arrow` (the browser's, before the summary), `plus` or `chevron` (after it, at the far end), and each is a class (`details-plus`, `details-chevron`) a site's own CSS can draw another way. The header's menus are a `details` too, and a group's name is given a prefix so it can never be theirs.

**Three small additions for behaviours and animation (proposed 2026-12-30, not built. Mike: "everything would be somewhat modular, so could be used with other blocks", "no way to adjust parameters of the animations", and "Typewriter Text").** What is true today, measured from the registry: a behaviour is either part of one block (`carousel` steps, `tab` shows one, `details` opens, `form` sends) and can't be put on another, or an option on a few blocks (`filter`, `visible`, `close`, `lightbox`), or the sums, which are the only part wired by name. A visitor can change a value only through an `input`. An animation a block takes is on or off (`reveal`, `count`), and speed is the theme's. None of the three below is a language: each is one more piece of the set above, held by the same check.

1. **A button that sets a value (built 2026-12-30, on `button-set`).** Two options on `button`: `set`, the name of an `input` on the page, and `to`, a formula for its new value. `{% button label="Next" set="step" to="step + 1" /%}`. With `visible`, which is built, this gives a set of steps, "show more" and a switch, with no new block. The button changes the `input` the way typing in it does, so the input's `min` and `max` hold and every formula that names it follows. It is level 1, since a formula can do nothing but arithmetic. A button with `set` takes no `href`, is drawn as a `<button type="button">`, and is off until the script turns it on, as an `input` is. The check refuses a `set` that names no `input`, a `to` that can't be read, and `set` without `to`. The `carousel` stays a finished block: its buttons are not wired to a value.
   - Open: whether an `input` may be drawn with no field (a value only a button changes). The default is no: the field stays, so with scripts off the page still shows where it starts.
   - **As built, with the default: the field stays.** `href` is no longer required by the registry, and the check holds the pair in its place: a button has `href`, or `set` and `to`, never both and never half ("This button has set and no to."), and a button with neither still gets "'button' needs the attribute 'href'." `set` has to name an `input`: a `calc` is refused ("This button sets 'double', which a calc works out."), since what a formula works out would be put back at once. `to` may read any value of the page. A tick box is set by 1 and 0, and a choice by the number of one of its choices. **A button whose press would change nothing, such as Next on the last step, is marked with `aria-disabled` and drawn quiet. It is not turned off, so the keyboard keeps its place.** **A button inside a block it hides, such as Next inside a step, hands the keyboard to the first block that came in**, which would otherwise be left nowhere. The Markdown copy leaves such a button out. Level 1, as the spec said.
   - **Found (2026-12-30, Chrome with a phone's settings, a page of three steps, the built script):** a press on Next moved the input from 1 to 2, hid step one and showed step two, and the line the sums already write for a screen reader (`role="status"`) held the new step's words. That line ran a heading into the paragraph under it ("Pick a timeStep 2 of three."), so each part of a block is now kept apart ("Pick a time Step 2 of three."). This also mends the same line for a block that `visible` shows after typing. Pressed with the keyboard from inside step one, the keyboard was on step two afterwards. Next at the last step and Back at the first changed nothing. **A real screen reader was not run.** It is on Mike's list, with one thing to listen for: whether a step that takes the keyboard is read twice, once for the move and once for the line.
   - **What it covers that `input` alone did not**, of what the first test's owner asked for (a quiz, a party planner, a shopping list and a game): the quiz as one question at a time with Next, which the worked examples could only show as every question at once, and a "start again" for the planner. The shopping list was already content with tick boxes. The game stays a custom behaviour. So one of the four changes shape, and one gains a button.
   - Find out first: what a screen reader says when the button is pressed and a block comes in, with the line `sums-run.ts` already writes. And how many of the first tests' requests this covers that `input` alone does not.
2. **`reveal` takes a name (built 2026-12-30, on `reveal-names`).** `up` (what `reveal=true` does today, a fade with a 1 rem lift, and `true` keeps meaning it), `fade` (no lift), `left`, `right` and `zoom`. Speed and easing stay the theme's `--speed` and `--ease`, so a site moves as one and there is no time to set on a block. A name that is not one of the five fails like any other option's value.
   - Find out first: that `left` and `right` never make the page scroll sideways at 360 px, and that `zoom` does not blur text in Safari.
   - **Found (2026-12-30, Chrome with a phone's settings, on Carapace's stylesheet):** `up`, `fade`, `left` and `zoom` never widen the page. **`right` did, when the block itself was moved**: a block waiting 24 px to the right of its place made a 360 px page 16 to 24 px wider, and the phone's layout grew with it (`innerWidth` 376). A clip on `html` or on `body` did not stop that. A clip on the block's own box did. **So from a side it is what the block holds that slides, 1.5 rem, while the block fades and cuts off what reaches past it**, for `left` as for `right` so the two mirror. Measured that way at 360, 390 and 1280 px, waiting, part of the way in and done: the page is exactly the screen's width each time. A test opens such a page in a browser at a phone's width.
   - **`zoom` in Safari was not tried.** Nothing here can drive Safari. It grows from 0.96 to 1 and ends with no scale at all, so the text is drawn as any other once it has arrived. It is on Mike's Safari list.
   - **As built:** the registry has a new kind of option for this, a list of names that a bare `true` also means (`alsoTrue`). `reveal=false` is the same as leaving it out. The check's words for a wrong name: "Attribute 'reveal' of 'section' must be one of "up", "fade", "left", "right", "zoom". Got 'down' instead.", with the fix naming the five and that `reveal=true` is `"up"`. On paper nothing prints small or to one side.
3. **Typed text.** One option, `typed=true`, on `hero`: its heading is written out a letter at a time, once, when the page opens. The whole heading is in the page from the build, takes its full space from the start so nothing moves under it, and stays whole for a screen reader, the way a figure does while it counts. It runs once and stops, with no cursor left blinking and no list of words that take turns. For a visitor who asks for less motion, and with scripts off, the heading is simply there. Decoration, so an agent leaves it out unless it is asked for.
   - Open: whether other blocks take it. The default is `hero` only, since a heading in running text is Markdown and takes no option.
   - Find out first: that the first screen's largest paint is not held back, measured with and without it.
   - **Found (2026-12-30, Chrome, a hero with no picture, at 390 px with a phone's settings and at 1280 px, the network and the processor slowed):** the largest paint came at the first paint with it and without it, six loads each way (220 to 240 ms each way, after one cold load). Nothing under the heading moved: layout shift 0, the heading 114 px tall and the line under it at 352 px from the first letter to the last. A hero with a picture has the picture as its largest paint, which the heading doesn't touch.
   - **As built (2026-12-30, on `hero-typed`):** a letter takes 45 ms, and a heading takes 1.8 seconds at most, so a long one is written faster. The letters still to come sit in a span that takes its room and is not seen (`.typed-rest`), and the heading carries its whole text as its label for a screen reader until the last letter, when the page is put back exactly as the build drew it. Words in bold, in italics, in code and in a link are written in their place. **A heading that holds anything else, such as an icon or a badge, stays as written.** An accent or an emoji is never written in halves. **A heading the visitor has already seen is not taken away to be written out**: if the browser has painted before the script runs, it does nothing, so there is never a flash. In the trials the script always ran first. The script is its own file and shares no code with another, so no page gets an import map for it, and only a page with such a hero has it. On paper a heading caught part of the way prints whole.

Where these go in the order of steps is Mike's call. The library's pages are written from the registry, so each gets its example with "Play again" when it is built.


What each needs from a browser, looked up on 2026-12-28. The fade on `details` uses `::details-content`: Chrome 131, Safari 18.4, Firefox 143. The fade between pages uses `@view-transition { navigation: auto }`: Chrome 126, Safari 18.2, Firefox 162, with part of it from 144. An older browser doesn't know the rule and shows the page without the fade. Measured in Chrome: the content of a `details` goes from opacity 0 to 1 in 120 ms, a click on a link to another page ran a view transition, and with the device set to less motion it ran none and `--speed` was `0s`. The header's menus are left out of the fade, since their list is drawn outside the box.

**On paper.** One `@media print` block: no header, footer, buttons, forms or carousel buttons, black words on white whatever the site's colours, a link's address after its words when it goes to another site, a closed `details` shown open, and no heading left alone at the foot of a page. The colours are marked `!important`, so a site that is dark on a screen still prints dark on white. The accent prints as black with its fill kept, so a badge, a quote's bar and a featured plan's border still show.

**The block contract.** Every block of Carapace's own passes these, each with a test (`packages/astro/test/contract.test.ts`), on a page built from the block's own example:

1. It works as plain HTML. Its page sends no script unless the block has a behaviour.
2. It works by keyboard and for a screen reader: native controls, a name on each, nothing pulled out of the page's order.
3. Its Markdown form holds every word a visitor gets.
4. It names theme tokens, and never a colour of its own.
5. Its motion runs at the theme's speed.
6. Its example passes the check.

A site's own block is held to the same six as warnings, never as failures (Mike: guide the agent, don't force it. A block of the site's own is allowed, goes through review, and may not work as well with the rest).

**Accessibility and speed.** Correct by construction first: a page holds no HTML, so a block is right once. Then rules of Carapace's own on the built pages, which the check already reads. No browser in `carapace check`. Lighthouse runs in Carapace's own CI, on the starter and the fixtures, so the base a site starts from has known scores.

**Pictures.** Not an afterthought (Mike, 2026-12-27). A picture comes in several sizes and modern formats, the first one on a page loads first and the rest are lazy, nothing jumps as one loads, and the check warns about a source too small to look sharp or far bigger than a screen needs. The block decides the sizes from where it puts the picture, so an author types none of it.

**Pictures as built (step C6b, 2026-12-27).** A photo beside a page is written as a `<picture>`: AVIF first, WebP for a browser without it, each in up to four widths (480, the width it is shown at, one and a half times that and twice that, never wider than the file). The text column is 704 px, so a photo there gets 480, 704, 1056 and 1408, and `sizes` says "704 px on a wide screen, the screen's width on a narrow one". Every picture carries its width and height. The first picture on a page is loaded at once with high priority, and every other is lazy. Which one is first is decided from the page's own order when it is read, not as it is drawn, because Astro doesn't draw components in page order (a counter was tried and gave a different answer from one build to the next). An SVG and a GIF keep their format. A picture at an address gets `loading`, `decoding` and nothing else, since the build never sees the file. A Markdown image and `media` draw through the same component, `Pic.astro`, and the next blocks will too.

Measured first, 50 photos of 2400 px, cold build:

| | Build | Built site | To a laptop | To a phone or a sharp screen |
| --- | --- | --- | --- | --- |
| 0.1: one WebP at the file's size, lazy even when first | 4.9 s | 16 MB | 390 KB | 390 KB |
| WebP only, 4 widths | 4.6 s | 18 MB | 56 KB | 147 KB |
| **AVIF and WebP, 4 widths (built)** | 31 s | 27 MB | 29 KB | 79 KB |
| AVIF, WebP and JPEG, 7 widths | 59 s | 93 MB | | |

A second build takes 1.4 s, because Astro keeps the pictures it has made. On a page with one 3000 px photo, on a slow 4G line: a phone shows the photo at 1.7 s where it took 4.1 s, and nothing moves as it loads in either. A laptop shows it at 1.4 s, and with the old code it wasn't there at 3 s. Quality is Astro's own setting (AVIF at 50). Tried beside 35 and 65 on one photo at 1408 px: 44, 77 and 123 KB. At 35 fine texture goes soft, and 65 can't be told from 50 at full size, so 50 stays and there is no setting for it.

A video takes `poster` and `captions`, each a file beside the page. Nothing of a video is downloaded before play when it has a poster, and only its first details when it has none. The captions' label is one of the site's words, which makes 25.

The check warns, and never fails, on four things: a photo in `public/`, which the build can't resize (an SVG there is fine), a file wider than 5120 px or over 4 MB, a PNG over 500 KB with no see-through part, and a photo narrower than the 704 px it is shown at. It reads a file's first bytes itself, since Astro's reader can't be used where the check runs.

Two things found on the way. A Markdown image was squashed on a phone, because nothing told its height to follow its width, and the package's stylesheet now does. And a preset can't replace how Markdoc's image is drawn, because the Markdoc integration's own rule wins, so the route hands the component to the page as a variable and the preset's document rule uses it.

Not built here: a block that crops and its `ratio`. It comes with `hero` in step C7, the first block that crops.

**The first four blocks of the core (step C7, built 2026-12-27).** Each is the page's own Markdown in a box of its own, so it reads the same with no styles and its Markdown copy is what the author wrote.

| Block | What an author writes | What Carapace decides |
| --- | --- | --- |
| `hero` | The page's `# Heading`, a line or two and a button between the tags. `image` with `alt` (or `decorative=true`), `layout` (`split`, `stacked` or `cover`) and `focus` (the part of the picture to keep) | It is as wide as the header, whatever the column it is written in. The picture is four by three beside the words and sixteen by nine under them. It is the page's first picture, so it loads at once. One to a page |
| `steps` | One numbered list | Each number in a circle in the accent colour |
| `stat` (was `stats`, one list, until 2026-12-29) | `value` and `label` | A large figure over its label. In a `grid` they line up in columns |
| `business` | Nothing: `{% business /%}`, or `map=false` | The address, phone, email and hours from `content/site.json`, in the site's words, and a link to a map |

Decided here, each on purpose:

- **Words over a picture, in one way only (changed 2026-12-29, Mike: "we should have cover always be an option for containers, and block level items where it makes sense").** Until then no words went over a picture, since a check can't hold words on a photo to 4.5:1. `hero` with `layout="cover"` puts the picture behind the words, from edge to edge of the screen. The layer over the picture is 60% of `--cover` (black) and the words are `--on-cover` (white), which is 5.7:1 on a picture that is all white. A site that sets either is held by `check` to 4.5:1 on a picture that is all white and on one that is all black, so the words read on any picture. The 60% is fixed. A link in the words is white and underlined, and the quiet button is white. A cover needs a picture, held by `check`. Inside a page with a side column it keeps to the column.
- **The site's widths are set once (Mike, same day: "Default max width should be a global config set in one place but also OK to override where it makes sense").** `--wide` in the theme is the page's width: the header, the footer, a landing page. `--measure` is a column of text. A block overrides it with `width="full"`, which today is on `section`: the band runs from edge to edge and what it holds keeps to `--wide`. Inside a page with a side column it keeps to the column. Not built yet, and next when a real site asks: a picture behind a `section` or a `card`, and `width="full"` on `figure`, `embed`, `gallery` and `carousel`.
- **The build crops.** `Pic.astro` takes `ratio` (`4:3`, `16:9`, `1:1`) and `focus`, and Astro's image service cuts each size to the shape. A visitor downloads only what is shown, and the width and height on the picture are the shape drawn, so nothing jumps. A file too short for the shape is drawn narrower and never made bigger. A drawing, an animation or a picture at another address is cropped by the stylesheet. An author never types a ratio: the block names it.
- **A picture that is as wide as the screen on a phone** is written in even steps (480, 800, 1200, 1600…) up to twice the widest it is drawn, and `sizes` says where it stops being as wide as the screen.
- **The map is a link.** Measured first, in a browser with nothing stored: Google's map in a frame sets no cookie and loads 173 KB from three hosts, and OpenStreetMap's sets one short-lived cookie and loads 327 KB. Neither is the reason. An entry in the embed list is one exact host, so a map in a frame would put the whole of `www.google.com` on every site's list. No map host is on the default list. The link is a search for the address on Google Maps, or `"map"` in `content/site.json`, an https link of the owner's choosing. A site that wants the map in the page adds the host to its own embed list and uses `embed`.
- **A block's example may hold the page's heading.** `hero`'s does, since that is how it is used. The checks that put an example in a page leave their own heading out for it, and the dev page that shows every block draws it two levels down.

The check says: a hero's picture with no alt text, an `image` that isn't a picture file or isn't there, a second hero on a page, `steps` or `stats` holding anything but its one list, a figure not in bold, and `business` on a site whose `site.json` has nothing for it to draw. `content/site.json` gained one word, `directions` ("Get directions"), which makes 26.

**The second four (step C8, built 2026-12-27).**

| Block | What an author writes | What Carapace decides |
| --- | --- | --- |
| `quote` | The person's words between the tags, `by`, and if there is one a `role` and an `image` | A figure: the words, then the name. The picture is 48 px, round, and says nothing to a screen reader, since the name is beside it |
| `badge` | `label` and a `tone` (`plain`, `accent`, `success`, `warning`), inside a line or a heading | A pill. The tones are the theme's accent, tip and warning colours |
| `gallery` | Markdown images, one to a line, `columns` (2, 3 or 4), `crop` (true unless written) and `lightbox` (false unless written) | Each is cut to four by three by the build, at the size a thumbnail needs. A phone gets two columns. With `crop=false` each keeps its own shape and they fill the columns |
| `carousel` | `label`, and pictures, blocks or paragraphs between the tags, each one an item | A row that scrolls sideways and stops at each item. Every item is in the page, and nothing moves by itself. No dots. Two buttons under it, Previous and Next, are shown by a script when the row holds more than fits (step 19) |

Decided here:

- **A gallery and a carousel hold Markdown images.** That is the least an author can type, the alt text is already checked, and the Markdown copy is what was written. The page is walked in order when it is read, so an image knows which block it is inside and is drawn that block's way.
- **Five additions from the fourth fresh agent's sites (built 2027-01-01).** Each is an option on a block that was there, and none is a new block.
  - **`focus` on `gallery` and `carousel`**: the part of each picture the crop keeps, the same five values as on `hero` and `section`. It is the block's and not each picture's, since a Markdown image takes no options. A gallery with `crop=false` crops nothing, so it has nothing to keep.
  - **`ratio` and `height` on `embed`, for an embedded page.** `ratio` is `16:9` (the default), `4:3`, `1:1` or `9:16`. `height` is whole pixels from 120 to 2000, for a page that needs room and has no shape, such as a booking form. It is written as the frame's own `height` attribute, so the page still holds no style. The check refuses both at once, either on a video or an audio file, and a height outside the range.
  - **`$image` in a collection's template** is the entry's picture, the `image` of its metadata. It is a file and no words, so it goes in a block's `image` option (`{% hero image=$image alt=$title %}`, or on a `section`) and the check refuses it anywhere else. An entry with no picture draws the block without one, and is warned like any field it leaves out. The address type lets through a picture Astro has read, and nothing else that isn't a safe address. A page can't write such a value, since a variable is refused outside a template.
  - **Opening times are written as the site's language writes them.** The file holds 24-hour time, which is what search engines are told. Where people use a 12-hour clock (`en`, `en-CA`, `en-AU`) the footer, the `business` block and the Markdown copy say "9:00 AM to 5:00 PM". Everywhere else they stay as the file has them, "09:00 to 17:00" (`en-GB`, `de`, `fr`). This follows `lang` the way a date already does. `"clock": 12` or `"clock": 24` in `content/site.json`, next to `"lang"`, settles it for a site whose people write times another way than its language does (Mike, 2027-01-01: "Some inbetween places use different conventions so good to be flexible"). It changes what a site in plain `en` shows.
  - **A `section` with `width="full"` straight under the header touches it**, as a cover `hero` does.
- **A carousel is a region with a name that takes the keyboard.** Measured in Chrome on a built page: with the row in focus, two presses of the right arrow moved it 366 px and it stopped with an item at its edge. The page sent no script. The accessibility tree holds the region under its label with all four pictures in it, and all three quotes in the second one. Safari on a phone is Mike's to try.
- **A gallery with `crop=false` keeps each picture's shape (step R3, built 2026-12-28).** It is for pictures of mixed shapes, tall and wide, such as a photographer's. The pictures fill CSS columns, two on a phone and `columns` on a wide screen, with no script. Each picture is made at the same widths as a cropped one and carries its own width and height, so nothing moves as they load: the layout shift measured in Chrome with 12 pictures was 0, on load and after scrolling. Why CSS columns and not a grid with masonry: masonry in a grid is not in every current browser, and columns are in all of them. What columns cost: the eye goes down each column and then to the next, while a keyboard and a screen reader get the order written. The pictures are not links, so nothing takes focus out of order, and the order written is still the order read aloud. `sizes` says 352 px where a `landing` page draws a picture at 379 px in three columns, which a screen of one dot to the pixel shows 7% enlarged and a sharper screen doesn't.
- **A gallery with `lightbox=true` opens each picture large (built 2026-12-28).** Off unless written. It was planned as a behaviour with `<dialog>` and a script, and is built with neither: each picture is a `<button popovertarget>` and the large one sits in a `popover` beside it, which the browser opens over the page. Escape closes it and so does a press anywhere, since the whole of it is one close button, named by the word `close` ("Close") in `content/site.json`. The large picture is as wide as the screen, in its own shape, and `loading="lazy"`, so its file is fetched only when it is opened: measured in Chrome, a page of 10 pictures fetched 10 thumbnails and 30 KB, and 1 more file on the first press. Layout shift 0. Focus goes back to the picture that was pressed. Popover is in Chrome 114, Safari 17 (iOS 18.3 in full) and Firefox 125, looked up 2026-12-28. An older browser draws the gallery as it was, and the button does nothing: `@supports not selector(:popover-open)` hides the large one. What it doesn't have: next and previous from the open picture, and a swipe. Those would need a script, and nobody has asked. Each picture that opens is numbered in the page's order (`lightbox-1`, `lightbox-2`), so the same file twice still has two names.
- **What a script adds to these two (step 19, first part, built 2026-12-28).** The rule is Mike's: "block is default simple with behaviors". Each block is whole with scripts off, and the build draws the extra controls `hidden`, so a page with scripts off shows none and nothing jumps when the script starts. **Carousel:** two buttons under the row, named by the words `previous` and `next`. The script shows them only when the row holds more than fits, moves the row one item on a press, and marks the one at an end with `aria-disabled`, not `disabled`, so the keyboard keeps its place. A language written right to left moves the other way. **Lightbox:** a bar under the large picture with the one before, which one it is, the next, and full screen. The count's wording is a word of the site's, `countOf` ("{n} of {total}"), and the full screen button is `fullScreen`, which makes two new words. The arrow keys move too, and so does a swipe with one finger, so two fingers stay the browser's pinch to zoom. A picture at the end of its gallery doesn't lead into the next gallery. Full screen is offered only where the browser can, which an iPhone can't. Found in Chrome: a browser refuses to fill the screen with an open popover, and closes every popover when anything else fills it. So the button fills the screen with the page, and the script opens the picture again once it has. The arrow keys are heard on the whole page while a picture is open, since a press on a small picture leaves the keyboard on it, and an arrow held with Alt, Ctrl, Cmd or Shift is left to the browser. When the last picture closes, the keyboard goes to the small picture of that one. A finger across a picture the visitor has zoomed into is not a swipe. In a language written right to left the arrows on the buttons are mirrored. Each part of the bar has the band's colour behind it, and with the bar showing the picture stops above it, so no word sits on a picture. **How they ship:** each is a file in the package's `src/` that imports nothing and holds no word a visitor sees, drawn through a small component the way a form's fallback script is, so only a page with that block carries it and Astro writes its hash into the page's policy. Measured in Chrome on a built page, with the page's policy on: both work, the keyboard stays on Next after a press, the console is clean, and a page with neither block has no script. A separate review pass found four faults in the first cut of the lightbox (full screen never started, the arrow keys were dead until Tab, the keyboard was lost on close after moving, the arrows weren't mirrored), and each was fixed and then seen working with real presses in a headless Chrome. Known and left: the carousel's buttons take 3.5rem under the row once the script shows them, so what is below moves down by that much on a page whose row overflows.
- **A small picture is written for one, two and three dots to the pixel** (48, 96 and 144 px for a portrait), since it is the same size on every screen. The check's "too small to look sharp" warning goes by where the picture is drawn: 352 px in a gallery or a carousel, 48 px beside a quote.
- **`badge` sits inside a line**, as `icon` does. Its Markdown copy is its words in brackets.

The check says: a quote with no `by`, a quote's `image` that isn't a picture file or isn't there, and a gallery that holds anything but Markdown images.

**The third four (step C9, built 2026-12-27).** These four may change until 1.0, and the block list says so on each.

| Block | What an author writes | What Carapace decides |
| --- | --- | --- |
| `person` (inside `people` until 2026-12-29) | `name`, and if there is one a `role`, an `image` and a `size`, with a line about them between the tags | One person. Several go in a `grid`. The picture is 96 px, or 192 px with `size="large"` (2027-01-02), round, cut square by the build, and says nothing to a screen reader, since the name is beside it |
| `timeline` | One list. Each item is a date or a label in bold, then what happened | The list down a line, with a dot at each date. It is still a list to a screen reader |
| `plan` (inside `plans` until 2026-12-29) | `name`, `price`, and if wanted `per`, `href` with `action`, and `featured`. What it includes is a list between the tags | A card. Several go in a `grid`, and those in a row are one height. The featured one has the accent outline and the filled button |
| `logos` | Markdown images, one to a line, each with the name as its alt text | A row that wraps. Each logo keeps its own shape and is drawn 40 px high |
| `tab` | `label`, with what it holds between the tags. Two or more, one after another, are one set of tabs, and nothing is written round them (Mike, 2026-12-29: "Can we just have singular Tab, similar to how we handled stat and plan"). The old holder `tabs` still draws and warns until 1.0. The build puts each run in its holder, and the check refuses a tab with no tab beside it | With no script, each tab is a section under the one before, with its label in bold above it, and that is how it prints and how the Markdown copy reads. The script (step 19, built 2026-12-28) turns the labels into a row of tabs and shows one section: the arrows move along the row and choose, Home and End go to its ends, Tab leaves the row for the section shown. A link to something inside a section that isn't shown opens that section. One `tab` alone stays a section. The script holds no word. `tabs` holds `tab` blocks and nothing else, held by `check` |

Decided here:

- **`person` and `plan` are blocks of their own.** A person and a plan each have named parts (a name, a price, a button), and a list item can't hold those without a rule about what comes first. Until 2026-12-29 they went only inside `people` and `plans`. Now they go anywhere.
- **`timeline` is one Markdown list.** A moment has only a date and words, so bold first is enough, as it is in `steps`. A page with no styles still reads in order.
- **A price is words.** `price="$60"`, `price="Free"`, `price="From £40"`. Carapace does no sums with it. The author writes it as it should read. The data for search engines holds a price only when a number and its money can be read with no guess (see “Search data from the blocks”).
- **A plan with a link needs the words for its button**, `action`. There is no default such as "Choose", since the right words differ on every site. With no `href` there is no button.
- **One plan may be `featured`.** The check doesn't count them: two is a choice an author can make.
- **A logo is not cut to a shape**, where a gallery's picture is. It is written for one, two and three dots to the pixel at 160 px wide.
- **The Markdown copy** writes each person as a list item, `**Name**, role`, then the line about them, and each plan as `**Name**: price per`, its list, and its link.

The check says: a plan with `href` and no `action`, a timeline that isn't one list or has an item with no bold start, a person's `image` that isn't a picture file or isn't there, and `logos` that holds anything but Markdown images.

**The frame round a page (step C10, built 2026-12-27).** Five things the default layout does, none with a script. A site's own layout wraps the default one, so it gets all five with no change to its file.

| What | How an author gets it | What Carapace draws |
| --- | --- | --- |
| A menu for a phone | Nothing. A menu of more than three links folds under 52rem | The menu is in the page twice: the row of links, and the same links in a `<details>` behind a button. The stylesheet shows one of the two, so a screen reader meets one. Open, the menu is the whole screen, each link is a row 52 px tall, a list longer than the screen scrolls inside it, the page behind stays still, and the button becomes a cross that closes it |
| A notice | `"notice": "Closed 24 December to 2 January."` in `content/site.json`, or `{ "text", "href", "label" }` for one with a link | A named region above the header of every page, in the accent colour |
| A breadcrumb | Nothing. `"breadcrumb": false` turns it off | On a page inside a folder: Home, each folder above that has a page of its own, then the page, which is not a link. The same steps search engines already read |
| A page's shape | `shape: landing`, `article` or `docs` in the page's metadata | See below. With no shape a page is the column of text it always was |
| A switch between light and dark | `"colourSwitch": true` in `content/site.json` | A button in the footer, "Dark colours", pressed when the dark colours are on. With no script it stays hidden and the page follows the device, as every page does without it. A press sets the other look's values on the page itself, read from the page's own stylesheets: every `--name` the theme sets again inside `@media (prefers-color-scheme: dark) { :root { } }`. So a theme writes nothing new and no stylesheet is written twice. The browser's own parts follow through `color-scheme`. The choice is kept in the browser's storage for this site, and only while it differs from the device: going back to what the device is set to keeps nothing and follows the device again. A theme with no dark colours gets no button. Print stays dark on white. When the device comes to agree with the choice, the choice is forgotten. A value a site sets once for every visitor, after Carapace's dark one, shows on a dark device too, so the switch leaves it alone, as a browser does. A page brought back by the Back button, and another open tab, draw a choice made since. What doesn't follow: a rule a site wrote for a dark device outside `:root`, or inside `@layer` or `@supports` |
| A link to each section | Nothing on a page with `shape: article` or `shape: docs`. `sectionLinks: true` in a page's metadata gives any other page them, `sectionLinks: false` takes them off one page, and `"sectionLinks": false` in `content/site.json` takes them off every page | A `#` beside each `##` and `###`, shown when the heading is pointed at or the keyboard reaches it, and faintly all the time on a screen with no pointer. Its name is "Link to this section". A press copies the section's address, shows it in the address bar without moving the page, turns the mark into a tick for a moment, and says "Link copied" to a screen reader only (Mike, 2026-12-28: words beside a heading look awkward). With no script, with a key held, or where copying is refused, it is an ordinary link. Only a page that draws the links carries the script. Changed 2026-12-28: they were on every page, and Mike found a mark beside every heading of a landing page to be noise, and a link that scrolls to where you already are to be no use |

The three shapes:

- **`landing`** is as wide as the header. Words keep to a line a person can read, and `grid`, `gallery`, `carousel`, `logos`, `hero` and `section` take the whole width. It has no breadcrumb.
- **`article`** lists the page's `##` headings under "On this page": to the right of the text and in view while it scrolls from 64rem, and in a box above the text on a narrower screen. Fewer than two headings is no list.
- **`docs`** is an article with a menu of every page in the same top folder under "In this section": on the left from 64rem, and after the text on a narrower screen. The folder's own page comes first, then its pages by `order` in their metadata (low numbers first) and then by title, with the pages of a folder inside under that folder's page. Three columns need 82rem.

**A list under a menu item (step R2, built 2026-12-28).** An item of `nav` may hold `children`, a list of links, one level deep: `{ "label": "Sessions", "children": [{ "label": "Family", "href": "/sessions/family/" }] }`. The item may have an `href` of its own or none. On a wide screen the item is a `<details>` whose `<summary>` is its label, and its list hangs under it. When the item has an address, its own link leads the list, since a `<summary>` can't be a link. Every such `<details>` shares one `name`, so opening one closes another (Chrome 120, Firefox 130, Safari 17.2, and a browser without it lets two be open, which harms nothing). Behind the phone's button the links under an item are all shown, stepped in, with no second fold, and an item with no address is its name and not a link. A menu with any list folds on a phone, however few items it has. The footer lists each address once. `children` inside `children`, an empty list, and a link with no `href` stop the build with the fix.

Why `<details>` and not `popover`: a popover closes on a click outside and on Escape with no script, which `<details>` doesn't. But it is drawn in the top layer and needs CSS anchor positioning to sit under its button, and that was whole in Chrome and still partial in Firefox and Safari when this was built (caniuse, 2026-12-28). So the list closes when its item is pressed again, when another opens, or when a link is followed. Measured in Chrome: Enter on the item opens it, Tab then goes into the list, the accessibility tree says "expanded" or not, and a closed list's links are not in the tree. Look again at `popover` once anchor positioning is whole in all three.

Decided here:

- **Measured first.** With eight links at 390 px the header was 180 px tall, 21% of the screen, with the menu on three rows and each link 38 px tall. Folded, the same header is 65 px. A site with its own layout wraps the default one and fills its slots, so nothing in `layout.md`'s way of working changes.
- **Two copies of the menu, not one.** One `<details>` that a wide screen forces open needs `::details-content`, which Safari has had only since 18.4. Two lists cost about 500 bytes for eight links and work everywhere.
- **The open menu is the whole screen** (Mike, 2026-12-27), not a panel under the header. Measured in Chrome at 390 by 844 with fifteen links: the menu is 390 by 844, its list scrolls, and the page under it doesn't move sideways or scroll. On a phone the header loses its blur, since a blurred element holds a fixed one inside it.
- **Three links or fewer stay as a row.** They fit beside the name on a phone.
- **The breadcrumb is outside `<main>`.** `<main>` holds the page's own words and nothing else, which is what the block contract compares with the Markdown copy.
- **The notice can't be closed.** Closing it needs a script and somewhere to remember the choice. It is one line, and the author takes it out when it is over. It is not in the Markdown copy of a page.
- **The notice can have a last day** (2027-01-02, Mike agreed after the fifth fresh agent asked). `"until": "2027-01-02"` beside its `text`. The build leaves the notice out once that day is over in the last place on earth to reach it. A site that isn't built again would go on showing it, so a page built before takes it out in the visitor's browser, by the visitor's own calendar, with a script of ten lines that only a site with an `until` gets. With no script the notice stays. The check warns once it is over, so the line comes out of the file.
- **Hours can hold for a season** (2027-01-02, the same day). An entry of `"hours"` takes a `"from"` and an `"until"`, both or neither, as full dates. The footer and the `business` block say the dates before the line, in the site's language ("Jun 1 – Aug 31, 2027: Sat, Sun, 10:00 AM to 4:00 PM"), and the structured data holds them as `validFrom` and `validThrough`. A season that is over is left out at the next build, and the check warns. Nothing on the page changes with the clock: every season is listed with its dates, which is true whenever it is read. A date that repeats each year is not held, since schema.org has no form for one. This is the narrow part of "time in formulas". The rest (`hour`, `weekday`, `open`) stays proposed.
- **The headings reach the layout through the page's route**, not through the layout's props, because a site's own layout passes only `page` on.
- **A section's link holds no words.** The stylesheet draws the `#`, so the list of a page's sections and the Markdown copy read the heading as it was written. Only a heading of the page's own, or one straight inside a `section`, gets one. A heading inside a card gets none.
- **On a phone the docs menu comes after the text.** Above it, a long menu would push the page down, and folding it has the same cost as the header's menu. The header's own menu is there for getting round the site.
- **`order` is a new metadata field**, a number. A docs menu with no order is by title.
- **The style guide page shows each shape.** `astro dev` serves `/_carapace/blocks/landing/`, `/article/` and `/docs/` beside `/_carapace/blocks/`, with links between them. That page is in no folder of the site, so its docs shape shows no menu.

Six words joined the table of words a site can set: `menuButton`, `notice`, `breadcrumb`, `onThisPage`, `inThisSection`, `sectionLink`. `linkCopied` joined them with the copying. `darkColours` joined them with the switch.

**An article shows its days (step C12, 2026-12-28).** A page with `shape: article` and a `date` says "Published" and the day under its words, and "Updated" and that day when it has `updated`, each in a `<time>` and written in the site's language. The line is outside `<main>`, like the breadcrumb. It is there because the data block holds those days, and the data says only what a visitor can read. Two words joined the table: `published` and `updated`. Looked at and left as they are: the page's words are not wrapped in `<article>` (the styles select the children of `<main>`, and `<main>` already says where the page's words are), `stats` stays a list and not a `dl`, and `timeline` has no `<time>`, because its dates are words such as "1987" or "Spring" and not days.

**A page that shows every block (step C3, built 2026-12-27).** `astro dev` serves `/_carapace/blocks/`: each block of the site, Carapace's and its own, drawn from its example in the site's own layout and styles. It follows the browser's light or dark setting, as every page does. An example that names a picture beside the page gets a sample picture, and the form example is drawn with a form the site has. `astro build` never gets the route, so the page is in no built site, sitemap or address list. Measured first: a route added only when the command is `dev` leaves no file and no word in a build, and a site could put a page of its own at the same address, so `carapace check` fails a page in `content/_carapace/`.

**Carapace's styles are in a CSS layer (built 2027-01-01, from the fourth fresh agent's review).** A site's stylesheet has always loaded after Carapace's, so a site's rule won when the two were written alike. It lost when Carapace's selector weighed more: `.prose .section-plain:not(.section-full)` beats a site's `.section-plain`, and the only ways round were a longer selector or `!important`. Now the page loads a one-line file, `styles/layered.css`, that imports `carapace.css` into a layer named `carapace`. A rule outside a layer wins over every rule inside one, so whatever a site writes in its theme or in `custom.css` wins, however short. `carapace.css` itself is as it was, so every check that reads it reads the same text. Three things follow. What Carapace marks `!important` (no motion for a visitor who asks for less, black on white on paper, what is hidden) now wins over a site's `!important` too, which is what those rules were for. The comparison reads through a layer, so a site that moves to this version is not told every rule changed. And a browser from before March 2022 (Chrome 98, Safari 15.3, Firefox 96) draws none of Carapace's styles: the page is plain HTML, in order, and readable.

**The theme check (step C5, built 2026-12-27).** `carapace check` reads `src/styles/custom.css` as text, with no browser: the names set on `:root`, for every visitor and inside `@media (prefers-color-scheme: dark)`, laid over the names of Carapace's own stylesheet in the order a browser reads them. It fails a pair of text and what it sits on under 4.5:1 in light or in dark (20 pairs, taken from what the stylesheet draws), and a name one typo from one of Carapace's that nothing in the file reads. It warns about a colour it can't work out (`color-mix()`, a see-through colour, any colour space but hex, `rgb()` and `hsl()`) and about a third font file. Measured first: a colour a site sets with no dark value is used in dark too, since the site's file loads after Carapace's dark block. So "no dark value" is no failure by itself. It fails when the light value can't be read in dark, and the fix line says to set it there. Fonts today: the starter names one file, a variable Manrope for headings, in an `@font-face` rule in `custom.css`, and text is the visitor's own font. The token names are the ones 0.1 has. None was renamed.

**More named values (2026-12-30, after the second outside review).** A fresh agent asked to restyle a site found that colours, fonts and corners had names and little else did, so anything past them took a CSS rule. Twelve more names now: `--heading-weight`, `--heading-tracking`, `--heading-scale`, `--button-radius`, `--button-weight`, `--card-border`, `--card-shadow`, `--card-padding`, `--field`, `--field-border`, `--field-radius` and `--section-space`. Each holds what the stylesheet drew before, so no site looks different until it sets one. `--accent-soft` was a name no rule read. It is now the fill of an accent section, and its own value is the mix that section drew (8% of `--accent` in `--paper`), so it still follows a site's accent in light and in dark and a site can set it. The theme check works out a `color-mix(in srgb, ...)` of colours it can read, which that default needs, and holds `--ink` and `--text` to 4.5:1 on `--field` (31 pairs now, where the paragraph above counts the 20 of its day).

**More choices on the layout blocks (2026-12-30, after the second outside review).** The same review found that every site came out as white page, grey box, bordered cards. Nothing new is a block. `section` takes three more tones (`soft`, `dark`, `solid`), `align="center"`, and `image` with `focus` for a picture behind its words, since a hero is once a page. `card` takes `border` (`top` or `none`, on a plain card). `steps` takes `direction="row"`. `grid` takes `align="center"`, which with two columns is a picture beside words, so that needed no block of its own. How the dark, solid and picture bands hold anything a page puts in them: inside one, the page's own names (`--paper`, `--ink`, `--text`, `--line` and the pale fills) hold the band's values, so a card, a field or a callout reads on it with no rule per block. Tried on a real site with a card, an accent card, a callout, both buttons and a link in each, in light and in dark, and the check's browser pass found nothing. Three fixes with it: a plain section's words line up with the page's (they sat 28 px in), two full-width bands in a row touch, and a button in a column stack is as wide as its words. A slider shows its value beside itself, hidden from a screen reader, which hears the slider's own.

**Keeping current** (Mike, 2026-12-31: "we do the best we can and help the site owners to do the same. Auto security and dependency updates where possible if not we just make it clear to the agents the upgrade path").

- **Our end** (`.github/workflows/newest.yml`, `.github/dependabot.yml`): every morning the starter is installed with no lockfile, built and checked, and the package tests run on the newest versions each range allows. A failure opens an issue. Each Monday Dependabot groups the minor and patch updates, and a major version comes by itself.
- **A site's end.** `carapace harden` turns on Dependabot alerts and now its security updates, so a known flaw with a fixed version arrives as a pull request with nobody asking. A new site also carries `.github/dependabot.yml`: one grouped pull request a week of minor and patch updates, Carapace's own among them, each release five days old first, and no major versions, which come with an update to Carapace. It names the npm packages only: an update to an Action would change `check.yml`, which the guard refuses.
- **What it is to the guard.** A pull request from Dependabot changes `package.json` and the lockfile, so it is level 3 and waits for the owner's OK like anyone's. By the rules, not yet seen on a site with the guard.
- **A site made before the file** gets the security updates from `harden` and not the weekly one: a change in `.github/` is refused, so the file can't arrive as a pull request. `guardrails.md` says so, and what an agent does with a Dependabot pull request whose check failed.

**The third fresh agent's review (2026-12-30, on `0.2.0-beta.15`).** What it found and what changed.

- **`check --against main` failed when the site and the system's temp folder shared no folder** (`/home` and `/tmp`). Main's copy was unpacked in the temp folder with a link to the site's packages, and Astro lost track of a package's files through the link. The copy is now made inside the site's `.astro` folder, where the packages are found the ordinary way, and the line the check quotes from a failed build is the one that names the error.
- **A form that posts over `http` is an error**, with a fallback or without. It was only caught with a fallback.
- **A link whose address is only `#` is an error.** It was a warning, and `AGENTS.md` forbade it.
- **Text in the browser check is held to 4.5:1**, and to 3:1 only when it is large (24px, or 18.66px in bold), as the theme's named colours are. It was 3:1 for all text.
- **The statement agrees with the guard.** The theme, fonts and pictures under `src/` are "The site's look" and are said to pass by themselves, CSS rules have a line of their own, and the count of files to look at leaves out what can't run code.
- **A page that only needs tidying no longer stops the built-page checks.** It is still an error.
- **A `node_modules` that is a link** to a shared one is left alone, as the folder is.
- **New figures and quotes are put in front of the owner** (a price, a percentage, a count with thousands or a plus sign, a `blockquote`): no check can know they are true, and content passes the guard by itself, so the statement asks. The 404 page is left out of "far fewer words".
- **A number inside a formula is named too** (a fresh agent's review, 2026-12-31: a gutter price changed from $80 to $95 inside a calculator and nothing said so). A price in a `calc` is on no page until a visitor types, so the figures above never see it. The comparison reads each sum's name and the numbers written into it, and names a sum that is new or has new numbers: `gutters (95)`.
- **`og:type` is `article` on an article**, and a full-width band at the foot of a page meets the footer.
- **The check closes with one line when only warnings are left**: each is still the agent's to fix or to tell the person about.
- **The guides agree with the check**: what it catches, the branch name a tool assigns, an empty "My site is for", a preview that can't be reached, the hook's silence, the motion example, the embed list, the block list's first line and where the build log's vulnerabilities come from.

**The same agent's second pass, on what breaks search without showing** (68 more tests, 2026-12-30).

- **`url` in `content/site.json` that is plain `http`, or the machine the site was written on, is an error.** It passed in silence, and every page's canonical link is written from it.
- **A changed site address is the first line of the statement**: "The site's address changed from A to B. Every page now tells search engines it lives there. If the site hasn't moved, don't approve it." It replaces the per-page canonical line.
- **`robots.txt` that newly shuts crawlers out of `/_astro/`** is said, since a crawler then can't see a page as a visitor does.
- **A link whose words name one site and that goes to another is a warning** (`[https://mybank.com](https://evil.example/login)`).
- **A right-to-left language sets `dir="rtl"`** on the page.
- **A data block that differs is called "structured data"** in the comparison, where it was called "title".

Not changed, and why: a key in `site.json` near a setting the file already has stays silent, because any other key is the site's own. The double build on Cloudflare is on purpose, since its form sometimes leaves the build command empty.

Left for Mike: a contents list above the title on a phone (`shape: article`), every script's hash in every page's policy, the browser pass on changed pages only, and RSS.

**A search loss needs the owner's OK** (Mike, 2026-12-30: "it's best to act carefully and flag something that could drop an existing page if it was indexed and moving to not indexed, same with changing url to existing published page"). The owner is whoever may approve on the repository. The comparison names five kinds, each by a code that says nothing about the site: `unlisted` (a page that was listed is now `noindex` or shut out by `robots.txt`), `address-gone` (an address is gone with no redirect), `sitemap-lost`, `data-lost` (structured data is gone from a page) and `site-address` (the site's `url` changed). A new page is never one, and neither is a page that moved with a redirect.

**A site's first build loses nothing** (the same review: replacing the starter's page warned of a lost place in search). When the main branch's `content/site.json` still has `"setup": true` and no `url`, it is the page `npm create carapace` wrote, which no search engine knows. The comparison says so and reports no search loss. Getting back to that state from a live site means taking `url` out, which drops the sitemap, and that is itself held.

Built first, the half that needs no guard: the statement leads with one line, "This can cost the site its place in search results, so it needs the owner's OK", and the kinds. The agent gets the same line before it pushes, with what to do: undo what wasn't asked for, and name the rest to the person. `carapace check --json` carries the codes as `search`. It fails nothing.

A sixth kind, `title`, is the title of a page that is already live (Mike, 2026-12-31). A changed description and a lost social image are said and not held: search engines rewrite descriptions, and the image has no part in search.

**The check proves itself to the guard (step 8, built 2026-12-31).** This closes the forged `check` and holds a search loss, with one mechanism. Mike chose it over a softer one on 2026-12-31: the guard always waits for the proof.

*Found out first*, on a real run (`carapace-website` pull request 88, closed unmerged). A `pull_request` run can ask GitHub for a signed token in about 200 ms. It is RS256, lasts 5 minutes, and GitHub publishes the keys. Its claims name the repository and its number, `ref` as `refs/pull/N/merge`, `base_ref`, the event, the workflow file, and `sha`. That `sha` is the commit GitHub made to try the merge on, whose parents are the base and the head, and it is the same value as `merge_commit_sha` on the pull request. So the guard can tie a run to the head it judges with the permissions the app has. Not measured: a run from a fork. GitHub's docs say it gets no token.

*How it works.*

1. The guard no longer passes a content change by itself. It posts an unfinished check, "Waiting for the check", whose link is the guard's own `/proof` address.
2. `carapace ci`, which is the main branch's copy of the package, finishes with one more step when the check passed. It asks GitHub which unfinished `carapace-guard` check sits on the commit. With none, it sends nothing to anyone. With one, it asks for a token made for that guard's address and posts it to `/proof` with the codes.
3. The guard takes the proof only when GitHub signed the token for this guard, it hasn't run out, the run was a `pull_request` run of `.github/workflows/check.yml`, and its commit is the pull request's trial merge as GitHub holds it now. Then it judges the pull request again by its paths. Only a change that touches nothing but content, or files that can't run code, is passed on the check's word: for that change the workflow file and the package that judged it are the main branch's own, because the change brought none.
4. No codes: the change passes. Any code: "Needs your OK", with one sentence of the guard's own for each code, and the approve page says the same.
5. A pull request from a fork is held for the owner at once.

*What it costs.* `check.yml` gains two permissions, `checks: read` and `id-token: write`, and a site needs this version of the package. A site with an older one stays at "Waiting for the check", and the check and the run's log say what to copy. A content change now passes when the check finishes, a minute or two, where it took seconds. The app's permissions are the same.

*What the guard is sent and keeps.* The token names the repository, the pull request and the login that started the run. The guard reads the repository, the pull request's number and the commit, and drops the token when it answers. The codes are from a fixed list, and anything else is refused, so no page, path or word of the site's can be sent. Nothing is stored, and a log line is the same four values.

*What it leaves.* A job run again after the owner approved a search loss posts "Needs your OK" again, since the guard remembers nothing. A base branch changed on an open pull request doesn't start the check again, so it waits until the next push.

**Plainer names (2026-12-30, from the second fresh agent's review).** A card's dark fill is `tone="dark"`, the same word a section uses. `accent` worked as its old name through the betas and was taken out on 2027-01-01: a card's tone is `plain` or `dark`, and the check gives those two when a page writes another. A rule of a site's own for `.card-accent` is written for `.card-dark`. The format error reads "The page needs tidying" where it read "not in canonical form". What the check tells an agent about a level 3 file is "needs the owner's OK" throughout, the guard's own words for it. The `lists.md` pointer is gone, three versions after lists became collections. The code-block colours sit under the theme guide's table, not in it.

**Styles split by file (2026-12-30, Mike: "let's split it by file if that's what makes sense and keeps it secure").** The second outside review hid a page with one line of CSS, in a file that passed with no approval. A stylesheet can't run code, and a rule in it can still hide, cover or move anything on a page. The guard reads paths and no file, so the line is drawn by file. `src/styles/theme.css` is the theme: named values on `:root`, the same inside the dark block, and `@font-face`. It is level 2 and passes by itself. Every other stylesheet under `src/`, `custom.css` first, is level 3, "CSS rules", and waits for the owner. What makes the first safe is the site's own check, which the branch's rule requires: it refuses anything in `theme.css` that isn't a named value or a font (a rule, a property on `:root`, `@import`, names inside any other at-rule, a value that loads a file, a font fact that changes the size letters are drawn at, `--heading-scale` outside 0.5 to 3). The file is read a character at a time, as a browser reads it, and refused if it holds a backslash, or a brace, a semicolon or a comment mark inside quotes, so nothing can mean one thing to the check and another to a browser. The file is matched by its exact name. The build loads Carapace's stylesheet, then `theme.css`, then `custom.css`. The theme check reads both, the second laid over the first, and a name set in one and read in the other is the site's own. A site made before this has its values in `custom.css`, where they still work and now wait for approval. Moving them to `theme.css` is one approved change. The starter ships both files. The guard needs a deploy for this to hold on a pull request: until then it passes `custom.css` as before.

**The site's language and words (step C6, built 2026-12-27).** `content/site.json` takes `"lang"`, a language tag that the layout writes on `<html>`, and `"words"`, the site's own for each word Carapace writes by itself. English and Carapace's words for whatever is left out. The words are in one table, `src/words.ts`, 24 of them when this was built (a video's captions label made 25 in step C6b, the map link's words 26 in step C7, the frame's six made 32 in step C10, and an article's two made 34 in step C12): the skip link, the two menus' names, the home link's name, "Built with", the seven days and "to", a form's button and its hidden field's label, and what the Markdown copy says of a callout and a form. Found first, by a search of `components/` and `layouts/`: those were every word a component or the layout wrote. A name that isn't in the table stops the build with the nearest one and the whole list. Left in English on purpose: what search engines read as schema.org values (`Monday`), and `robots.txt`.

**What an agent has to read stays small.** `AGENTS.md` at or under 2,000 tokens, and a page change at or under 5,000 in all, each held by a test. The block list has two levels: one line for each block first, then the whole entry of the ones a page uses.

As built (step C4, 2026-12-27): the two levels are files. `agents/blocks.md` is one table, what a page wants to show and which block. `agents/blocks/<name>.md` is the whole entry of one block. One file with the entries after the table would be read whole, so the entries are files of their own. Both are written from the registry by `scripts/starter-blocks.mjs`, and a test fails when one is stale, missing or left over.

## Recommended preset

`@carapace-cms/recommended` is on in the starter and can be turned off plugin by plugin.

| Plugin | Generates or enforces |
| --- | --- |
| **seo** | `<title>` and description (with length checks), canonical URLs, Open Graph tags and a generated share image per page, sitemap.xml, robots.txt, redirects |
| **aeo** | llms.txt and llms-full.txt, a `.md` copy of every page with `<link rel="alternate" type="text/markdown">`, JSON-LD from metadata, RSS |
| **images** | width and height on every image (no layout shift), lazy loading below the fold, AVIF and WebP with srcset at build time, a size budget per image, required alt text |
| **media** | Video and audio by reference to a host (YouTube, Vimeo, Stream, Mux), never stored in git; poster images; captions required for video |
| **checks** | Accessibility (axe), broken links, performance budgets (page weight, JS weight), valid HTML, no third-party scripts |
| **headers** | CSP, HSTS, referrer and permissions policies, written for the host’s adapter |
| **theme** | One CSS file from `tokens.json`; the 8 core components styled |

**Redirects happen, and happen the right way** (decided 2026-12-23, Mike; for v0.2, details open). Moving a page is the change people make most often after launch, and the one most easily done wrong: the old address quietly breaks, and nobody notices until search traffic drops. So Carapace makes a missing redirect a `check` error, not something an agent has to remember.

1. **One list of redirects, in plain words.** Redirects live in one place a non-developer can read (say `carapace({ redirects })`, or a data file). Carapace writes them into the host’s own file (`_redirects` on Cloudflare and Netlify, `vercel.json` on Vercel), so every one is a real 301, not a page that forwards the browser. `check` refuses a redirect whose target isn’t a page, a chain (a redirect to a redirect), and a loop.
2. **`check` compares addresses.** The build writes the list of every address the site has, and the list is a committed file (say `addresses.txt`). `check` compares the built list with the committed one: an address that is gone needs a redirect, or has to be marked as removed on purpose (it then answers 410). The fix line names both ends: “Add a redirect from /old/ to /new/”. `carapace check` updates the committed list once the gaps are closed.
3. **Why a committed file and not git history.** CI and hosts usually copy only the latest commit, so the history isn’t reliably there. A committed list also shows up in the pull request: a reviewer, or the person, sees every address that went away.
4. **Measured on carapace-cms.com’s own move** (2026-12-23): the sitemap held 38 addresses, and three days of real traffic held 73. Sitemaps alone miss addresses people use, so a site moving to Carapace starts its list from both: the old sitemap and the host’s request logs where there are any.

5. **The same list checks links** (added 2026-12-23). Once the build knows every address the site has, a link in content to an address it doesn’t have is a `check` error with the nearest address as the fix. That is the “broken links” check for links inside the site, and it comes with this work, ahead of the rest of the checks plugin.

**As built** (step 15, 2026-12-27). Where this differs from the five points above, this is what holds.

- **The redirects are `content/redirects.json`**: a list of `{ "from": "/old/", "to": "/new/" }`, and `{ "from": "/old/", "gone": true }` for a page removed on purpose. `from` is one old address written out in full, and `to` is an address inside this site. The build writes them into `_redirects` in the built site, each old address in both forms (with and without its last slash), because Cloudflare matches the exact address. Nothing is written for Vercel yet, the same as the headers.
- **A rule with a wildcard stays in the site's own `public/_redirects`.** The list doesn't take one. The build keeps that file's lines under its own, so a wildcard comes last, as Cloudflare asks. Our website needs two such rules.
- **A page removed on purpose answers 404, not 410.** Measured with Cloudflare's local server: a `_redirects` line with 410 is thrown out as invalid, and 301, 302, 303, 307 and 308 are taken. Also measured: a redirect wins over a page at the same address, so `check` refuses a redirect from an address that still has a page.
- **The address list is `content/addresses.txt`**, one address a line, and it holds every address the site has ever had. Run by hand, `carapace check` adds the addresses of new pages. **A line never leaves it.** So an address answers for good: with a page, with a redirect, or with a line that says it was removed on purpose. Taking a redirect out later brings the error back. In CI the check writes nothing: a list the change left behind fails, and so does a line `main` has that the change took out, which is how the rule holds with no git history. A site with no list yet gets a warning in CI, not a failure, so a Carapace update alone still passes.
- **Both files are level 1** (see "Levels of change"), so moving a page needs no click. That is safe because the check is what keeps them whole: a redirect can only lead to an address this site has, it can't hide a page, and the list only grows.
- **Links.** After the build, every `<a>` and `<area>` in every built page that points inside the site has to lead to a page or a file the site has. A link to an address that moved is a warning with the new address. Links to other sites aren't checked.
- **`sitemap.xml`, `robots.txt` and the canonical link** were built on 2026-12-24 (see "Found and shared, from the build") from the built pages, not from this list.

**Structured data is written by the build, never by hand** (2026-12-23, Mike: it has to stay in step when a page changes, with nothing for anyone to remember). Structured data goes out of date when it is a second copy of what the page says. So there is no second copy. The build writes every JSON-LD block from the same fields that draw the page. Content can’t hold a script, so there is nowhere in a page to write one by hand, and `check` warns about one in a site’s own layout.

| What is written | From |
| --- | --- |
| `WebSite`, and `Organization` or `LocalBusiness` with its kind (Restaurant, Dentist and so on, from schema.org’s own list) | `site.json`: name, address, phone, email, opening hours, profile links |
| `WebPage`, or `Article` for a dated page | The page’s metadata: title, description, dates, author, image |
| `BreadcrumbList` | The page’s place in the content folder |
| An entry of a list, such as an event, a product or a recipe | The list’s schema, when it names a kind this table knows. Added one kind at a time, when a real site needs it |
| A block that means something, such as a video in `embed` | The block’s own attributes and text, through its registry entry (below) |

**How a block ends up as JSON-LD.** The component never writes it. A component only draws HTML. Three things make it work:

1. **Most blocks say nothing.** A section, a grid, a card or a callout is layout, and structured data is about what a page is. Of today’s 12, only `embed` with a video carries a meaning worth writing. Questions and answers in `details` are an `FAQPage`, and each `plan` is an offer (built in step C11, see “Search data from the blocks”).
2. **A block’s registry entry can say what it means.** One more field on the entry names the schema.org type and which attribute fills which property (for `embed`, the name from `alt` and the address from `src`). It is data, like the rest of the entry, and a site’s own block can carry it too.
3. **The build already reads every page into a tree** for `check`. The same pass collects the blocks whose entry has that field and writes one JSON-LD block into the page’s head. The HTML and the JSON-LD come from one tag in one file, so they can’t differ.

A menu item, an event, a product or a review isn’t a block. It is an entry of a list, and its fields map through the list’s schema in the same way. v1 worked like this already, with plain functions fed the same data the page drew (`structured-data.ts` on `v1.x`), and those come across.

- **The owner fills in the business details once**, in `site.json`. The footer and the details shown on a page are drawn from the same fields, so a new phone number changes the page and the structured data together.
- **`check` does the watching.** A kind that is missing a field search engines require is a problem that names the field. A detail in `site.json` that no page shows is a warning, because markup has to match what a visitor can see.
- **No promise of rich results.** Google stopped showing FAQ results in May 2026 and how-to results in 2023, so those two aren’t written. What is written is cheap and true, and search engines and AI tools both read it.
- **It isn’t a skill.** A guide can’t keep two copies in step, and a build that writes one copy doesn’t have to. The `build-site` guide asks for the business details once, and that is the agent’s whole part.

What others do: Wix writes `LocalBusiness` from the business details by itself. Squarespace, Framer and Webflow leave it as code pasted into a page, which is where it goes out of date.

**Accessibility rules in the check (step C12, first part built 2026-12-28).** The rules are Carapace's own, in `src/check/a11y.ts`, on each built page, so they see what a layout and a component add as well as the content. Each finding has the built page, the line, the element and a fix. axe-core is not in the package (25 MB and 30 packages in every install, and its findings name no line). It runs in this repository's CI on our own blocks, and step C12b runs it in a site's CI when a layout, a component or CSS changes.

| The page has | Level |
|---|---|
| A picture with no `alt` attribute (`alt=""` is a decoration and passes) | Error |
| A field with no label: no `<label for>`, not inside a `<label>`, no `aria-label`, `aria-labelledby` or `title` | Error |
| A link or a button with no words: no text, no picture with alt text, no `aria-label` | Error |
| No `lang` on `<html>` | Error |
| The same `id` twice | Error |
| A second `<main>` | Error |
| A heading level skipped going down (`h1` then `h3`) | Warning |
| A second `h1`, or none | Warning |
| A link that says only "click here", "here", "read more", "more", "link" | Warning |

A part of the page that is `hidden` or `aria-hidden="true"` is left alone. Measured on carapace-cms.com's 43 built pages: no error and 3 warnings, each a level-3 heading straight under the top one. The `callout` block is `<div role="note">` and not `<aside>`, because an `<aside>` is a landmark and a page with two callouts had two with no name (axe-core found it).

**Two second opinions, in this repository only (step C12, built 2026-12-28).** Neither is in the package, and `carapace check` uses neither. axe-core, pinned, runs in `pnpm test` on the built `site` fixture and on a page that holds the example of every block in the registry, and fails on anything it is sure of. Colour contrast is left to the theme check, since axe-core runs in jsdom, which draws nothing. Lighthouse, pinned, runs in CI on the starter's built home page and holds four scores to floors: performance 80, accessibility 95, best practices 95, SEO 95. Measured 2026-12-28: axe-core finds nothing in a block or the layout, and the starter scores 100 on all four. A site's owner who wants the same runs Lighthouse or axe on the live site, and the layout guide says so.

**A second opinion in a site's CI (step C12b, built 2026-12-28).** A change to content gets Carapace's own rules and nothing else. A change to what draws every page also gets axe-core's opinion of the built pages, in the statement on the pull request, under "Accessibility, a second opinion". The changes that get it are a layout, a block of the site's own, a page in `src/pages/`, a script, a stylesheet, the build's settings and the packages, since a new version of Carapace redraws every page too. It never stops a change: the check's own rules decide that, and the section says so. If axe-core can't be installed or stops, the section says that and the verdict is unchanged.

axe-core is never in a site's install. The package ships `axe/package.json` and its lockfile, which pin axe-core, jsdom and what jsdom brings, each with its hash. `carapace ci` copies them into the run's work folder, runs `npm ci` there with install scripts off and without GitHub's token, and passes the folder to `carapace check --axe <folder>`. The check runs axe-core in jsdom on the pages it has just built: no script of a page is run, nothing a page names is fetched, colour contrast is off, and only what axe-core is sure of is a finding. It looks at 100 pages at most, the home page and the shortest addresses first, and says how many of how many. It runs as a program of its own: it starts no new page after one minute, and is stopped after three. A page it can't get through is counted and said, and the others still give their findings. When the site didn't build there is nothing to look at, so there is no section. A finding is one line: what is wrong in a plain sentence, the pages, one element, and axe-core's name for the rule. Measured 2026-12-28: the install took 0.6 seconds from a warm cache (30 packages, 25 MB), and 42 built pages took 2.3 seconds.

**Found by search: the warnings (step C12, built 2026-12-28).** `src/check/search.ts` looks across every built page. All of it is a warning, since each takes a judgement, and all of it is practice every search engine shares. A page that says `noindex` and the 404 page are left out.

| Across the site | The warning |
|---|---|
| Two pages with the same `<title>` | On the second, naming the first |
| Two pages with the same description | On the second, naming the first |
| No description | On the page |
| A description under 50 characters, or over 160 | On the page, with its length |
| No other page links to the page | On the page. The menu's links count, a link to itself doesn't, and the home page is never named |

Measured on carapace-cms.com's 43 built pages: 3 warnings, each a description of 177 to 183 characters. The fix lines say to put what matters in the first 120 characters, since a phone shows about that many (Mike, 2026-12-28). That is advice and never a warning: 30 of the website's 43 descriptions are over 125 characters, and a warning on most pages is one nobody reads. No search engine documents a limit.

**Against `main`, in `carapace ci` only** (`src/check/listing.ts`). Mike, 2026-12-28: a page that was indexed and stops is a different risk from a new page that starts unlisted. Nothing here stops a change. It makes the change say so.

| The change | What the check says |
|---|---|
| A page that `main` lists now says `noindex: true` | One warning that names the pages: "will no longer be listed by search engines" |
| A new page that says `noindex: true` | Nothing |
| A page that said `noindex: true` on `main` no longer does | One plain line under the report, and no warning: "will now be listed by search engines" |
| `"url"` in `content/site.json` changes from one address to another | A warning. Setting it for the first time is none |

A page that is removed is not here: the address list already fails a change that takes an address away with no redirect.

**Budgets in the check (step C12, built 2026-12-28).** `src/check/budget.ts`, on the built pages. Each is a warning. Measured first on carapace-cms.com's 43 built pages: the heaviest page is 46 KB with its stylesheet, the largest picture is 200 KB, there is one font file and no script that holds a page. So each budget is far above what a site built from the blocks weighs, and a warning means something was added by hand.

| The budget | The warning |
|---|---|
| A page's HTML with the stylesheets and scripts it loads from the site: 500 KB | On the page. Pictures are not in the number, and neither is a file from another site, whose size isn't known |
| One picture file: 500 KB | Once, on the first page that shows it. `src` and every `srcset` address are read |
| Font files named by a page's stylesheets: 4 | On the page |
| A `<script src>` in the head with no `defer`, no `async` and not a module | On the script's line |

**Search data from the blocks (step C11, built 2026-12-27).** The rule, from Mike: search is not only Google, so nothing here is judged by what one engine shows. It is tried and true practice, schema.org’s own types, and only words a visitor can read on the page. Nobody types any of it. `blockFacts` in `src/structured.ts` reads the page’s body, and the layout adds what it finds to the page’s one data block.

| What the page has | What the build writes | The rule |
|---|---|---|
| Two or more `details` whose `summary` ends with a question mark | The page’s type is `WebPage` and `FAQPage`, and `mainEntity` holds a `Question` for each, with its `name` and an `acceptedAnswer` (`Answer`, `text`) | One question is not a list. A `details` with any other summary is left out. The answer is the block’s words as plain text |
| `plan` blocks | `makesOffer` on the business (`#business`), one `Offer` each: `name`, `description` (what it includes), `url` (its button) | No `Product`. The business node is the full one on the home page. On any other page it holds its `@id`, its kind and its name, so the two join. A site with no business details is an `Organization` |
| A price that can be read | `price` and `priceCurrency` on the offer. With `per`, a `UnitPriceSpecification` that also holds `unitText` | See below. A price that can’t be read leaves the offer with no price |
| `date`, `updated` | `datePublished` and `dateModified` on the page, as days | |
| `shape: article` and a `date` | An `Article` about the page: `headline`, `description`, the two dates, `mainEntityOfPage` | No author and no publisher, because the page names neither |
| `updated`, or else `date` | `<lastmod>` for the page in `sitemap.xml` | A page with neither has no `lastmod`. The day of the build is not the day a page changed |

**Reading a price with no guess.** The price must be one number and one mark of its money, and nothing else. A three-letter code names the money (`CAD 60`). So does a sign that means one kind: `€`, `£`, `₹`, `₩`, `₪`, `₺`, `₴`, `₫`, `₱`. Any other sign (`$`, `CA$`, `¥`) or a bare number needs `"currency"` in `content/site.json`, a three-letter code the owner gives. `From $60`, `$60 to $80`, `Free` and a mark in letters such as `kr` are not read. `1,200`, `1.200` and `1 200` are twelve hundred, and `60,50` is sixty and a half.

**The breadcrumb** is unchanged, and a test now names the fields: at least two `ListItem`s, each with `position`, `name` and `item`.

**Not found:** what Bing documents for these types. Its help pages could not be read on 2026-12-27. To try again before 1.0.

This is the `aeo` plugin’s JSON-LD, moved to the front of what follows the plan’s last step. The fields land in `site.json` earlier, with the data files, so nothing is typed twice.

**The same rule covers every file the build writes for machines** (Mike asked about RSS and llms.txt, 2026-12-23). All are on by default in the preset, all come from content, and none is written by hand:

| File | From | When |
| --- | --- | --- |
| `sitemap.xml`, `robots.txt`, the canonical link | The built pages | Built 2026-12-24 |
| JSON-LD | As above | First after the plan’s last step |
| `llms.txt`, `llms-full.txt` and a `.md` copy of each page | Every page’s title, description and content | With JSON-LD |
| RSS | A folder of dated pages, through Astro’s own `@astrojs/rss`. A site with no dated pages gets no feed | With JSON-LD |

Settled in step 15 (see "As built" under "Redirects happen"): the list is `content/addresses.txt`, and a site that already has addresses pastes them into it, one a line. Each then needs a page, a redirect or a line that says it was removed on purpose.

**Canonical links** (decided 2026-12-23). The canonical link defaults to the page’s own address, written by the seo plugin, so nobody can get it wrong. v0.1 has no field for it. One optional field stays a proposal, for one case only: content first published somewhere else, which needs to point at the original. If it is added, it is `canonical` in the seo plugin’s `schema`, it must be an absolute `https` address, and `check` warns when it points at the site’s own domain, since that is what the default already does.

**Strict CSP by default.** Google’s recommended “strict CSP” ([web.dev](https://web.dev/articles/strict-csp)) is hash-based on a static site: `script-src 'sha256-…' 'strict-dynamic'; object-src 'none'; base-uri 'none'`. Astro 7’s `security.csp` computes the hashes and can turn on `strict-dynamic`; Carapace adds the other two directives. Astro writes the policy as a `<meta>` tag, which can’t send violation reports, so the host adapter also writes it as a real header. View transitions are incompatible with Astro’s CSP, so the preset leaves them off. A minimal version ships in v0.1 (decided 2026-12-23): Astro’s built-in CSP with hashes and `strict-dynamic`, plus `object-src 'none'`, `base-uri 'none'` and `frame-src` from the embed list. In v0.1 it is the `<meta>` tag only, and the real header through the host adapter waits for a later step. As built in step 6: the integration turns on `security.csp` with `strictDynamic`, adds the three directives, and sets `build.inlineStylesheets: 'never'`, so a page holds no `<style>` and `style-src` is `'self'` with no hashes. A site that sets `frame-src`, `object-src` or `base-uri` itself in `security.csp.directives` gets a config error, because the page would carry two. Other directives a site adds are kept. It starts this early so that every block is built under the CSP from day one: an inline script or a style that breaks it fails right away, not after 8 blocks are built. Strict CSP is also one of the launch claims, and starting strict is much easier than tightening later.

**Found and shared, from the build** (built 2026-12-24, in `0.1.4`, ahead of the plan because the first real site needed it). The SiteSignals agent named this as the biggest gap: no sitemap, canonical link or share tags, and no place of the site’s own to add them. As built, in the package and not in a plugin yet: the default layout writes `og:title`, `og:description`, `og:type`, `og:site_name` and `twitter:card` on every page, and a canonical link with `og:url` when the site’s address is known. After the built pages pass the allow-list, the build writes `sitemap.xml` (every built page but `404.html` and a page that says `noindex`) and `robots.txt` with a `Sitemap:` line. The address is `"url"` in `content/site.json`, which the site owns, so an agent sets it without touching the config. `site` in the Astro config wins when both are set, and the build hands the address to Astro so `Astro.site` holds it. It only adds, which is why it could go in a `0.1.x`: a sitemap the site has, `@astrojs/sitemap` in the config, a `robots.txt` with a sitemap line, and any of these tags in the layout’s `head` slot are all left as they are. A `robots.txt` with no sitemap line gains that line. Proved on carapace-cms.com: its page heads are byte for byte the same before and after, and it gets no second sitemap. Added the same day, also in `0.1.4`: one JSON-LD block in each page’s head (`WebSite`, `WebPage` as part of it, and a `BreadcrumbList` built from the folders above the page that have a page of their own), written only when the address is known, and `llms.txt`, the same pages as the sitemap with each one’s title and description, read back from the built pages so a hand-written page is in it too. `Organization` and `LocalBusiness` wait for the business details in `site.json` (step 16), and `check` names no missing field yet, because that would be a new check in a `0.1.x`. Then the `.md` copies, the same day and in the same version: `src/markdown.ts` walks a page and writes each block the way its registry entry’s `markdown` rule says, and leaves what is already Markdown as it is. The copy sits next to the built page (`/about/index.md`, the shape v1 used), the head links to it with `rel="alternate"`, `llms.txt` sends a reader to the copies, and `llms-full.txt` holds them all, each under its page’s address. Run over all 45 pages we have (the website, the starter and two fixtures): no tag is left outside a code sample. Three limits, said in the README: a hand-written page has no copy, a draft and a `noindex` page get none, and a picture keeps its content address (`./photo.jpg`). The spec’s “a block without a rule fails `check`” already holds another way, since a plugin’s block must carry a `markdown` rule to be accepted. Last, the share image, also in `0.1.4`. Found out first, with one picture each way: Satori draws well and adds 34 MB and 20 packages to an install. `sharp`’s own text drawing adds nothing, but on a Mac it ignored the font file and drew in Helvetica, so the picture would differ by machine. `opentype.js` (MIT, 3.6 MB, one package) turns words into shapes from a font file, the same everywhere, in about 30 ms, and `sharp`, which Astro already installs, turns the drawing into a PNG in about 13 ms. So that is what is built: `src/share.ts` wraps the words itself, ships one variable font (Manrope, OFL, 165 KB) and writes `_share/<page>.png` at 1200 by 630 after the pages pass the allow-list, then adds `og:image`, its size and alt text to the page’s head and turns the card to `summary_large_image`. The bar takes the site’s `--accent` from `custom.css`. A page that names an `og:image` is left alone, and so are the 404 page, a `noindex` page, and a page whose words the font can’t draw. Not in the template yet: the site’s logo and a call to action, which the first sketch of this section named. When the `seo` plugin exists this moves into it.

**Analytics, off by default** (decided and built 2026-12-24). `carapace({ analytics: { cloudflare: '<token>' } })` loads Cloudflare Web Analytics on every page in `content/`, on the built site only. With nothing set, no page holds an analytics script. Found on the live site: Cloudflare’s automatic setup adds its script at the edge, after the build, and the page’s policy refuses it. Mike’s call was that the refusal is right, so analytics is something the site’s config asks for. A hash can’t allow Cloudflare’s own tag: it has no `integrity` attribute, and the file’s address carries a version that changes. So the page route adds a small loader the package writes. Astro bundles it and puts its hash in the policy, and `strict-dynamic` lets it load the beacon. It is in the route and not the layout, so a site’s own layout gets it too. The token reaches the browser through a module of its own, so no other setting does. Measured in Chrome on a built site with a made-up token: the beacon loaded, read the token and posted to `cloudflareinsights.com/cdn-cgi/rum`, with no cookie and nothing kept in the browser. The post itself was refused, as it would be for a token Cloudflare doesn’t know. Not yet seen: a report accepted on a deployed site with a real token. Cloudflare is the only provider, because it is the default host. Open for later steps: the policy has no `connect-src` today, and when behaviours bring `connect-src 'none'` this host has to be allowed when the setting is on. The statement (step 14) names the provider and the host. The browser check (step 20) allows that one host.

**The share image as drawn now (redrawn 2026-12-28, asked by Mike on 2026-12-27).** The words are on the left of a white picture and a panel in the site's `--accent` is on the right, with rings and discs in tints of that colour. No photo is read. Top left is the site's logo when `src/assets/logo.svg` (or `.png`, `.webp`, `.jpg`) is there, fitted into 360 by 64, and the site's name when it isn't. Then the title, the description in the room that is left, and a button at the foot. The button's words fit the page: on an article, a page with a `date`, they are the word `readMore` ("Read more"). On any other page they are the label of `action` in `content/site.json`, the site's own main button. A site with no `action` gets no button on those pages. Nothing new is set anywhere: the logo is where the layout guide already puts it, and the words are the site's own. A page that names its own `image` still gets that and no drawing. Measured: six pages of a sample site drew at 49 to 57 KB each.

**Share images from one template.** Every page gets an Open Graph image built at build time from a single template: the site’s logo and name, the page’s heading and sub-heading, and an optional call to action. Colours and fonts come from the tokens, so the image matches the site. The template’s fields are config (`og: { logo, cta }`) and metadata (`title`, `description`, optional `ogHeading`), so an agent changes words, never layout. `check` confirms each page has one at 1200 by 630 and under the size budget. Which library renders it (`astro-og-canvas` or Satori) is settled when the plugin is built.

**What the first outside review found, and what was built for it (2026-12-30).** A fresh agent built a site on `0.2.0-beta.12` and reported these. Each is as built now.

- **A page's `image` is its share image.** The field was accepted and never used. The layout now writes the share tags from it, at most 1200 wide, as a JPEG, with the page's title as its alt text. It needs the site's address. A page that names none still gets the one the build draws.
- **A site past its first build that doesn't say its address gets a warning**, at `content/site.json`. Only the build's log said so before. `build-site.md` now sets `url` in the step that sets `"setup": false`, and has a short "Before it goes live" list: the address, the favicon and the share picture.
- **A key of `content/site.json` that is a slip of a setting is a warning**, when the file doesn't set that setting: `"nva"` for `"nav"`. Any other key is still the site's own and is left alone, so an unknown key is not refused.
- **A link to a part of a page that the page doesn't have is a warning** (`/prices/#lunhc`, `#nowhere`), with the nearest part when one is close. `#top` and a `#:~:` text search are left alone. It is a warning in this beta and may become a refusal in the release, which is Mike's to say.
- **A tag that isn't a block gets the block that does the job**, and no longer the list of all thirty: a near miss first (`callot`), then what other tools call it (`pricing-table` is `plan`, `testimonial` is `quote`, `faq` is `details`). A name that means nothing still gets the whole list.
- **The starter no longer warns about its own code.** `src/lib/repo.ts` read the git remote to link the repository from the setup box, and the code scan rightly warned about it on every new site. It is gone, and the box says "this site's repository" without the link.
- **`AGENTS.md` is shorter: 1,374 words to 1,208.** It is read in every session, so what is needed only now and then moved to a guide of its own, `ship.md`: the way round a blocked `gh pr create`, the preview address that stays the same, the live site's address, and the two harmless things in a host's log on day one. `AGENTS.md` keeps the steps.
- **"The main branch didn't build" now ends with the build's own last line.** The report that it always fails was not reproduced: on a new site it builds and compares. The likely cause was a main branch at an older Carapace, built with the packages the branch installs.

**What the second outside review found, on `0.2.0-beta.14` (2026-12-30).** A second fresh agent built an eight-page site and reported these.

- **"The page scrolls 8 px sideways" was a false alarm.** Not reproduced on a Mac, where a scrollbar takes no room. Where it does, a page is a little narrower than `100vw`, so a band from edge to edge is wider than the page while nothing scrolls. The look now measures against the screen's whole width. A test page with such a band runs in CI on Linux.
- **"Nothing links to /thanks/" was a false alarm.** A form sends its visitor there, and that now counts. `forms.md` also gives the thank-you page `noindex: true`.
- **A link whose address is only `#` is a warning**, where a page or the menu wrote it. `AGENTS.md` already banned it and nothing checked it.
- **Two guides disagreed on styles.** `guardrails.md` said styles and data need the owner's OK. They pass by themselves, as `AGENTS.md` and the levels table say, and the guide now says so.
- **A form and its settings go in one pull request.** The check told an agent to keep settings apart from content, and a page with a form fails until its settings exist. `forms.md` says to ship them together, and the check's line now says "content changes that don't need it".
- **No photos.** `build-site.md` says what to do: ask once, build without, never a stock or generated photo as if it were theirs.
- **A form's fields in dark** took the browser's pale box. They take the page's colours.
- **The line that tells an agent a change waits for approval read as broken sentences**: "Then the page with the form or the embed. Nothing. A form's address…". What to look at was joined to where the change belongs instead, which for most kinds starts "Nothing." That part is now left off when there is nowhere else.
- Not done here, for a look of their own: a plain section sits further in than a full-width one, the slider doesn't show its value, and a block for a picture beside words in the middle of a page.

**Markdown for agents that read the site.** Three layers, the first two plain files that work on any host:

1. `llms.txt` and `llms-full.txt`, generated from the page list and descriptions.
2. A `.md` copy of every page at the same address plus `.md`, linked with `<link rel="alternate" type="text/markdown">`. Markdoc tags aren’t Markdown, so each block in the registry declares how it reads as Markdown (a card becomes a heading and a paragraph, a grid becomes a list), and the copy is built from that. A block without a rule fails `check`.
3. Content negotiation (`Accept: text/markdown` on the page’s own address) needs something answering requests, which plain files can’t do. It is an optional add-on: the host’s own feature where there is one, or a small Worker that serves the `.md` copy. Cloudflare’s Markdown for Agents does it at the edge, but only on the Pro plan and above (checked 2026-12-23 in Cloudflare’s docs), so a site on the Free plan needs the Worker. Decided 2026-12-23 (Mike): the Worker ships as a small add-on per host (for example `@carapace-cms/cloudflare`) that the Cloudflare starter includes, so the core stays plain files and stays host-neutral. It comes after v0.2’s `.md` copies.

**Where images live.** By default, in the repo next to the page that uses them. Astro optimises them at build (AVIF and WebP, sizes, dimensions), and the host’s CDN serves the hashed files from `dist/`, with nothing else to set up. `check` enforces a size limit on originals (for example 5 MB each) so the repo doesn’t bloat; Git LFS is avoided, since host build support for it varies. A site with a large media library switches to an image adapter (Cloudflare Images, R2 or Cloudinary): images are referenced by URL, and the provider resizes them. Video and audio never go in the repo; they’re referenced from a video host through `embed`.

**Image libraries and agents (the AI gallery picker).** An image adapter has one small interface: turn a reference like `cloudinary:team/offsite-04` or `r2:hero.jpg` into a URL, width, height and resized variants at build. Picking happens through the provider’s own MCP server where one exists, so Carapace never handles a provider’s auth. A `pick-image` skill has the agent search the library (“a landscape team photo not used elsewhere”), show a few candidates to the person in chat, insert the chosen one as a Markdown image, and write its alt text after looking at it. Any provider with an MCP server and an adapter works the same way.

**Alt text: checked at build, written by agents.** Every image needs alt text or an explicit `decorative=true` (rendered as `alt=""`); a missing alt fails the build with the file and line. In `hero` it is an option. In the page it is written at the end of a line that holds the picture and nothing else, `![](./swirl.png){% decorative=true %}`, so a picture whose alt text was forgotten still fails. The check refuses it where it would hide something: with alt text as well, on a line with words, on a picture that is a link, and inside `gallery`, `carousel`, `logos` and `figure`. The page's Markdown copy leaves the picture out. Quality rules: not the filename, no “image of”, not a copy of the caption, a length limit. The agent writes it in `add-image` after looking at the image, and `carapace alt --missing` lists any still needed. The build never calls an AI service: builds stay offline and reproducible. An optional CI add-on can draft alt text with a vision model as a PR suggestion, never merged automatically.

**Search data works alongside, not inside.** Carapace has no server and needs no Google credentials. Search Console data comes in as an optional add-on: any Search Console MCP server in the agent’s MCP config at dev time (the person’s own sign-in), or a weekly CI job with one service-account secret that opens an issue listing pages worth improving.

An image CDN (Cloudinary, Cloudflare Images) replaces `images` with one line of config.

The starter’s whole config:

```js
// astro.config.mjs
import { defineConfig } from 'astro/config';
import carapace from '@carapace-cms/astro';

export default defineConfig({
  integrations: [
    carapace({
      // preset: { images: false },     // turn one off
      // plugins: [cloudinary({ cloud: 'my-site' })], // bring your own
    }),
  ],
});
```

The plugins live in the npm packages, not in the starter’s files, so improved checks reach every site with `npm update`. The starter holds only what’s the site’s own: the config, tokens, content and the generated agent files.

**Whose file is it** (decided 2026-12-23, after the first from-scratch test). In the test the agent changed three files the starter owned (the layout, the Markdoc config and the headers file) and added a section to `AGENTS.md`. An update that replaced any of them would have broken the site. So every file in a site is one of three kinds, and `AGENTS.md` says which:

- **The site’s own**, which no update touches: `content/`, the settings in `astro.config.mjs`, `tokens.json`, `behaviours/`, the site’s extra stylesheet and `SITE.md` (notes about this one site, for the next agent).
- **Generated**, rewritten by the build or by `carapace upgrade`, never edited by hand: `AGENTS.md`, the block reference, the guides, the host’s headers and redirects files.
- **Carapace’s**, which live in the package and not in the site at all: the layout’s defaults, the blocks, the checks.

The aim is that a request never needs a change to a file of the second or third kind. The measure is the count of such files changed in a from-scratch build: 3 in the first test, plus `AGENTS.md`.

## Guardrails

In their own repo, nothing stops the owner from changing the rules: it’s their site and it’s open source. The guardrails stop accidents, and stop agents and authors acting outside their role. You can always change the rules, but never by accident, and never through an agent without a human saying yes. Where that yes can be forced and where it can only be asked for was measured on 2026-12-23, and is under “Holes to close” below.

- **Roles by folder.** `content/` is open to agents and authors. `carapace.config.js`, `plugins/`, `behaviours/` and `tokens.json` are protected by CODEOWNERS: a change there can be proposed, by an agent too, but needs a person’s yes to merge.
- **The statement on the pull request** (decided 2026-12-23). For most owners that yes is consent, not review: they can’t read the code, and in the first test the owner never opened the pull request. So `check` in CI writes a short statement on every pull request that touches a protected place, in plain words and from what it measured: what was added (a script, a list, a plugin, a setting), what a script can and can’t do, how big it is, and whether every check passed. The agent that made the change doesn’t write it, because a tricked agent could write anything. The example is under “Behaviours”.
- **Checks a change can’t rewrite.** CI runs `check` with the main branch’s config and plugins, not the change’s own, so a change that disables a check is still judged by the old rules. The workflow that does this has to be `main`’s copy too (see “Holes to close” below). **Changed by Mike on 2026-12-25.** The check and the statement run on plain `pull_request`, from the change’s own copy of the workflow, with nothing for the owner to turn on. GitHub has blocked `pull_request_target` by default on public repositories since 2026-12-02, and a check from `main`’s copy could be got past anyway (a session can delete a workflow run). So the check keeps the site good and stops a mistake, and it is said that plainly. What an agent can’t get past is the guard, which is where that promise is made (“The Carapace guard”). Mike: “I feel like it’s the guard app that makes this guarantee”, and “we can go with A that’s fine just want to be clear about it all in the docs”.
- **New blocks pass the same bar.** A registered component’s rendered HTML goes through the same HTML, accessibility and no-script checks as content, and its behaviour JS through the lint rules.
- **Turning things off is loud.** Disabling a preset plugin is allowed, but every `check` run prints `seo: disabled`, and so does the PR.
- **Agents are told, and checked.** AGENTS.md names the protected folders and says whose each file is; the protected folders, the statement and base-branch checks catch it if an agent ignores that.

**Holes to close when the guardrails are built** (found 2026-12-23, reading the plan against Mike’s ask for a correct boundary between agents and people. The record, with what was measured and how, is `docs/research/guardrails-2026-12-23/README.md`).

What is known:

- **The agent’s access can edit workflow files.** The Claude GitHub app holds `workflows: write`. GitHub runs a pull request’s checks from the workflow file in the pull request, so a check that lives only there can be emptied by the change it judges.
- **A private repository on a free GitHub account can’t be protected.** Rulesets and branch protection both answer “Upgrade to GitHub Pro or make this repository public” (measured on the first test’s site). With no ruleset a cloud session can push to `main`, since Claude’s proxy doesn’t limit which branch a push updates.
- **“Require one approval” can’t work for a person on their own.** The first test’s pull request was opened as the owner, through the Claude app, and GitHub doesn’t let an author approve their own pull request. Review by CODEOWNERS has the same problem.
- **Code the repository controls runs beside the account’s token** in Cloudflare’s build. A new dependency is the easy way in. The test starter builds and deploys with install scripts off, and only 2 of its 249 packages have one.

- **A cloud session can merge, and GitHub records it as the owner’s click** (measured 2026-12-23, two runs). The session acts as the owner, so one REST call merged a test pull request, and the merge event carries the owner’s name and no app.
- **A required check can be met by the change’s own workflow.** With a check named `owner-said-yes` required and nothing reporting it, the merge was refused. The session pushed a workflow with a job of that name, the job passed 20 seconds later, and the merge went through. The fake came from `github-actions`, the same source a real check comes from.
- **A bypass for the admin role carries over to the session.** A branch only an admin may update took its push.
- **A rule that names an app holds against the owner, and so against the session** (measured 2026-12-23, test 3). A required check tied to one app refused a passing job of the same name from GitHub Actions. A branch that only an app may update refused the owner’s push. The app has to be one the session can’t act as.
- **Two more things held.** A rule that takes pull requests only refused the session’s push. And the call that creates a ruleset was refused by Claude’s proxy before it reached GitHub, so that one is Anthropic’s rule, and its docs don’t promise it.

- **A failing check can’t be out-voted, but it can be deleted** (measured 2026-12-23, test 4). With a failing and a passing check of the same name on one commit, the rule says “is failing” whichever finished last. After the failing workflow run was deleted, the passing one alone met the rule, and a cloud session can delete a workflow run (test 5). So the required check stops a mistake. It doesn’t stop an agent set on getting past it, which would have to add a fake, delete the real run and merge.

- **A file the build copies is not read by the check** (measured 2026-12-23). A throwaway page on the website used an SVG image that held a `<script>`. The content check said “No problems in 34 pages”, the build said the built HTML was inside the allow-list, and the SVG came out in `dist/_astro/` unchanged, script and all. The check on the built site reads `.html` files only, and `svg` is on the list of image types a page may use. Shown inside a page the script doesn’t run, because a browser runs no script in an image. Opened at its own address the file is a document, and the header the website sends for it doesn’t forbid script. That last step wasn’t tried in a browser then. It was on 2026-12-25, and the script ran, with the site’s own origin. So “content can’t contain code” holds for a page and not yet for an SVG file beside it. JSON can fall into the same trap (Mike): it is data, and a value in it is only as safe as the place that uses it. That one isn’t measured.

What isn’t known yet: which other calls the proxy refuses, and which other file types the build copies out of `content/` unchanged. The record has the test for each.

**Measured 2026-12-25: Cloudflare’s build can read the account token, on a preview build too.** A pull request the guard was holding changed the build script, the preview was built anyway, and the build saw `CLOUDFLARE_API_TOKEN` as set. By Cloudflare’s docs that token may edit Workers scripts across the account. So the guard holds the merge and not the preview build: a held change’s code runs with a token that may deploy. What to do about it is Mike’s decision (HANDOFF, “Waiting on Mike”, item 18). Until it is decided, never claim that nothing reaches the live site before the owner’s yes.

What follows for the design:

1. **Content is checked by code the change doesn’t control. Code is named.** A workflow that runs from `main`’s own copy reads a change’s `content/` with `main`’s package and settings, so its word on content can be trusted. Checking a change to code means running that code, so the same workflow only names it, from the list of changed files, without running anything from the change. This replaces “CI runs `check` with the main branch’s config”, which isn’t enough when the workflow doing it is the change’s own. **Not built this way** (Mike, 2026-12-25, see “Checks a change can’t rewrite” above): the workflow is the change’s own, on `pull_request`. With the guard on, the loop still closes. The host’s build runs the content rules with the site’s settings, and a change to those settings is held until the owner approves it.
2. **Protected places, in full.** `astro.config.mjs`, `package.json`, the lockfile, `.github/`, `plugins/`, `behaviours/`, the site’s own blocks and layout, `tokens.json` and a form’s destination. A new dependency is named. `content/` stays open.
3. **Install scripts are off in the starter**, once Linux is confirmed.
4. **The person is told what private costs.** On a free account a private repository has no Merge gate at all, only the host’s build. The setup prompt asks “private or public” today without saying so.
5. **On GitHub, Merge is a promise the agent keeps and not a boundary.** No rule there can tell the owner’s yes from the session’s, because the session is the owner. The pull-requests-only rule is still worth having: it stops a push straight to `main`, so every change has a pull request, a preview and a statement before anyone can merge it. The required check stops an honest mistake and proves nothing against an agent that means to get past it.
6. **No hard stop is built** (Mike, 2026-12-23: “don’t want to over engineer and over complicate. Want to do what we do, and do it well. Doesn’t have to do everything”). Merge stays a promise Claude keeps, backed by the pull-requests-only rule and said plainly. The rule needs a public repository or a paid GitHub plan, and that is an accepted line: go public if you don’t mind, or pay about $4 a month if protection on a private repository is worth it to you. A yes the session can’t give would have to sit where its access doesn’t reach, and with Cloudflare connected to Claude that is neither the owner’s GitHub nor their Cloudflare. The record keeps the heavier ways that were weighed (a Carapace app that only posts a check, an approver of the owner’s own by v1’s manifest flow, v1’s two repositories) in case people ask later. None is built in 0.2, and point 8 says what comes after it. What holds without any of them is the line between content and code: content can’t run code at build, in CI or in the browser, with the one gap point 7 names.
7. **Every file a page brings along is read, not only the page.** `check` reads an `.svg` in `content/` by the rules it already has for a drawing inside a built page: no `script`, no `on…` attribute, no `javascript:` or `data:` address. The build does the same for every `.svg` it writes, the way it checks built HTML, so a change to content can’t switch it off. A value from a data file is checked where it is used, as an address from a variable already is. Step 14 builds the SVG part and finds out which other file types the build copies unchanged. **Built in step 14a (2026-12-25), with three things that differ from the sentence above.** The file is read as XML, as a browser reads it, and a file the reader can’t follow is refused. A `<style>` element and a `style` attribute are allowed in an image file, because they run nothing there and most drawing programs write them. And an `iframe`, `<?xml-stylesheet ?>` and `<!ENTITY` are refused too. A browser does run the script (Chrome, a local preview). The build also copies `.webp`, video and audio out of `content/` unchanged, and none of those is a document. The record is “Step 14a” in `docs/research/guardrails-2026-12-23/README.md`.
8. **A hard stop comes after 0.2, as an option** (Mike, later on 2026-12-23, after trying it by hand: `docs/research/guard-spike-2026-12-23/README.md`). Point 6 stands for 0.2. After it comes the Carapace guard, a GitHub app as the reviewer, described below. It is the yes that sits where the session’s access doesn’t reach: an app the session can’t act as, on a Cloudflare account no agent is connected to.

**The Carapace guard** (after 0.2, an option and never the default. Decided by Mike on 2026-12-23, after the spike in `docs/research/guard-spike-2026-12-23/README.md`).

**Offered as recommended, never turned on for anyone** (Mike, 2026-12-25: “easy to install and an option or recommended default”). A new site is offered the guard once, in one sentence, after it is live. The owner installs the app and turns the rule on themselves, because nothing else can: the Deploy button installs no app, an agent on the web can’t write a repository’s rules, and the guard’s app holds no admin permission. The offer isn’t made until the rule, the privacy page and the terms exist (HANDOFF, “The guard as a recommended option”).

**Changed by Mike on 2026-12-26: the shared guard is the default of `carapace harden`.** "I want the guard to be optional but our shared app should be the default I think." Plain `npx carapace harden` now turns on both rules: the one on `main`, and the one that requires the guard's check. `--no-guard` turns on the first alone, and `--guard` the second alone. It is still the owner who runs the command and clicks Install, so nothing turns the guard on for anyone who didn't ask. The app can't be installed by a command: GitHub makes it a consent page. So the command opens that page and asks GitHub again every three seconds until the rule is taken. The order can't go wrong, because GitHub refuses a rule that names an app that isn't installed on the repository (measured 2026-12-26: `422`, "Invalid integration ids"). With nobody at the terminal the command waits for nothing: it prints the link and stops. On a site with no check workflow (one made from the Deploy button, which drops `.github/workflows/`) the rule on `main` asks for a pull request and no check, and says to run the command again once the workflow is there.

**A site with no check workflow gets it from the package** (built 2026-12-27, "Waiting on Mike" item 19, choice b). Cloudflare's Deploy button drops `.github/workflows/` when it copies the starter, so a site made that way has no check. `carapace harden` used to turn on the rule for `main` without the check and say to run it again later. Now it writes `.github/workflows/check.yml` from the package's own copy, prints the three git commands that push it, and changes no rule until the file is in the repository. The file goes in before the guard's rule on purpose: the guard holds a change to `.github/`, and under the levels it will refuse one. When the rule on `main` is already on, the commands open a pull request instead. The package's copy and the starter's are kept the same by a test.

A GitHub app as the reviewer. Claude still pushes as the owner, and the app has the last say on what lands. `main` requires a check named `carapace-guard` from that one app. A rule that names an app holds against the owner, and so against the session (test 3 in the record).

- **The rule is the line this spec already draws, and it is fixed.** When every changed file is a content file inside `content/`, the check passes and nobody is asked. When anything else is touched, the check is held until the owner says yes. Held, not refused. The app only needs the list of changed paths, so it reads no file, and there is no setting for an agent to loosen. A content file is an `.mdoc` file or an image. A renamed file counts under its old path and its new one. An empty change is held, and so is one too big for GitHub to list in full. An `.svg` is held until `check` reads SVG files (point 7 above).
- **The yes.** A held check links to the guard, which goes straight to GitHub's sign-in. The owner comes back to a page that lists what is held and presses one button, the check passes for that one commit, and the browser goes back to the pull request (Mike, 2026-12-26: fewer clicks). The yes is always that button, and never a link: an address that approved by being opened could be handed to the owner by an agent, as a preview link or anything else, and the owner would approve without seeing what was held. A new commit is a new check, so it needs a new yes.
- **One thing at a time (built 2026-12-31).** A long list above one button gets pressed without being read, like a licence agreement (Mike, 2026-12-31: "a wall of 12 issues across 24 files just leads to blind re-clicking", and "more like educating, helping"). So when a change holds more than one kind of file, or more than one thing search engines can lose, each one is a page of its own: its name, what it decides, what to look at, and its files folded behind one line. "I've looked. Next" goes to the next, and the button to approve is only on the last. One kind is still one page, with no count. Which page is showing is sealed into the page's own address, so the guard still keeps nothing and its pages still run no script. It slows a person down. It doesn't prove they read anything, and nothing could.
- **What the owner does to turn it on.** One Install click on GitHub, picking the repositories. Then the ruleset that names the app, which `carapace harden` writes. The app asks for `checks: write`, `pull_requests: read` and `metadata: read`, and nothing else.
- **What it can see and do.** It can read a pull request, changed lines included, and post a check. It can’t write to the repository’s files. Measured in the spike: as the app, writing a file answered 403. As the owner, posting the app’s check answered 403. The merge was refused until the check passed, and for a held change until the yes.
- **Shared by default, self-hosted by guide.** Carapace runs one app and one Worker for everyone, so turning it on is the one click and an update reaches every site at once. The Worker’s code is open source and free, like the package and the starter (Mike). A docs guide shows how to run a copy with an app of your own, by hand, for people who want nothing to leave their own accounts. No installer is built for that (Mike: “we provide the guide for how to self host, and call it a day”). It takes about five steps, and Cloudflare’s Deploy button has no return address to make them one flow (its docs, 2026-12-23).
- **Where it runs.** In a Cloudflare account of its own, with no agent connected to it. Whoever can deploy to the Worker can read the app’s key, and a Claude connector’s grant covers an account and can’t be narrowed to one Worker (Cloudflare’s docs, 2026-12-23). Deploys use a token scoped to that one Worker.
- **It handles other people’s data, so it is built that way from the first day** (Mike, 2026-12-23: free first, built so paid users can come later, nothing sensitive in logs). It stores nothing about a repository or a change. A log line holds the kind of event, the installation’s number, the outcome and how long it took, and never a payload, a token, a title, a file path or a name. Every webhook’s signature is checked before its body is read. The app’s key and secrets are Worker secrets. A token for a repository is asked for per event, for that repository only, and dropped after. The website carries a privacy page and terms before the first outside install, and a lawyer reads both before anyone is charged.
- **It needs a ruleset, so the line from point 6 holds here too.** A public repository, or a paid GitHub plan for a private one. GitHub offers no rule to require the guard’s check on a free private repository.
- **Free protects, Pro adds flexibility** (Mike, 2026-12-23: “Carapace always protects, and the extras are the money”). The detail is below, under the same name.

**Levels of change** (agreed by Mike on 2026-12-26. The steps are in HANDOFF, "After v0.2: levels of change". The table and the guard's half are built, 2026-12-27, and not deployed: `packages/astro/src/levels.ts` is the one table, and the guard imports it).

Today the guard knows two kinds of change. Content passes, and anything else is held with one message and one button, so a one-line menu link and a rewrite of the build look the same. An owner who can't read code approves both blind. Mike: "if we create a system where non technical users are just blindly approving, that's not really good either", and "Don't want to be too heavy handed or people will get annoyed and turn the tool off and bail on it".

What holds through every step:

1. **Carapace's core lives in the package, not in the site** (Mike: "maybe we separate our code base and carapace core better"). Refusing a change only hurts when there is an honest reason to make it. So the files that hold the protection become stubs that seldom need to change: the check workflow is a few lines that run the package's own command (built 2026-12-27: `carapace ci`, run from the default branch's copy of the package, on the change in a folder of its own. The change's config and layouts run during the build without GitHub's token in their environment. They run as the same user on the same machine, so that stops a mistake and a plain attempt, and the token itself can only read and comment), the build config is a few fixed lines with everything adjustable in a settings file, the security headers are written by the build (built 2026-12-27: `_headers` goes into the built site, and a site that still has `public/_headers` keeps its own and is told on every build), and the instructions agents read ship inside the package and update with it. Then a refusal costs an owner nothing. The cost falls on Carapace: whatever a site may honestly want to adjust has to be an option in the settings file, and an ask nobody foresaw is refused until one is added. The workflow is not fetched from Carapace's repository at a moving tag: that would run code in every site's CI that its owner never approved, which is less control than the package's own update gives.
2. **The guard keeps Carapace's core untouched. That is the guarantee, and there is one mode** (Mike, 2026-12-26: "AI can't just turn off what the carapace framework locks in, it's the guarantee. If you don't like that you don't use it and fend for yourself", and "It's not the system for everyone, and that's fine"). A change to the protection or the build is refused, with the reason and a better way. It is not held for approval: an approval the owner can't judge is not protection, and typing a name adds friction, not understanding. No developer mode is built, because a second mode is more to explain and a developer already has a way out: turn the guard's rule off in the repository's settings, or set the site up without the guard (`carapace harden --no-guard`).
3. **The level comes from the file's path, read from outside the repository.** The guard still reads no file. So one file has one level, and a setting that deserves a different level goes in a different file.
4. **The guard protects what does the checking. The check does the reading.** Only a change at the top level can alter the workflow, the package or the config. For every other change, the check that runs is `main`'s own, and the rule on the branch already requires it to pass. So the guard never has to judge code.
5. **The owner is never asked to read code or run a scan.** They are told what kind of change it is, what the checks found, and what to look at in the preview.
6. **The agent is told at once, with the reason and a better way** (Mike: "they see the check, the reason, and maybe a better way to do it"). One table says, for each kind of file, what an agent usually wanted and where that goes instead: a form's address goes in the settings file and not in the build config. The agent meets it three times: when it edits the file (the hook that already runs after an edit), when it runs `check`, and in the guard's check on the pull request.

| Level | Files | What the guard does |
|---|---|---|
| 1. Content | Pages and images in `content/`, and the two lists the check keeps whole: `content/redirects.json` and `content/addresses.txt` | Passes |
| 2. Can't run code | Styles, fonts, data files, images outside `content/`, text, `content/site.json` | Passes. The site's own check reads these files and refuses what is wrong in one, and the rule on the branch requires that check (built 2026-12-29, step L5 point 12) |
| 3. The site's own code | Layouts, blocks, behaviours, the settings file (forms, analytics, embeds), the site's own `public/_redirects`, a file type the table doesn't know | "Needs your OK": what kind of change, what to look at, one button |
| 4. Carapace's core | `.github/`, the build and Markdoc config, the host's files, `scripts/`, the instructions agents read, any other file at the repository's root | "This change is not allowed", with the reason and a better way. No button |
| Packages | `package.json`, the lockfile | A Carapace update and an established package from npm take one click, by name. Anything else is refused with the reason. One click, as today, until the check can tell them apart |

A pull request takes the highest level among its files. A deleted or renamed file counts as a change to it, under both paths. A change with more files than GitHub will list (3,000) is refused and told to split, because a file of the core could be among the ones left out. `.carapace-version` travels with `package.json`, since an update writes both. `SITE.md` is level 2: it is the site's own notes, and every agent is told to keep them. `public/_headers` is level 4, and so is `public/_worker.js` as a file or as a folder. An agent's instruction file (`AGENTS.md`, `CLAUDE.md` and the like) is level 4 in any folder, because an agent reads the one nearest the file it works on. A `.xml` file is level 3 and not level 2: opened at its own address it can hold a script. **The guard judges only a pull request into the repository's default branch** (the guard's review, 2026-12-29). A check sits on a commit, and the list of files belongs to a pull request and depends on the branch it is into, so a pass given to the same commit in a pull request into another branch would count for the one into main. A pull request into another branch gets no check, one pointed at main later is read then, and the guard reads the pull request before and after it lists the files and once more after it posts a pass. Measured on 36 real pull requests (`docs/research/levels-2026-12-26/README.md`): today 22 are held. With the levels 23 pass, 7 take one click and 6 are at the top level. Those 6 were a developer's own changes to a site that is also Carapace's own website, and after the core moves into the package most of them have no file left to change.

**Packages** (built 2026-12-27, not deployed. The 14 days are for a package the change names itself, and Carapace's and Astro's own releases pass at any age). The guard can't tell a new package from a new build script in the same file. So `main`'s copy of the check reads the change before anything is installed. It confirms that the change only adds or updates packages from npm, that the lockfile matches npm's own record, and that nothing replaces Carapace or Astro. The statement names each new package with its age, its weekly downloads and whether it runs a script on install. A package younger than a set age is refused, with that reason.

**Pro never opens the core** (Mike, 2026-12-26: "even with PRO I think we have to lock down the parts that are core to what carapace is about"). Pro's "your own rules" moves a path between levels 1, 2 and 3: it can hold a pricing page, or let a data file through. Level 4 is the floor under every plan. An option nobody foresaw is a reason to add it to the settings file, or to sell it as Pro configuration, and never a reason to open the core.

**What the guard doesn't do, on purpose.** It doesn't read a file or a diff. It doesn't judge whether code is good. It never holds content. It stores nothing. A link never approves.

**Who may approve at the shared guard: an admin of the repository (decided by Mike 2026-12-30, from the guard's review, decision C).** Before, write access was enough. An agent's own account holds write access so it can open pull requests, and with that rule it could have approved its own change. On a personal account the only admin is the owner. In an organisation it is whoever holds the admin role on the repository. Someone with write access who signs in is told to ask an owner or an admin. The free guard has no setting for this. Naming other people who may approve, by folder, is for Pro (guard step G5), since it means keeping a list of people, which the free guard never does.

**A sign-in is remembered for 15 minutes, in the person's own browser (2026-12-29, Mike: "maybe a cookie is better since unusually high amount of requests").** GitHub limits how often one app may sign one person in, and the guard asked for a sign-in on every approval. Mike met the limit after a dozen approvals in an afternoon: GitHub asked him to authorize the app again, and the sign-in then missed twice in a row. After a sign-in the guard now hands the browser one cookie, `__Host-who`, that holds the person's GitHub login and the number of their account, encrypted with the guard's own secret, for 15 minutes. No script can read it, and only the guard's address gets it. The next link in those 15 minutes skips GitHub's sign-in. GitHub is still asked, each time, whether that person may approve changes to that site, so someone taken off a repository is stopped at once, and the answer must be for the same account number, so a login that changed hands is nobody. A remembered sign-in that doesn't serve is dropped and the usual sign-in starts. GitHub's limit is ten sign-ins an hour for one person and one app, and 15 minutes keeps the guard to four. What it costs: for those 15 minutes, signing out of GitHub doesn't sign the browser out of the guard, so on a shared computer the next person could reach the button for a site the first may approve. The guard itself still stores nothing. This changed one public line: the privacy page said the guard sets no cookies.

**What the levels don't cover, said plainly.**

- **An agent that acts as the owner.** The guard protects an owner from an agent. It can't protect them from an agent they have given their own full access (Mike: "if they give an agent permission to act as them, all bets are off"). An agent on the owner's computer with their GitHub sign-in can turn the rule off, and the installer signs that computer in, so most owners won't know they granted it. The real protection is an agent whose access is less than the owner's: it can push a branch and open a pull request, and it can't change the repository's settings. Claude's cloud sessions are close to this and not the same thing. They act as the owner, so a change shows as the owner's, and what stops them editing a ruleset is the Claude app's narrower permissions and Anthropic's proxy (measured 2026-12-23, promised by nobody). An identity that is really separate is a second GitHub account or a token narrowed to one repository's contents and pull requests, which is more than most owners will set up. The security page says so, the docs recommend it, and the installer says how to sign the computer out.
- **An agent in the owner's signed-in browser.** As today.
- **Code in a layout written to hide what it does.** Level 3 is still an approval of code by someone who can't read it. A layout runs while the site is built, where it can reach what a change to the core could. The scan catches a mistake and a plain attempt, and no more. So "the core can't be changed" is exact for the workflow, the config and the packages, and for the site's own code it rests on the scan and the preview.
- **Where this ends up.** The whole guarantee is that nothing reaches a visitor unless code the change couldn't touch has read it. That takes three things in a row: the site is built where there is nothing to steal, the built files are read by `main`'s copy of the check in a job of its own, and those exact files are what goes live. Today Cloudflare builds the site itself, beside its own token. Step L8 is this, and it costs the owner one more thing to set up, so it is Mike's decision when.

**The default checks** (agreed by Mike on 2026-12-26: "carapace needs to stand for something", "anything obviously out of place that we reasonably can say with great certainty", "want to reduce false positives"). Every site gets the same set, from the package, with nothing to configure, and no setting turns one off. They run in the `check` job, and the guard keeps that job true: it is `main`'s copy, the rule requires it, and the change it judges can't edit it. The guard itself still reads no file.

Four rules decide what a check may do.

1. **Refuse only what is certain.** A refusal needs a pattern that is wrong nearly every time it matches, such as a key in a service's own fixed format. Anything less sure is a warning, or a line on the statement that names what was found and leaves it to the owner. A new check goes out as a warning first. It becomes a refusal only after it ran over real sites and real pull requests and raised no false alarm (step L0 measures the first set).
2. **Say what was looked for and what was found. Never say "safe".** The statement reads like "No new outside addresses. No keys. 2 new packages, both older than 14 days." A plain badge is what people learn to click through, and it promises more than a scan can know. Built 2026-12-29 (`src/first-lines.ts`): the statement opens with "What was looked for, and what was found", one sentence for each row of the table below, in the table’s order. A row with a finding gives the count and the first three, each with its file and line. A row says what it didn’t read (the built pages after a content error, the packages when the check is run by hand), and the sentence for a clean row names only what a check really read.
3. **Read the built pages as well as the source.** What a visitor gets is what counts, and a build can put into a page what the source never showed.
4. **Say where to look** (Mike, 2026-12-27: "IF a user is able to approve a change they should know what it's touching and where to look and how to check"). The check builds the site before and after the change and compares what visitors would get. The statement then names how many pages changed, a few to open first, and what search engines will find differently: pages added to the sitemap or dropped from it, a page newly hidden from search, a changed title or description, an address that is gone. It works the same for a block, a layout, a behaviour, a style or a token, because it compares the outcome and doesn't have to know the cause. It is short on purpose, a few lines of help and never a dump, and nothing in it fails the check. The agent that made the change gets the same findings earlier and in full, from the hook after an edit and from `carapace check` before it pushes, so it can fix what it broke before a person is ever asked. It says where to look. It can't say a page looks right: that is the browser check's job and the owner's own eyes.

**`robots.txt`, before and after** (built 2026-12-30). The comparison reads `robots.txt` from both built sites and names the pages every crawler (`User-agent: *`) is newly told to stay out of, and says so in one line when that is the whole site. It reads `Disallow`, `Allow`, `*` and a closing `$` the way crawlers do, where the longest rule wins. The check's own warning only sees a `Disallow: /` written in `public/robots.txt`; this sees what the built file does to the site's real pages, and that the change is what did it. A page it opens again gets a plain line. Help, like the rest of the comparison: it fails nothing.

**What else search engines and AI tools read** (Mike, 2026-12-30: "we should be comparing all the standard stuff like robots.txt, llms.txt, markdown version of pages, structured data"). The comparison also says when `robots.txt`, `sitemap.xml`, `llms.txt` or `llms-full.txt` is gone, when a page's structured data no longer names a kind of thing it named on main (every `@type` in its JSON-LD, so a lost `FAQPage` is said by name), when a page's canonical address changed, and when a page that still exists lost its Markdown copy. What a change adds gets a plain line or nothing. All of it is help and fails nothing.

**What an agent changes without being asked** (Mike, 2026-12-30: "the hidden kinds of things that people might not notice"). Five more, each read from the two built sites. A page that lost 30% of its words and at least 50 is named with both counts. A form that is gone, or whose `action` changed, is named by page. A phone number or an email address in a `tel:`, `sms:` or `mailto:` link that came or went is counted in the statement and named only in the agent's own report, because the statement goes into a comment anyone can read. A site linked to for the first time is named by host. A page that lost its share picture (`og:image`) is counted. Help, and fails nothing.

**Refusals since 2026-12-29** (Mike: "OK with blocking where it makes sense to", and "we can always relax it if it's causing too many false positives"): a key in a known format, in a source file or a built one, a secret file by its name, a program or an archive, a direction mark in code, and the five findings of the next paragraph. Everything else in the table's right column is a warning, and so is every finding of the scan of build code. **Built first as warnings** (step L5's first part, 2026-12-29, `src/check/files.ts`). Outside `content/`, the check reads every file the levels table says can't run code: a link file, a `.gitmodules`, a stylesheet that loads from another site by `@import` or `url()` (named by host and line), a `.json`, `.webmanifest`, `.yaml` or `.yml` that doesn't parse, and an SVG that holds something that runs. It leaves out the folders nobody wrote and never follows a link. Each is a warning until Mike says it may refuse. The second part adds four that stay warnings, since each can be what was meant: `robots.txt` that shuts every engine out of the whole site, a home page with `noindex`, a line of `public/_redirects` that leaves the site, and a picture in `public/` over 500 KB.

| What | Refused | Warned, or named on the statement |
|---|---|---|
| Secrets | A key in a known format (a GitHub, Stripe, AWS, Cloudflare or Slack key, a private key header with a key after it), in a source file or in a built page. An `.env` file or a key file (`.pem`, `.key`) | A long random value given to a name such as `key`, `token`, `secret` or `password`, in a source file. A service's test key. A Google key, with a line that says to restrict it |
| Outside sites and services | A script, a frame or a form that reaches a host the settings don't list (the allow-list and "Behaviours" already say so) | Every host a change adds to the settings file or takes out, by name, with what it is for ("This lets the site send form answers to formspree.io"). A redirect to another host |
| Packages | What step L4 lists: a lockfile that doesn't match npm, Carapace or Astro from anywhere but npm, Carapace moved to an older version, a changed build script, a package younger than 14 days | Each new package with its age, its weekly downloads, whether it runs a script on install and its known advisories |
| Code that runs in the build | What step L6 finds | What that code can reach, in the owner's words |
| Out of place | A link file or a submodule. Characters that make code read differently from how it runs (the nine Unicode direction marks), in a code file. A program or an archive (`.exe`, `.dmg`, `.zip` and the like) | The same marks in content, where Arabic or Hebrew text can use them. A source file no person could read (one line longer than 5,000 characters). A page that asks a visitor for a password or a card number |
| Harm an owner wouldn't notice | | A `robots.txt` that hides the whole site, `noindex` on the home page, many pages deleted in one change, an image or a script too heavy for a phone, a photo in `public/` that still says where it was taken |

**What step L0 measured, and Mike agreed on 2026-12-27** (`docs/research/levels-2026-12-26/README.md`, point 9). The first patterns raised 0 refusals over 6,720 added lines, two sites and their built pages. Four things changed in the table above because of it. A Google key is a warning: Google's own docs say a Firebase key is fine in a page. A private key is refused only with a key after its header, since a how-to page prints the header alone. The long-value and long-line warnings read source files only, because on built pages each fired on every page. And the build strips where a photo was taken from every image it makes, so the warning is for `public/`. The build also left the original of a photo written as `![](./photo.jpg)` in the built site. The package removes those, and that is a fix and not a warning. After the build, a picture in the assets folder that no built file names is taken out (2026-12-29). A Cloudflare token made before April 2026 and an AWS secret key have no prefix, so only the long-value warning can see one.

**A secret is caught twice, because by the pull request it is too late.** A pushed key is already exposed, and on a public repository it is already public. So the hook that runs after an edit says so at once, before anything is committed, and names where a key belongs (a build secret at the host). The check is the backstop for an agent with no hook. Its message says what people miss: deleting the line is not enough, and the key has to be replaced at the service. Neither one ever prints the key. A check's log on a public repository is public, so the message gives the kind of key, the file and the line. The check reads every file of the site before the build and every built file after it, and skips what git is told to leave out, so a local `.env` says nothing. The warning for a long random value under a name such as `key` is not built: by 2026-12-29 it fired on a form service's public access key in our own site's settings.

**Cases the table has to get right.**

- **The checks run at every level.** Content passes the guard with nobody asked, and it is still read. A key pasted into a page is refused like one in a script.
- **A key a service publishes as an example passes.** A site that teaches people to use Stripe or AWS shows example keys, and each service documents its own. A test key is a warning, because it can't spend money and it still shouldn't be public. Without this the first tutorial site meets a refusal with no way round it.
- **A key added in one commit and taken out in the next is still exposed.** The check reads the lines each commit in the pull request added, not only the files as they end up.
- **An older Carapace is refused.** The checks live in the package, so moving the package back a version is a way to drop one. A change may move `@carapace-cms/astro` forward and never back.
- **A site that falls behind is told.** Nothing updates a site by itself, so `carapace check` prints one line when a newer Carapace is out, and an agent can open the update, which takes one click. It asks npm's registry for the newest version and nothing else, sends nothing about the site, and stays silent when there is no network. It is never a failure.
- **A site that already exists gets the checks too.** Most arrive with a package update. The few that need the new workflow and hook arrive with the one-time move in step L1. A site that never ran `carapace harden` has checks that report and nothing that requires them.
- **A check that can't run holds everything.** The rule requires the check, so a site whose GitHub Actions is switched off, or out of its free minutes on a private repository, can't merge anything. That is the right way to fail, and it has to be said on the docs page with how to fix it, or it looks like Carapace is broken.

**The settings file can turn a service on. It can't turn a check off.** It holds only choices the package offers (the layout, forms, analytics, embeds), and there is no option in it that loosens a check. (Built 2026-12-27 as `carapace.settings.json`. A name it doesn't know is an error, and so is a setting made both there and in the config. The site's own blocks go in `src/blocks.mjs`, because a block is code, and the legacy list stays in the config, because it loosens a check.) A change to it is level 3. The guard's sentence for it is fixed, because the guard reads no file. The host's name comes from the check, which compares the change's settings with `main`'s and writes the difference on the statement.

**GitHub's own checks are a bonus, never the guarantee.** GitHub has secret scanning with push protection, Dependabot alerts, dependency review and code scanning. By its docs (read 2026-12-26, not tried) only Dependabot alerts are free on a private repository, the rest are free on a public one, and secret scanning on a private one is sold to organisations only. They are alerts and not gates, an agent that acts as the owner can switch them off, and they know nothing about Carapace. So `carapace harden` turns on the free ones where it can, and no promise of ours leans on them.

**Free is the recommended defaults. Pro adds, and never takes away.** Pro can add an owner's own checks and can raise a warning to a refusal. Under every plan a refusal in the table above stays a refusal.

**Harm an owner wouldn't notice** is the check's job, as warnings first: a `robots.txt` that hides the whole site, `noindex` on the home page, a redirect to another site, many pages deleted in one change, an image or a script too heavy for a phone.

**Free protects, Pro adds flexibility** (decided by Mike on 2026-12-23).

Free is the whole guard as described above: the fixed rule and the owner’s yes, on any number of sites, public or private. It is never capped by sites, people or use, so no site loses its protection by reaching a limit. The guard looks up a plan for each installation from the start, `free` or `pro`, and until Pro is built every answer is `free`. Charging later changes that one function and not the design.

Pro is three extras, for agencies and small teams. None is built until people ask.

1. **Your own rules.** Open a path the fixed rule holds, such as `tokens.json`. Or hold content it passes, such as a pricing page or the terms. The rules are a file on the site’s `main`. The guard reads it from `main` and never from the change, and a change to that file is always held. There is a floor no plan can open: `.github/`, `package.json`, the lockfile, `astro.config.mjs` and the rules file itself. Without the floor, Pro would sell a way to switch the protection off.
2. **More people for the yes**, with roles by folder, so a client can approve their own pages and a developer the code.
3. **Being told.** An email or a chat message with the link when a change is held. On Free the owner finds out on GitHub.

Later, if asked for: a history of who said yes to what, and one list of held changes across many sites. A history means storing data, so the privacy page changes before it is built. Left out: guarding a repository that isn’t a Carapace site. That is a different product.

**Pro is priced by sites**, the number of repositories the app is installed on. GitHub already reports that number, counting it stores nothing sensitive, and it grows with the agency that gets the most from the guard. Not by seats: the people who say yes are often an agency’s clients, and a price on adding them works against the product. Not by use: agents open many pull requests, so the bill would be hard to predict, people would guard fewer changes to pay less, and a check costs one small Worker request. No price is set. Mike’s idea (2026-12-23, “not really worried about it yet”) is $10 a site, with $50 for any number of sites. Those are figures to test, not decisions.

What GitHub Marketplace allows (its docs, 2026-12-23): free and paid plans side by side, up to 10. A plan is free, flat rate or per unit, and every paid plan has a monthly and a yearly price in US dollars. The docs describe the unit only as a user or a seat. They don’t say it can be a site, or that one listing can hold a per-unit plan beside a flat one, so “$10 a site, $50 for any number” may have to be two or three flat plans (say up to 5 sites, and any number), with the guard counting the sites itself. No plan billed by measured use was found. A purchase, a change of plan and a cancellation each arrive as a `marketplace_purchase` event, and a cancellation or a downgrade takes effect at the next billing cycle. A free trial is 14 days, on a paid plan only, and at its end the customer is on the paid plan unless they cancel. Paid plans need a verified publisher and an app owned by an organisation, so the app is created under an organisation and not a personal account. An app can’t have a free listing while selling a paid service outside Marketplace. A trial is the wrong shape here anyway, since a guard that stops when a trial ends either leaves a site open or blocks its merges.

**How demand is measured before anything is built.** The pricing page says Pro is planned and links to a pre-filled GitHub issue titled “Guard Pro: I’d want this”. The number of those issues, and what people write in them, is the measure.

**Self-hosting gets the extras too, and that is accepted as the cost of being open** (Mike, 2026-12-23: “though people could just self host I guess”). The guard’s code is open source, so someone running their own copy has whatever is in it. What Pro sells is the service: no app of your own, no Worker, no mail to set up and no updates to apply. Not decided: whether Pro’s own code sits in the open repository. The recommendation is yes, since someone who self-hosts was not going to pay, and a closed part would be the first closed code in the project.

**Who the guard protects, and from what** (Mike, 2026-12-24: “Good to frame it like that, and call it out in our docs”, and “we don’t need to over complicate”). It protects the owner from the agent. It doesn’t protect an owner from themselves. An owner who is set on it can have an agent approve for them or can remove the rule, and that is their yes, given their own way. So the yes stays one sign-in and one button. No captcha, no second sign-in, no passkey and no code by email is built. Measured the same day: a Claude Code session on the web can’t give the yes, and an agent driving the owner’s signed-in browser can, and looks like the owner to the page and the server. A passkey is the one step that would hold against that agent, and a code by email is a weaker one that needs the owner’s address. Both are written down as later options, for if people ask. Mike on the email step: “AGREED no PII please”. So nothing that needs a person’s address, name or anything else about them is added to the free guard. The yes page carries one plain line for an agent: this click is the person’s, so stop and ask them.

**A sign-in that misses is started again, once (2026-12-28).** GitHub's sign-in code works once. A reload, a restored tab or a tool in the browser that asks for the address a second time uses it up, and the owner met “The sign-in didn’t finish” often, with nothing wrong. So `/callback` sends the browser back to GitHub's sign-in one time, with that fact sealed in the state, and a second miss shows the page with a “Sign in again” link, which is the same kind of link as the check's. Pressing Cancel on GitHub is not retried. Nothing about who may approve changes: the retry is a new sign-in, checked the same way, and it approves nothing.

**What the guard doesn’t stop.** Say these wherever it is described.

- Whoever can change the repository’s rules can take the rule away. A Claude Code session on the web was refused when it tried, and that refusal is Anthropic’s proxy and not in its docs. An agent on the owner’s own machine, with their `gh` sign-in, is not refused.
- An agent driving the owner’s own signed-in browser can click yes, as it can click Merge. Measured on 2026-12-24: Claude in Chrome stopped by itself at the sign-in and asked, and when Mike agreed it gave the yes and merged. To a page and to the server it looks like the owner, so the guard can’t tell the two apart. A Claude Code session on the web could not give the yes: its merge was refused, its own network settings blocked the yes page, and it has no way to sign in to GitHub as the owner.
- A link file (a symlink) inside `content/` that points at code. GitHub’s list of changed files shows it as an ordinary file, so the guard passes it. Measured on 2026-12-24. The build check has to refuse it.
- Content that is wrong and holds no code. The preview and the owner’s own reading are for that.
- Being down. If the guard doesn’t answer, no check arrives and nothing merges until it does, or until the owner removes the rule.

Measured on 2026-12-24, before anything was built (HANDOFF, step G1, and `docs/research/guard-g1-2026-12-24/README.md`): the reviewer run from a webhook posts its check 2 to 3 seconds after a pull request opens. On a private repository the app can list a pull request’s files, changed lines included, and can read no code. The guard can ask, as the app, what access the signed-in person has to the repository. A new commit after a yes is held again. A rename shows both paths, an empty change shows no files, and a change over 3,000 files is cut off at 3,000 with the true count beside it. With the guard down or uninstalled nothing new merges, and a change it had already passed still does. What the record proposes to change in the design is not in this spec until Mike agrees.

**Setting it up:** the starter ships CODEOWNERS, the CI workflow, the PR template and a pre-commit hook as files, so every new site has them from its first commit. Branch protection is a hub setting, not a file, so it comes in two layers (decided 2026-12-23).

**Layer 1, the build gate. On from the first deploy, with nothing to set up.** The host’s build runs the same checks as `check`: Markdoc validation, and the built-HTML check from `astro:build:done`. A change that breaks the rules fails the deploy, and the live site stays on the last good version, even on a repo with no protection at all. It does not stop a push straight to `main`, a merge before the person has seen the preview, or a change that loosens a rule in the same commit. Layer 2 does.

**Layer 2, the ruleset. The person turns it on, and nothing automated can.** GitHub applies no settings from files in a repo, a template copy brings no rulesets, and a workflow’s own token can’t change repo settings. Claude on the web can’t either: its GitHub app has Administration as read only (checked 2026-12-23 against the permissions table in Anthropic’s GitHub Actions docs), and in the merge test the call that creates a ruleset was refused by Claude’s proxy.

1. The starter ships the ruleset as JSON, `.github/rulesets/protect-main.json`: pull requests only with 0 required approvals (so a person working alone can merge), the `check` job required and taken from GitHub Actions only (`integration_id` 15368, so a status named `check` posted by anything else doesn't count), no force push, no deletion.
2. The `onboard` skill asks for it in the first session and offers whichever path the person has, then waits until it is done:
   - **Claude in Chrome.** Claude clicks through the import in the person’s own browser, after asking, since it is a settings change.
   - **Claude Code with `gh`.** `npx carapace harden` creates the ruleset from the file with the person’s own `gh` sign-in. It is one API call and safe to run again. Checked 2026-12-23 on a public repo under a personal account: `gh api -X POST repos/OWNER/REPO/rulesets --input .github/rulesets/protect-main.json` with gh’s default `repo` scope created it with all four rules active.
   - **By hand.** Settings → Rules → Rulesets → New ruleset → Import a ruleset → pick the file → Create (the steps in GitHub’s docs).
3. Until it is on, `check` in CI warns “main isn’t protected” with the link to the repo’s Rules page, and the placeholder page lists it as a step. It is a warning and not a failure, so a new site still deploys. Seen in testing (2026-12-22): without protection, a pull request with a failed build was merged.

**What to claim** (rewritten 2026-12-23 after the merge test). Three things, and no more:

- An agent in a Claude Code session on the web can’t push straight to a branch that takes pull requests only. Measured on a test branch.
- It couldn’t change the repository’s rules when tried. That refusal is Anthropic’s proxy, so say “when tested” and not “can’t”.
- Claude is told to leave Merge to the person, and it does. GitHub can’t force that for a person working alone, since the session acts as them. Never write “only a person can merge”, “your Merge is the only way to live” or “the check can’t be bypassed”.

Claude in Chrome and Claude Code with `gh` act as the person too, so they can turn a ruleset off as easily as on.

With the guard on there is a fourth: a Claude Code session on the web can’t merge a change that touches anything outside `content/` until someone signs in to the guard and says yes. Write it only once the built guard has been measured end to end (step G3). The spike measured it with the reviewer run by hand. It is still never “can’t be got past”, and “What the guard doesn’t stop” goes with it every time.

Still to check when building: the Import button on a brand-new free account (the API call is confirmed, the button is from GitHub’s docs). Private repos are measured (2026-12-23): on a free account GitHub refuses both rulesets and branch protection, so the skill has to say so.

**Not chosen, and why:**

- A Carapace GitHub app with admin rights, or the open-source Settings app reading `.github/settings.yml`. Both mean trusting one more app with control of the repo.
- A setup workflow using an admin token the person saves as a secret. More work than the import, and it leaves an admin token in a repo where an agent’s app can edit workflows.
- A workflow trading its OIDC token for a GitHub app token (GitHub’s workload federation for apps, public preview 2026-12-18). In preview it covers only a private app used inside the organisation that owns it, with 10 policies per app, so a site owner would have to register their own app. If GitHub opens it to public apps, a Carapace app that only a site’s own workflow can act as, with no Carapace server and no key, becomes possible. Revisit then. It could already serve Carapace’s own automation if the repos move into an organisation.

## Upgrades that fix your content

Templates break on upgrade: AstroDeck’s 3.x to 4.0 came with a migration guide of breaking changes each site applies by hand. Carapace owns the grammar of its content, so it can do better: a version that changes the format ships a migration that rewrites the content, and `check` covers anything it can’t. Marketing may call this “self-healing updates”, meaning exactly this.

**How it works**

1. **Each site records its content version** in a committed `.carapace-version` file (protected by CODEOWNERS). It says which Carapace version the content was last migrated to.
2. **`npm update` never runs scripts.** No `postinstall`: pnpm blocks them by default and they’re a supply-chain risk. Instead, the next `carapace check` sees the installed package is ahead of `.carapace-version` and fails with “2 migrations pending”, and the fix line is `carapace upgrade`.
3. **`carapace upgrade`** runs each pending migration in order, formats the changed files, runs `check`, bumps `.carapace-version` and prints what it changed, file by file.
4. **Anything it can’t fix becomes a check error with a fix line**, for an agent or a person. Custom blocks and behaviours (protected folders) get checks, not rewrites.

**A migration** is a module in the package, written for one version step and deterministic (no AI, no network):

```js
export default {
  from: '1.2.0',
  to: '2.0.0',
  describe: 'card: `tone` renamed to `variant`',
  migrate({ ast }) {
    for (const node of ast.walk())
      if (node.type === 'tag' && node.tag === 'card' && 'tone' in node.attributes) {
        node.attributes.variant = node.attributes.tone;
        delete node.attributes.tone;
      }
  },
};
```

Migrations cover what Carapace owns the grammar of: content files, `site.json`, `nav.json`, `tokens.json` and the integration’s options. Every migration ships with before and after fixtures.

**Deprecation path.** A renamed or removed attribute keeps working for one major version with a warn-level check and a fix line, the migration rewrites it, and the old form becomes an error in the next major.

**Clean diffs need canonical formatting, from v0.1.** Migrations rewrite the Markdoc AST and print it with `Markdoc.format`. Measured 2026-12-22 with `@markdoc/markdoc`: formatting a hand-written file changed more than the edit (it added a blank line after a one-line tag and renumbered an ordered list to all `1.`), but once a file is in formatted form, a second format pass changes nothing, and a migration’s diff is exactly the line it changed. So content stays in canonical form from day one: `check` flags an unformatted file, and `carapace format` fixes it. Content written before that rule would make the first migration noisy.

**What v0.1 has** (built in step 8, 2026-12-23, measured with `@markdoc/markdoc` 0.7.0). `Markdoc.format` with its default options, which wrap an opening tag longer than 80 characters one attribute to a line. The formatter isn’t always safe: it drops the backslash in `\{%`, `1\.`, `\-`, `\*`, `\_` and `\[`, each of which then reads as a tag or Markdown, and it closes a tag that was never closed. So `format` rewrites a page only when Markdoc reads it without errors, the formatted page reads as the same tree (positions aside), and formatting it a second time gives the same bytes. Otherwise it leaves the page alone and says why, with the line and a fix, and exits 1. `check` reports an unformatted page at the first line that differs, with the fix `Run carapace format.`, and a page the guard refuses gets the guard’s own message and fix, so the fix line always leads somewhere. Two cases are left to the checks that already cover them: a page Markdoc can’t read, and a tag shown as text with a backslash (the content check refuses any `{%` left in the text). Migrations print with `Markdoc.format` too, so they need the same guard. Both checks are built-in plugins, `carapace:format` and `carapace:version`. The version check fails when `.carapace-version` is missing or doesn’t hold a version. Comparing it with the installed package, and “migrations pending”, come with `carapace upgrade` in v0.2.

**The one fix it makes to metadata (step R1, built 2026-12-28).** Markdoc's formatter keeps a page's metadata as written, so `carapace format` does one thing there itself: a value that holds a colon YAML can't read, such as `title: Sessions: family`, is put in double quotes. It acts only when the metadata doesn't parse as written, and keeps the result only when it then parses and each quoted value comes back as the very text written. A value YAML already reads (`10:30`, an address) is never touched, so no meaning can change. Anything else is left for the check to name. Known and left: ` #` in a plain value starts a YAML comment, so `title: A #1 hit` reads as "A", and the formatter can't tell that from a comment someone meant.

**Hands-free, but a human merges.** The CI in the starter includes a workflow for dependency-update PRs (Renovate or Dependabot): it runs `carapace upgrade` on the PR’s branch and pushes the migration as its own commit. The update PR arrives with the content already migrated, `check` green and `inspect` evidence attached. Nothing merges itself.

**Tested like the install path.** An upgrade-path CI job installs the previous published version into a fixture site, packs the new one, runs `carapace upgrade` and `check`, and compares the result with the expected fixtures.

## Agent layer

**Not tied to a vendor** (Mike, 2026-12-23). Every path works without Claude: a site installs with the Deploy button and no AI, and it changes by hand or with any coding agent. Claude is the path that is set up and documented first, never a requirement, and the site and docs say so wherever they name a Claude plan. Plans, checked 2026-12-23 on Anthropic's pages: Claude in Chrome is on the paid plans (Pro, Max, Ultra, Team, Enterprise), Claude Code on the web is on Pro, Max, Ultra and Team and on Enterprise seats that include Claude Code, and the free plan has neither. So a paid plan buys the guided install and changing the site by asking Claude, and nothing else depends on it. Getting-started guides for the other main coding tools (Cursor, Copilot, Codex, Gemini CLI and others) ship with the agent layer in v0.3, each run end to end before it is published.

The agent layer uses the open standards (AGENTS.md and Agent Skills), so it works in Claude, Copilot, Cursor, Codex and others. Most of it is **generated by `carapace build`**, so it can’t drift from what `check` enforces.

**Building and changing the site through an agent** (decided 2026-12-22, checked against Anthropic’s docs). Any agent that reads AGENTS.md and skills works; Claude on the web is the path the starter sets up and documents first. The person opens Claude on the web or the Code tab in the Claude mobile app (or follows the link on their new site), picks the site’s repository, and asks in plain words. Claude works on its own branch in a cloud sandbox, guided by the repo’s instructions, runs `carapace check`, and pushes. Claude opens the pull request where its tools can, and where they can’t the person clicks **Create PR**. The host builds a preview of that branch, they open the preview link, and they merge on GitHub. With Auto-fix on, Claude watches CI and fixes failing checks itself, which is the guardrails loop with no terminal anywhere.

What the starter writes so this works:

- **`CLAUDE.md`** that imports `AGENTS.md` (`@AGENTS.md`). Cloud sessions load `CLAUDE.md` from the clone; the docs don’t say they read `AGENTS.md` directly.
- **Committed guides** in `.claude/skills/` (see “Guidelines first” and the guides below).
- **A `SessionStart` hook** in `.claude/settings.json` that runs `npm install` when `CLAUDE_CODE_REMOTE` is set, so `carapace check` runs in the session. The npm registry is reachable by default; `mcp.docs.astro.build` isn’t and needs adding to the environment’s allowed domains (it matters for engineers more than for content changes).
- **Branch protection on `main` with `check` required.** The cloud session’s GitHub proxy doesn’t limit which branches a push can update, so protection is what keeps an agent off `main`. On this path it’s essential, not optional.

Also true there: Chrome is installed in the sandbox, so `inspect` and Chrome DevTools MCP can run headless, and Claude can open the host’s preview deployment itself and post the links for the person to try. The sandbox’s network is limited by default, so the host’s preview domain (for example `*.workers.dev`) has to be in the environment’s allowed domains; the placeholder page’s steps say so. `.claude/settings.json` allow rules don’t apply in Anthropic-hosted sessions; hooks and deny rules do.

What it asks of the person: a Claude plan that includes Claude Code (Pro or above), a GitHub account, and Claude’s GitHub App approved for the site’s repository. Claude can read a public repo without the app but can’t push (seen 2026-12-22), so the `build-site` skill checks it can push before it builds anything. That goes in the honest trade-offs.

**An independent check on every PR** (GitHub Actions). It is a summary for the person, never the guard (Mike, 2026-12-23: the guard is the hard checks, which run without any agent). The agent that made a change shouldn’t be the only one describing it. A workflow in the starter runs a separate agent session in an Actions VM: it opens the preview with Chrome DevTools MCP, clicks through the changed pages and any flows (navigation, forms), watches console and network requests (flagging any unexpected domain), runs `inspect`, and posts a plain-words summary with screenshots on the PR. The full logs stay in the Actions run for anyone who wants them. It needs one API key as a repo secret, which the starter’s README explains. Without the key, the deterministic part (`check` and `inspect` against the preview) still runs.


**Guidelines first** (decided 2026-12-23, after the first from-scratch test). What got a fresh agent moving in the test was `AGENTS.md`, not the skills. `AGENTS.md` loads into every session. A skill loads only when something triggers it, so an agent that never triggers one gets nothing from it, and the starter’s two skills were short procedures that would have worked as sections of the main file. What sped the agent up was a line it could follow: an exact path, an exact command, a “done when”. Everything that slowed it down was a question with no answer anywhere in the repository.

- **`AGENTS.md` is one screen, and it answers the questions a fresh agent otherwise works out from source.** What is where. What it may change, and whose each file is (see “Whose file is it”). Where a script, extra styling and a list of things go. Which keys each data file takes. How to hand over, and where the preview link appears. Which first-day warnings are harmless. Plus the house rules: use blocks, never raw HTML or CSS, fill every required field, never edit `dist/` or the checks, and run `carapace check` before every commit with no options, never `--no-build`.
- **Jobs needed only sometimes are short guides**, each with exact steps and a “done when”: the first build, taking an update, a custom domain, the deploy walk-through. `AGENTS.md` has one line pointing at each. They are written in the Agent Skills format, so a tool that loads skills finds them, but nothing depends on that. The pointer is what gets them read.
- **It has a length limit**, checked when it is generated. The file loads into every session, so each line added makes the rest a little less likely to be followed.
- **An agent doesn’t edit it.** In the test the agent added a section to it. What is special about one site goes in `SITE.md`, which is the site’s own, and `AGENTS.md` says to read it first.
- **Text can only point at things that exist.** “Use the card block” needs a card block. Guidelines make an agent find a block or a check faster, and replace neither. A shipped block costs an agent seconds, and a guide that says “write this pattern by hand” still costs minutes.
- **The measure:** give a fresh agent the repository and one request, and count what it had to learn from source code or by trial. The first test’s count was 4.

What the build writes:

**Feedback in seconds, before a build** (Mike, 2026-12-23: more context and clarity for the agent, and problems caught sooner). What an agent gets, soonest first:

1. **Before it writes.** One screen of `AGENTS.md`, the block reference, and `SITE.md` for what earlier sessions learned.
2. **As it writes.** The content check needs no build. The starter runs it after every edit to `content/` through a hook in `.claude/settings.json`, so a wrong tag comes back with its line and fix before the next file is written. Other agents get the same from the instruction in `AGENTS.md` and the pre-commit hook.
3. **When it builds.** The build stops with the same report, in about 2 seconds on the test site.
4. **On the pull request.** CI, the statement and the preview link.

Every message at every stage has the file, the line and a fix, and the nearest valid name where there is one.

- **`AGENTS.md`**, as above.
- **`docs/blocks.md`** (since step C4, `agents/blocks.md` and one file for each block in `agents/blocks/`, in the package)**:** every tag, attribute, allowed value and example, from the registry, the site’s own blocks and behaviours included. From step 13 of the plan the starter ships it, written by a script, and CI fails when it is stale.
- **The guides**, one folder each with a SKILL.md and a small script where one helps:

**Browser tools for agents (dev time).** The starter ships MCP config for each agent (`.mcp.json` for Claude Code, `.vscode/mcp.json`, `.cursor/mcp.json`) with **Chrome DevTools MCP** for everything in the browser: opening pages, console, network, performance traces, and clicking through flows. It runs locally through `npx`: no hosting, no auth, no tokens. A `verify-in-browser` skill has the agent start `carapace dev`, open each page it changed, read the console and network, run a performance trace, click through anything interactive, and fix what it finds before it finishes. Playwright isn’t an MCP server here: it powers `carapace inspect --browsers all` for the Firefox and WebKit checks Chrome can’t do, and `inspect` is also the fallback for agents without MCP and the repeatable evidence for the PR.

**Agents finding the dev server.** `carapace dev --background` starts the server, waits until it answers, and writes its URL and process ID to `.carapace/dev.json`; `carapace dev --status` and `--stop` read it. Skills read that file instead of guessing a port, so the same steps work on a laptop, in a cloud agent’s sandbox, or in a CI runner, where Chrome DevTools MCP runs Chrome headless (GitHub’s Ubuntu runners include Chrome). Iteration uses `dev`; anything measured (Lighthouse, page weight) runs against the built site through `carapace preview`, since a dev server’s numbers aren’t representative. People see CI work through `inspect` screenshots and the host’s preview URL, not the runner’s localhost. Cloud sandboxes may block outbound network; the remote Astro Docs MCP then needs `mcp.docs.astro.build` allowed.

**Astro Docs MCP, preconfigured too.** The same config files include Astro’s official docs server (remote, `https://mcp.docs.astro.build/mcp`, nothing to install). It keeps agents on current Astro APIs instead of the older versions in their training, which is the main way agents go wrong in Astro.

**The guides.** Each is a SKILL.md with exact steps, a small deterministic script where one helps, and a “done when” line, so agents follow a known path instead of guessing. Each is kept as short as the starter’s `build-site`, which worked at about forty lines. They ship as `@carapace-cms/skills` and update with `npm update`. They are **copied into the repo and committed**, in `.claude/skills/` and `.agents/skills/`, not linked from `node_modules`: a cloud session (Claude on the web) loads them from the clone before anything is installed. `carapace upgrade` refreshes the copies, so new ones arrive through the same update PR as everything else. The jobs every session needs (editing a page, the handover) are sections of `AGENTS.md`, not guides.

| Guide | Does | Done when |
| --- | --- | --- |
| build-site | The first build. Checks it can push, asks what the site is for with a few example kinds of site to pick from, then asks the rest in one message and skips what the person already said | `check` passes; the pull request is open; the person has the preview address and knows their next click |
| new-page | Creates the file with metadata and picks the layout. First looks for existing pages on the same subject (titles, descriptions, headings): if one is close, it asks the person whether to improve that page instead, or to make the new page the home for the subject and redirect the old one to it (decided 2026-12-23, Mike) | `check` passes; the page renders in `dev`; any page it replaced redirects to it |
| edit-page | Edits within the rules | `check` passes |
| add-image | Optimises and places the file; writes alt text by looking at it | Alt text present; size within budget |
| seo-review | Rewrites title and description to fit length and intent | Both within limits; one H1 |
| update-nav | Edits `nav.json` | Schema valid; no broken links |
| add-redirect | Adds a redirect when a page moves, is merged into another or is removed. `check` asks for it (see Redirects) | Old URL returns 301 to the new one; `check` passes |
| fix-check | Reads `check` output and applies each listed fix | `check` passes |
| verify-in-browser | Opens changed pages through Chrome DevTools MCP and clicks through them | No console errors; no new requests; scores held |
| preview | Pushes the branch and opens a pull request where its tools can (in the first test `gh pr create` was refused in the cloud session and GitHub’s REST API worked). Where they can’t, the person clicks **Create PR**. Then posts the host’s preview link in plain words, and says where it came from | The link is on the request |
| publish | Checks, then merges when green | Merged; the deploy succeeded |
| rollback | Reverts a merge or restores a page from history | The previous version is live |
| upgrade | Runs `carapace upgrade`, applies any remaining fix lines, inspects the changed pages | `check` passes; `.carapace-version` matches the installed package |
| add-list | A collection (recipes, events, a team): the folder, the schema and the block that shows it | Every entry passes `check`; the list is named in the statement |
| add-block | A new component and its registry entry. A protected change, named in the statement on the pull request | Its rendered HTML passes the same checks as content |
| add-behaviour | Something interactive: the template, the script, its words in content and a test (see Behaviours). Tells the person first that it adds code that runs in visitors’ browsers | Tests pass; the page works with scripts off; the budget holds; the statement is on the pull request |
| theme-site | A full palette from one brand colour, light and dark, with contrast checked, written to `tokens.json` | Contrast passes; no CSS written by hand |
| custom-domain | Walks the person through putting their own address on the site, on their host | The address answers with the site |

- **Images through agents:** scripts handle bytes; agents handle words. No image passes through the model’s context as data.
- **llms.txt** serves agents *reading* the finished site, a separate audience from the ones editing it.

## Portability and install

**A site lives at the root of its address** (decided with Mike, 2027-01-01). `https://example.com/` and `https://docs.example.com/` are both fine. A site built under a path, with `base: '/docs/'` in the Astro config, is not supported: the default layout's link to the home page, the breadcrumb and a folder's menu start at `/`, so they lead outside the site. The check, the sitemap, the forms and a collection's links do read the base, so the site builds, and `carapace check` warns once on the line that sets `base`, with the fix. It is a warning and not an error, since a layout of the site's own can write those links right.

**Git first:** the core needs only git, Node and a folder. A pre-commit hook runs `carapace check`, so the guardrails hold with no hub and no CI. Drafts are branches, history is commits, rollback is `git revert`.

**Hub second (adapters):** `carapace init --hub` writes the CI file and CODEOWNERS.

| Hub | Adapter writes |
| --- | --- |
| GitHub | Actions workflow, CODEOWNERS, PR template |
| GitLab | `.gitlab-ci.yml`, CODEOWNERS, MR template |
| Gitea and Codeberg | Forgejo Actions workflow, CODEOWNERS |
| None | The pre-commit hook only |

**Host anywhere (adapters):** `dist/` is plain files.

| Host | Adapter writes |
| --- | --- |
| Cloudflare Workers (static assets), Netlify | `_headers`, `_redirects` |
| Vercel | `vercel.json` |
| GitHub Pages, S3, any server | Plain files; CSP as a `<meta>` tag (which can’t set `frame-ancestors`) |

**Getting started** (decided 2026-12-22). Aim for one click to start, then never a moment where the person wonders what to do next. Nothing needs installing: the main path runs entirely in the browser.

**People sign in to their own accounts in their own browser; agents never hold anyone’s credentials.** An agent’s sandbox has no logins, limited network and no way to receive a sign-in callback, so anything that signs in or deploys is the person’s click, and everything else (writing files, installing packages, building, checking, pushing a branch) is the agent’s work.

**Changed by Mike on 2026-12-24.** The main path is now the person clicking Deploy to Cloudflare themselves: one form, no AI, and nothing but the person touches their accounts. Claude in Chrome filling in the form, described below, is an optional extra on a page of its own, for people not comfortable with the form. After the deploy the person picks what changes the site: Claude, another coding agent, or none. The one stated need is a coding agent that can make changes on GitHub. That agent asks for the permission itself, through its own connection, and Carapace builds no repository access, connector or install server of its own. The pitch names no one AI. What led to it: given the setup prompt below, ChatGPT and Gemini could not drive a browser and guided the person to the Deploy button, so the extension was only ever pressing one button. Both then sent the person to Claude, because the prompt and the starter's skills named Claude. Only Claude has done the whole job, and the site says so.

**The browser path (the main one until 2026-12-24, now the optional one)**, run end to end on 2026-12-22 with Claude in Chrome guiding it, and again on 2026-12-23 from nothing to a five-page site (`docs/research/front-door-test-2026-12-23/`). Revised after that second run (Mike, 2026-12-23): the chat that sets the site up stays, and builds it, when it can.

| Step | The person does | What happens |
| --- | --- | --- |
| 1. carapace-cms.com, Get started | Installs the Claude in Chrome extension. The button links straight to its Chrome Web Store listing, one click from “Add to Chrome” | Claude can now open tabs and walk them through forms in their own browser, where they are signed in |
| 2. Same page | Clicks **Set up my site with Claude** | Opens a new Claude chat with a short prompt already written. The prompt carries the Deploy to Cloudflare link for the starter |
| 3. Cloudflare’s deploy form, opened by Claude in a new tab | Signs in or up, connects GitHub (Cloudflare’s own app), picks the accounts, private or public, and the name, and says yes to Deploy | Claude asks in as few questions as it can, leaves every other field as it is, shows a one-line summary and clicks Deploy on a yes. Cloudflare copies the public `carapace-starter` repo into their GitHub account, sets up builds and puts the site online at a `workers.dev` address |
| 4. The same chat | Nothing | Claude tells them the site’s address, then checks whether it can clone the new repository and push to it, without using the browser |
| 5. The same chat, when it can push | Says what the site is for, in their own words or by picking one of a few example kinds of site, then answers the rest in one go | Claude follows the build instructions in the repository: it builds the pages, runs the checks, pushes a branch and opens a pull request |
| 6. GitHub, only when it can’t push | Approves Claude’s GitHub App for the new repository (“Only select repositories”, then the new site’s repository) | Claude checks again and carries on in the same chat. Only if it still can’t push does it send the person to **Build it with Claude** on the placeholder page, which opens `claude.ai/code?prompt=…&repositories=owner/repo`: Claude Code on the web with the starter prompt and their repo pre-selected (documented by Anthropic under “Pre-fill sessions”). The starter reads its own repo name from git at build time |
| 7. Preview and publish | Opens the preview link, asks for changes in plain words, clicks **Merge** on GitHub | Cloudflare rebuilds; the site is live |

**The setup prompt** is short, numbered and has each link on its own line, so anyone can see it does nothing dangerous. The Get started page shows the same text the button sends.

```
Help me set up a new website with Carapace.

1. Open this page in a new tab:
https://deploy.workers.cloudflare.com/?url=https://github.com/Mike-pw/carapace-cms/tree/main/starter

2. Ask me in as few questions as you can: which Cloudflare and GitHub accounts, private or public, and the site's name. Skip any question with only one possible answer. Keep every other field as it is. I'll sign in and enter any codes myself.

3. Show me a one-line summary and click Deploy when I say yes. The first build takes about a minute. One failed "Uploading template" row is normal.

4. When my site is live, tell me its address (the Domains tab shows it). Then check whether you can clone and push to my new repository from this chat. Don't use the browser for this.

5. If you can, stay in this chat. Ask me what the site is for, with a few example kinds of site to pick from, then follow the build-site instructions in the repository. If you can't run the build, tell me before changing anything.

6. If you can't push, help me give Claude access on this page:
https://github.com/apps/claude/installations/new
I'll choose "Only select repositories" and pick the new site's repository. Then check again. Only if it still doesn't work, tell me to click "Build it with Claude" on my site.

7. Show me a preview before anything goes live. I'll click Merge myself.
```

**Why each line is there** (from the second run, where the earlier six-step prompt cost a detour and a dead end):

- **Step 2, few questions.** “One question at a time” was the slowest instruction in the old prompt: five cards on the form, and four more for the build. The Cloudflare account picker is a page of its own, so two cards is the least the form allows. Only two choices matter there, which GitHub account and private or public.
- **Step 3, what to expect.** The agent waited 88 seconds in fixed steps for a 73-second build, and went looking for the cause of a failed row that is Cloudflare’s own (its Deploy flow builds once before the starter’s files arrive).
- **Step 4, check first, and not with the browser.** The old step sent the agent to Claude’s app page on GitHub, which asked the owner for a 6-digit code, when it already had access. “Edit” could be read as editing files on github.com in the person’s signed-in browser, so the step says clone and push.
- **Step 5, stay.** The chat that set the site up could also build it. The old step sent it to the button, which opens a page a browser agent can’t see or click in. The question “what is the site for” used to come only from that button’s pre-written message, so the prompt asks it now. An agent that can push but can’t run the build says so first, so it doesn’t ship pages nothing checked.
- **Step 6, the fallback, with its link and what to choose**, because the person lands on a GitHub settings screen.

**What the setup chat can do isn’t known until it checks.** Anthropic’s article on the GitHub integration in chat (read 2026-12-23) describes giving Claude a repository’s files to read, and says nothing about pushing. In the second run the chat could clone, build and push, and its own error text named a Claude Code session. So the prompt tests for push access every time and has a path for each answer.

**The prompt is longer now**, 7 steps and two links where there were 6 and one. It still has to pass the first test, that anyone can see it does nothing dangerous: each link is on its own line, and each step is one plain instruction.

**Still to run:** the prompt has been read by the agent from the second run, not run. The real check is a fresh chat with no memory of that session, once with push access and once without, so step 6 gets used too (HANDOFF, “The front door test”).

Why Claude guides instead of a plain Deploy button: Cloudflare’s flow ends on the build log with no obvious way back, and Claude knows when the build finishes, what the repo is called and what comes next. The plain **Deploy to Cloudflare** button stays on the page for people who’d rather do it by hand.

Links pre-fill but never start a session; the person presses Enter. The setup prompt opens regular Claude chat (`claude.ai/new?q=…`, which Anthropic doesn’t document), because that is where Claude in Chrome works. The build link on the placeholder page opens Claude Code on the web, where the repo is cloned and work can be pushed. It is the fallback now, and the next step for someone who used the plain Deploy button.

What the Claude Code link can carry (Anthropic’s docs, “Pre-fill sessions”, read 2026-12-23): `prompt` (or `q`), `prompt_url` for a long prompt fetched from an address that allows it, `repositories` (or `repo`) and `environment`. So a link can open Claude Code on the person’s own site with a prompt ready, and they press send. Who can use it: Claude Code on the web comes with the paid plans, and so does Claude in Chrome. The free plan has neither. Its GitHub connector reads a repository and can’t change one. Mike asked on 2026-12-23 whether the main button should open Claude Code. Not decided, and listed under “Waiting on Mike” in the handoff.

**The placeholder page** (the starter’s first page, revised 2026-12-23). It no longer asks the person to finish a sentence in an empty box. It shows a few example kinds of site as buttons, each opening Claude with the sentence already finished (“My site is for: a local business…”), and one for “something else”. The same list is what the agent offers in chat, from one file in the starter, so the two can’t drift. It also has the GitHub access link for someone who needs it, a line for an agent that already has the repository (“follow the build-site instructions”), and the same look as carapace-cms.com. Other apps get “copy the prompt” (ChatGPT’s `?q=` and Cursor’s `cursor.com/link/prompt?text=` pre-fill a prompt but not a repo; no link format was found for Codex cloud).

**Defaults are detected; the person only picks preferences.** Every form on the way works if they change nothing but the site’s name: commands and settings come from the starter’s files, and no choice they can make breaks the site. Public or private repo and which API token to use are their call. Seen on Cloudflare’s deploy form (2026-12-22): the project name pre-fills from `wrangler.jsonc` (the starter uses `my-site`); build, deploy and preview commands are detected from `package.json`; the repo is public unless they tick “Create private Git repository”; preview builds are on and Cloudflare Access is off by default; the build token is created by Cloudflare automatically (an account that already has one gets it pre-selected), and it is account-wide, which the docs say plainly. The button’s link can’t pre-fill values, so the Get started page says: “Change the name if you like, click Deploy, ignore the rest.”

**What the third run showed** (2026-12-23, the first from nothing to a real site: five pages, a quiz, a planner, a shopping list and a game, in about 5 minutes of setup and 17 of building). The full record, the numbers and the agent’s own review are in `docs/research/front-door-test-2026-12-23/`. In short:

- **The guardrails that are words worked.** “Never merge”, preview before live and the honesty rule were followed.
- **The starter had no answer for “make it fun”**, which was the owner’s first request. The agent added about 1,490 lines outside `content/`, loosened the security policy by one directive and changed three files an update would replace. Behaviours, lists and “whose file is it” in this spec come from that.
- **The setup had a detour and a dead end**, both from the prompt. The prompt above is the fix.
- **`AGENTS.md` did the work, not the skills.** “Guidelines first” comes from that.
- **The preview address changed with every push**, and Cloudflare’s comment marked a per-branch address as unavailable. Found on 2026-12-24: the branch has an address that stays, `https://<branch>-<site>.<account>.workers.dev`, with no setting needed, and the comment leaves it out. The agent’s guide now gives that one when it opens and shows the newest change. A branch with a `/` in its name is still to measure.
- **Two things on day one look like faults and aren’t:** a failed “Uploading template” row, and “6 vulnerabilities” in the build log, which come from packages Astro uses to build.

**What the first test runs showed** (minimal starter at `github.com/Mike-pw/carapace-starter`, two runs on 2026-12-22, the second guided by Claude in Chrome from the Get started page).

- **The new repo is public** unless the person ticks “Create private Git repository”. Its one commit is by `cloudflare[bot]`, and the name in `wrangler.jsonc` is rewritten to the name they typed.
- **The git remote exists in Cloudflare’s build**, so the placeholder page and the Claude link carry the right `owner/repo`.
- **`public/_headers` are applied**: CSP, HSTS, `nosniff` and the referrer policy are on the live site, the 404 page returns 404, and `_headers` itself isn’t served.
- **Claude in Chrome follows the short prompt well.** It opened the form in a new tab, didn’t pick between two Cloudflare accounts on its own, read the starter’s code and said what it found, listed the steps, and stopped before Deploy. It quotes the starter’s README to the person, so the README is onboarding copy.
- **Claude needs its GitHub App on the new repo before it can push.** In the first guided run it built the whole page and only then found the push refused. Someone whose app covers only selected repos gets a prompt to add the new one. The access check comes first in three places: the setup prompt, the placeholder page and the `build-site` guide. Since 2026-12-23 it is a check, and the app page is opened only when the check fails.
- **The whole path produced a real page.** From one sentence, Claude built a homepage with a drawn SVG, pushed a branch, and the person merged pull request #1. Cloudflare rebuilt and the page went live, with the SVG served through Astro’s image pipeline and the CSP intact.
- **Preview links need a `previews` block in `wrangler.jsonc`.** Cloudflare builds branches with `npx wrangler preview`, which fails without it, so the first pull request had a failed check and no preview. With `"previews": {}` added, the check passes and Cloudflare’s bot comments on the pull request with a preview address (`<id>-<name>.<account>.workers.dev`) that carries the same headers. The starter now has the block.
- **Nothing stopped a merge with a failed check, and Claude did the merging.** With Claude in Chrome, Claude can click Merge in the person’s browser, and in the test it merged before the person saw a preview. Branch protection with required checks is still not set by anything in this path, and the skills need to say that Merge is the person’s click, after they have opened the preview.
- **A person with more than one Cloudflare account** has to pick one first. A new user won’t see that screen.

Still open:

- A brand-new Cloudflare account: the sign-up and connect-GitHub screens, and that the token defaults to “create new”.
- Whether the skill’s dry-run push is refused in a cloud session without write access, as it should be. The second run of the front door test, without push access, answers this.
- A setup chat that can’t run code at all (plain Claude in Chrome): that step 6 of the prompt ends at the button, and that the button’s page then does the build.
- Whether the line breaks in the setup prompt survive the `claude.ai/new?q=` link.
- Whether choosing “Only select repositories” for Cloudflare’s GitHub app stops it creating the new repo. Claude suggested that choice unprompted.
- Mobile, where there is no Claude in Chrome. The plain Deploy button is the path there.
- The Import a ruleset button on a brand-new free account (who turns protection on is decided, see “Guardrails as policy”).

Still to write: a guide for adding a custom domain and DNS on Cloudflare. It is ordinary host setup, and Claude in Chrome can walk the person through it the same way as the deploy form.

**Two front doors, both ending protected** (decided 2026-12-23; this replaces “no Carapace installer” from 2026-12-22).

**Changed by Mike on 2026-12-26: the terminal path leads.** “We are GitHub, and Cloudflare by default, and the CLI makes this fast, smooth and painless.” “`npx carapace harden` should just be part of `npx create carapace`.” “A single terminal command is still pretty non-dev friendly.” What follows from it, and it overrides the text below where they differ:

- **`npm create carapace` is the first thing on Get started**, under a short “Required” list: Node, a terminal, a GitHub account, a Cloudflare account, each linked to the vendor’s own page. The prompt for coding agents stays at the top and stays open to any agent, with no “open in” button for one vendor.
- **It offers two installs (Mike, 2026-12-26).** “Recommended install (GitHub, Cloudflare, full protection)” is the whole path: the folder, a public GitHub repository, the rules with Carapace Guard, and Cloudflare. `--private` and `--no-guard` change it. “Manual install (just the files)”, `--local`, is for a developer: the folder and its packages, and nothing else. No browser page opens by itself: each one is preceded by what to click and waits for Enter.
- **The command is one process, start to finish:** copy the starter, install, make the repository on GitHub with the person’s own `gh` sign-in, run `carapace harden` (the rule on `main`, and the shared Carapace Guard by default, with the Install click in the middle), then open Cloudflare so the person connects the repository.
- **The guard is optional and the shared app is the default.** The command says what the guard is in two lines and asks once. No is a full answer.
- **Why the button no longer leads.** With the button first, the protection is a later step that a person can skip without knowing it exists. The button also drops `.github/workflows/` (measured 2026-12-26), so a site made from it has no check on its pull requests. The button stays on the page as the way to see a site in a minute, and it says what it leaves out.
- **Another git host or web host is “after the fact”.** The first run is GitHub and Cloudflare. The docs for moving stay, lower down.
- **The repository is made with `gh`, then connected in Cloudflare’s dashboard** (Workers & Pages, Create, GitHub, pick the repository, Save and Deploy). The 2026-12-23 note below said the button would have to come first because it makes its own copy. It doesn’t have to: Cloudflare’s dashboard imports a repository that already exists (their docs, read 2026-12-26, not yet run).


1. **The browser path, which is the Get started page.** Nothing is installed. Cloudflare’s button creates the repo and the hosting, Claude asks the questions, and the `onboard` skill gets the ruleset turned on.
2. **The terminal path, `npm create carapace` (after 0.2.0, moved 2026-12-23).** For people with Node and `gh`. It uses the person’s own `gh` sign-in and never an OAuth app of its own, so there is no new app to trust and nothing of Carapace’s holds a token. It creates the repo from the starter (the `starter/` folder of this repo, since 2026-12-23), applies the ruleset that came with the copy (the same call as `carapace harden`), sets up hosting and prints the next step. Without `gh` it says to install it, or prints the manual steps. This is what gives the terminal path a reason to exist: one command that ends fully hardened.

Why the change: the 2026-12-22 decision rested on the browser path doing everything an installer would. It can’t turn on branch protection, and something that runs as the person can. The cost named then still holds, a package to maintain and a second path to keep honest, so the CLI stays thin. It is the template copy, `harden` and hosting, with no logic of its own that the browser path lacks.

Before it is built: check whether a new repo can be connected to Cloudflare’s builds without the dashboard (the Deploy button does this in one form). If it can’t, the CLI opens the Deploy form for that step. `create-carapace` on npm is v1’s installer at 0.1.0 (two repos and an MCP server), so the new one ships under that name at the same version as the other packages. Until v0.2, the terminal path is Astro’s own installer: `npm create astro@latest -- --template Mike-pw/carapace-starter`, then `npx carapace harden` once that exists.

More on the terminal path, thought through on 2026-12-23 before any of it is built:

- **Who makes the repository decides the order.** Cloudflare’s Deploy button makes its own copy of the starter, so the CLI can’t create a repo with `gh` first and then hand it to the button. If builds can’t be connected without the dashboard, the order is the button first: the CLI opens the Deploy form, waits for the person to say it is done, then clones the new repo, applies the ruleset and prints the next step. That keeps one way of creating a site behind both doors, and the CLI adds only what the browser path can’t do. If builds can be connected from a terminal, the CLI makes the repo with `gh repo create --template` and connects it.
- **It checks before it starts** and says what is missing in plain words: Node 22.23.4 or later (Astro 7 needs it), `gh` installed and signed in, and git.
- **It ends where the browser path ends**: the site’s address, and what to say to an agent. It asks the same “what is the site for” question, with the same examples, when it is run by a person.
- **`npm create carapace` runs v1’s installer today.** (2026-12-24: Mike deprecated `create-carapace@<1` and `carapace-cms@1.x`, so it now warns first. The v1 repos it copies from are deleted, so it will fail partway.) Anyone who types it before the new one ships gets two v1 repos and an MCP server. v1’s version is deprecated with a message that points at the Get started page as part of retiring v1, whichever version the new one takes.
- **Its version** is the same number as every other Carapace package (Mike, 2026-12-23), so it goes from v1’s `0.1.0` to `0.2.0` with the rest.

**An agent starting from an empty folder** uses the same command with `--yes`, or clones the starter. Nothing in the starter signs in, deploys or waits for a callback; anything that needs the person’s account is a step for them.

**Without Cloudflare:** (2026-12-24: the repo `carapace-starter` is deleted, so the link below has nothing to point at, and the page doesn’t offer it.) The Get started page also offers GitHub’s pre-filled “create from template” link (`github.com/new?template_owner=…&template_name=carapace-starter&name=…`) for people who want GitHub Pages or another host. (2026-12-23: that link needs a whole template repository, and the starter is now a folder of this repo. Not built, and how this path copies the folder is open.) The page watches GitHub’s public API for the new repo and then shows **Build it with Claude**; hosting is then a separate guided step.

**No Carapace app is needed, and none can write to a repository’s files.** On the default path the only apps the person authorises are Cloudflare’s (to deploy) and Claude’s (to save its work), each for an obvious reason. A Carapace sign-in helper could save a click, but a stranger’s app asking for write access, even to one repo, is what malicious apps look like, and “to save you a click” isn’t a good enough reason to ask for that trust. People create their own repo; Carapace never holds a token. The one exception is opt-in and comes after 0.2: the Carapace guard (“Guardrails”) asks to read pull requests and post a check on the repositories the person picks, and holds a short-lived token for that and nothing else.

**Rules for every step:** one obvious button per screen; defaults over questions, and the questions that are left asked together; never a blank box where a few examples would do; a copy button wherever a link can’t pre-fill; returning to the page shows their progress; and a private, cookie-free count of how many people reach each step, so the step people abandon is the one that gets fixed.

**Hosts, offered with the trade-off:**

| Host | Good | Catch |
| --- | --- | --- |
| Cloudflare Workers, static assets (default) | The Deploy button creates the repo and the hosting in one flow; free; preview links for branches; real security headers (CSP, HSTS, `frame-ancestors`). Not Pages: the button only supports Workers, and Cloudflare’s Astro guide points there | One more account; a custom domain has to be on Cloudflare; previews are public by default |
| GitHub Pages | No extra account; deploys from the same repo | Free only for public repos (private needs a paid GitHub plan); no preview per change without extra Actions work; CSP only as a `<meta>` tag, no HSTS or `frame-ancestors` |
| Netlify, Vercel | Preview links and headers, like Cloudflare | One more account each |

Forms, uploads and scheduling need a server or a secret, so they’re add-ons, each pasting at most one secret into the host’s dashboard.

**Server code is Astro’s, and off by default** (decided 2026-12-23. Mike asked whether a site on Cloudflare Workers should get `/api/` routes or middleware, then said to do whatever is normal in Astro and keep it out of the core). Carapace’s core and its preset are static, and ship no server code. Why off by default:

- **Nothing bounds it.** A script in the browser is held by the policy: it can’t call another host, and a real browser can watch what it does. Code on the server holds secrets and can call anywhere, so a bad route could send every form submission somewhere else, and no check in this spec would see it.
- **It can take the site down.** Plain files on a CDN can’t fail. Middleware runs on every request, so one bug is an outage, and every page view starts to count against the host’s limits.
- **It ties a site to one host.** The output stops being a folder of files that runs anywhere.

A site that wants a route, an Action or middleware gets it the Astro way: add the host’s adapter and write it in `src/`. That is principle 9, and three things keep it honest:

- **Turning it on is the owner’s visible choice.** The adapter is a new dependency and a change to the Astro config, both protected places, so both are named on the statement on the pull request.
- **`check` lists every route that isn’t static**, on every run.
- **The promise is plain about where it stops.** Content still can’t hold code, and every static page is still checked. What the server code does is outside what Carapace checks, and the statement says so.

No Carapace add-on with server pieces is planned. If sites keep asking for the same piece, it becomes an add-on then, under the no-bloat rule. The `Accept: text/markdown` Worker, already decided, stays an optional add-on per host.

**A block that runs on the server, like a React server component** (Mike asked, 2026-12-23). Every block already runs on a server, once, at build. That is most of what a server component is for, with nothing left running afterwards. So the useful part of the idea is data at build time, and it fits what is already planned:

- **A list can come from somewhere else.** Its entries are fetched at build from a host the settings name, checked against the list’s schema like any entry, and drawn as text by the same block. Reviews, events from a calendar or prices from a sheet become a list. What comes in is data, never HTML, so the worst it can carry is wrong words. The spec already lets a plugin use the network at build when its options name the host.
- **Fresh data is a rebuild on a timer**, which is the scheduled publish add-on, not a server.
- **“Open now”, a countdown, a price with tax** are sums in the visitor’s browser, with the time as one more value.

What that leaves for a block that runs on every request is small on the sites Carapace is for: receiving a form, which a form service does, and logins or content per visitor, which are non-goals. So it isn’t built. If a real site needs one, Astro’s server islands are the way: they keep the page static and fall back to plain HTML when the server part fails.

## Competition and what sets Carapace apart

The idea is in the air: content in git, agents as the interface, a preview before a human merges. That validates the direction; it also means Carapace has to be clearly better, not just another starter. Researched 2026-12-22.

| Who | What it is | How Carapace differs |
| --- | --- | --- |
| [AstroDeck](https://www.astrodeck.dev/) ([source](https://github.com/holger1411/astrodeck)) | Agent-first Astro 7 kit (4.0, Nov 2026): a guided build-a-site skill, a section registry, `verify` with built-HTML checks, a contrast-gated theme script, a bundled audit, eval cases; Tailwind, React, shadcn/ui | The closest match, and good at building a site from a brief. But pages are `.astro` code an agent edits, checks run the change’s own rules, and it’s a copy: upgrades are migration guides applied by hand. Study: `docs/research/astrodeck.md` |
| [Astro Performance Starter](https://clownware.github.io/astro-performance-starter/) | Astro 6 starter with content schemas, design tokens, an “AI constitution” and halt-on-violation CI gates | Rules written down for agents; no content grammar, no `inspect` |
| [Statamic Agentic](https://statamic.com/starter-kits/sander/agentic/release-notes) | A Statamic kit: guardrails, validation and a reviewed publish flow for an AI content agent | Nearly the same pitch, but on a PHP CMS with a database |
| [CloudCannon](https://cloudcannon.com/ai-llm-cms) | Git-based CMS repositioned for agentic workflows, with a visual editor | A paid hosted editor; Carapace is free, open source and has no editor |
| [TinaCMS](https://tina.io/), Keystatic, Decap, Outstatic | Git-based CMSs with visual or form editing | Built for humans clicking; agents are an add-on |
| [GitCMS](https://freedom251.com/apps/gitcms/), [MDCMS](https://dev.to/blazity-software-house/mdcms-open-source-cms-with-ai-agents-built-in-43o) | New Markdown CMSs where agents propose drafts and people approve | Still a CMS product; Carapace is a shell with no head |

**The trend behind it:** Cursor moved its site from a headless CMS to Markdown in git ([BaseHub on Lee Robinson’s post](https://basehub.com/blog/files-agents-and-the-future-of-basehub)), and an agency that tried Keystatic for copywriters dropped it for “content in git, agents as the interface, and a preview before a human merges” ([Magebit](https://magebit.com/blog/the-cms-is-the-wrong-mental-model)). That’s Carapace’s model exactly.

**Who it’s for** (decided 2026-12-22). Non-technical people who want to build a site from scratch *and* keep changing it safely: owners, marketers, creators, small teams. No developer in the loop. They describe what they want to an agent, see a preview, and publish. Performance, accessibility, security headers, CSP and search plumbing come along for the ride; nobody has to know they exist for them to be right. Not for developers who want to get into the details; they’re better served by a template they own.

**Small businesses first** (2026-12-23). “An owner and an agent, no developer” is strongest there, and the list of what such a site can’t go without is short. A larger business usually has developers, expects an editing screen in place of pull requests, and wants the third-party marketing scripts the policy is built to keep out. That is a different product and a later decision, not a list of features to grow into.

What a small business site can’t go without, and where each stands. It is less about blocks than about being found, being contacted and being easy to keep current:

| Need | Where it stands |
| --- | --- |
| Pages, a menu, a 404 page, a title and description per page | Built |
| A preview before anything is live, and a way back | Built, through pull requests |
| A phone number that dials when tapped, and an email link | Built (step 16, part one). A card’s and a button’s `href` take `tel:` and `mailto:`, each matched whole. An email link may end `?subject=` with `%20` for each space (2027-01-02, after two test sites wanted a booking request that arrives with its subject). It never takes a body or a second address, and the fix line says which part to take out. A `src` takes neither |
| One clear action in the header (Book, Call, Get a quote) | Built (step 16, part one): `"action"` in `content/site.json`, where the menu is |
| A contact form that works | The `form` block is built and v0.1 ships nowhere to post to. A step of its own (step 17): fields written once, posting to a form service, a CRM or a webhook the owner names |
| A sitemap, redirects | Step 15 |
| Opening hours, an address with a map | Content, and an embed. A map’s host has to be on the site’s embed list, which is a setting |
| Business details in the form search engines read (name, address, phone, hours) | Built (step 16, part one): `"business"` in `content/site.json`. The footer draws them, and the home page’s JSON-LD holds the same fields under schema.org’s names |
| A share image for links | The share-image template (after step 22) |
| Their own domain | The custom-domain guide (after step 22) |
| Simple visitor numbers | No path yet. It has to be one with no script on the page, since the policy blocks those: the host’s own counts where it has them |
| Quick edits (holiday hours, a price, a photo, a notice) | Built for text and photos. A notice that can be closed is the `toggle` piece (step 19) |

The promise, in their words: *Describe your site, and an agent builds it. Change it by asking. See every change before it’s live. Nothing you ask for can break it, and it stays fast, accessible and secure without you thinking about it.*

**Where Carapace sits.** AstroDeck also lets non-coders build a site with an agent, from a downloaded kit. The difference is what happens next: an AstroDeck site is code the agent edits forever, with rules it can ignore and upgrades applied by hand. A Carapace site’s content can’t contain code, the checks run on every change, and fixes arrive through `npm update`. Both build the site; Carapace keeps it right. Most of a site’s life is after launch.

**Honest comparisons say who should choose what:**

| Choose | If |
| --- | --- |
| AstroDeck | You want a kit you own every line of, built on React and Tailwind, and you’re happy to keep it up to date yourself; its build-a-site workflow is mature today |
| A visual editor (TinaCMS, Decap, CloudCannon) | You want to click and type on the page itself |
| Carapace | You want an agent to build your site and keep changing it for you, with quality and security checked on every change and kept current through updates |

**What sets Carapace apart** (updated after the AstroDeck study; lead with the first three)

1. **Content can’t contain code.** In a template, every page is code, so every content edit is a code edit, and the rules are text an agent can ignore. Carapace content is Markdoc checked at build: an agent writing in `content/` can only produce allowed tags, and an unknown one fails with the fix.
2. **Upgrades that fix your content.** An integration, not a template: `npm update` brings new checks, and when a new version changes the content format, it ships a migration that rewrites your content for you (see Upgrades). Templates freeze the day they’re cloned; their upgrades are migration guides.
3. **Rules a change can’t rewrite.** Checks run from the main branch’s config, and protected folders need a human review. A change can’t loosen a rule to pass.

Supporting points, true but not headline: plain output (readable HTML and token CSS, no utility classes, no framework runtime); one registry behind the validator, the agent docs and the blocks (AstroDeck has a registry too, though its docs aren’t generated from it); `inspect` evidence in every PR (bundled audits like vibe2prod cover much of it); built by someone who did the job (years as a marketing web developer; the guardrails are what that job checked by hand).

**Trade-offs to say out loud.** Marketing names these rather than hiding them:

- You own less code than with a template. The core is a dependency; you customise through tokens, plugins and your own blocks, not by editing the core. That suits people who want a site kept right, not people who want to rewrite everything.
- Protected folders depend on the hub’s branch protection, which the person turns on (a few clicks, or one command) and which GitHub refuses on a private repo for a free account (measured 2026-12-23). Without it, the host’s build still refuses a change that breaks the rules, the pre-commit hook and CI still run every check, and `check` warns.
- AstroDeck’s build-a-site workflow is further along today; Carapace’s is new.
- Getting started needs a GitHub account and, on the main path, a Cloudflare account, with a permission screen for each of Cloudflare and Claude. GitHub Pages avoids the Cloudflare account but is free only for public repos. Only the optional terminal path needs Node.
- Working through Claude on the web needs a Claude plan that includes Claude Code (Pro or above), and merging happens on GitHub. The independent PR check needs an API key.
- There’s no visual editor. Changes happen by asking an agent and checking a preview; people who want to click on the page should use a visual editor.
- Your Merge is consent, not a code review. Most owners can’t read a script, so Carapace doesn’t pretend they reviewed one. It limits what a script can do, measures it, and says so on the pull request in plain words. A script that passes every rule can still change what its own page shows.
- Something interactive costs more than text. A quiz or a game is code an agent writes for your site, kept in one folder. Pages of text and blocks need none.

**Saying it on the website.** Every claim has a check or a published measurement behind it.

| Page | Says |
| --- | --- |
| Home | Speaks to a non-technical person first (“Describe your site. An agent builds it. Nothing you ask for can break it.”), then the three differentiators with one line of proof each, then **Get started** |
| Get started | The two front doors (Terminal and Browser tabs), ending in the starter prompt with per-app buttons; static HTML that builds its links from the form, built with Carapace |
| Why a package, not a template | What `npm update` brings, the trade-off above, and a real upgrade diff |
| Upgrades that fix your content | One migration end to end: the update PR, the rewritten line, `check` passing |
| Carapace vs AstroDeck | A fair table, including where AstroDeck is better and the “choose if” lines above; dated, and rechecked each Carapace release |
| Benchmark | The 10-task results, method and raw data |

**How to prove it, not just claim it:** run the same 10 site tasks with an agent on Carapace and on AstroDeck (and a plain Astro starter), and publish tool calls, tokens, time, failures, check results and the Lighthouse results. Start with building a site from a one-sentence brief (AstroDeck’s strength, so measure it honestly; the first from-scratch test on 2026-12-23 is Carapace’s baseline for it, with its brief and numbers in `docs/research/front-door-test-2026-12-23/`), then weight the rest toward work after launch, phrased the way a non-developer would ask (“change our opening hours”, “add Priya to the team page”, “swap the photo at the top”, “add a pricing page”), plus applying a version upgrade, since that’s where the differences show. Use AstroDeck’s eval format: a `prompt.md` and an `expected.md` with objective pass criteria per task. Run a small version at v0.1, so there’s a number to show early.

**Rendering:** Astro is static by default, and the Carapace preset stays 100% static. A page or endpoint can opt into server rendering (`prerender = false`) when something is genuinely dynamic, such as a form handler, and `check` lists every page that isn’t static so it’s always a visible choice.

**Naming:** the project is Carapace and the front door is the Get started page and the `carapace-starter` template. Packages publish under the `@carapace-cms` scope (decided 2026-12-22; `@carapace` was taken): `@carapace-cms/astro` (the integration), `@carapace-cms/recommended` (the preset), `@carapace-cms/skills` and `@carapace-cms/inspect`. The scope is protected, so no lookalikes, and it matches the names already owned (`carapace-cms`, `create-carapace`). The integration’s `package.json` carries the `astro-integration` keyword so Astro’s directory lists it. Plain `carapace` on npm belongs to an unrelated package. **Publishing:** packages are published from GitHub Actions with npm’s trusted publishing (OIDC), so no npm token is stored anywhere and each release carries provenance. Set up in step 12 (2026-12-24): `.github/workflows/release.yml`, started by hand, with the steps in `docs/releasing.md`. The first release of a name is Mike’s own `npm publish`, since the package has to exist before a trusted publisher can be set on it (confirmed in npm’s docs, 2026-12-24). **Releases on the way to 0.2.0** (decided 2026-12-23): `0.1.0` is published as it is. Work after it is published as `0.2.0-beta.N` under the `next` tag, never as `0.1.x`, because a site made from the starter takes `^0.1.0`, and a new check arriving in a patch could fail that site’s next build before `carapace upgrade` exists to fix its content. The public starter moves to `0.2.0` when `upgrade` is built and tested on a real `0.1.0` site.

**Category: an AI-native CMS.** “CMS” is the word people search and compare by, so Carapace uses it as its category: *Carapace, the AI-native CMS*. It still manages content; it’s re-imagined for agents, with no database, no admin and no server. The tagline does the reframing: *Further than headless: git is the database, agents are the editor, guardrails are the admin.* Titles and descriptions use “CMS” for search; the body explains what’s different.

## Proof-of-concept findings (2026-12-22)

A minimal Astro 7 + Markdoc project with one `callout` block, built by hand.

- **It works:** Markdown plus a Markdoc tag renders as plain HTML: `<aside class="callout callout-warning">`, with no generated attributes.
- **Markdoc wraps every page in `<article>`** and adds heading ids. Carapace should override the `document` node so the layout owns the landmarks.
- **Validation is already good:** `type="danger"` fails with "Attribute 'type' must match one of \["info","warning"\]. Got 'danger' instead."
- **Where `check` must do better** (done in step 5; Markdoc counts lines from 0, so the tag was on its line 8 and the file's line 9)**:** the error pointed at line 8 (the blank line) instead of line 9, the tag itself; it reported one problem at a time (the missing required `description` didn't show alongside it); and it says what's wrong but not what to do. Carapace's `check` reports every problem at once, with the exact line and a fix line an agent can apply.
- **Folder naming trips people up:** `src/pages/` (routes) and `src/content/pages/` (content) are easy to confuse. The starter should name the content folder something distinct. Decided: a top-level `content/` folder, well away from `src/pages/`.

## Non-goals, roadmap and open questions

**Not in scope**

- No admin UI, database, runtime server or MCP server in the core
- No framework runtime in the output
- No logins, personalisation, gated content or e-commerce: static sites only
- No raw HTML, CSS or JS from content authors, ever

**Roadmap**

| Version | Ships |
| --- | --- |
| v0.1 (built 2026-12-23, steps 1 to 9) | The Carapace integration on Astro 7: content collections and routing, the block registry, the 8 blocks and 4 semantic tags as Markdoc tags and Astro components (unstyled), the allow-list, a minimal CSP (Astro’s built-in, with `frame-src` from the embed list), `check`, the plugin interface, canonical Markdoc formatting (`carapace format`) and the `.carapace-version` file. Of the CLI, `check` and `format` are built. `dev`, `build`, `preview` and `new` are Astro’s own commands for now, `upgrade` is v0.2 and `inspect` v0.3. Not published to npm |
| v0.2 | In this order (HANDOFF has the steps): the default layout and the block styles in the package; `@carapace-cms/astro` on npm; the real starter built on it as a folder of this repo, which the Deploy button points at, then the website in a repo of its own made from that starter (today’s test starter holds its own layout and rules; those move into the package); guardrail files, the ruleset file, `carapace harden`, the `check` warning for an unprotected `main` and the statement on the pull request; redirects, the address list, links inside the site and the seo basics a new site can’t go without (canonical link, sitemap.xml, robots.txt); a default theme from `tokens.json`, the data files, and the blocks and layout parts the first test asked for; forms; lists of things; behaviours; `carapace upgrade`, the migration format, the upgrade-path CI job and the update-PR workflow. These end with the same from-scratch brief run again and compared. Then the rest of `@carapace-cms/recommended`, structured data first: the share-image template, aeo (JSON-LD, llms.txt, `.md` copies, RSS), images, checks, headers, the custom-domain guide, and `npm create carapace` (moved here on 2026-12-23, since it serves developers). |
| v0.3 | The agent layer, generated (`AGENTS.md` at one screen, `CLAUDE.md`, the block reference, the guides, the cloud-session setup hook; until then the starter’s are written by hand to the same shape) and the `inspect` tool; a tested getting-started guide for each of the main coding tools; the independent PR check in GitHub Actions; a non-developer’s change end to end in Claude on the web, measured |
| v0.4 | **Workbench**, an optional workflow template for agents other than Claude on the web and for work started from an issue: comment on an issue, an agent works in a CI VM, inspects its own result, and opens a PR with before-and-after screenshots, the preview link and a table of what moved (Lighthouse, page weight, accessibility, console errors). Bring-your-own agent: one secret. |
| **1.0** (Mike, 2026-12-27: "that is fine for v1.0 sounds good") | v0.3 done, then a time with real installs and no breaking change. Workbench (v0.4) and the add-ons can come after it |
| Later | Add-ons: Markdown content negotiation, forms, image CDN, scheduled publish, search, i18n, an optional MCP connector for chat-app users |
| Beside these, started 2026-12-23 | **The Carapace guard**: one shared GitHub app as the reviewer, as an option. Free protects on any number of sites, and Pro adds flexibility later. A change that only touches content passes on its own, and anything else waits for the owner’s yes. Its Worker’s code is open source, with a guide for running your own (“Guardrails”, and HANDOFF “After v0.2: the Carapace guard”) |

**Reused from Carapace v1** (copied in, not forked; v1’s hand-rolled static generator is retired in favour of Astro): the sanitizer, the component descriptions, the image pipeline, seo and structured data, alt-text backfill.

**Decided 2026-12-22**

- **Package names:** the `@carapace-cms/*` scope (see Naming). `inspect` ships as `@carapace-cms/inspect`, so Playwright stays out of normal installs.
- **Licence:** MIT, the same as Astro and v1.
- **Language:** TypeScript, compiled to JS before publish. Matches v1, so reused pieces copy over as they are.
- **Repo:** one monorepo (`carapace-cms`, pnpm workspaces) holding the packages (`packages/`), the starter and the guard. The Carapace website left for its own repo on 2026-12-24 (see below). A CI job runs `npm pack` on the packages, copies the starter into a temporary folder, installs those packed files into it, builds it, and runs `check`, so the real install path is tested on every change.
- **Content format:** Markdoc (`.mdoc`) only; no plain `.md` content files.
- **Content folder:** `content/` at the site’s root, read by Astro’s content loaders. Authors and agents edit `content/`; everything else is protected. Checked 2026-12-22 on Astro 7.5.3 with `@astrojs/markdoc` 2: images next to `.mdoc` files in `content/` (and its subfolders) are optimised in both `build` and `dev`, through the `image()` schema helper in metadata and through inline `![alt](./photo.png)` in the body. Each comes out as hashed WebP with width and height. One quirk: an inline body image also copies its original file into `dist/_astro/`; metadata images don’t. So no fallback to `src/content/site/` is needed. See `docs/research/content-images.md`.
- **Existing Astro sites adopt gradually.** Content rules (the Markdoc grammar and the allow-list) apply only inside Carapace’s `content/` folder, so the rest of the site keeps working as it is. The check on the built HTML and the CSP are strict by default and cover every page of the site, a hand-written one in `src/pages` included. A hand-written page that isn’t ready goes on the legacy list (decided 2026-12-23): `carapace({ legacy: ['src/pages/old/**'] })`, files or patterns from the site’s root. A listed page skips the check on the built HTML, and the build takes the CSP meta tag out of it. It is a loud opt-out: `check` warns for every listed page on every run, and the build names them too. The aim is a list that shrinks to nothing. A page in `content/` can’t be on it: an entry under `content/` is a config error, and a content page comes from Carapace’s own route, which no entry can match. There is no warn mode for the whole site, because that turns into “never strict”. Site-wide checks (accessibility, links, performance, headers) start in warn mode and are turned up to errors when the site is ready.
- **v1:** tagged `v1` and kept on the `v1.x` branch (not `v1`, which would clash with the tag); `main` starts fresh with one ordinary commit, no force push.
- **The live site stays on v1 until v2’s is ready.** carapace-cms.com builds from the separate `carapace` repo against `carapace-cms@1.25.0` on npm. That repo isn’t changed or archived while v2 is built. Once v2’s website (`apps/website` in the monorepo) is ready, the domain moves to it, then the old `carapace` repo is archived.

**Decided 2026-12-23, after v0.1**

- **One package for now.** No `@carapace-cms/core` split out of `@carapace-cms/astro` until there is a second engine.
- **Three places, one source** (Mike, 2026-12-23, later the same day: “We need the starter people clone and our own site uses it, not two separate sources of truth”). One question decides where a file goes:

  | Who needs it | Where it lives | What that is |
  | --- | --- | --- |
  | Every Carapace site | The package, `packages/astro` in this repo | Blocks, checks, the security policy, the `carapace` command, the default layout with its menu and footer, the styles of the blocks |
  | A new site on day one, and the owner may change it | `starter/` in this repo | A few config files, a placeholder page, a stylesheet of the owner’s own that starts nearly empty, the agent files and the host files |
  | carapace-cms.com alone | A repo of its own, `carapace-website` | Our content, our brand (colours, logo, Manrope), the docs sidebar, the blog, RSS |

  On 2026-12-23 this wasn’t so: the test starter didn’t use the package, and the styles of the 12 blocks were in the website’s 1,002-line stylesheet and nowhere else. Since step 11b (2026-12-24) the layout and the block styles are in the package, and the website’s stylesheet holds 384 lines of its own. The test starter still doesn’t use the package (step 13). v1 came to the same split, with defaults in the package and override files in the site’s own repo.
- **The starter is a folder of this repo, and the Deploy button points at it** (changed 2026-12-23. It was to be copied out to `carapace-starter` on release). Cloudflare’s docs say the button’s address may name a folder, that the app has to be whole inside it with its dependencies, and that the folder becomes the root of the new repository (read 2026-12-23). Run on 2026-12-24: Mike deployed a throwaway copy from `tree/deploy-folder-test/deploy-test`, the new repository held the folder’s 28 files at its top and nothing else from this repo, Cloudflare set `name` in `wrangler.jsonc` to the project’s name, and the site answered in under 2 minutes. `starter/` is built and tested in CI against the packages. `carapace-starter` is retired once the button points here. What that gives up: GitHub’s “create from template” link works on a whole repository only, so the path without Cloudflare below needs another way to copy the folder, and `npm create carapace` copies the folder and not a repo. If that link is wanted later, `carapace-starter` comes back as a copy a script writes from `starter/` at each release, edited by nobody.
- **The website is in a repo of its own, `carapace-website`** (moved 2026-12-24, as a copy of `apps/website` and not remade from the starter). It installs the package from npm like any owner’s site, so it moves after the first publish. Until then it stays in `apps/website` and moves onto the package’s layout and styles there. A change to the package still builds our site before release: CI here checks out `carapace-website`, installs the packed package over the published one, and builds and checks it, as it does for `starter/`.
- **Every common ask has a road and a check** (Mike, 2026-12-23: “I want to have the less technical folks still be able to essentially do anything they want with agent, safely, securely and efficiently”, and “astro does it all is different than, do it all with an agent and it makes sure the site is how it needs to be built behind the scenes”). This is the test for what Carapace builds. An ask is something an owner says to an agent: add a page, change the look, add a list of recipes, add a quiz, rename a page. A road is the one right way the agent is told to do it: a block, a built-in, or a short guide that names the pattern and the files. A check is what fails the build, with a fix line, when the agent leaves the road. “Astro can do it” is not a road, because then the agent writes new code that nothing checks, which is what the first test produced. A road starts light, as a guide, and becomes a built-in when the same brief run again shows the agent still going wrong. A step that serves no ask doesn’t belong in the plan. HANDOFF keeps the table of asks, with where each one stands. Mike on the cost, the same day: “I’m fine with it getting a little involved.”
- **Front doors are built from the least technical to the most:** the browser path on the Get started page first, then `npm create carapace`. Both need the real starter on the package from npm, so the starter comes first.
- **npm.** Mike owns the `@carapace-cms` scope and the v1 names (`carapace-cms`, `create-carapace`). `create-carapace` takes the same version number as the other packages for v2’s `npm create carapace` (changed 2026-12-23, it was to be a new major).
- **v1 is retired once carapace-cms.com runs on v2.** HANDOFF.md has the list of what v1 left behind.

**Decided 2026-12-23, after the first from-scratch test** (Mike; the record is `docs/research/front-door-test-2026-12-23/`)

- **Redirects are real 301s, and a missing one is a `check` error.** `new-page` looks for a close match and offers to merge it and redirect (see “Redirects happen”).
- **Behaviours are built in v0.2, and an agent may add one.** The person’s Merge is the yes. It is consent and not a review, so `check` writes what the script can do on the pull request (see “Behaviours”).
- **Built-in behaviours first**, carried over from v1’s small scripts, so most requests need no new script at all.
- **Hard checks, not a second opinion.** What guards a script is lint, the browser’s policy and a run in a real browser in CI. Not a person reading code, and not one agent reviewing another.
- **A small set of primitives, and no bloat.** Sums are one of them. A new piece has to have shown up in a real build and not be makeable from the ones that exist.
- **The chat that sets a site up builds it too, when it can push.** It asks what the site is for and offers a few example kinds of site. The button on the placeholder page is the fallback (see “Getting started”).
- **Few questions, asked together**, in place of one at a time.
- **Guidelines first.** One screen of `AGENTS.md` and short guides it points to, in place of a library of skills an agent has to trigger (see “Agent layer”).
- **Collections get a folder and a schema** (see “Collections”).
- **The template repo, `Mike-pw/carapace-starter`, may be changed by pull request**, for Mike to merge, like this one. That is the source people copy from. A site made from it is its owner’s own repository, on their own account, and nothing of Carapace’s ever has access to it.
- **The v0.2 order**, as in the roadmap row above.

**Answered by Mike on 2026-12-23.** These were proposed in the plan and each is now decided.

1. **An agent may add a block.** Yes, and a package used at build is fine too. A framework island is Astro’s and off by default (see “A block of the site’s own, a package, or an island”).
2. **`SITE.md`.** Yes.
3. **The script budget.** Yes, a warning at 25 KB a page and a refusal at 50 KB, compressed, as defaults of a setting.
4. ~~No general calculator.~~ Withdrawn. Simple arithmetic, a counter and a number the visitor steps up and down are primitives (see “Sums are one primitive”).
5. **One version number for every Carapace package**, `create-carapace` included. Yes. This replaces the earlier decision that the installer gets a new major version.
6. **Betas under `next` until `0.2.0`.** Yes. No sites exist yet but Carapace’s own.
7. **The interim guide for interactive pieces in today’s starter.** Yes.
8. **Server code.** Changed. It is Astro’s, off by default and not part of the core. No Carapace add-on is planned (see “Server code is Astro’s, and off by default”).
9. **Forms.** They post to a form service, a CRM or a webhook the owner names. A receiver of Carapace’s own isn’t planned.
10. **Structured data is written by the build only.** Yes, on by default, and RSS and llms.txt follow the same rule.

**Open questions**

- ~~How does a non-developer reach the agent?~~ Decided: Claude on the web (see Agent layer). Still true on every path: `check` failures must read in plain words when an agent relays them, and the preview link is the non-developer’s main way to see a change.

- Measure it: run the same 10 site tasks with an agent on Carapace and on a plain Astro or Next starter, and compare tool calls, tokens, time and failures.
