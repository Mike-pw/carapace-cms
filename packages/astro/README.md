# @carapace-cms/astro

The Carapace integration for Astro. Not ready to use yet: this is the v0.1 skeleton.

```js
// astro.config.mjs
import { defineConfig } from 'astro/config';
import carapace from '@carapace-cms/astro';

export default defineConfig({
  integrations: [carapace()],
});
```

## Options

```js
carapace({
  // The layout every page renders in. Leave it out for Carapace's plain one.
  layout: './src/layouts/Page.astro',
  // The site's forms, by name. A page picks one with {% form name="contact" %}.
  forms: { contact: { endpoint: 'https://forms.example.com/contact' } },
  // The hosts an embed may come from. This replaces the default list,
  // www.youtube-nocookie.com and player.vimeo.com. Each entry is one exact host.
  embeds: ['player.vimeo.com', 'www.loom.com'],
  // For a site that had pages before Carapace: hand-written pages that aren't
  // inside the rules yet. A listed page skips the check on the built HTML and
  // gets no Content Security Policy, and every run names it. A page in
  // content/ can't be listed. The aim is a list that shrinks to nothing.
  legacy: ['src/pages/old/**'],
  // The site's plugins, in the order they run. This is the only place they
  // are listed. A list can hold lists, so a preset goes in as it is.
  plugins: [reviews()],
});
```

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
2. Builds the site, with Astro's Content Security Policy on. The policy holds the hash of every script Astro bundles, `object-src 'none'`, `base-uri 'none'`, and a `frame-src` written from the embed list.
3. Reads every built page, and fails on anything outside the allow-list: a `<style>`, a script the policy doesn't hold, an `on*` or `style` attribute, a `javascript:` or `data:` address, or an iframe that isn't a sandboxed embed from a host on the list. A JSON-LD block (`<script type="application/ld+json">` with JSON inside) passes as data.

## What `carapace check` does

```
npx carapace check [--json] [--no-build] [--root <folder>]
```

1. Checks every page in `content/`, and prints every problem with its file, line and fix. That includes a page that isn't in canonical form (run `carapace format`) and a missing `.carapace-version` file.
2. When the content has no errors, builds the site into a temporary folder and checks every built page, as step 3 above does. Your `dist/` is left alone.

So `dev` shows the page, and `check` proves it. `--no-build` runs the first step only. It is faster, and it can't see what a layout or a component adds, so it is for a quick look. CI, a pre-commit hook and an agent's instructions call plain `carapace check`, never `--no-build`.

## What `carapace format` does

```
npx carapace format [--root <folder>]
```

Rewrites every page in `content/` with `Markdoc.format`, so a later change, a migration's included, shows only the lines it changed. A page is rewritten only when Markdoc reads it without errors, the formatted page reads as the same tree, and formatting it again gives the same bytes. Otherwise it is left alone, and the command says why with a fix. The formatter drops some backslashes (`1\.` would become a list) and closes a tag that was never closed, and either would change the page. It exits 1 when it left a page alone.

## The version file

Every site commits a `.carapace-version` file at its root, holding the Carapace version its content was last migrated to, such as `0.1.0`. `check` and the build fail without it. Migrations, which use it, come in v0.2.

See [SPEC.md](../../SPEC.md) for the design.
