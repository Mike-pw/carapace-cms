# Something interactive

For a quiz, a calculator, a filter, a game, or an effect on every page. This is a stopgap until Carapace ships behaviours, and it follows the same rules they will have, so the site moves over cleanly.

Tell the person first: this adds code that runs in their visitors' browsers.

## The rules

1. **The page works without the script.** Build the widget's HTML in a component, `src/behaviours/<Name>.astro`, so it is on the page before any script runs. The script adds to it.
2. **The script is a plain `<script>` in that component, with no attributes.** Astro puts it in a file of its own and loads it only on pages that use the widget. Longer code goes in `.ts` files in `src/behaviours/` that the script imports. No `is:inline`, no script file in `public/`, no inline script, ever.
3. **Every word a visitor sees is in `content/`.** The page passes wording to the tag, or the component reads a `.json` file in `content/`. A script holds no sentences. For "1 guest, 2 guests", pass both forms from content.
4. **A list of things** (recipes, events, products) is one `.json` file in `content/`. The component renders every entry as HTML at build.
5. **No calls to other sites.** No `fetch`, no script, font or image from another address. The security policy blocks them anyway.
6. **Browser storage** (`localStorage`) only for the visitor's own choices, such as a score or a setting. Some browsers block it, so catch the error and carry on without it. Say so in the pull request.
7. **Styles go in `src/styles/custom.css`**, and every class starts with the widget's name (`quiz-option`, not `option`), so two widgets can't restyle each other. No `<style>` in a component and no `style=` attributes. A script may set a style on an element.
8. **Keep it small.** Past 25 KB of script on one page, compressed, stop and ask.

## The files you may change for this

| File | Change |
| --- | --- |
| `src/behaviours/<Name>.astro` | New. The widget's HTML and its `<script>`. |
| `src/behaviours/*.ts` | New. Code the script imports. |
| `markdoc.config.mjs` | One line per widget in `tags`, so a page can write `{% name /%}`. |
| `public/_headers` | Once: add `script-src 'self';` after `default-src 'none';`. Nothing else on that line. |

An effect on every page (snow, a scroll effect) is the one case that needs `src/layouts/Base.astro`: add its component before `</body>` and nothing else.

Leave `astro.config.mjs` alone. It already keeps every script in a file of its own. Without that setting a small script is written into the page, and the security policy blocks it with no error in the build.

## Bigger than a widget

A game with levels, a tool with several screens, or anything that wants sound, offline use, installing as an app or a background worker is more than a widget. Stop and tell the person what it needs before you build it. Offline use, installing and workers each loosen the security policy again (`connect-src`, `manifest-src` and `worker-src`, each `'self'` and nothing wider). Name each one to the person and wait for their yes.

## Try it in a browser

`npm run build` does not run your script, so a passing build says nothing about whether the widget works. Serve the built site with `npx wrangler dev`, which sends the security policy in `public/_headers`. `astro preview` does not send it. Open every page that has a widget and use it, at a computer's width and a phone's, with the phone upright and on its side. Every button must be easy to tap, and the console must stay empty. If you can't open a browser, say so plainly, and say the widget is untested.

## Done when

`npm run build` passes, the built pages hold no inline `<script>` and no `style=` attribute, each widget shows its content with scripts turned off, you have used each widget in a browser with an empty console or said that you couldn't, `SITE.md` lists each widget with its tag and the page it is on, and the pull request says in its first line that it adds code that runs in visitors' browsers.
