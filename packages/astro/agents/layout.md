# The frame around every page

`src/layouts/Site.astro` is this site's. Every page is drawn inside it. Change it when the person wants a logo, a footer with links, or an extra tag in the head of every page.

It wraps Carapace's own layout, which draws the header, the menu and the footer, and it fills that layout's named slots. Keep it that way. Don't replace the frame, and don't copy Carapace's layout into this file.

## Before you change it

- **Most things don't need it.** The site's name, menu and footer line are in `content/site.json`. Colours and fonts are in `src/styles/theme.css`. The sitemap, the canonical link and the tags a shared link reads are written by the build.
- **These need no layout either.** Each is one line:

  | To get | Write |
  | --- | --- |
  | One line across the top of every page | `"notice": "Closed 24 December to 2 January."` in `content/site.json`. With a link and a last day: `"notice": { "text": "...", "href": "/contact/", "label": "Our hours", "until": "2027-01-02" }`. After that day the notice is gone for every visitor, with no new build, and the check asks for the line to come out. With no `until`, take the line out when it is over. |
  | A page as wide as the header, for a home page of blocks | `shape: landing` in the page's metadata |
  | A list of the page's sections beside a long page | `shape: article` |
  | That list and a menu of the pages in the same folder | `shape: docs` on each page of the folder. `order: 2` in the metadata puts a page second in that menu. |

  Carapace also does a few things by itself. A menu of more than three links folds behind a button on a phone. A page inside a folder shows the way back up, and `"breadcrumb": false` in `content/site.json` turns that off. On a page with `shape: article` or `shape: docs`, each `##` and `###` heading has a small link to itself, and a press copies it. `sectionLinks: true` in a page's metadata gives any other page them, `sectionLinks: false` takes them off one, and `"sectionLinks": false` in `content/site.json` takes them off every page. `"colourSwitch": true` in `content/site.json` puts a button in the footer that switches between the theme's light and dark colours. It needs nothing in the theme: the dark colours are the ones already written for a device set to dark. An article with a `date` says the day it was published under its words, and the day it changed when it has `updated`.
- **Keep what is there:** the icon line, the `<slot />`, and the `{site.setup && <Setup />}` line.
- **One frame for the whole site.** A single page can't pick a different one.

## The slots

| Slot | What goes in it |
| --- | --- |
| `head` | Extra tags in the head of every page: an icon, a share image tag, a font preload. |
| `brand` | What the header shows in place of the site's name: a logo, with the name beside it or as its `alt`. |
| `header-end` | Something at the right end of the header. One button there needs no layout: it is `action` in `content/site.json`. Filling this slot takes that button's place. |
| `footer` | A whole footer, in place of Carapace's. |

## Examples

A logo. Put the file in `src/assets/`, name it `logo.svg` (or `.png`, `.webp`, `.jpg`), and give it its real width and height. Under that name it is also drawn on the picture a shared link shows, on white, so use the one made for a light background:

```astro
---
import logo from '../assets/logo.svg';
---
<Default page={page}>
  <img slot="brand" src={logo.src} width="120" height="28" alt={site.name} />
  ...
</Default>
```

One share image for the whole site, in place of the ones the build draws. The file goes in `public/` and the address is whole. For one page only, no layout is needed: name a picture beside the page in its metadata, `image: ./share.jpg`.

```astro
<Fragment slot="head">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <meta property="og:image" content="https://example.com/share.png" />
</Fragment>
```

A footer with links. These class names are Carapace's, so it looks like the one it replaces:

```astro
<footer slot="footer" class="site-footer">
  <div class="wrap footer-inner">
    <p class="footer-brand">{site.name}</p>
    <ul class="footer-links">
      <li><a href="/contact/">Contact</a></li>
      <li><a href="https://example.com">Made by Example</a></li>
    </ul>
  </div>
</footer>
```

## What the build refuses here

The same things it refuses in a page, because the frame is on every page.

- **No `<style>` and no `style=`.** Styling goes in `src/styles/custom.css`.
- **No `<script>`**, unless you are following `interactive.md`, beside this file.
- **No script, font or picture loaded from another site.**
- **Words a visitor reads** belong in `content/`, not here. A link label in a footer is fine.

Run `npm run check` after every change to this file. It builds the site and checks every page, so a mistake here shows up at once.

The check's accessibility rules are few and sure: a picture with no alt text, a field with no label, a link with no words. They can't judge how a layout or a component of your own looks or reads aloud. A change to a layout, a block, a script or the styles also gets axe-core's opinion of the built pages, on the pull request. It never stops the change, so read it there and fix what it found. If the person wants more, tell them to run Lighthouse or axe on the live site, both free, and bring you what it says.
