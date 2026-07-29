# Carapace — Engineering Roadmap

Forward-looking only. For the "why" behind the architecture, see `carapace-spec.md`.
For what already happened, see `carapace-dev-blog.md`. This doc exists so a handoff
can point here instead of re-explaining context every time — keep it short, keep it current.

## Just shipped (2026-07-28, fourth item)

**Marquee and Image compare** — the last two items on the ranked
JS-primitives backlog, the only two that never decomposed into
toggle/select-group/counter/reveal. Typechecked/tested (521 tests, 16
new)/lint-clean; real package build + a real end-to-end smoke test
against the compiled dist (not just source TS) verified against real
sharp-generated image fixtures — image-compare's build-time expansion
genuinely produces real AVIF/WebP/`<picture>` variants on disk, not just
plausible-looking HTML. carapace-cms bumped to 1.11.0:

- **`marquee-strip`** — a horizontally auto-scrolling strip (logo walls,
  testimonial tickers). Real continuous motion, so unlike every other
  primitive here it ships a mandatory, always-present pause button
  (`site/public/marquee.js`) rather than an opt-in attribute — WCAG 2.2.2
  isn't something to leave to an author's discretion. `speed`/`direction`
  are enumerated style/timing presets (same split as counter's own
  speed/format); `pause-on-hover` is an additional trigger on top of the
  button, not a replacement for it. Seamless looping via a cloned,
  aria-hidden content group and a `-50%` transform, duration computed from
  real content width so "fast"/"slow" read consistently regardless of how
  much content a given strip holds. Reduced-motion starts paused (the
  button can still start it), never hides the control.
