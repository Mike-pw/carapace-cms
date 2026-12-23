# Something interactive

For a quiz, a calculator, a filter, a game, or an effect on every page. This is a stopgap until Carapace ships behaviours, and it follows the same rules they will have, so the site moves over cleanly.

Tell the person first: this adds code that runs in their visitors' browsers.

## The rules

1. **The page works without the script.** Build the widget's HTML in a component, `src/behaviours/<Name>.astro`, so it is on the page before any script runs. The script adds to it.
2. **Scripts are plain files in `public/behaviours/`**, one per widget, loaded with `<script type="module" src="/behaviours/<name>.js"></script>` from that widget's component. A page gets only the scripts of the widgets on it. No inline script, ever.
3. **Every word a visitor sees is in `content/`.** The page passes wording to the tag, or the component reads a `.json` file in `content/`. A script holds no sentences. For "1 guest, 2 guests", pass both forms from content.
4. **A list of things** (recipes, events, products) is one `.json` file in `content/`. The component renders every entry as HTML at build.
5. **No calls to other sites.** No `fetch`, no script, font or image from another address. The security policy blocks them anyway.
6. **Browser storage** (`localStorage`) only for the visitor's own choices, such as a score or a setting. Say so in the pull request.
7. **Styles go in `src/styles/custom.css`.** No `<style>` in a component and no `style=` attributes. A script may set a style on an element.
8. **Keep it small.** Past 25 KB of script on one page, compressed, stop and ask.

## The four files you may change for this

| File | Change |
| --- | --- |
| `src/behaviours/<Name>.astro` | New. The widget's HTML. |
| `public/behaviours/<name>.js` | New. The widget's script. |
| `markdoc.config.mjs` | One line per widget in `tags`, so a page can write `{% name /%}`. |
| `public/_headers` | Once: add `script-src 'self';` after `default-src 'none';`. Nothing else on that line. |

An effect on every page (snow, a scroll effect) is the one case that needs `src/layouts/Base.astro`: add its script tag before `</body>` and nothing else.

## Done when

`npm run build` passes, the built pages hold no inline `<script>` and no `style=` attribute, each widget shows its content with scripts turned off, `SITE.md` lists each widget with its tag and the page it is on, and the pull request says in its first line that it adds code that runs in visitors' browsers.
