# @carapace-cms/astro

The Carapace integration for Astro 7. Version 0.2, in beta: pages in Markdoc, 30 blocks, `carapace check`, `carapace format`, a strict Content Security Policy and plugins.

## A site

A site has no page files. Every page is a `.mdoc` file in `content/`, and its address follows the folder: `content/about.mdoc` is `/about/`. Four small files wire it up. `npm create carapace` writes them all.

```js
// astro.config.mjs
import site from '@carapace-cms/astro/config';
export default site();
```

```js
// markdoc.config.mjs
import carapaceMarkdoc from '@carapace-cms/astro/markdoc';
export default { extends: [carapaceMarkdoc()] };
```

```ts
// src/content.config.ts
import { pages } from '@carapace-cms/astro/content';
export const collections = { pages: pages() };
```

```text
# .carapace-version
0.2.0
```

The last one holds the Carapace version the content was last migrated to. `check` names the right value when the file is missing (see "The version file" below). The first three are the same on every site: what a site sets is in `carapace.settings.json`, and its own blocks and plugins are in `src/blocks.mjs` (see "Options" below).

A page:

```markdoc
---
title: Opening hours
description: When the shop is open.
---

# Opening hours

{% callout type="note" %}
Closed on public holidays.
{% /callout %}
```

## The page around it

Carapace draws the page a piece of content sits in: a skip link, a header with the site's name and menu, and a footer. The menu marks the page being shown. A site needs no layout and no CSS of its own.

The name and the menu come from `content/site.json`:

```json
{
  "name": "Riverside Bikes",
  "nav": [
    { "label": "Home", "href": "/" },
    { "label": "Repairs", "href": "/repairs/" }
  ],
  "footer": "Open Tuesday to Saturday, 9 to 5."
}
```

Every key is optional. `url` is the site's address (see "Being found and shared"). `footer` is one line of text in the footer. The footer ends with a small "Built with Carapace" link, and `"credit": false` leaves it out. A value of the wrong kind stops the build and names the field.

Every page in `content/` links one stylesheet, a file, never a `<style>` element. It holds Carapace's styles for the page frame and the blocks, then the site's own `src/styles/theme.css` and `src/styles/custom.css` when those files are there. A site sets its named values in `theme.css`, which holds nothing else and passes the guard by itself, and writes rules of its own in `custom.css`, which waits for the owner. Colours, fonts, corner radius and spacing are CSS custom properties, listed with what each one colours at the top of `styles/carapace.css` in this package:

```css
/* src/styles/theme.css */
:root {
  --accent: #b00020;
  --font-heading: Georgia, serif;
}
```

The stylesheet has a dark look, for a visitor whose device is set to dark. It is one `@media (prefers-color-scheme: dark)` block that sets the colours again and nothing else. A colour set in `theme.css` as above holds in both settings, so a site that changes a colour sets a dark value for it too, or checks that the one value reads well on both backgrounds:

```css
@media (prefers-color-scheme: dark) {
  :root {
    --accent: #ff8a9c;
  }
}
```

A site with one look sets every colour of that block back to its light value in a block like it, and adds `color-scheme: light` to `:root`.

In the menu, the link of the page being shown has `aria-current="page"`. On a page deeper in a section the section's link has `aria-current="true"`.

A site that wants more than that names its own layout in `carapace({ layout })`. It can replace the default one, or wrap it and fill its named slots: `head`, `brand`, `header-end`, `main` and `footer`.

```astro
---
import Default from '@carapace-cms/astro/layouts/Default.astro';
const { page } = Astro.props;
---
<Default page={page}>
  <link slot="head" rel="icon" href="/favicon.svg" />
  <slot />
</Default>
```

A hand-written page in `src/pages/` doesn't get the stylesheet on its own. It can import `@carapace-cms/astro/styles/carapace.css`.

## Being found and shared

The build writes what a search engine and a shared link need, from the pages it made. Nobody keeps any of it by hand.

- **Share tags, on every page.** `og:title` and `og:description` from the page's `title` and `description`, `og:type`, the site's name, and `twitter:card`.
- **A canonical link**, the one address search engines should list for the page, with `og:url` beside it.
- **A share image**, the picture a shared link shows, drawn for every page in the site's colours from `theme.css`: the site's name, the page's title and its description on the left, with the site's logo when it has one, and a panel in `--accent` on the right. It is a 1200 by 630 PNG in `_share/`, with `og:image` and the large card set in the page's head.
- **`sitemap.xml`**, listing every built page except the 404 page and a page with `noindex: true`.
- **`robots.txt`**, which lets every crawler in and points to the sitemap.
- **Structured data**, one JSON-LD block in each page's head: the site, the page as part of it, and the way down to the page from the home page. Questions and answers, an article, a plan's price and the business's details are added where the page or the site has them. It all comes from what the page draws, so it can't say something the page doesn't.
- **A Markdown copy of each page**, next to it: `/about/` has `/about/index.md`, and the page's head links to it. An AI tool reads that in place of the HTML. Each block is written the way its registry entry's `markdown` rule says, so a card is a heading and a paragraph and a button is a link.
- **`llms.txt`**, the pages as a short Markdown list with each one's title and description, linking to the copies. And **`llms-full.txt`**, every copy in one file.