- **`image-compare`** — a draggable before/after slider. The one
  JS-behavior primitive built as a build-time transform (`site/
  image-compare.ts`, video-embed's own shape) rather than pure runtime JS
  (counter/toggle's shape): its two images needed the real responsive-
  `<picture>` treatment `site/images.ts` already gives ordinary content
  images, so `before-src`/`after-src` expand into real `<img>` tags
  *before* `processPostImages()` runs, flowing through the exact same
  pipeline as a hand-written `<img>` — AVIF/WebP srcsets, intrinsic
  width/height, lazy-loading. `site/public/image-compare.js` only adds
  the drag/keyboard divider on top of that already-optimized markup
  (pointer-drag anywhere in the frame, arrow-key/Home/End on the real
  `role="slider"` handle). All four attributes (`before-src`/`before-alt`/
  `after-src`/`after-alt`) are required — no valid partial form, same
  "drop the whole element" shape as video-embed's own required-title rule.
  `before-src`/`after-src` needed their own scheme check in `lib/
  sanitize.ts` (`hasSafeUrlScheme`) — sanitize-html's own
  `allowedSchemesAppliedToAttributes` only ever inspects attributes
  literally named `href`/`src`, so a non-`src`-named URL attribute doesn't
  get that protection for free.
- **Preview Worker gap, same shape as video-embed's pre-existing one, not
  new scope**: `image-compare` needs `site/image-compare.ts`'s jsdom-based
  transform, which is Node-only — same incompatibility `workers/preview/
  index.ts`'s own comment already documents for video-embed. A previewed
  draft renders the raw, inert `<image-compare>` element rather than the
  real slider (invisible, not broken) until the real build runs. Not
  fixed here — an existing, already-accepted class of gap, not something
  this addition made worse.

## Previously shipped (2026-07-28, third item)

**The `permissions`/`site`/`taxonomies` singletons, verified for real
against the live remote connector's own code path** — the last item in
this Near-term batch. Not a code change: a real script (`getInstallationToken`
+ `readSite`/`writeSite`/`readPermissions`/`writePermissions`/
`readTaxonomies`/`writeTaxonomies`, the exact functions
`workers/mcp-remote/tools.ts` calls) run against the live `carapace-content`
repo via the real GitHub App. Reads hit real `main` (safe, no state
change — confirmed `site`/`permissions`/`taxonomies` are all still at
defaults there, nothing configured yet). Writes round-tripped on a
disposable draft branch created and deleted by the script itself — `main`
never touched. All six functions verified working end to end. Found and
fixed a real, unrelated credential drift along the way: `carapace-cms`'s
own `.env.local` had a stale/wrong `GITHUB_APP_ID` (and matching
client secret/private key/installation ID) — a different, no-longer-valid
App than the one actually deployed and used by `carapace`'s own
`.env.local`. Corrected to match.

## Previously shipped (2026-07-28, second item)

Taxonomy write-time validation — the next item down Near-term after
`borderWidths`. Typechecked (505 tests, 20 new)/lint-clean; carapace-cms
bumped to 1.10.0:

- **`assertValidTaxonomyValues`** (`lib/taxonomies.ts`) enforces
  `create_entry`/`edit_entry`'s `taxonomyValues` against the real
  registry — right taxonomy name (registered at all), right collection
  (the taxonomy actually applies to this entry's collection), right
  cardinality (a string for `single`, a non-empty array for `multi`),
  right vocabulary (every value present when the taxonomy has a fixed
  one) — reporting every invalid value at once, not just the first. Pure
  function, registry passed in as a parameter (same shape as
  `assertValidTaxonomiesUpdate`'s own `reservedNames` param) so both
  `content-ops.ts` (local) and `content-ops-remote.ts` (remote) fetch it
  their own way. Wired into both `createPost`/`editPost` implementations,
  right alongside the existing `assertValidMetadata` call.

## Previously shipped (2026-07-28, first item)

`borderWidths` — the one token-vocabulary gap named in the previous
batch's Near-term list. Small, same pattern as every other token
category. Typechecked (485 tests)/lint-clean; carapace-cms bumped to
1.9.1:

- **`border-width-sm`/`border-width-md`/`border-width-lg`** (`1px`/`2px`/
  `4px`) added to `lib/tokens.ts`, `schema-registry.ts`, and both MCP
  servers' `edit_tokens`/`read_tokens` schemas. Wired immediately: `card`'s
  `border` now reads `--border-width-sm`, `card-featured`'s `border-width`
  reads `--border-width-md` — same visible values as before, now real
  Designer-tunable tokens.

## Previously shipped (2026-07-27, fifth batch)

Real live feedback right after the fourth batch shipped: the back-to-top
button had been built as bespoke site chrome (its own click handler),
which missed the actual point of this whole session — the *primitives*
should be capable enough that a connected model editing content later
could fulfill "add a scroll-to-top button" as ordinary content, not
something requiring an engineer to hand-build template chrome per
request. Typechecked (485 tests)/lint-clean; carapace-cms bumped to 1.9.0:

- **`toggle` gained a `scroll` action** — a fifth mutually-exclusive click
  action alongside copy/share/print: smooth-scrolls `target` into view,
  or the page top when `target` is omitted. `<toggle scroll>Back to
  top</toggle>` is now real, valid post content — no template change
  needed for a future "add a scroll-to-top/jump-to-section control" request.
- **The back-to-top button itself refactored to dogfood this** — real
  proof it composes outside content too: `layout.default.ts` now emits
  `<toggle scroll id="back-to-top" ...>` instead of a bespoke `<button>`,
  and `back-to-top.js` shrank to just the visibility-toggling (observing
  `.site-header`) — `toggle.js` now owns the click-to-scroll behavior,
  the same script every `<toggle>` on the page already loads. A real CSS
  fix fell out of this: the generic `toggle` selector's padding would
  have inflated `.back-to-top`'s fixed circular size (no sitewide
  `box-sizing: border-box` reset) — fixed with an explicit `padding: 0`
  override plus flexbox centering.

## Previously shipped (2026-07-27, fourth batch)

The back-to-top button and docs scrollspy named in the previous batch's
Near-term list — both small, both real site chrome (not MCP-authorable
content), both built on `in-view.js` directly. Typechecked (484 tests,
unchanged — no sanitizer surface added)/lint-clean; carapace-cms bumped
to 1.8.0:

- **Back-to-top** — a real `<button>` in `layout.default.ts`, starts
  hidden, revealed once `.site-header` scrolls out of view (`inView()`
  observing the header itself, no extra sentinel markup). Smooth-scrolls
  to top on click, instant if `prefers-reduced-motion`. **Refactored the
  next batch (see above) to dogfood toggle's own new `scroll` action.**
- **Docs scrollspy** — highlights the `.docs-toc` entry matching whichever
  heading is nearest the top of the viewport (`aria-current="location"`
  alongside the visual highlight). No-ops on any non-docs page.
- **A real bug fixed along the way**: `in-view.js`'s `prefers-reduced-motion`
  short-circuit (fires once, never creates the real observer) was correct
  for Reveal/Counter's one-time animations but broke back-to-top's
  *ongoing* show/hide for reduced-motion visitors (permanently hidden
  after one call). Fixed by moving reduced-motion handling out of the
  shared primitive entirely — `in-view.js` now only fails open on
  no-`IntersectionObserver`-support; Reveal's own reduced-motion handling
  moved to CSS (`globals.css`'s `@media (prefers-reduced-motion: reduce)`),
  Counter already had its own independent check.

## Previously shipped (2026-07-27, third batch)

A real live scope correction on the JS-primitives backlog: instead of
building Counter/Countdown/Toggle/Select-group/Tabs/Lightbox as six-plus
narrow named widgets, built **four general, composable primitives**
instead, on the site owner's own explicit framing — "a handful of
flexible general use tools... MCP agents can just run with it and maybe
come up with use cases I hadn't even imagined." Typechecked/tested (484
tests passing)/lint-clean throughout, plus a real package build + site
build + sanitizer smoke test exercising every new tag together, not just
unit-tested in isolation; carapace-cms bumped to 1.7.0:

- **`in-view.js` extracted as its own standalone file** — `inView()`
  (previously living inside `reveal.js`) is now its own module; `reveal.js`
  and `counter.js` both import it. Real live feedback: nesting a general
  visibility-detection primitive inside one specific effect's file made
  Reveal read as the mechanism's owner rather than a consumer of it.
- **`counter` generalized well past "impressive stat display"** —
  `from`/`target` (either direction), `loop`, `autoplay`, `speed`/`format`
  as before. A wall-clock "counts down to a real date" version (ISO-8601
  `target`, ticking `setInterval`, d/h/m/s display) was fully built, then
  deliberately deleted once live feedback clarified the general "animate
  a variable over time" mechanism (loading indicators, decorative loops,
  not just stats) mattered more than a narrower date-countdown component.
- **`toggle`** — a general boolean-state primitive: alone, flips its own
  pressed state (real accessible custom element — role/tabindex/
  click+keyboard, still no real `<button>` in content); with `target` (an
  id-reference to any stack/wrap/card/column/section carrying a matching
  `id`), also shows/hides that element — a "read more" expand, a
  lightbox, a dismissible banner, a nav drawer are all this, not four
  more tags. `copy`/`share`/`print` redirect the same click to a common
  utility instead (clipboard copy generalized beyond code blocks, the
  real Web Share API, `window.print()`). A DOM-to-image "download as a
  picture" idea was raised and deliberately **not** built — doing it
  correctly needs a real library (html2canvas-class scope), which would
  be this project's first third-party `site/public/` dependency; flagged
  as a real, separate decision rather than shipping something fragile.
- **`select-group`/`select-option`** — the one-of-many counterpart to
  toggle's boolean. Each option can carry `target` the same way toggle
  does, so selecting one shows its panel and hides its siblings' — Tabs,
  a segmented control, filter pills are this same mechanism now, not
  separate components. `role="radiogroup"`/`"radio"`; full native
  roving-tabindex arrow-key nav is a named, un-built simplification.
- **`id`/`hidden` added to stack/wrap/card/column/section** — the shared
  mechanism making any of them a valid toggle/select-option `target`.
  Surfaced a real `@types/sanitize-html@2.16.1` gap (`allowedEmptyAttributes`
  missing from the installed type package entirely, even though the real
  library supports it) — worked around with a local type-augmentation,
  not a wholesale cast.
- **`remember`** — one localStorage modifier both toggle and select-group
  accept, replacing the originally-separate "Remember" backlog item.
  Accordion-strict needed nothing new — `<details name="...">` (already
  used in the docs sidebar) already provides "one open at a time."

## Previously shipped (2026-07-27, second batch)

The top two Near-term items — full token vocabulary and Reveal — plus two
things that surfaced mid-session and got folded in rather than deferred: a
`singleton` → `single` naming-convention rename across the codebase/CMS/docs
(simpler for anyone reading tool output), and a docs-sidebar spacing/
animation fix the site owner flagged live. Typechecked/tested (462 tests
passing, 50 new)/lint-clean throughout; carapace-cms bumped to 1.6.0:

- **Full token vocabulary** — `durations`/`easings`/`opacities`/`radii`/
  `shadows`/`fontSizes`/`lineHeights`/`fontWeights`/`letterSpacing` added to
  `lib/tokens.ts`, each following colors/lengths' exact four-touchpoint
  pattern. `shadows` gets a light/dark pair like colors (elevation shadows
  read wrong on the opposite scheme) with its own narrower `box-shadow`
  grammar; everything else is theme-agnostic. `assertValidTokenUpdate`/
  `resolveTokens`/`mergeTokenUpdate`/`tokensToCss` generalized into shared
  flat-category/light-dark-category tables rather than hand-duplicated nine
  times over. Real CSS consumers wired immediately: `card`'s
  `border-radius`/`box-shadow` now read `--radius-md`/`--shadow-sm`
  (`--shadow-md` for `card-featured`), and `a`/`.button*` hover-state
  changes now transition on `--duration-fast`/`--ease-standard` instead of
  snapping. Both MCP servers' `read_tokens`/`edit_tokens` schemas updated;
  `describe_collections`'s `tokens` single now reports every new category's
  name registry too.
- **Reveal** — the first JS-behavior primitive off the ranked backlog. A
  `reveal="fade|slide-up|slide-down|slide-left|slide-right"` attribute on
  stack/wrap/card/column/section (not carousel — its scroll-snap already
  owns scroll-entrance), validated the same way `direction`/`gap`/`width`
  already are. `site/public/reveal.js` follows `code-copy.js`'s exact
  delivery pattern, built on a small generic `inView(el, opts)` helper
  (not reveal-specific) that toggles a plain `.in-view` boolean class via
  `IntersectionObserver` — a future primitive needing "did this scroll into
  view" reuses the same shape rather than each hand-rolling an observer.
  CSS keys off `[reveal]:not(.in-view)`, transitions on
  `--duration-slow`/`--ease-emphasized` (deliberately not hover's
  fast/standard pair). Fails open twice: reduced-motion/no-observer-support
  add `.in-view` immediately in JS, and the CSS itself defaults to the
  final visible state, so JS-disabled pages render normally too.
- **Docs sidebar: animated collapse/expand + tightened spacing** — real
  live feedback mid-session (sections read "too spread out," and native
  `<details>` toggling was an instant snap with no way to animate it
  without JS). Fixed both without adding a script: `::details-content` +
  `interpolate-size: allow-keywords` (a real, if newer, CSS mechanism) lets
  height itself animate on `--duration-normal`/`--ease-standard`, degrading
  to the original instant native toggle on unsupported browsers. Section
  spacing tightened from a hardcoded `2rem` to `1.25rem` (deliberately not
  `gap-md` — that token is shared with the layout primitives, and retuning
  it for those shouldn't silently retune sidebar spacing too).
- **`singleton` → `single` naming rename**, codebase and CMS-facing text
  (tool descriptions, `describe_collections`'s `kind` value, README,
  `carapace-spec.md`'s live prose) — simpler wording for anything a model
  or a person actually reads. Historical dated spec entries (item 12a/13's
  own 2026-07-24/22 narrative) deliberately left as originally written,
  not retroactively rewritten.

## Previously shipped (2026-07-27, first batch)

The entire previous mid-term list, all four items, plus one that wasn't on
the list at all — a real design conversation mid-session surfaced it as
higher-leverage than the remaining two. All typechecked/tested (330+ tests
passing) and lint-clean as it went; carapace-cms bumped to 1.5.0:

- **`entry.seoMetadata`** — `description`/`ogImage`/`canonical` overrides,
  landed for real against confirmed gaps in `structured-data.ts` (no
  description/image in Article JSON-LD) and the post/docs templates (every
  page silently fell back to sitewide defaults or the generated title card,
  with no override mechanism at all).
- **A `site` singleton** (`nav`/`tokens` pattern) — `siteName`/`siteUrl`/
  `description`/`sameAs`/`ogImage`/`aiCrawlerAllowlist`, git-tracked and
  MCP-editable, overriding the env-var-sourced defaults field by field. The
  real fix for the incident that motivated it: `SITE_NAME`/`SITE_URL` sat
  silently wrong in a Cloudflare dashboard env var for a real stretch, with
  no git history of the change and no way to fix it without dashboard
  access.
- **Extensible permission sets** (`lib/permissions.ts`), replacing the
  fixed writer/designer split — not originally scoped, added mid-session
  once "should Writer be draft-only and Editor control publish?" turned
  into "should this be configurable at all?" Two pieces: a `roles` registry
  (permission-set name → tool list, `writer`/`editor`/`designer`/`dev`
  built in, freely redefinable or extensible via `edit_permissions`) and an
  `assignments` map (GitHub username → role name). An unassigned username
  still falls back to the original GitHub-collaborator-permission
  derivation exactly as before — additive, not a migration; nobody's
  default access changed. New default: **Writer can no longer publish**
  (create/edit/draft only) — Editor is the new tier that adds
  publish/rollback, a real behavior change from before this shipped, worth
  knowing about if any existing collaborator was relying on write-level
  access to publish directly.
- **`pillar` → `category` rename**, full scope including public URLs
  (`/blog/pillar/<x>/` → `/blog/category/<x>/`, no redirect — a deliberate
  call given how early-stage the site's indexing still is). Every
  MCP-facing spot kept a backward-compat `pillar` alias (same pattern as
  `create_post` → `create_entry`); every post published before the rename
  gets its legacy `"pillar"` key in `index.json` read as `category`
  automatically, at read time, never rewritten in place.
- **Taxonomies as a registrable primitive** (`lib/taxonomies.ts`) — a
  `taxonomies` singleton (name, applicable collection(s),
  single/multi-value cardinality, fixed-enum-or-free-form vocabulary),
  generic `getEntriesByTaxonomy`/`getTaxonomyValuesForEntry`/
  `getAllTaxonomyValues` replacing the one-off category-query trio's
  pattern, and a `describe_taxonomies` introspection tool that also
  reports live values-in-use per taxonomy (not just the static registry) —
  real discoverability, not just documentation. `category`/`tags`
  deliberately NOT migrated into this registry (would've been a silent
  data-shape migration for every existing entry); they stay their own
  hardcoded mechanisms. Write-time validation against the registry
  (right collection, right cardinality, right vocabulary) is a known,
  named gap — see Near-term.
- **README.md rewrite** — was describing the pre-package-split
  architecture (local `content/` pull as if this were a single app repo,
  no `workers/mcp-remote` at all, old tool names). Now explains the
  packages/core-is-the-npm-package structure, the OAuth remote connector,
  and the singleton/role-tier model above.

## Previously shipped (2026-07-26)

Every item from the previous "near-term" list is done — this was a big batch,
all pushed to `main` and typechecked/tested (280+ tests passing) as it went:

- **`deploy_status` on the remote connector** + `publish_content`/`rollback_content`
  response-shape fix (a failed rebuild no longer reads as unconditional success).
- **`preview()` on the remote connector now returns a real hosted URL**, not just a
  branch name — closes the single highest-leverage gap from real field feedback
  (content was being written and published completely blind).
- **`search_entries(query)`** — grep-shaped full-text search across every entry in
  every collection, including drafts, on both local and remote servers.
- **Batch-publish formalized** via `publish_content`'s new `revalidateNow: false` —
  several writes, one rebuild at the end, not N individual rebuilds.
- **`excerpt`/`featuredImage`** landed as real base entry fields (universal across
  collections, unlike `pillar`), rendered on the blog index (thumbnail + excerpt).
- **`hr` and `details`/`summary`** added to the HTML allowlist.
- **Copy-to-clipboard on code blocks** — `code-copy.js`, loads unconditionally.
- **Rejection-diff specificity** — `assertValidHtml` now pinpoints the first actual
  difference and names common rewrites specifically (`&nbsp;` → non-breaking space,
  raw `>`/`<`/`&` re-escaped, a disallowed tag identified by name), not just two
  full blobs to eyeball-diff.
- **EXIF/GPS stripping on `add_image_url`/`add_image_data`** — pure-JS, no-sharp
  format-specific strippers (JPEG/PNG/WEBP), closing the one place "safe by
  construction" didn't hold on the remote connector.
- **`card-featured` style variant** (enumerated class, same pattern as callouts).
- **`column`-outside-`row` edge case verified** (not just assumed) and documented:
  fails cleanly, not oddly — `flex-basis` has no effect outside a flex container.
- **Loom added as a second video-embed provider** — also fixed a real latent bug
  this surfaced: `embeds.ts`'s URL-building was hardcoded to YouTube regardless of
  the validated `provider` attribute, the first thing a second provider would have
  silently broken.
- **Docs sidebar accordion** — sections now behave as a native exclusive group
  instead of all staying open always.
- `setup-mcp-remote-secrets.ts` moved into `carapace-cms` core (generic across
  every adopter); fixed a wrangler-auth collision in it along the way.
- `create-carapace` now provisions `CLOUDFLARE_API_TOKEN`/`PREVIEW_WORKER_URL`
  correctly for new installs (previously scheduler-only / never filled in).

## Near-term

**Standing design rule, restated here because it's the actual instruction
for everything below, not just prose (site owner, 2026-07-29) — see
carapace-spec.md §2's "decompose before you build" addition:** before
adding a new tag/attribute for any requested UI pattern, check whether it
composes from what's already shipped, possibly plus one small extension to
an existing primitive's own attribute set — the same discipline that
turned "build a carousel-advance component" into "extend toggle with two
more actions" below, not a new tag. Build genuinely new primitives, not
one-off named widgets, when something really doesn't decompose — and keep
each primitive general enough to cover use cases nobody asked for yet
(the whole reason toggle/select-group/counter/reveal already cover far
more than they were individually scoped for).

The JS-primitives backlog (Reveal/Counter/Toggle/Select-group 2026-07-27,
Marquee/Image-compare 2026-07-28 — see [[carapace_js_primitives_roadmap]])
reopens with one more batch, scoped 2026-07-29 from a "what do most
marketing sites actually need" pass, deliberately trimmed to real,
common patterns (a QR-code generator was floated and cut as too niche):

- **`contact-form` — a real new primitive (correctly doesn't decompose,
  same category as video-embed/image-compare), scoped 2026-07-29, not yet
  built.** Forms sat outside the spec entirely until now — `<form>`/
  `<input>` are on the sanitizer's explicit rejected list, for a reason
  that still holds (no backend, no API layer, nothing to submit *to*).
  The fix isn't loosening that — it's a curated component, video-embed's
  exact shape: an inert enumerated tag the sanitizer allows, transformed/
  wired by a package-authored script that POSTs to a vetted *external*
  service, so the static-output rule stays intact. Decided with the site
  owner:
  - **Backend: Web3Forms, zero-config default.** Free tier, pure
    client-side POST, no Carapace-side infrastructure. A real
    provider-agnostic adapter is explicitly deferred — spec §2's own
    "defer seam depth until a second implementation exists to design
    against" rule, not designed speculatively ahead of a real second
    provider.
  - **Access key lives on the `site` singleton** (git-tracked,
    Designer-tier editable), not authored inline per-post — same
    treatment `siteName`/`siteUrl` already get. Web3Forms access keys are
    designed to be public/client-side (their anti-abuse runs server-side
    on their end), so baking it into static output is the intended usage,
    not a secret-handling problem.
  - **Fields: a small enumerated `form-field` vocabulary** — `type="text
    | email | textarea | select | hidden"`, `name`, `required` (not
    meaningful on `hidden`), `options` (select only), `value` (hidden
    only, author-set — e.g. tagging which page/campaign a submission came
    from, a fixed subject line, a pre-set "interest" field). Assembled
    inside a `contact-form` tag. More surface than a fixed name/email/
    message shape, but still a closed vocabulary, not raw `<input>`.
  - **Spam: an unconditional honeypot field**, baked into the component
    with no author-facing attribute (zero dependency, invisible to real
    users, standard bot-filter pattern) as the default. Cloudflare
    Turnstile is a real upgrade path later — fits the project's
    Cloudflare-first defaults — but isn't needed to ship v1; don't build
    it speculatively ahead of a real reason.
  - **Not yet decided, needs a pass before building:** exact submit-time
    UX (inline success/error message vs. redirect — Web3Forms supports
    both), and whether `contact-form` allows more than one per page.

- **Carousel next/prev advance — confirmed NOT a new primitive, a small
  extension to two existing ones.** The "one-of-N-panels-visible" half is
  already `select-group`/`select-option` in full — dots-style indicators
  work today, zero new code. What's missing is *sequential* advance: add
  `next`/`previous` as two more mutually-exclusive `toggle` actions
  (alongside copy/share/print/scroll), which — when `toggle`'s `target`
  points at a `select-group` — advance its selection by one instead of
  toggling boolean state. Same target-linking grammar, same click-trigger
  mechanism, no new sanitizer tag. Optionally: `autoplay`/`interval` on
  `select-group` itself (same shape as `counter`'s own `autoplay`/`speed`)
  for auto-advancing slideshows. Real, common pattern (hero slideshows,
  testimonial sliders) — worth doing first, since it's the cheapest.
- **Filter/search over a card list — a real new primitive.** Nothing
  shipped decomposes into this: portfolio/case-study grids, FAQ search,
  filtering a blog/docs index by typed text or category. The one genuine
  gap identified in the 2026-07-29 brainstorm pass. Needs real design
  work before building (what it filters — text match against visible
  content? a tag/category attribute on each item, like taxonomies?) —
  scope with the site owner first, don't assume the shape.
- **Countdown-to-a-real-date — revisit a past call, don't just build it.**
  A wall-clock countdown-to-a-real-date version was built and then
  *deliberately deleted* in the 2026-07-27 session in favor of the
  general `counter` form (see that session's own entry above). The
  2026-07-29 "top 80% of marketing sites" framing raises a real
  argument the other way (launch/sale countdowns are genuinely common) —
  but this is a real reversal of a considered decision, not a default
  addition. Confirm with the site owner that the tradeoff has actually
  changed before rebuilding it, and record the reasoning either way.
- **Scroll/reading progress bar.** A thin bar tracking scroll position,
  common on long-form blog/docs pages. Prefer a CSS-first approach first
  (`animation-timeline: scroll()`, a real modern CSS mechanism) over a
  new JS primitive if browser support is good enough for this project's
  own bar — matches the project's existing "native over JS" instinct
  (native `<details>` for accordions, CSS `interpolate-size` for the docs
  sidebar). Fall back to a small script only if the CSS mechanism doesn't
  hold up.
- **Editor-tier real-world tuning — blocked, not skipped.** `writer`/
  `editor`/`designer`/`dev` tool splits
  (`workers/mcp-remote/tools.ts::builtinPermissionSets`) are a reasoned
  first cut, not field-validated. This genuinely needs a real multi-person
  team actually using `edit_permissions` assignments to surface which
  tools belong in which tier — there's no way to manufacture that signal
  synthetically, so this stays flagged rather than forced. Revisit once
  that real usage exists; not blocking anything else in this list.

## Mid-term — real design decisions, scope with the site owner before building

- **Nested/hierarchical output paths.** Every entry is flat today
  (`/docs/<slug>/`); `section` drives sidebar grouping but not the URL. Real open
  question before building: does nesting become part of `slug` itself
  (`guides/migrating-from-wordpress`) or a separate computed `path`? Different
  implications for what a Writer types vs. what the build generates.
- **Nav: dropdown/nested items + content-aware entries.** Flat `items`/`cta` works
  for 3-4 links, not for a "Docs" item that should expand into a real submenu, or
  a link that should track "all docs in category X" instead of a hand-typed URL
  that silently goes stale as pages move.
- **Image captions/descriptions at upload time**, stored as real metadata (not
  relying on `alt` written later, wherever the image gets referenced) — the same
  "guess or re-derive" problem `describe_components` exists to avoid, applied to
  images. Harder version, real design question: auto-generate via Workers AI's
  vision models at upload/build time (same "no standing cost, no API key" shape
  already scoped for the demo-sandbox idea), human/agent correction always
  available. Needs a `search_images(query)`/`list_images()` tool either way — a
  stored description is useless without a way to query across hundreds of them.

- **Tool-surface consolidation candidates**, surfaced from real hands-on use
  this session (not theorized in the abstract) comparing notes against
  Strapi's own MCP tool count (~180 on a ~10-type CMS — the spec's own
  cited reference point, confirmed by the site owner actually trying it).
  Carapace holds up well already (~16-22 tools covering unlimited
  collections, not hundreds), but a few concrete merges surfaced:
  - **`create_draft` may already be redundant on the common path.** Calling
    `edit_entry` directly on an already-published entry with no preceding
    `create_draft` "just worked" more than once this session — implying a
    branch auto-creates on write when needed. If that's reliable (not
    something that got lucky), the explicit step could drop from the
    common flow entirely, only needed when deliberately naming/holding a
    draft ahead of writing to it. **Confirm the real behavior before
    deciding** — check `content-ops.ts`/`content-ops-remote.ts`'s
    `editPost`/`assertSlugEditable` for whether a branch really does
    auto-create, or whether this was direct-to-main edits the whole time.
  - **`read_tokens`/`edit_tokens` and `read_nav`/`edit_nav` (now also
    `read_site`/`edit_site`, `read_permissions`/`edit_permissions`,
    `read_taxonomies`/`edit_taxonomies`) are the same shape six times over**
    — every one a singleton read/write pair. A generic
    `read_singleton(name)`/`edit_singleton(name, ...)` pair, parameterized
    the same way `create_entry`/`edit_entry` already are by collection,
    would cover all of them without adding a new dedicated pair per
    singleton (this pattern already repeated three more times since the
    idea was first floated, in the same session it was floated in).
  - **`add_image_url`/`add_image_data` could merge into one `add_image`**
    accepting either a URL or base64 data as alternate parameters — both
    already share the same underlying `commitImageBytes`-style helper, so
    this is closer to a parameter-shape change than new logic.
  - **`publish_content`/`submit_for_review` could arguably be one tool**
    with a `mode` parameter, mirroring the project's own already-
    established `PUBLISH_MODE` config-switch philosophy (one mechanism,
    config-selected behavior, not two code paths) applied at the
    tool-surface level too.
  - **Lower-conviction, not pushing hard:** `rollback_content`/
    `restore_entry` are conceptually similar ("undo" in two different
    senses) but genuinely distinct enough operations that merging might
    cost clarity rather than gain leanness — a "maybe," not a real
    recommendation.

## Long-term — bigger architecture work, not yet scoped

**No separate V2/major-version gate for this section** (site owner, 2026-07-28)
— Carapace has exactly one real adopter today (the site owner himself), so
there's no external breaking-change cost to worry about the way there
would be with real third-party users on the npm package. These items are
just further down the priority-ordered list than Near-term/Mid-term, not
held behind a version boundary. Work through the whole roadmap
(Near-term → Mid-term → this section, in order) before starting on the
marketing site — that's the explicit plan, not "ship V1 now, revisit
this section later as V2."

The atomic-design framing (2026-07-26 handoff) reframes most of this as one
direction rather than a list: **atoms** (HTML allowlist, enumerated class
vocabularies) and **molecules** (the component registry) are done and mature.
**Organisms, templates, and pages are where the real gap is:**

- **Organisms as data.** A way to define a reusable, composed *section* (hero
  block, feature grid, testimonial row) from existing molecules, placeable by a
  Writer/Designer rather than needing new template code per use. A genuinely new
  primitive, not an extension of anything that exists yet.
- **Template selection as content, not code.** Let an entry declare *which*
  template renders it, instead of template being fully fixed per collection.
  Smaller than it sounds — the template functions are already generic/pure; the
  gap is exposing the *choice* as data.
- **A `pages` collection.** The actual missing piece behind every one-off
  marketing page (About, How It Works, Use Cases, Style Guide, Pricing) needing a
  developer to hand-place a template file today. Built on organisms +
  template-selection, this closes nearly every "wrote the copy, can't publish it
  myself" gap raised across every handoff so far — probably the single
  highest-leverage piece of architecture on this entire roadmap.
- **Custom post types, WordPress-style.** Adopters define their own top-level
  sections (`/resources/`, `/events/`) instead of being limited to `blog`/`docs`.
  The generalized version of the `pages` collection — one level of nesting
  (`/resources/guide-to-styling`), not arbitrary-depth trees, which nothing has
  needed yet.
- **A unified generic MCP tool surface** (`update`/`create`/`read`/`delete`/`list`
  working identically whether the target is `nav`, `about`, a blog post, or a
  custom collection), replacing today's per-shape tool pairs. Must keep today's
  collection-specific validation errors and non-git-flavored tool naming — both
  called out explicitly as real strengths in field feedback; a generic tool that
  degrades to "invalid input" would be a regression, not a simplification.
- **SEO/structured-data additions**, riding infrastructure that already exists
  (JSON-LD, sitemap, OG generation are real and working): `WebSite` +
  `SearchAction` on the homepage (Google sitelinks search box eligibility, cheap
  given Pagefind already exists), `HowTo` schema for Getting Started (already
  shaped as numbered steps), `VideoObject` alongside `video-embed`, image sitemap
  entries (`<image:image>`, riding the existing responsive-image pipeline),
  `Person`/author entity with `sameAs` if posts ever carry real author attribution.
  Not urgent — genuinely additive, no new infrastructure required.
- **Spec-vs-shipped-reality drift detection.** A script diffing
  `describe_collections`/`describe_components`'s live output against what the
  spec's prose claims, flagging mismatches automatically instead of relying on
  someone noticing during an addendum pass.

## Explicitly not planned

See `carapace-spec.md` §3 (non-goals) and `carapace-philosophy.md` — no plugin
marketplace, no granular per-user approval chains, no e-commerce/transactional
data, no real-time/high-frequency publishing, no visual drag-and-drop builder.
These are permanent stances, not items waiting for a future version.
