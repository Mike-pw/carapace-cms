# The site's look

Use this when the person asks for a colour, a font, rounder or squarer corners, bigger or lighter headings, another shape of button or card, or more or less space.

The look is a set of named values, the theme. Carapace's stylesheet reads every colour, font and size from a name, so changing a name's value changes it on every page and in every block. The table below is every group of names. Each name's own line, with what it changes, is in the first block of `node_modules/@carapace-cms/astro/styles/carapace.css`: look there when the table isn't enough. Don't edit that file.

## Where a value goes

In `src/styles/theme.css`, inside `:root { }`. Set only the names you change.

That file holds named values and `@font-face`, and nothing else. A value can't hide or move anything, so a change to it passes with no approval, and the check refuses a rule in it. A site made before this file existed has its values in `custom.css`, where they still work. Move them to `theme.css` in one change, and later changes of colour pass by themselves.

| Group | Names | What they change |
| --- | --- | --- |
| Brand | `--accent`, `--on-accent`, `--accent-ink`, `--accent-soft` | Buttons and the words on them, links, and the fill of an accent section. The fill follows `--accent` until you set it |
| Surfaces | `--paper`, `--paper-2`, `--line`, `--line-strong`, `--text`, `--muted`, `--ink`, `--band`, `--on-ink` and the rest of its family | The page, quiet boxes, borders, text, headings, the dark bands |
| Cover | `--cover`, `--on-cover` | The layer over a cover hero's picture, drawn at 60%, and the words on it. They need 4.5:1 on any picture |
| Status | `--note`, `--tip`, `--warn`, `--error`, each with `-soft` and `-line` | The four callouts, and a badge. A note follows `--accent` until you set it |
| Type | `--font`, `--font-heading`, `--mono` | Text, headings, code |
| Headings | `--heading-weight`, `--heading-tracking`, `--heading-scale` | How heavy the title and main headings are, the room between their letters, and every heading's size times a number (`1.2` is a fifth bigger) |
| Shape | `--radius`, `--radius-sm` | Corners |
| Buttons | `--button-radius`, `--button-weight` | A pill (`999px`), square (`0`) or the site's corners, and how heavy the words are |
| Cards | `--card-border`, `--card-shadow`, `--card-padding` | A card's and a plan's border (`0` is none), a shadow under each (`var(--shadow)`), the room inside a card |
| Fields | `--field`, `--field-border`, `--field-radius` | The fill, border and corners of a form's fields, a search box and a field a visitor sets |
| Space | `--gap-sm`, `--gap-md`, `--gap-lg`, `--section-space`, `--measure`, `--wide` | Gaps, the room above and below what a full-width section holds, and the site's two widths, each set once here: `--measure` for a column of text, `--wide` for the page (the header, the footer, a landing page, and what a full-width band holds) |
| Motion | `--speed`, `--ease` | How fast anything moves. A visitor who asks for less motion gets none. The `motion.md` guide, beside this file, has what moves |

A code block has colours of its own, `--code-text` and seven more that start `--code-`. Few sites change them. The stylesheet's top block lists them, and each needs 4.5:1 on `--band`.

## Light and dark

Every site has both. A visitor's device picks. A site that wants one look only sets every colour in the dark block back to its light value, and adds `color-scheme: light` to `:root`.

A colour set in `:root` is used in dark too, unless the file sets it again here:

```css
@media (prefers-color-scheme: dark) {
  :root {
    --accent: #ff8a9b;
  }
}
```

So when you change a colour, set its dark value in that block as well. The same value is fine when it reads in both.

## What the check holds

`npm run check` reads `theme.css` and `custom.css` and fails with the line and the fix when:

1. Text can't be read: a pair of text and what it sits on is under 4.5:1, in light or in dark. The message names the pair, such as `'--on-accent' on '--accent'`.
2. A name is a typo of one of Carapace's, such as `--acent`. That line would change nothing.

It warns when it can't work out a colour, such as a see-through one or `oklch()`. Write colours as hex, `rgb()` or `hsl()`, or a `color-mix(in srgb, ...)` of those, and it can.

A name of your own, such as `--brand-green`, is fine when a rule in the file reads it with `var()`.

## A font

A font is a file in the repo, never a link to another site's server. Put the `.woff2` file in `src/assets/fonts/` with its licence beside it, add one `@font-face` rule at the top of `theme.css`, and name the family in `--font-heading` or `--font`, followed by the fallbacks already there. Ask the person for the file or for a font whose licence allows it. A variable font is one file for every weight.

Two font files is the budget, one for headings and one for text. The check warns at a third, because a page waits for each one it uses.

## Rules of the site's own

The named values set the mood. Rules are how a site gets a look of its own, and they are welcome: bigger type, a hero split another way, lists in place of cards, steps in a row.

Give the block a name and style the name. `{% section .intro %}` draws `<section class="section intro">`, so the rule is `.intro { ... }`, and `.intro h2 { ... }` for what is inside it. `section`, `grid`, `stack`, `card` and `hero` take a name, and one block can take two: `{% card .lead .tall %}`. A name is small letters, digits and hyphens. The check refuses one that Carapace's own stylesheet uses.

What is safe to style, and stays so across updates: a name you gave a block, the tag names inside it (`h2`, `p`, `a`, `li`, `img`), and every named value. Carapace's own class names (`.card`, `.section-full`) can change between versions, so a rule on one may stop working after an update.

Rules go in `src/styles/custom.css`. Carapace's own rules sit in a CSS layer, so a rule of yours wins however short it is: `.intro h2 { ... }` is enough, and `!important` is never needed. A rule can hide or cover anything on a page, so a change to that file needs the owner's OK: tell them which pages to look at. After the site's first build, which is one pull request whatever it holds, keep it in a pull request apart from changes that pass by themselves. Read colours, sizes and speeds from the names (`var(--accent)`, `var(--speed)`), so the rule follows light, dark and the next change of colour.