The canonical link, the share image, the sitemap and the structured data need the site's address. Set it once, in `content/site.json`:

```json
{ "name": "Riverside Bikes", "url": "https://riversidebikes.example" }
```

`site` in `astro.config.mjs` does the same, and wins when both are set. With no address the build says so, and writes the share tags, a `robots.txt` with no sitemap line, and an `llms.txt` whose links are paths.

It only adds:

- A `sitemap.xml` in `public/`, or `@astrojs/sitemap` in the config, is used as it is.
- A `robots.txt` in `public/` keeps its words. If it names no sitemap, the build adds that one line.
- A tag the site's own layout writes into the `head` slot is not written twice. That goes for a JSON-LD block too.
- An `llms.txt`, an `llms-full.txt` or a page's `.md` copy that the site has is used as it is.
- A page that already names an `og:image`, from the layout's `head` slot or its own head, gets no picture.

The share image is drawn with no browser. The words become shapes, from a font this package ships (Manrope, under the SIL Open Font License), so the picture is the same on every machine. `sharp`, which Astro installs for its own images, writes the PNG. A title in a script that font doesn't hold, such as Chinese or Arabic, gets no picture, not a row of boxes.

A layout that replaces the default one, and a hand-written page in `src/pages/`, write their own head. The sitemap and `llms.txt` still list their pages. A hand-written page has no Markdown copy, because there is no content file to make it from. A picture in a copy keeps the address it has in the content file (`./photo.jpg`), which is not where the built picture is.

## Options

A site's settings are data, in `carapace.settings.json` at its root. Every one is optional, and a name that isn't one of these stops the build.

```json
{
  "layout": "./src/layouts/Site.astro",
  "forms": {
    "contact": {
      "endpoint": "https://forms.example.com/contact",
      "fields": [{ "name": "email", "label": "Email", "type": "email", "required": true }]
    }
  },
  "embeds": ["player.vimeo.com", "www.loom.com"],
  "collections": { "recipes": { "fields": { "serves": { "type": "number" } } } },
  "analytics": { "cloudflare": "0123456789abcdef0123456789abcdef" }
}
```

- `layout`: the layout every page renders in. Leave it out for Carapace's own (see "The page around it").
- `forms`: the site's forms, by name. A page picks one with `{% form name="contact" /%}`. Each holds where it posts and its fields. `agents/forms.md` has all a form takes.
- `embeds`: the hosts an embed may come from. This replaces the default list, `www.youtube-nocookie.com` and `player.vimeo.com`. Each entry is one exact host.
- `collections`: folders of pages that share fields, such as recipes or team members. `agents/collections.md` has the rest.
- `analytics`: visitor counts, off unless set. The token from Cloudflare's Web Analytics snippet.

Code is kept apart from settings. A site's own blocks and its plugins are in `src/blocks.mjs` (`export const blocks = { ... }` and `export const plugins = [ ... ]`; `agents/own-blocks.md` has the rest). A list of plugins can hold lists, so a preset goes in as it is.

One option is left in `astro.config.mjs`, for a site that had pages before Carapace: `site({ legacy: ['src/pages/old/**'] })`. A listed page skips the check on the built HTML and gets no Content Security Policy, and every run names it. A page in `content/` can't be listed. The aim is a list that shrinks to nothing.

A site that builds its own Astro config can use the integration directly: `integrations: [carapace(), markdoc()]`, with `carapace` from `@carapace-cms/astro`. It reads the same settings file.

## Analytics

Off unless the site sets it. With `"analytics": { "cloudflare": "<token>" }` in `carapace.settings.json`, every page in `content/` loads Cloudflare Web Analytics, on the built site and never in `dev`.

1. In Cloudflare, open Web Analytics and add the site. Pick the JS snippet, not the automatic setup.
2. Copy the token from the snippet, 32 characters, into `carapace.settings.json`. The token is public. Every visitor's browser sees it.

Cloudflare's automatic setup doesn't work on a Carapace site, and that is on purpose. It adds a script after the build, the page's policy has no hash for it, and the browser refuses it. The setting works because the build writes a small loader, Astro puts its hash in the policy, and the loader brings in the beacon. So an analytics script is on a page only when the site's settings asked for it.

