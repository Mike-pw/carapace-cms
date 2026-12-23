# AstroDeck study (2026-12-22)

Read-only study of [AstroDeck](https://github.com/holger1411/astrodeck) 4.0.1 (MIT, released 2026-11-06), the closest competitor named in the spec. Read from its source; nothing was installed or run.

## Three things that change the spec

1. **Astro 7, not 6.** Astro 7.0.0 shipped 2026-06-22 and 7.5.3 is current. `@astrojs/markdoc` 2.x requires `astro ^7.4.0`, and the proof of concept already runs on 7.5.2. Build on Astro 7.
2. **The allow-list can't be a rehype plugin.** Astro 7's default Markdown processor (Sätteri) only runs rehype plugins if you switch processors, and Markdoc content never goes through the Markdown processor anyway. Enforce the allow-list twice as the spec wants, but in two different places: the Markdoc schema at parse time, and a check over the rendered HTML in `astro:build:done` (and in `dev` per request).
3. **CSP is stable in Astro 7** with `security.csp.scriptDirective.strictDynamic` built in. With strict-dynamic, Astro adds script hashes and an import map with integrity data, which needs Chrome 127, Firefox 138 or Safari 18. Carapace still adds `object-src 'none'` and `base-uri 'none'`.

## AstroDeck is closer than the spec says

The spec calls it "a template frozen when cloned, with utility-class output". Both still true, but 4.0 is a real agent-first kit.

| AstroDeck has | Carapace equivalent |
| --- | --- |
| `AGENTS.md` as a compact index, plus 6 portable skills in `.agents/skills/` | Generated AGENTS.md and `@carapace-cms/skills` |
| `src/registry.json`: 16 sections, 5 layouts, 11 UI components, each with props, `useWhen` and an example | The block registry |
| `npm run verify`: format, lint, `astro check`, design lint, docs lint, registry check, tests, build, built-HTML checks | `carapace check` |
| Built-HTML checks: one h1, unique titles, meta lengths, internal links, alt quality, link schemes | The `checks` and `seo` plugins |
| Design lint shared with a Claude Code hook that blocks edits as they happen | Nothing yet |
| `npm run theme`: OKLCH tokens from one brand colour, with a WCAG contrast gate | `tokens.json` (no contrast gate planned) |
| Bundled vibe2prod audit (Lighthouse, axe, Playwright) with a READY / NOT YET / BLOCKED verdict | `carapace inspect` |
| `evals/` with 3 cases (prompt.md plus expected.md), maintainer-run | The planned 10-task measurement |
| A CI job that builds the cleaned starter in a temp folder | Our install-path job |
| `PROJECT.md` brief and a `brief/` drop folder | Nothing |
| "Honest content" rules: no invented testimonials, logos, numbers | Nothing |

## Where Carapace still differs

1. **Content is code there.** Pages are `.astro` files passing props to sections, so an agent edits code on every change. The rules are lint on code and text in AGENTS.md. Carapace's content is Markdoc that can't contain code, enforced at build. This is the main difference and it holds.
2. **Copy, not dependency.** Install is a ZIP, `git clone` or `degit`. Upgrades are migration guides (3.x to 4.0 was breaking). Carapace upgrades through `npm update`.
3. **Checks judge themselves.** `verify` runs the change's own config. Nothing stops a change from editing a rule to pass. Carapace runs `check` from the main branch's config, with protected folders.
4. **Heavier output.** React 19, Radix and Tailwind utility classes. Carapace ships plain HTML and token CSS.
5. **Weaker differentiators for us.** "One registry" (they have one, though their docs aren't generated from it) and "agents see what the browser sees" (vibe2prod covers much of `inspect`). Lead with 1 to 3.

## Worth borrowing

- **`useWhen` on every registry entry.** One line on when to pick this block. Cheap, and it helps agents choose.
- **Astro 7's `/_astro/status` endpoint.** Returns `{"ok":true}` when the dev server is ready, which makes `carapace dev --background` simpler: write the URL to `.carapace/dev.json`, poll the endpoint.
- **The eval format.** A `prompt.md` and an `expected.md` with objective pass criteria per case. Use it for the 10-task measurement.
- **Honest-content rules.** No invented testimonials, logos, statistics or contact details; gaps become open questions. Belongs in AGENTS.md and the `new-page` skill.
- **A contrast gate on tokens.** `check` fails when a text and background token pair misses WCAG AA.
- **Meta length limits that match common audits.** Home title 30 to 60 characters, descriptions 50 to 160.
- **A warning they learned the hard way.** `npm create astro` can write its own AGENTS.md over a kit's. Carapace's terminal path now uses `npm create astro -- --template` (spec, Getting started), so check that the starter's AGENTS.md survives it.

## Astro 7 details to put in the generated AGENTS.md

From AstroDeck's AGENTS.md, checked against Astro 7.5.3 where noted:

- `compressHTML` defaults to `'jsx'`, which removes whitespace between elements.
- Malformed markup fails the build.
- `src/fetch.ts` is reserved.
- `z` comes from `astro/zod`.
- `ClientRouter`, not `ViewTransitions` (view transitions stay off in Carapace).
- The dev status endpoint exists (checked in Astro 7.5.3's source).
