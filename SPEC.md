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
2. **Content declares, modules execute, the browser enforces.** Authors, human or agent, write content and choose from approved components. They never write code.
3. **Git first, hub second, host anywhere.** Content is Markdown files in git, and the site is a folder of HTML. Leave any time and take everything.
4. **Stand on giants for the plumbing; build only what’s new.** Astro does routing, builds, the dev server and adapters. Carapace is one Astro integration that adds the blocks, guardrails, preset and agent layer, and its own preset is built from the same plugin interface anyone can use.
5. **Plain output.** Readable HTML, one CSS file from tokens, and one small script per behaviour, loaded only where used. No generated class names, no framework runtime.
6. **Agents and humans alike.** Anything a person can’t follow by reading the files is too clever. Agent instructions are generated from the same source the checks enforce, so they never drift.
7. **Every feature rides an existing primitive** (from Carapace v1): git, the static build, a plugin or the host. Never a new subsystem.
8. **A solid, simple start beats solving everything.** Ship the core, then grow.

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

**What’s genuinely new, the 20%:**

1. **One contract for content:** a single registry generates the Markdoc schema, the validator, the agent docs and the preview gallery, so the instructions agents read come from the same source the build enforces.
2. **Guardrails as policy, in a loop:** one `check` that runs everything from the main branch’s rules, with protected folders and loud opt-outs, and every failure written as a fix an agent can apply.
3. **The agent workflow:** skills with “done when”, the dev-server state file, `inspect` evidence, Workbench putting screenshots and numbers in the PR.
4. **A curated, versioned set:** the right integrations, configured well, tested and upgraded together through `npm update`. Knowing which tools and which settings is the marketing web developer’s experience, packaged.

**Who does what.** Carapace’s job is narrow: make an agent’s edit fast, safe and checked. Everything else belongs to something that already does it well.

| Job | Who does it |
| --- | --- |
| Routing, builds, images, fonts, sitemap, RSS, CSP hashes | Astro and its official integrations |
| Creating the repo, hosting, preview links, custom domains | The host (Cloudflare by default) and GitHub |
| Walking the person through setup and making the changes | The agent (Claude first) |
| What content may contain, and saying no when it doesn’t | Carapace: the block registry and the allow-list |
| Telling the agent exactly what to fix | Carapace: `check`, every problem at once, each with a fix line |
| Keeping the agent quick | Carapace: skills with a known path, a generated block reference, one command that proves the work |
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
| **Agent layer** | AGENTS.md, skills, block reference | Generated on every build | Their own skills |

The **starter template** (`carapace-starter`, a public GitHub template repo with a Deploy to Cloudflare button; `npm create carapace` copies the same repo from a terminal, see “Two front doors”) is the core plus the recommended preset, a theme and sample content. Guardrails live in versioned packages, not the template, so `npm update` brings new checks to every site.

## Content and rendering

**Content model**

- Pages are content-collection entries in a top-level `content/` folder (not `src/content/`), written in Markdoc (`.mdoc`) only. A prose-only page is a `.mdoc` file with no tags, so a page can gain a block later without being renamed.
- Metadata is checked against a schema: `title`, `description`, `seoTitle`, `image`, `date`, `updated`, `draft`, `noindex`, plus fields a plugin adds. Any other field fails the build. Metadata is the fields between the two `---` lines at the top of a page, which Markdown tools call front matter. The docs and the check’s messages say “metadata”, the plainer word (Mike, 2026-12-23), and the code keeps `frontmatter` in its names.
- **Routing** follows the content folder: `content/about.mdoc` becomes `/about/`, `content/guides/cron.mdoc` becomes `/guides/cron/`. Carapace injects the route, so the starter has no page files to maintain. An `index.mdoc` is its folder’s page: `content/guides/index.mdoc` becomes `/guides/`. `content/404.mdoc` is the page for an address that has no page: Astro writes it as `404.html` at the top of the output, which is the file static hosts serve with a 404 status (built and tested 2026-12-23).
- **Layouts:** one Astro layout per collection, from the theme; a page can name another in its metadata. In v0.1 there is one layout for every page: Carapace’s plain one, or the site’s own through `carapace({ layout: './src/layouts/Page.astro' })`. It gets the page entry and its headings as props, and the page as its slot. Naming a layout in metadata comes with the theme (v0.2).
- **Data files:** `site.json` (name, URL, social links), `nav.json`, `tokens.json`, each with a schema.
- Drafts render in `dev` and never in `build`.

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
- **`class` and `id` annotations** (`{% .big %}`, `{% #top %}`) are out, on blocks and on Markdown alike. Styling comes only from blocks, and heading anchors are generated.
- **`table`** stays, as the fourth semantic tag. Markdoc has no pipe tables, so without it there would be no tables at all. It is Markdoc's own tag and syntax: a list per row, an item per cell, `---` between rows, and the first row is the header. It has a registry entry like any block and no component, because Markdoc builds the rows and cells itself.
- **`slot`** is out. No block has slots.

**Code blocks need `process=false` to show a tag** (found 2026-12-23, building the website). Markdoc runs tags inside a code fence, so an example of a block renders as the real block inside the `<pre>`. A fence that shows a tag is written ```` ```markdoc {% process=false %} ````. `check` rejects a fence that holds a tag without it. A tag inside inline code is left alone.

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
- **Alt text:** `media` needs `alt` or `decorative=true`, and a Markdown image needs alt text.
- **Embeds:** a `media` embed whose host is not on the site’s embed list. The address of a YouTube or Vimeo watch page gets the embed address to use.
- **Forms:** a `form` whose name the site’s config doesn’t have, with the names it does have.
- **Files next to the page:** a `media` file, a Markdown image or the metadata’s `image` that isn’t there, with where it was looked for. A `media` file also has to be one its type loads (a `.mp4` with `type="image"` is an error).
- **The legacy list:** a warning for every page on it, on every run, and for an entry that matches no file (see “Existing Astro sites adopt gradually”).

**The build runs the same check** (built in step 6). `astro build` stops before anything is built, with the same report, when `check` finds an error. So the build refuses what `check` refuses: `if`, a variable, a second `# ` heading or a missing alt would all build under the Markdoc schema alone. It runs in `astro:config:done`, not `astro:build:start`, because Astro reads the content collection in between and stops at the first page whose metadata is wrong.

A `form` whose name the config doesn’t have and a `media` file that isn’t next to the page used to fail one at a time, when the page rendered. Both are in `check` now (decided 2026-12-23), because “every problem at once” is the promise. The components still refuse them at render, as a second line.

One mistake gives one problem. A number in quotes is reported once, not as a wrong type and again as a value outside the list.

**Allow-list, enforced twice**