A hand-written page in `src/pages/` can add `<Analytics />` from `@carapace-cms/astro/components/Analytics.astro`. It loads nothing when the setting is off.

## Plugins

A plugin is a plain object with a name. It can add metadata fields (the fields between a page's `---` lines, which Markdown tools call front matter), blocks and a check.

```js
export default function reviews() {
  return {
    name: 'reviews',
    // Metadata fields. `example` is the line as an author writes it.
    schema: {
      owner: { type: 'string', description: 'Who keeps the page up to date.', example: 'owner: Dana' },
    },
    // Blocks: a registry entry, plus the .astro file that renders it.
    components: {
      pullquote: {
        description: 'A line someone said, set apart from the text.',
        useWhen: 'One sentence from a named person should stand out.',
        attributes: { by: { type: 'string', description: 'Who said it.', required: true } },
        children: 'flow',
        example: '{% pullquote by="Dana" %}\nIt builds in a second.\n{% /pullquote %}',
        markdown: ({ by }, children) => `${children.join('\n\n')}\n\n${by}`,
        behaviour: null,
        component: './src/blocks/Pullquote.astro',
      },
    },
    // Returns problems: { level, file, line, message, fix }. An error fails the build.
    check(site) {
      if (site.built) return []; // The second run, on the built pages.
      return site.pages
        .filter(({ data }) => data.owner === undefined)
        .map(({ file }) => ({
          level: 'warn',
          file,
          line: 1,
          message: 'The page has no owner.',
          fix: 'Add a line between the --- lines, like this: owner: Dana',
        }));
    },
  };
}
```

- A field's `type` is `string`, `number`, `boolean`, `date` or `url`. Add `required: true` or `values: [...]` when it needs them.
- `check` runs before the build with the content (`site.pages`), and again after it with the built pages (`site.built.pages`).
- Two plugins that register the same tag, or add the same field, are a config error. So is a tag or a field Carapace already has.
- Every example has to work. A block's `example` has to pass `carapace check` as a page of its own, and a field's `example` has to be a line the field takes. One that doesn't is a config error, because the examples are what the docs teach.
- Carapace's own blocks and checks run through the same hooks, first.

The types are exported: `CarapacePlugin`, `Field`, `Block`, `Site` and `Problem`.

## What a build does

1. Runs `carapace check` on `content/`, and stops with its report if a page has an error.
2. Builds the site, with Astro's Content Security Policy on. The policy holds the hash of every script Astro bundles, `object-src 'none'`, `base-uri 'none'`, a `form-action` and a `connect-src` written from the forms, and a `frame-src` narrowed on each page to the hosts its own embeds use (`'none'` on a page with no embed).
3. Reads every built page, and fails on anything outside the allow-list: a `<style>`, a script the policy doesn't hold, an `on*` or `style` attribute, a `javascript:` or `data:` address, or an iframe that isn't a sandboxed embed from a host on the list. A JSON-LD block (`<script type="application/ld+json">` with JSON inside) passes as data.

## What `carapace check` does

```
npx carapace check [--json] [--no-build] [--root <folder>]
```

1. Checks every page in `content/`, and prints every problem with its file, line and fix. That includes a page that isn't in canonical form (run `carapace format`) and a missing `.carapace-version` file.
2. When the content has no errors, builds the site into a temporary folder and checks every built page, as step 3 above does. Your `dist/` is left alone.

So `dev` shows the page, and `check` proves it. `--no-build` runs the first step only. It is faster, and it can't see what a layout or a component adds, so it is for a quick look. CI, a pre-commit hook and an agent's instructions call plain `carapace check`, never `--no-build`.

`dev` also serves `/_carapace/blocks/`: every block of the site, Carapace's and its own, drawn from its example in the site's own layout and styles. A build never holds that page, and `carapace check` fails a page of the site in `content/_carapace/`.

## What `carapace format` does

```
npx carapace format [--root <folder>]
```

Rewrites every page in `content/` with `Markdoc.format`, so a later change, a migration's included, shows only the lines it changed. A page is rewritten only when Markdoc reads it without errors, the formatted page reads as the same tree, and formatting it again gives the same bytes. Otherwise it is left alone, and the command says why with a fix. The formatter drops some backslashes (`1\.` would become a list) and closes a tag that was never closed, and either would change the page. It exits 1 when it left a page alone.

## The version file

Every site commits a `.carapace-version` file at its root, holding the Carapace version its content was last migrated to, such as `0.2.0`. `check` and the build fail without it. Migrations, which will use it, come with `carapace upgrade`, which is not built yet.

See [SPEC.md](https://github.com/Mike-pw/carapace-cms/blob/main/SPEC.md) for the design.
