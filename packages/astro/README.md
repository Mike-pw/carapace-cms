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
});
```

## What a build does

1. Runs `carapace check` on `content/`, and stops with its report if a page has an error.
2. Builds the site, with Astro's Content Security Policy on. The policy holds the hash of every script Astro bundles, `object-src 'none'`, `base-uri 'none'`, and a `frame-src` written from the embed list.
3. Reads every built page, and fails on anything outside the allow-list: a `<style>`, a script the policy doesn't hold, an `on*` or `style` attribute, a `javascript:` or `data:` address, or an iframe that isn't a sandboxed embed from a host on the list. A JSON-LD block (`<script type="application/ld+json">` with JSON inside) passes as data.

## What `carapace check` does

```
npx carapace check [--json] [--no-build] [--root <folder>]
```

1. Checks every page in `content/`, and prints every problem with its file, line and fix.
2. When the content has no errors, builds the site into a temporary folder and checks every built page, as step 3 above does. Your `dist/` is left alone.

So `dev` shows the page, and `check` proves it. `--no-build` runs the first step only. It is faster, and it can't see what a layout or a component adds, so it is for a quick look. CI, a pre-commit hook and an agent's instructions call plain `carapace check`, never `--no-build`.

See [SPEC.md](../../SPEC.md) for the design.