- **Markdoc schema:** an unknown tag, attribute or value fails the build with the file, the line and what to change. Markdoc can’t run code. The schema is generated from the registry, so a block takes only the attributes its entry declares. That includes `class` and `id`, which Markdoc would otherwise accept on every tag.
- **Addresses:** an attribute of type `url` (a card’s `href`, a media `src`) takes a site path, a relative path or an http(s) address. Everything else is refused, `javascript:` and `data:` included. It is checked twice: when the page is validated, and again when it renders, because Markdoc doesn’t validate a value that comes from a variable.
- **Rendered HTML:** a check over the built HTML (in `astro:build:done`) compares every HTML file in the output against the allow-list, and fails the build with the page and the element. A problem a layout puts on every page is printed once, with the pages it is on. In v0.1 it runs on a build only, not per request in `dev`: a dev page holds Vite’s own scripts and styles, and Astro’s CSP is off in dev. Not a rehype plugin: Astro 7’s default Markdown processor only runs rehype plugins when switched, and Markdoc content doesn’t pass through it. There is no raw HTML in content at all: the few semantic elements Markdown lacks (`figure`, `details`, `aside`, `table`) are built-in tags like any other block. HTML is written only inside block components, in the protected folders.
- Always rejected: `script`, `style`, `on*` attributes, `javascript:` and `data:` URLs, inline `style`. The addresses are read the way a browser reads them (`JaVa<tab>ScRiPt:` is `javascript:`), in every attribute that holds one: `href`, `src`, `srcset`, `action`, `formaction`, `poster`, `data`, `ping`, `cite`, `background`, `manifest`, and the `to`, `from` and `values` an animation in a drawing sets one with. Each page is read twice, as a browser with scripts on and as one with scripts off, because each reading can hold what the other hides inside `<noscript>`.
- **The one script that passes** is a script whose hash is in the page’s own Content Security Policy. Astro puts it there for every script it bundles, so a plain `<script>` in a site component passes, and an `is:inline` script and a script from another site do not. A page with two policies needs the hash in both, as a browser does.
- **A data block passes with no hash** (decided 2026-12-23): `<script type="application/ld+json">`, and nothing else with a script tag. The type has to match exactly, there is no `src`, the body parses as JSON, and it holds neither `</script` nor `<!--` (written as JSON writes them, `\u003c`, they pass). A browser never runs it, so the CSP needs no change. Only Carapace writes one, from metadata and the page’s data. Content still can’t hold raw HTML, so content can’t add one. The `aeo` plugin (v0.2) will write them, and the check won’t need to change.
- **Iframes** (decided 2026-12-23) are rejected unless all of these hold: `sandbox` is set, `title` is set, `loading="lazy"`, and the host of `src` is on the embed list. The embed list holds exact hosts, and an entry never covers its subdomains. It defaults to `www.youtube-nocookie.com` and `player.vimeo.com`, the hosts in YouTube’s privacy-enhanced embed code and in Vimeo’s embed code, and it can be set in config. Exact matching is the safe default. A wildcard entry (`*.example.com`) can come later if someone needs it, and it has to be written out. The CSP `frame-src` is generated from the same list, so the two can’t drift apart. Any other iframe fails `check` with the line that made it. An iframe with `srcdoc` is rejected too: `srcdoc` wins over `src`, and its page runs as part of the site. In v0.1 the list is `carapace({ embeds: ['player.vimeo.com'] })`, which replaces the default. An entry that isn’t one exact host (a wildcard, an address, a port) is a config error. Both default hosts were played in Chrome on 2026-12-23 from a built page, with the fixed attributes and under the policy.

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
- **A clash fails `check`, naming both plugins.** Two plugins with one name, or two that register the same tag or add the same field, stop `carapace check` and the build when the config is read.
- **The schema stays as strict as before.** Carapace builds the zod schema from the fields itself, as a strict object, so a field nobody declared still fails.
- **An enum is `values`.** A `string` or `number` field with `values: [...]` takes only those. There is no separate type for it, the same as a block’s attributes.
- **Every example has to work.** An example is what the generated docs teach an agent, so a broken one teaches broken pages (the lesson from `media`, whose first example wouldn’t build). A block’s example has to pass `check` as a page of its own, and a field’s example has to be a line the field takes. Carapace’s own examples are held to this in its tests. A plugin’s are held to it when the config is read, as a config error that names the plugin, because Carapace can’t run a plugin’s tests for it.

Carapace’s own rules go through the same hooks, as built-in plugins that run first: `carapace:blocks` (the 12 blocks, as `components`), `carapace:content` (the check on each page), `carapace:format` and `carapace:version` (step 8, see Upgrades) and `carapace:allow-list` (the check on the built HTML, and the legacy list’s warnings). So the check on the built pages now returns the same shape as every other check: `{ level, file, line, message, fix }`, with the element at the start of the message. In `carapace check --json`, `built.problems` changed to match.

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

**The core set: 8 tags**

| Tag | For |
| --- | --- |
| `section` | A full-width band of the page |
| `grid` | Columns of equal or spanned items |
| `stack` | Items in a row or column, with spacing |
| `card` | One idea in a box |
| `media` | Image, video, audio or embed, by reference only |
| `callout` | A note, warning or tip |
| `icon` | An icon from the Lucide set |
| `form` | A contact or signup form, posting to an endpoint named in the site config |

Plus 4 semantic tags, for elements Markdown lacks: `figure`, `details`, `aside` and `table`.

Everything else (tabs, carousel, counter, marquee, image compare, search, filters) is an add-on plugin.

**Icons, forms and embeds** (decided 2026-12-23).

- **Icons are Lucide** (ISC licence, about 2,300 icons in one style). An icon is inlined as SVG at build time, only the ones a page uses, with no JS. The `icon` block takes a name, and a name Lucide doesn’t have fails with the closest match. Carapace ships the set and renders it with `@iconify/utils`, the library `astro-icon` is built on. `astro-icon` itself finds icon sets by reading the site’s own `package.json`, so every site would have to list the set as its own dependency (found 2026-12-23).
- **Forms are named in config, never in content.** The site config holds named forms (`forms.contact.endpoint`), and the `form` block picks one by name (`{% form name="contact" type="contact" %}`). Content never holds a URL, so an agent can’t point a form somewhere new by editing a page. v0.1 ships no backend. A form whose name has no endpoint fails, with a fix line saying where to set it. A host adapter can supply an endpoint later, for example a Cloudflare Worker with Turnstile. In v0.1 the config is `carapace({ forms })`, until `site.json` exists.
- **Embeds get fixed attributes per host**, never set by authors: `sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"` (players need scripts, and `allow-popups` is for the “watch on YouTube” link), `allow="fullscreen; picture-in-picture; encrypted-media"`, `referrerpolicy="strict-origin-when-cross-origin"` (YouTube’s embed refuses to play without a referrer) and `loading="lazy"`. `allow-scripts` with `allow-same-origin` is safe here only because the frame is on another origin, and the embed list makes sure it always is.

