# Images in a root content/ folder (2026-12-22)

**Question:** with content in `content/` at the site's root (outside `src/`), do images next to `.mdoc` files still go through Astro's image optimisation? If not, the fallback was `src/content/site/`.

**Answer:** yes, in both `build` and `dev`. No fallback needed.

## Setup

Astro 7.5.3, `@astrojs/markdoc` 2.1.7, sharp. A throwaway site, not in this repo.

- `src/content.config.ts`: `glob({ pattern: '**/*.mdoc', base: './content' })`, schema with `image: image().optional()`
- `content/about.mdoc` with `image: ./root-image.png` (1000×600) next to it
- `content/guides/cron.mdoc` with `image: ./hero.png` (1600×900) in front matter and `![Inline photo next to the page](./inline.png)` (1200×800) in the body
- A catch-all route rendering `<Image src={entry.data.image} />` and `<Content />`

## Results

| Image | `build` | `dev` |
| --- | --- | --- |
| Front matter, `content/` root | `/_astro/root-image.*.webp`, 9 kB to 1 kB, `width="1000" height="600"` | not tested separately |
| Front matter, `content/guides/` | `/_astro/hero.*.webp`, `width="1600" height="900"` | `/_image?...&f=webp`, served as `image/webp` |
| Inline Markdoc image, `content/guides/` | `/_astro/inline.*.webp`, `width="1200" height="800"`, `loading="lazy"` | `/_image?...&f=webp`, `200 image/webp` |

## One quirk

An inline body image also copies its original (`inline.*.png`, 14 kB) into `dist/_astro/`, though no page references it. Front-matter images don't do this. It costs disk space on the host, not page weight. Worth a look when the `images` plugin is built: either accept it or remove unreferenced originals after the build.

## Rerun

Recreate the setup above in an empty folder, run `npx astro build`, then check `dist/_astro/` for `.webp` files and the `<img>` tags for `width` and `height`. For dev, run `npx astro dev`, wait for `/_astro/status` to return `{"ok":true}`, and fetch an image `src` from the page.
