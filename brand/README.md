# Carapace brand kit

The logo for Carapace: a mark, a wordmark and the files to ship them.
`overview.png` shows everything in this folder on one sheet.

## The logo

**The mark** is a shell seen from above. Six plates fit round a centre plate,
and the outline comes to a point at the top and the base. Three hairlines cut
the centre plate so it reads as a block: the shell is built round a block, as
a Carapace page is.

**The wordmark** is the name set in Manrope ExtraBold (weight 800) with
letter-spacing of -0.035em, converted to outlines. No font file is needed to
show it.

### Two drawings of the mark

| Drawing | File stem | Use it |
|---|---|---|
| Full: centre cut by three hairlines | `mark-` | When the mark is 48 px wide or more |
| Small: plain centre, wider gaps | `mark-small-` | Below 48 px: site header, favicon, inline icons |

The hairlines are half a unit wide on the mark's 32-unit grid. Below 48 px
they are thinner than one pixel, so the small drawing drops them and widens
the gaps between plates.

## Files

| Folder | File | What it is |
|---|---|---|
| `mark/` | `mark-ink.svg`, `mark-coral.svg`, `mark-white.svg` | The full mark in each colour |
| `mark/` | `mark-small-ink.svg`, `mark-small-coral.svg`, `mark-small-white.svg` | The small mark in each colour |
| `mark/` | `mark-currentcolor.svg`, `mark-small-currentcolor.svg` | The same marks with `fill="currentColor"`, for inlining |
| `wordmark/` | `wordmark-ink.svg`, `wordmark-white.svg` | The name alone, as outlines |
| `lockup/` | `horizontal-*.svg` | Full mark beside the name |
| `lockup/` | `horizontal-small-*.svg` | Small mark beside the name, for the site header |
| `lockup/` | `stacked-*.svg` | Full mark above the name |
| `avatar/` | `avatar-ink.svg`, `avatar-ink-512.png` | Square avatar, coral on ink. Safe in a round crop |
| `avatar/` | `avatar-coral.svg`, `avatar-coral-512.png` | Square avatar, ink on coral |
| `favicon/` | `favicon.svg`, `favicon-32.png` | Small mark on an ink square with a corner radius of 8 on a 32 grid |
| `favicon/` | `apple-touch-icon-180.png` (and `.svg`) | Full-bleed ink square; iOS rounds the corners itself |
| `favicon/` | `icon-512.png` (and `.svg`) | Large icon with rounded corners |
| `share/` | `share-image-1200x630.png` (and `.svg`) | Link preview image |
| `source/` | `build.py` | The script that draws every file here |

Lockup colour names: `ink` is all ink, for light backgrounds. `white` is all
white, for dark backgrounds. `coral-white` is a coral mark with a white name,
for the ink header band.

## Where each file goes

| Place | File |
|---|---|
| Website header, about 28 px | Inline `mark/mark-small-currentcolor.svg` beside the name, or `lockup/horizontal-small-coral-white.svg` |
| Favicon | `favicon/favicon.svg`, with `favicon/favicon-32.png` as the fallback |
| GitHub repository and GitHub app avatar | `avatar/avatar-ink-512.png` |
| npm package page, README, docs | `lockup/horizontal-ink.svg` on light, `lockup/horizontal-coral-white.svg` on dark |
| Link preview | `share/share-image-1200x630.png` |

Suggested tags for the page head:

```html
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">
<meta name="theme-color" content="#0d1b2a">
<meta property="og:image" content="/share-image-1200x630.png">
```

The header mark is one path with no fonts, filters, images or script, about
1.2 KB. It takes its colour from the page through `currentColor`.

## Colours

No colours were added or changed. These are the values already in
`src/styles/custom.css` in the website's repo, `carapace-website`, and Carapace's own defaults in
`packages/astro/styles/carapace.css`.

| Name | Hex | Role in the logo |
|---|---|---|
| Ink | `#0d1b2a` | The mark and name on light backgrounds; the dark ground |
| Coral | `#ff7a59` | The mark on ink |
| White | `#ffffff` | The name, or the whole logo, on ink |

Contrast, measured for this kit. A graphic needs 3 to 1 and text needs 4.5 to 1.

| Pair | Ratio | Result |
|---|---|---|
| Coral on ink | 6.78 | Passes |
| Ink on coral | 6.78 | Passes |
| White on ink | 17.39 | Passes |
| Ink on white | 17.39 | Passes |
| Coral on white | 2.57 | Fails. Do not use the coral mark on white |

On a light background use the ink mark. On ink or any dark background use the
coral or white mark.

## Sizes and clear space

- **Smallest size, small mark:** 16 px wide. In the favicon it sits inside the
  ink square.
- **Smallest size, full mark:** 48 px wide.
- **Smallest size, horizontal lockup:** mark 20 px wide, using the
  `horizontal-small` files.
- **Clear space:** keep a margin equal to the width of the centre plate, about
  a third of the mark's width, on every side of the mark or lockup.

The SVG files are cropped to the artwork, so add the clear space in layout.
The mark files keep their 32 by 32 grid.

## Things to avoid

- Recolouring single plates, or adding gradients, shadows or outlines.
- Stretching, rotating or redrawing the mark.
- Setting the name in another typeface next to the mark.
- Using the full mark below 48 px.

## Type

The logo files use Manrope only as outlines, so they need no font file.

The website sets its headings and the name in the header and footer in
Manrope too (Mike, 2026-12-23). It loads one file, the Latin variable font
with weights 200 to 800, 24 KB, kept in `src/assets/fonts/` in `carapace-website`
beside its licence. Body text stays on the system sans-serif stack.

Manrope is by Mikhail Sharanda and is published under the SIL Open Font
License 1.1. This note is a credit, not legal advice; check the licence
against how you plan to publish the logo.

## Rebuilding

`source/build.py` draws every file from the geometry and the Manrope font
files. It needs Python with shapely, fonttools, brotli, uharfbuzz and
cairosvg, and the `manrope-latin-500-normal.woff2` and
`manrope-latin-800-normal.woff2` files from the `@fontsource/manrope` npm
package.

```
python3 build.py <folder with the two woff2 files> <output folder>
```