**`media` and files next to the page** (decided 2026-12-23). `media` takes a site path, an http(s) address or a file next to the page. A file next to the page goes through Astro’s image pipeline, the same way `![alt](./file.png)` does. Until that is built (step 4 of the v0.1 plan), the schema refuses a relative `src` on `media` with the fix line “Use `![alt](./file.png)`, or `{% figure %}` around it”, because it would build a broken image.

**Behaviours: the safety model**

- A behaviour is a web component in a reviewed JS module. All the power of JS lives there.
- Content can only use a behaviour’s tag with allowed attribute values. Even a prompt injection produces only allowed tags, so the worst case is wrong words, never code.
- Modules write text with `textContent`, never `innerHTML` with content strings, and make no network calls their manifest doesn’t declare. Lint enforces both.
- The build ships only the modules a page uses.
- The browser enforces a strict CSP: scripts from the site only, no inline, no `eval`, plus Trusted Types.
- Third-party or custom apps go in a sandboxed iframe through `media` (embed), never on the page itself.
- Adding or changing a behaviour is the one step that needs a human review (CODEOWNERS on `behaviours/`).

Behaviours are Astro islands: a web component, or a React, Vue or Svelte component inside one, from the protected `behaviours/` folder only. `check` enforces a JS budget per page.

## Recommended preset

`@carapace-cms/recommended` is on in the starter and can be turned off plugin by plugin.

| Plugin | Generates or enforces |
| --- | --- |
| **seo** | `<title>` and description (with length checks), canonical URLs, Open Graph tags and a generated share image per page, sitemap.xml, robots.txt, redirects |
| **aeo** | llms.txt and llms-full.txt, a `.md` copy of every page with `<link rel="alternate" type="text/markdown">`, JSON-LD from metadata, RSS |
| **images** | width and height on every image (no layout shift), lazy loading below the fold, AVIF and WebP with srcset at build time, a size budget per image, required alt text |

**Redirects happen, and happen the right way** (decided 2026-12-23, Mike; for v0.2, details open). Moving a page is the change people make most often after launch, and the one most easily done wrong: the old address quietly breaks, and nobody notices until search traffic drops. So Carapace makes a missing redirect a `check` error, not something an agent has to remember.

1. **One list of redirects, in plain words.** Redirects live in one place a non-developer can read (say `carapace({ redirects })`, or a data file). Carapace writes them into the host’s own file (`_redirects` on Cloudflare and Netlify, `vercel.json` on Vercel), so every one is a real 301, not a page that forwards the browser. `check` refuses a redirect whose target isn’t a page, a chain (a redirect to a redirect), and a loop.
2. **`check` compares addresses.** The build writes the list of every address the site has, and the list is a committed file (say `addresses.txt`). `check` compares the built list with the committed one: an address that is gone needs a redirect, or has to be marked as removed on purpose (it then answers 410). The fix line names both ends: “Add a redirect from /old/ to /new/”. `carapace check` updates the committed list once the gaps are closed.
3. **Why a committed file and not git history.** CI and hosts usually copy only the latest commit, so the history isn’t reliably there. A committed list also shows up in the pull request: a reviewer, or the person, sees every address that went away.
4. **Measured on carapace-cms.com’s own move** (2026-12-23): the sitemap held 38 addresses, and three days of real traffic held 73. Sitemaps alone miss addresses people use, so a site moving to Carapace starts its list from both: the old sitemap and the host’s request logs where there are any.

Open: where the list lives, the file’s name and format, and how a site that already has addresses starts.
| **media** | Video and audio by reference to a host (YouTube, Vimeo, Stream, Mux), never stored in git; poster images; captions required for video |
| **checks** | Accessibility (axe), broken links, performance budgets (page weight, JS weight), valid HTML, no third-party scripts |
| **headers** | CSP, HSTS, referrer and permissions policies, written for the host’s adapter |
| **theme** | One CSS file from `tokens.json`; the 8 core components styled |

**Canonical links** (decided 2026-12-23). The canonical link defaults to the page’s own address, written by the seo plugin, so nobody can get it wrong. v0.1 has no field for it. One optional field stays a proposal, for one case only: content first published somewhere else, which needs to point at the original. If it is added, it is `canonical` in the seo plugin’s `schema`, it must be an absolute `https` address, and `check` warns when it points at the site’s own domain, since that is what the default already does.

