# Blocks

Pages are Markdown plus these 13 blocks: section, grid, stack, card, media, callout, button, icon, form, figure, details, aside, table. Nothing else is accepted. An unknown tag, attribute or value fails `npm run check` with the file, the line and what to change.

Put a block tag on its own line, with a blank line before and after its content. `icon` is the one exception, because it sits inside a line of text.

This file is written from Carapace's block registry by `scripts/starter-blocks.mjs` in the Carapace repo. Don't edit it. It holds the blocks of the version in `.carapace-version`.

## section

A full-width band of the page. A page has distinct parts and one needs its own background or breathing room.

- `tone` (string, optional). The background of the band. `accent` is a pale wash of the site’s accent colour. One of `"plain"`, `"accent"`. Default `"plain"`.

Holds Markdown and other blocks.

```markdoc
{% section tone="accent" %}
## Opening hours

We are open Monday to Friday, 9 to 5.
{% /section %}
```

## grid

Columns of equal or spanned items. Several items of the same kind sit side by side, such as plans, features or people.

- `columns` (number, optional). How many columns on a wide screen. One of `2`, `3`, `4`. Default `3`.

Holds Markdown and other blocks.

```markdoc
{% grid columns=2 %}
{% card %}
**Starter.** For one site.
{% /card %}

{% card %}
**Team.** For a few people.
{% /card %}
{% /grid %}
```

## stack

Items in a row or column, with even spacing. A few unlike items belong together in a line. For matching items in columns, use grid.

- `direction` (string, optional). Which way the items run. One of `"column"`, `"row"`. Default `"column"`.
- `gap` (string, optional). The space between items. One of `"sm"`, `"md"`, `"lg"`. Default `"md"`.

Holds Markdown and other blocks.

```markdoc
{% stack direction="row" gap="sm" %}
{% button href="/pricing/" label="See the plans" /%}

{% button href="/contact/" label="Talk to us" tone="plain" /%}
{% /stack %}
```

## card

A bordered box for one idea: title, text, optional link. One idea should stand apart from the text around it. Put several in a grid.

- `href` (link, optional). Where the card goes when clicked.
- `tone` (string, optional). Use accent to make one card stand out from the others. One of `"plain"`, `"accent"`. Default `"plain"`.
- `span` (number, optional). How many grid columns the card takes up. Only matters inside a grid. One of `1`, `2`, `3`, `4`. Default `1`.

Holds Markdown and other blocks.

```markdoc
{% card href="/pricing/" tone="accent" %}
### Pricing

Simple plans for small sites.
{% /card %}
```

## media

An image, video, audio clip or embed, by reference. The page shows a picture, plays something or embeds a page. Wrap it in figure for a caption.

- `src` (url, required). The file next to the page, or the address on the video, audio or embed host.
- `type` (string, optional). What the source is. One of `"image"`, `"video"`, `"audio"`, `"embed"`. Default `"image"`.
- `alt` (string, optional). What it shows, for people who cannot see it. Needed unless decorative is true.
- `decorative` (boolean, optional). True for an image that adds nothing to the meaning. Then leave alt out. Default `false`.

Self-closing. It takes no content.

```markdoc
{% media src="./workshop.jpg" alt="Two people repairing a bicycle" /%}
```

## callout

A note, warning or tip. The reader must not miss one short point. Use sparingly, or none of them stand out.

- `type` (string, optional). What kind of point it is. One of `"note"`, `"tip"`, `"warning"`. Default `"note"`.

Holds Markdown and other blocks.

```markdoc
{% callout type="warning" %}
We are closed on public holidays.
{% /callout %}
```

## button

A link drawn as a button. The page has one thing it wants people to do, such as Get started or Book a table. One or two on a page. Any other link is a Markdown link.

- `href` (link, required). Where the button goes.
- `label` (string, required). The words on the button. Say what happens, such as Book a table.
- `tone` (string, optional). Use plain for a second, quieter button beside the main one. One of `"accent"`, `"plain"`. Default `"accent"`.

Self-closing. It takes no content.

```markdoc
{% button href="/pricing/" label="See the plans" /%}
```

## icon

An icon from the Lucide set. A small symbol helps people scan, such as next to a feature. Never as the only label.

- `name` (string, required). The name of a Lucide icon, such as check or arrow-right (lucide.dev/icons).
- `label` (string, optional). What it means, when the text next to it does not say. Leave out if decorative.

Self-closing. It takes no content.

```markdoc
{% icon name="check" label="Included" /%}
```

## form

A form a visitor fills in and sends. Its fields and where it goes are in the site’s settings, under its name. Visitors should send a message or join a list from the page itself.

- `name` (string, required). Which form in carapace.settings.json, such as contact. Its fields, its button and the address it posts to are set there, never in the page.
- `type` (string, optional). Only for a form whose settings list no fields: contact asks for name, email and message, signup for email only. Leave it out when the settings list the fields. One of `"contact"`, `"signup"`.
- `submit` (string, optional). The words on the button, when this page wants other words than the settings give.

Holds Markdown and other blocks.

```markdoc
{% form name="contact" %}
We reply within two working days.
{% /form %}
```

## figure

A picture, quote or table with a caption. Something needs a caption or credit that stays attached to it.

- `caption` (string, required). The caption. Adds to the alt text, never repeats it.

Holds Markdown and other blocks.

```markdoc
{% figure caption="Our workshop in 2026." %}
{% media src="./workshop.jpg" alt="Two people repairing a bicycle" /%}
{% /figure %}
```

## details

Text that opens when the reader clicks its summary. Only some readers need the detail, such as an answer in a list of questions.

- `summary` (string, required). The line that is always visible.

Holds Markdown and other blocks.

```markdoc
{% details summary="Can I change my booking?" %}
Yes, up to a day before.
{% /details %}
```

## aside

Related content that is not part of the main text. Background or a side story the page still makes sense without. For a warning or tip, use callout.

No attributes.

Holds Markdown and other blocks.

```markdoc
{% aside %}
The shop opened in 1987 in a converted stable.
{% /aside %}
```

## table

Rows and columns of data, with a header row. Every item has the same fields, such as prices or opening hours. Not for layout: use grid for that.

No attributes.

Holds Markdown and other blocks.

```markdoc
{% table %}
- Day
- Hours
---
- Monday to Friday
- 9 to 5
---
- Saturday
- 10 to 2
{% /table %}
```