**Strict CSP by default.** Google’s recommended “strict CSP” ([web.dev](https://web.dev/articles/strict-csp)) is hash-based on a static site: `script-src 'sha256-…' 'strict-dynamic'; object-src 'none'; base-uri 'none'`. Astro 7’s `security.csp` computes the hashes and can turn on `strict-dynamic`; Carapace adds the other two directives. Astro writes the policy as a `<meta>` tag, which can’t send violation reports, so the host adapter also writes it as a real header. View transitions are incompatible with Astro’s CSP, so the preset leaves them off. A minimal version ships in v0.1 (decided 2026-12-23): Astro’s built-in CSP with hashes and `strict-dynamic`, plus `object-src 'none'`, `base-uri 'none'` and `frame-src` from the embed list. In v0.1 it is the `<meta>` tag only, and the real header through the host adapter waits for a later step. As built in step 6: the integration turns on `security.csp` with `strictDynamic`, adds the three directives, and sets `build.inlineStylesheets: 'never'`, so a page holds no `<style>` and `style-src` is `'self'` with no hashes. A site that sets `frame-src`, `object-src` or `base-uri` itself in `security.csp.directives` gets a config error, because the page would carry two. Other directives a site adds are kept. It starts this early so that every block is built under the CSP from day one: an inline script or a style that breaks it fails right away, not after 8 blocks are built. Strict CSP is also one of the launch claims, and starting strict is much easier than tightening later.

**Share images from one template.** Every page gets an Open Graph image built at build time from a single template: the site’s logo and name, the page’s heading and sub-heading, and an optional call to action. Colours and fonts come from the tokens, so the image matches the site. The template’s fields are config (`og: { logo, cta }`) and metadata (`title`, `description`, optional `ogHeading`), so an agent changes words, never layout. `check` confirms each page has one at 1200 by 630 and under the size budget. Which library renders it (`astro-og-canvas` or Satori) is settled when the plugin is built.

**Markdown for agents that read the site.** Three layers, the first two plain files that work on any host:

1. `llms.txt` and `llms-full.txt`, generated from the page list and descriptions.
2. A `.md` copy of every page at the same address plus `.md`, linked with `<link rel="alternate" type="text/markdown">`. Markdoc tags aren’t Markdown, so each block in the registry declares how it reads as Markdown (a card becomes a heading and a paragraph, a grid becomes a list), and the copy is built from that. A block without a rule fails `check`.
3. Content negotiation (`Accept: text/markdown` on the page’s own address) needs something answering requests, which plain files can’t do. It is an optional add-on: the host’s own feature where there is one, or a small Worker that serves the `.md` copy. Cloudflare’s Markdown for Agents does it at the edge, but only on the Pro plan and above (checked 2026-12-23 in Cloudflare’s docs), so a site on the Free plan needs the Worker. Decided 2026-12-23 (Mike): the Worker ships as a small add-on per host (for example `@carapace-cms/cloudflare`) that the Cloudflare starter includes, so the core stays plain files and stays host-neutral. It comes after v0.2’s `.md` copies.

**Where images live.** By default, in the repo next to the page that uses them. Astro optimises them at build (AVIF and WebP, sizes, dimensions), and the host’s CDN serves the hashed files from `dist/`, with nothing else to set up. `check` enforces a size limit on originals (for example 5 MB each) so the repo doesn’t bloat; Git LFS is avoided, since host build support for it varies. A site with a large media library switches to an image adapter (Cloudflare Images, R2 or Cloudinary): images are referenced by URL, and the provider resizes them. Video and audio never go in the repo; they’re referenced from a video host through `media`.

**Image libraries and agents (the AI gallery picker).** An image adapter has one small interface: turn a reference like `cloudinary:team/offsite-04` or `r2:hero.jpg` into a URL, width, height and resized variants at build. Picking happens through the provider’s own MCP server where one exists, so Carapace never handles a provider’s auth. A `pick-image` skill has the agent search the library (“a landscape team photo not used elsewhere”), show a few candidates to the person in chat, insert the chosen one as a `media` reference, and write its alt text after looking at it. Any provider with an MCP server and an adapter works the same way.

**Alt text: checked at build, written by agents.** Every image needs alt text or an explicit `decorative=true` (rendered as `alt=""`); a missing alt fails the build with the file and line. Quality rules: not the filename, no “image of”, not a copy of the caption, a length limit. The agent writes it in `add-image` after looking at the image, and `carapace alt --missing` lists any still needed. The build never calls an AI service: builds stay offline and reproducible. An optional CI add-on can draft alt text with a vision model as a PR suggestion, never merged automatically.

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

## Guardrails

In their own repo, nothing stops the owner from changing the rules: it’s their site and it’s open source. The guardrails stop accidents, and stop agents and authors acting outside their role. You can always change the rules, but never by accident, and never through an agent without a human saying yes.

- **Roles by folder.** `content/` is open to agents and authors. `carapace.config.js`, `plugins/`, `behaviours/` and `tokens.json` are protected by CODEOWNERS: a change there can be proposed but needs a human review to merge.
- **Checks a change can’t rewrite.** CI runs `check` with the main branch’s config and plugins, not the change’s own, so a change that disables a check is still judged by the old rules.
- **New blocks pass the same bar.** A registered component’s rendered HTML goes through the same HTML, accessibility and no-script checks as content, and its behaviour JS through the lint rules.
- **Turning things off is loud.** Disabling a preset plugin is allowed, but every `check` run prints `seo: disabled`, and so does the PR.
- **Agents are told, and checked.** AGENTS.md names the protected folders; the protected folders and base-branch checks catch it if an agent ignores that.

**Setting it up:** the starter ships CODEOWNERS, the CI workflow, the PR template and a pre-commit hook as files, so every new site has them from its first commit. Branch protection is a hub setting, not a file, so it comes in two layers (decided 2026-12-23).

**Layer 1, the build gate. On from the first deploy, with nothing to set up.** The host’s build runs the same checks as `check`: Markdoc validation, and the built-HTML check from `astro:build:done`. A change that breaks the rules fails the deploy, and the live site stays on the last good version, even on a repo with no protection at all. It does not stop a push straight to `main`, a merge before the person has seen the preview, or a change that loosens a rule in the same commit. Layer 2 does.

**Layer 2, the ruleset. The person turns it on, and nothing automated can.** GitHub applies no settings from files in a repo, a template copy brings no rulesets, and a workflow’s own token can’t change repo settings. Claude on the web can’t either: its GitHub app has Administration as read only (checked 2026-12-23 against the permissions table in Anthropic’s GitHub Actions docs).

1. The starter ships the ruleset as JSON, `.github/rulesets/protect-main.json`: pull requests only with 0 required approvals (so a person working alone can merge), the `check` job required, no force push, no deletion.
2. The `onboard` skill asks for it in the first session and offers whichever path the person has, then waits until it is done:
   - **Claude in Chrome.** Claude clicks through the import in the person’s own browser, after asking, since it is a settings change.
   - **Claude Code with `gh`.** `npx carapace harden` creates the ruleset from the file with the person’s own `gh` sign-in. It is one API call and safe to run again. Checked 2026-12-23 on a public repo under a personal account: `gh api -X POST repos/OWNER/REPO/rulesets --input .github/rulesets/protect-main.json` with gh’s default `repo` scope created it with all four rules active.
   - **By hand.** Settings → Rules → Rulesets → New ruleset → Import a ruleset → pick the file → Create (the steps in GitHub’s docs).
3. Until it is on, `check` in CI warns “main isn’t protected” with the link to the repo’s Rules page, and the placeholder page lists it as a step. It is a warning and not a failure, so a new site still deploys. Seen in testing (2026-12-22): without protection, a pull request with a failed build was merged.

**What to claim.** The docs say that Claude on the web can’t change repo rules, so the agent that edits content can’t remove its own guardrails. The claim stops there. Claude in Chrome and Claude Code with `gh` act as the person, so they can turn a ruleset off as easily as on.

Still to check when building: the Import button on a brand-new free account (the API call is confirmed, the button is from GitHub’s docs), and private repos, where GitHub may limit rulesets on free accounts. The skill says plainly what applies.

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

**Hands-free, but a human merges.** The CI in the starter includes a workflow for dependency-update PRs (Renovate or Dependabot): it runs `carapace upgrade` on the PR’s branch and pushes the migration as its own commit. The update PR arrives with the content already migrated, `check` green and `inspect` evidence attached. Nothing merges itself.

**Tested like the install path.** An upgrade-path CI job installs the previous published version into a fixture site, packs the new one, runs `carapace upgrade` and `check`, and compares the result with the expected fixtures.

## Agent layer

**Not tied to a vendor** (Mike, 2026-12-23). Every path works without Claude: a site installs with the Deploy button and no AI, and it changes by hand or with any coding agent. Claude is the path that is set up and documented first, never a requirement, and the site and docs say so wherever they name a Claude plan. Plans, checked 2026-12-23 on Anthropic's pages: Claude in Chrome is on the paid plans (Pro, Max, Ultra, Team, Enterprise), Claude Code on the web is on Pro, Max, Ultra and Team and on Enterprise seats that include Claude Code, and the free plan has neither. So a paid plan buys the guided install and changing the site by asking Claude, and nothing else depends on it. Getting-started guides for the other main coding tools (Cursor, Copilot, Codex, Gemini CLI and others) ship with the agent layer in v0.3, each run end to end before it is published.

The agent layer uses the open standards (AGENTS.md and Agent Skills), so it works in Claude, Copilot, Cursor, Codex and others. Most of it is **generated by `carapace build`**, so it can’t drift from what `check` enforces.

**Building and changing the site through an agent** (decided 2026-12-22, checked against Anthropic’s docs). Any agent that reads AGENTS.md and skills works; Claude on the web is the path the starter sets up and documents first. The person opens Claude on the web or the Code tab in the Claude mobile app (or follows the link on their new site), picks the site’s repository, and asks in plain words. Claude works on its own branch in a cloud sandbox, guided by the repo’s skills, runs `carapace check`, and pushes. The person clicks **Create PR**, the host builds a preview of that branch, they open the preview link, and they merge on GitHub. With Auto-fix on, Claude watches CI and fixes failing checks itself, which is the guardrails loop with no terminal anywhere.

What the starter writes so this works:

- **`CLAUDE.md`** that imports `AGENTS.md` (`@AGENTS.md`). Cloud sessions load `CLAUDE.md` from the clone; the docs don’t say they read `AGENTS.md` directly.
- **Committed skills** in `.claude/skills/` (see the skills library below).
- **A `SessionStart` hook** in `.claude/settings.json` that runs `npm install` when `CLAUDE_CODE_REMOTE` is set, so `carapace check` runs in the session. The npm registry is reachable by default; `mcp.docs.astro.build` isn’t and needs adding to the environment’s allowed domains (it matters for engineers more than for content changes).
- **Branch protection on `main` with `check` required.** The cloud session’s GitHub proxy doesn’t limit which branches a push can update, so protection is what keeps an agent off `main`. On this path it’s essential, not optional.

Also true there: Chrome is installed in the sandbox, so `inspect` and Chrome DevTools MCP can run headless, and Claude can open the host’s preview deployment itself and post the links for the person to try. The sandbox’s network is limited by default, so the host’s preview domain (for example `*.workers.dev`) has to be in the environment’s allowed domains; the placeholder page’s steps say so. `.claude/settings.json` allow rules don’t apply in Anthropic-hosted sessions; hooks and deny rules do.

What it asks of the person: a Claude plan that includes Claude Code (Pro or above), a GitHub account, and Claude’s GitHub App approved for the site’s repository. Claude can read a public repo without the app but can’t push (seen 2026-12-22), so the `build-site` skill checks it can push before it builds anything. That goes in the honest trade-offs.

**An independent check on every PR** (GitHub Actions). The agent that made a change shouldn’t be the only one grading it. A workflow in the starter runs a separate agent session in an Actions VM: it opens the preview with Chrome DevTools MCP, clicks through the changed pages and any flows (navigation, forms), watches console and network requests (flagging any unexpected domain), runs `inspect`, and posts a plain-words summary with screenshots on the PR. The full logs stay in the Actions run for anyone who wants them. It needs one API key as a repo secret, which the starter’s README explains. Without the key, the deterministic part (`check` and `inspect` against the preview) still runs.


- **`AGENTS.md`:** the house rules. Use components, never raw HTML or CSS. Fill every required field. Never edit `dist/`, `behaviours/` or the checks. Run `carapace check` before every commit, with no options: never `--no-build`. It also says where things live.
- **`docs/components.md`:** every tag, attribute, allowed value and example, from the registry.
- **`skills/`**, one folder each with a SKILL.md and a small script:

**Browser tools for agents (dev time).** The starter ships MCP config for each agent (`.mcp.json` for Claude Code, `.vscode/mcp.json`, `.cursor/mcp.json`) with **Chrome DevTools MCP** for everything in the browser: opening pages, console, network, performance traces, and clicking through flows. It runs locally through `npx`: no hosting, no auth, no tokens. A `verify-in-browser` skill has the agent start `carapace dev`, open each page it changed, read the console and network, run a performance trace, click through anything interactive, and fix what it finds before it finishes. Playwright isn’t an MCP server here: it powers `carapace inspect --browsers all` for the Firefox and WebKit checks Chrome can’t do, and `inspect` is also the fallback for agents without MCP and the repeatable evidence for the PR.

**Agents finding the dev server.** `carapace dev --background` starts the server, waits until it answers, and writes its URL and process ID to `.carapace/dev.json`; `carapace dev --status` and `--stop` read it. Skills read that file instead of guessing a port, so the same steps work on a laptop, in a cloud agent’s sandbox, or in a CI runner, where Chrome DevTools MCP runs Chrome headless (GitHub’s Ubuntu runners include Chrome). Iteration uses `dev`; anything measured (Lighthouse, page weight) runs against the built site through `carapace preview`, since a dev server’s numbers aren’t representative. People see CI work through `inspect` screenshots and the host’s preview URL, not the runner’s localhost. Cloud sandboxes may block outbound network; the remote Astro Docs MCP then needs `mcp.docs.astro.build` allowed.

**Astro Docs MCP, preconfigured too.** The same config files include Astro’s official docs server (remote, `https://mcp.docs.astro.build/mcp`, nothing to install). It keeps agents on current Astro APIs instead of the older versions in their training, which is the main way agents go wrong in Astro.

**The skills library.** Each skill is a SKILL.md with exact steps, a small deterministic script where one helps, and a “done when” line, so agents follow a known path instead of guessing. Only a skill’s name and one-line description load until it’s needed, so a large library costs almost nothing. The library ships as `@carapace-cms/skills` and updates with `npm update`. Skills are **copied into the repo and committed**, in `.claude/skills/` and `.agents/skills/`, not linked from `node_modules`: a cloud session (Claude on the web) loads skills from the clone before anything is installed. `carapace upgrade` refreshes the copies, so new skills arrive through the same reviewed update PR as everything else.

| Skill | Does | Done when |
| --- | --- | --- |
| new-page | Creates the file with metadata and picks the layout. First looks for existing pages on the same subject (titles, descriptions, headings): if one is close, it asks the person whether to improve that page instead, or to make the new page the home for the subject and redirect the old one to it (decided 2026-12-23, Mike) | `check` passes; the page renders in `dev`; any page it replaced redirects to it |
| edit-page | Edits within the rules | `check` passes |
| add-image | Optimises and places the file; writes alt text by looking at it | Alt text present; size within budget |
| seo-review | Rewrites title and description to fit length and intent | Both within limits; one H1 |
| update-nav | Edits `nav.json` | Schema valid; no broken links |
| add-redirect | Adds a redirect when a page moves, is merged into another or is removed. `check` asks for it (see Redirects) | Old URL returns 301 to the new one; `check` passes |
| fix-check | Reads `check` output and applies each listed fix | `check` passes |
| verify-in-browser | Opens changed pages through Chrome DevTools MCP and clicks through them | No console errors; no new requests; scores held |
| preview | Pushes the branch and gets a pull request opened (in Claude on the web, the person clicks **Create PR**, since `gh pr` is blocked there; elsewhere the agent opens it), then posts the host’s preview link in plain words | The link is on the request |
| publish | Checks, then merges when green | Merged; the deploy succeeded |
| rollback | Reverts a merge or restores a page from history | The previous version is live |
| upgrade | Runs `carapace upgrade`, applies any remaining fix lines, inspects the changed pages | `check` passes; `.carapace-version` matches the installed package |
| add-block | Engineer only: a new component and its registry entry, for review | Its rendered HTML passes the same checks as content |
| add-behaviour | Engineer only: a new island with tests, for review | Tests pass; JS budget held |

- **Images through agents:** scripts handle bytes; agents handle words. No image passes through the model’s context as data.
- **llms.txt** serves agents *reading* the finished site, a separate audience from the ones editing it.

## Portability and install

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

**The browser path (the main one)**, run end to end on 2026-12-22 with Claude in Chrome guiding it.

| Step | The person does | What happens |
| --- | --- | --- |
| 1. carapace-cms.com, Get started | Installs the Claude in Chrome extension. The button links straight to its Chrome Web Store listing, one click from “Add to Chrome” | Claude can now open tabs and walk them through forms in their own browser, where they are signed in |
| 2. Same page | Clicks **Set up my site with Claude** | Opens a new Claude chat with a short prompt already written. The prompt carries the Deploy to Cloudflare link for the starter |
| 3. Cloudflare’s deploy form, opened by Claude in a new tab | Signs in or up, connects GitHub (Cloudflare’s own app), types a name, says yes to Deploy | Claude explains each field, asks one thing at a time and asks before clicking Deploy. Cloudflare copies the public `carapace-starter` repo into their GitHub account, sets up builds and puts the site online at a `workers.dev` address |
| 4. GitHub | Approves Claude’s GitHub App for the new repository | Claude tells them the site’s address, then walks them through the approval. Without it Claude can read a public repo but can’t push to it |
| 5. Their new site | Clicks **Build it with Claude** on the placeholder page (or Claude clicks it) | Opens `claude.ai/code?prompt=…&repositories=owner/repo`: Claude Code on the web with the starter prompt and their repo pre-selected (documented by Anthropic under “Pre-fill sessions”). The starter reads its own repo name from git at build time |
| 6. Claude Code on the web | Finishes the sentence, presses Enter, answers the questions one at a time | The `build-site` skill first checks it can push, then asks, builds the pages, runs the checks and pushes a branch |
| 7. Preview and publish | Clicks **Create PR**, opens the preview link, asks for changes in plain words, clicks **Merge** on GitHub | Cloudflare rebuilds; the site is live |

**The setup prompt** is short, numbered and has the link on its own line, so anyone can see it does nothing dangerous. The Get started page shows the same text the button sends.

```
Help me set up a new website with Carapace.

1. Open this page in a new tab:
https://deploy.workers.cloudflare.com/?url=https://github.com/Mike-pw/carapace-starter

2. Walk me through it one question at a time. I'll sign in and pick the name myself.

3. Ask me before you click Deploy.

4. When my site is live, tell me its address. Then help me let Claude edit my new repository on GitHub.

5. Open the "Build it with Claude" button on my site.

6. Show me a preview before anything goes live. I'll click Merge myself.
```

Why Claude guides instead of a plain Deploy button: Cloudflare’s flow ends on the build log with no obvious way back, and Claude knows when the build finishes, what the repo is called and what comes next. The plain **Deploy to Cloudflare** button stays on the page for people who’d rather do it by hand.

Links pre-fill but never start a session; the person presses Enter. The setup prompt opens regular Claude chat (`claude.ai/new?q=…`, which Anthropic doesn’t document), because that is where Claude in Chrome works. The build link must open Claude Code on the web, where the repo is cloned and work can be pushed. Other apps get “copy the prompt” (ChatGPT’s `?q=` and Cursor’s `cursor.com/link/prompt?text=` pre-fill a prompt but not a repo; no link format was found for Codex cloud).

**Defaults are detected; the person only picks preferences.** Every form on the way works if they change nothing but the site’s name: commands and settings come from the starter’s files, and no choice they can make breaks the site. Public or private repo and which API token to use are their call. Seen on Cloudflare’s deploy form (2026-12-22): the project name pre-fills from `wrangler.jsonc` (the starter uses `my-site`); build, deploy and preview commands are detected from `package.json`; the repo is public unless they tick “Create private Git repository”; preview builds are on and Cloudflare Access is off by default; the build token is created by Cloudflare automatically (an account that already has one gets it pre-selected), and it is account-wide, which the docs say plainly. The button’s link can’t pre-fill values, so the Get started page says: “Change the name if you like, click Deploy, ignore the rest.”

**What the test runs showed** (minimal starter at `github.com/Mike-pw/carapace-starter`, two runs on 2026-12-22, the second guided by Claude in Chrome from the Get started page).

- **The new repo is public** unless the person ticks “Create private Git repository”. Its one commit is by `cloudflare[bot]`, and the name in `wrangler.jsonc` is rewritten to the name they typed.
- **The git remote exists in Cloudflare’s build**, so the placeholder page and the Claude link carry the right `owner/repo`.
- **`public/_headers` are applied**: CSP, HSTS, `nosniff` and the referrer policy are on the live site, the 404 page returns 404, and `_headers` itself isn’t served.
- **Claude in Chrome follows the short prompt well.** It opened the form in a new tab, didn’t pick between two Cloudflare accounts on its own, read the starter’s code and said what it found, listed the steps, and stopped before Deploy. It quotes the starter’s README to the person, so the README is onboarding copy.
- **Claude needs its GitHub App on the new repo before it can push.** In the first guided run it built the whole page and only then found the push refused. Someone whose app covers only selected repos gets a prompt to add the new one. The access step now comes first in three places: the setup prompt, the placeholder page and the `build-site` skill.
- **The whole path produced a real page.** From one sentence, Claude built a homepage with a drawn SVG, pushed a branch, and the person merged pull request #1. Cloudflare rebuilt and the page went live, with the SVG served through Astro’s image pipeline and the CSP intact.
- **Preview links need a `previews` block in `wrangler.jsonc`.** Cloudflare builds branches with `npx wrangler preview`, which fails without it, so the first pull request had a failed check and no preview. With `"previews": {}` added, the check passes and Cloudflare’s bot comments on the pull request with a preview address (`<id>-<name>.<account>.workers.dev`) that carries the same headers. The starter now has the block.
- **Nothing stopped a merge with a failed check, and Claude did the merging.** With Claude in Chrome, Claude can click Merge in the person’s browser, and in the test it merged before the person saw a preview. Branch protection with required checks is still not set by anything in this path, and the skills need to say that Merge is the person’s click, after they have opened the preview.
- **A person with more than one Cloudflare account** has to pick one first. A new user won’t see that screen.

Still open:

- A brand-new Cloudflare account: the sign-up and connect-GitHub screens, and that the token defaults to “create new”.
- Whether the skill’s dry-run push is refused in a cloud session without write access, as it should be.
- Whether the line breaks in the setup prompt survive the `claude.ai/new?q=` link.
- Whether choosing “Only select repositories” for Cloudflare’s GitHub app stops it creating the new repo. Claude suggested that choice unprompted.
- Mobile, where there is no Claude in Chrome. The plain Deploy button is the path there.
- The Import a ruleset button on a brand-new free account (who turns protection on is decided, see “Guardrails as policy”).

Still to write: a guide for adding a custom domain and DNS on Cloudflare. It is ordinary host setup, and Claude in Chrome can walk the person through it the same way as the deploy form.

**Two front doors, both ending protected** (decided 2026-12-23; this replaces “no Carapace installer” from 2026-12-22).

1. **The browser path, which is the Get started page.** Nothing is installed. Cloudflare’s button creates the repo and the hosting, Claude asks the questions, and the `onboard` skill gets the ruleset turned on.
2. **The terminal path, `npm create carapace` (v0.2).** For people with Node and `gh`. It uses the person’s own `gh` sign-in and never an OAuth app of its own, so there is no new app to trust and nothing of Carapace’s holds a token. It creates the repo from `carapace-starter`, applies the ruleset that came with the copy (the same call as `carapace harden`), sets up hosting and prints the next step. Without `gh` it says to install it, or prints the manual steps. This is what gives the terminal path a reason to exist: one command that ends fully hardened.

Why the change: the 2026-12-22 decision rested on the browser path doing everything an installer would. It can’t turn on branch protection, and something that runs as the person can. The cost named then still holds, a package to maintain and a second path to keep honest, so the CLI stays thin. It is the template copy, `harden` and hosting, with no logic of its own that the browser path lacks.

Before it is built: check whether a new repo can be connected to Cloudflare’s builds without the dashboard (the Deploy button does this in one form). If it can’t, the CLI opens the Deploy form for that step. `create-carapace` on npm is v1’s installer at 0.1.0 (two repos and an MCP server), so the new one ships as a new major version of that name. Until v0.2, the terminal path is Astro’s own installer: `npm create astro@latest -- --template Mike-pw/carapace-starter`, then `npx carapace harden` once that exists.

**An agent starting from an empty folder** uses the same command with `--yes`, or clones the starter. Nothing in the starter signs in, deploys or waits for a callback; anything that needs the person’s account is a step for them.

**Without Cloudflare:** the Get started page also offers GitHub’s pre-filled “create from template” link (`github.com/new?template_owner=…&template_name=carapace-starter&name=…`) for people who want GitHub Pages or another host. The page watches GitHub’s public API for the new repo and then shows **Build it with Claude**; hosting is then a separate guided step.

**No Carapace app asks for access to anyone’s GitHub.** The only apps the person authorises are Cloudflare’s (to deploy) and Claude’s (to save its work), each for an obvious reason. A Carapace sign-in helper could save a click, but a stranger’s app asking for write access, even to one repo, is what malicious apps look like, and “to save you a click” isn’t a good enough reason to ask for that trust. People create their own repo; Carapace never holds a token.

**Rules for every step:** one obvious button per screen; defaults over questions; a copy button wherever a link can’t pre-fill; returning to the page shows their progress; and a private, cookie-free count of how many people reach each step, so the step people abandon is the one that gets fixed.

**Hosts, offered with the trade-off:**

| Host | Good | Catch |
| --- | --- | --- |
| Cloudflare Workers, static assets (default) | The Deploy button creates the repo and the hosting in one flow; free; preview links for branches; real security headers (CSP, HSTS, `frame-ancestors`). Not Pages: the button only supports Workers, and Cloudflare’s Astro guide points there | One more account; a custom domain has to be on Cloudflare; previews are public by default |
| GitHub Pages | No extra account; deploys from the same repo | Free only for public repos (private needs a paid GitHub plan); no preview per change without extra Actions work; CSP only as a `<meta>` tag, no HSTS or `frame-ancestors` |
| Netlify, Vercel | Preview links and headers, like Cloudflare | One more account each |

Forms, uploads and scheduling need a server or a secret, so they’re add-ons, each pasting at most one secret into the host’s dashboard.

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
- Protected folders depend on the hub’s branch protection, which the person turns on (a few clicks, or one command) and which GitHub may limit on private repos for free accounts. Without it, the host’s build still refuses a change that breaks the rules, the pre-commit hook and CI still run every check, and `check` warns.
- AstroDeck’s build-a-site workflow is further along today; Carapace’s is new.
- Getting started needs a GitHub account and, on the main path, a Cloudflare account, with a permission screen for each of Cloudflare and Claude. GitHub Pages avoids the Cloudflare account but is free only for public repos. Only the optional terminal path needs Node.
- Working through Claude on the web needs a Claude plan that includes Claude Code (Pro or above), and merging happens on GitHub. The independent PR check needs an API key.
- There’s no visual editor. Changes happen by asking an agent and checking a preview; people who want to click on the page should use a visual editor.

**Saying it on the website.** Every claim has a check or a published measurement behind it.

| Page | Says |
| --- | --- |
| Home | Speaks to a non-technical person first (“Describe your site. An agent builds it. Nothing you ask for can break it.”), then the three differentiators with one line of proof each, then **Get started** |
| Get started | The two front doors (Terminal and Browser tabs), ending in the starter prompt with per-app buttons; static HTML that builds its links from the form, built with Carapace |
| Why a package, not a template | What `npm update` brings, the trade-off above, and a real upgrade diff |
| Upgrades that fix your content | One migration end to end: the update PR, the rewritten line, `check` passing |
| Carapace vs AstroDeck | A fair table, including where AstroDeck is better and the “choose if” lines above; dated, and rechecked each Carapace release |
| Benchmark | The 10-task results, method and raw data |

**How to prove it, not just claim it:** run the same 10 site tasks with an agent on Carapace and on AstroDeck (and a plain Astro starter), and publish tool calls, tokens, time, failures, check results and the Lighthouse results. Start with building a site from a one-sentence brief (AstroDeck’s strength, so measure it honestly), then weight the rest toward work after launch, phrased the way a non-developer would ask (“change our opening hours”, “add Priya to the team page”, “swap the photo at the top”, “add a pricing page”), plus applying a version upgrade, since that’s where the differences show. Use AstroDeck’s eval format: a `prompt.md` and an `expected.md` with objective pass criteria per task. Run a small version at v0.1, so there’s a number to show early.

**Rendering:** Astro is static by default, and the Carapace preset stays 100% static. A page or endpoint can opt into server rendering (`prerender = false`) when something is genuinely dynamic, such as a form handler, and `check` lists every page that isn’t static so it’s always a visible choice.

**Naming:** the project is Carapace and the front door is the Get started page and the `carapace-starter` template. Packages publish under the `@carapace-cms` scope (decided 2026-12-22; `@carapace` was taken): `@carapace-cms/astro` (the integration), `@carapace-cms/recommended` (the preset), `@carapace-cms/skills` and `@carapace-cms/inspect`. The scope is protected, so no lookalikes, and it matches the names already owned (`carapace-cms`, `create-carapace`). The integration’s `package.json` carries the `astro-integration` keyword so Astro’s directory lists it. Plain `carapace` on npm belongs to an unrelated package. **Publishing:** packages are published from GitHub Actions with npm’s trusted publishing (OIDC), so no npm token is stored anywhere and each release carries provenance. To be confirmed when the first release is set up.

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
| v0.2 | `@carapace-cms/recommended` and a default theme: seo (meta, canonical, sitemap, robots, the share-image template), aeo (llms.txt, `.md` copies, JSON-LD, RSS), images, checks, headers. The real `carapace-starter` built on the packages (today’s test starter holds its own layout and rules; those move into the packages). The Get started page; guardrail files, the ruleset file, `carapace harden`, the `check` warning for an unprotected `main` and the `onboard` skill’s protection step; `npm create carapace`; the custom-domain guide; `carapace upgrade`, the migration format, the upgrade-path CI job and the update-PR workflow |
| v0.3 | The agent layer (generated AGENTS.md and CLAUDE.md, block reference, committed skills, the cloud-session setup hook) and the `inspect` tool; a tested getting-started guide for each of the main coding tools; the independent PR check in GitHub Actions; a non-developer’s change end to end in Claude on the web, measured |
| v0.4 | **Workbench**, an optional workflow template for agents other than Claude on the web and for work started from an issue: comment on an issue, an agent works in a CI VM, inspects its own result, and opens a PR with before-and-after screenshots, the preview link and a table of what moved (Lighthouse, page weight, accessibility, console errors). Bring-your-own agent: one secret. |
| Later | Add-ons: Markdown content negotiation, forms, image CDN, scheduled publish, search, i18n, an optional MCP connector for chat-app users |

**Reused from Carapace v1** (copied in, not forked; v1’s hand-rolled static generator is retired in favour of Astro): the sanitizer, the component descriptions, the image pipeline, seo and structured data, alt-text backfill.

**Decided 2026-12-22**

- **Package names:** the `@carapace-cms/*` scope (see Naming). `inspect` ships as `@carapace-cms/inspect`, so Playwright stays out of normal installs.
- **Licence:** MIT, the same as Astro and v1.
- **Language:** TypeScript, compiled to JS before publish. Matches v1, so reused pieces copy over as they are.
- **Repo:** one monorepo (`carapace-cms`, pnpm workspaces) holding the packages (`packages/`) and the Carapace website (`apps/website`), which uses the local packages directly. A CI job runs `npm pack` on the packages, copies the starter into a temporary folder, installs those packed files into it, builds it, and runs `check`, so the real install path is tested on every change.
- **Content format:** Markdoc (`.mdoc`) only; no plain `.md` content files.
- **Content folder:** `content/` at the site’s root, read by Astro’s content loaders. Authors and agents edit `content/`; everything else is protected. Checked 2026-12-22 on Astro 7.5.3 with `@astrojs/markdoc` 2: images next to `.mdoc` files in `content/` (and its subfolders) are optimised in both `build` and `dev`, through the `image()` schema helper in metadata and through inline `![alt](./photo.png)` in the body. Each comes out as hashed WebP with width and height. One quirk: an inline body image also copies its original file into `dist/_astro/`; metadata images don’t. So no fallback to `src/content/site/` is needed. See `docs/research/content-images.md`.
- **Existing Astro sites adopt gradually.** Content rules (the Markdoc grammar and the allow-list) apply only inside Carapace’s `content/` folder, so the rest of the site keeps working as it is. The check on the built HTML and the CSP are strict by default and cover every page of the site, a hand-written one in `src/pages` included. A hand-written page that isn’t ready goes on the legacy list (decided 2026-12-23): `carapace({ legacy: ['src/pages/old/**'] })`, files or patterns from the site’s root. A listed page skips the check on the built HTML, and the build takes the CSP meta tag out of it. It is a loud opt-out: `check` warns for every listed page on every run, and the build names them too. The aim is a list that shrinks to nothing. A page in `content/` can’t be on it: an entry under `content/` is a config error, and a content page comes from Carapace’s own route, which no entry can match. There is no warn mode for the whole site, because that turns into “never strict”. Site-wide checks (accessibility, links, performance, headers) start in warn mode and are turned up to errors when the site is ready.
- **v1:** tagged `v1` and kept on the `v1.x` branch (not `v1`, which would clash with the tag); `main` starts fresh with one ordinary commit, no force push.
- **The live site stays on v1 until v2’s is ready.** carapace-cms.com builds from the separate `carapace` repo against `carapace-cms@1.25.0` on npm. That repo isn’t changed or archived while v2 is built. Once v2’s website (`apps/website` in the monorepo) is ready, the domain moves to it, then the old `carapace` repo is archived.

**Decided 2026-12-23, after v0.1**

- **One package for now.** No `@carapace-cms/core` split out of `@carapace-cms/astro` until there is a second engine.
- **The starter’s source lives in a folder of this repo**, built and tested in CI against the packages, and copied out to the public `carapace-starter` template repo on release. The Deploy to Cloudflare button keeps pointing at that repo.
- **The website stays in this repo** for now. Whether it moves to a repo of its own, made from the starter, is looked at again once the package is on npm.
- **Front doors are built from the least technical to the most:** the browser path on the Get started page first, then `npm create carapace`. Both need the real starter on the package from npm, so the starter comes first.
- **npm.** Mike owns the `@carapace-cms` scope and the v1 names (`carapace-cms`, `create-carapace`). `create-carapace` gets a new major version for v2’s `npm create carapace`.
- **v1 is retired once carapace-cms.com runs on v2.** HANDOFF.md has the list of what v1 left behind.

**Open questions**

- ~~How does a non-developer reach the agent?~~ Decided: Claude on the web (see Agent layer). Still true on every path: `check` failures must read in plain words when an agent relays them, and the preview link is the non-developer’s main way to see a change.

- Measure it: run the same 10 site tasks with an agent on Carapace and on a plain Astro or Next starter, and compare tool calls, tokens, time and failures.
