# Carapace — Engineering Roadmap

Forward-looking only. For the "why" behind the architecture, see `carapace-spec.md`.
For what already happened, see `carapace-dev-blog.md`. This doc exists so a handoff
can point here instead of re-explaining context every time — keep it short, keep it current.

## Just shipped (2026-08-01, twenty-first item)

**CRUD-verb naming consistency across the tool surface** — a follow-up to
the twentieth item's `read_single`/`update_single` unification, same day
as a live discussion with the site owner about tool-count vs.
obviousness. Two design detours considered and deliberately rejected
before landing here:

1. **Merging `read_entry`+`read_single` into one dispatch-based `read`
   tool (and `update_entry`+`update_single` into `edit`)** — actually
   implemented, then reverted. Real flaw caught immediately: one tool
   name that silently branches into two unrelated behaviors depending on
   whether `slug` is present is *fewer* tools but *not* more obvious —
   you'd have to read the description to know which mode you're in. The
   whole point of this pass was obviousness, not just a smaller count.
2. **Merging `restore_entry`+`rollback_content` into one dispatch-based
   `undo` tool** (the other half of the originally-approved plan) — same
   flaw, so also rejected, before any code was written for it.

**What actually shipped:** `edit_entry` → `update_entry`, `edit_single` →
`update_single`, `edit_permissions` → `update_permissions` (both
servers) — pure verb renames, no behavior change. The real insight: the
site's two content shapes are already named clearly (`entry` = one item
in a many-item collection, paired with `list_entries`; `single` = the
one-and-only record) — what wasn't clear was the verb. CRUD says
"Update," this project said "Edit." Now every CRUD-shaped tool follows
one consistent verb set: singles get `read_single`/`update_single`
(no create/delete — a single always exists, exactly once); entries get
the full `create_entry`/`read_entry`/`update_entry`/`delete_entry`/
`list_entries`. `read_entry`/`read_single` were deliberately NOT renamed
— "read" already matches CRUD, nothing to fix there. Considered and
rejected switching `entry` → `item` (would read more obviously as "one
of many" next to "single") — rejected as new terminology drift, since
"entry" is already the term used everywhere else in this codebase
(`kind: 'entries'`, `describe_collections`, README, spec).

No new deprecated-alias shims for this rename (site owner: "fine if we
break stuff, not too worried at this point" — a deliberate choice to
skip the compat-shim pattern used for the twentieth item's rename, not
an oversight). Every real, user-facing mention swept too (README,
`describe_collections`'s own description, the contact-form-access-key
warning, `describe_components`'s contact-form description,
`workers/mcp-remote/wrangler.toml`'s `MCP_TOOL_ALLOWLIST`) —
`ROADMAP.md`/`carapace-spec.md`/`carapace-marketing-handoff.md` left
alone as historical record, same convention as every prior pass. Full
suite 742/742, typecheck clean.

## Just shipped (2026-07-31, twentieth item)

**Unified generic MCP tool surface — the "singles" half.** Scoped with the
site owner first (a live, actively-used tool surface — a breaking rename
needed a real decision, not a unilateral one): entries
(create_entry/read_entry/edit_entry/delete_entry/list_entries) were
already generic across every collection on both servers; the real
remaining per-shape pair was the six "singles" —
tokens/nav/site/taxonomies/collections/permissions, each with its own
dedicated `read_X`/`edit_X` tool (12 tools total). Collapsed the first
five into `read_single`/`edit_single` (`name` picks which; `edit_single`
takes one matching data field per name, so each single's own full
per-field Zod validation is preserved unchanged, not degraded to generic
"invalid input" — the roadmap's own stated risk). **permissions
deliberately stays on its own dedicated `read_permissions`/
`edit_permissions` pair, not folded in** — real security-boundary finding
mid-implementation: `workers/mcp-remote/tools.ts`'s role tiers gate
access by *tool name* before a handler ever runs (a Designer gets
`STYLE_TIER_ONLY_TOOLS` but never `PERMISSIONS_TIER_ONLY_TOOLS`); folding
permissions into the same generic tool as the other five would mean
granting style-tier access also grants `edit_permissions`, since
role-gating can't see arguments. Breaking rename, chosen deliberately
over a deprecate-in-place path — but backward-compat preserved via the
project's own established pattern (`deprecatedAliasDefs`): a new
`deprecatedSingleAliasDefs` on both servers keeps all ten old names/
argument-shapes alive verbatim for stale-cached clients, gated on the
exact same permission tier as `read_single`/`edit_single` (added to
`STYLE_TIER_ONLY_TOOLS` explicitly, so an old cached name can't become a
back door around the tier that replaced it). `describe_collections`'s own
description, `README.md`, the live `describe_collections` "pages" note,
the contact-form-access-key warning text, and `describe_components`'s
contact-form description all updated (real, user-facing strings, not
just comments) — `ROADMAP.md`/`carapace-spec.md`/`carapace-dev-blog.md`
deliberately left alone (historical "done already, recorded" narrative,
per this project's own doc-review convention). Also fixed real, pre-
existing drift in `workers/mcp-remote/wrangler.toml`'s
`MCP_TOOL_ALLOWLIST` found along the way: it still listed
`add_image_url`/`add_image_data` (superseded by `add_image` on
2026-07-30) and never included nav/collections access at all despite its
own comment claiming "excludes only delete_entry" — both fixed as part of
this same pass since they were directly adjacent to the names being
renamed. Full suite 742/742 (new coverage for both servers' dispatch,
missing-data rejection, and alias wiring); typecheck clean; core package
builds. Template selection and the entries-vs-nav "about" framing example
from the roadmap's original wording are the only pieces of "unified
generic MCP tool surface" left unscoped.

## Just shipped (2026-07-30, nineteenth item)

**The one confirmed gap from "organisms as data" — a hero with a
background image.** `<section background="...">` turns a section into a
text-over-image hero: `site/section-background.ts` expands it at build
time into an image layer, a fixed dark scrim, and a content wrapper
holding the section's original children — same "expand into a real
`<img>` before `processPostImages` runs" shape as `avatar.ts`, so the
background image rides the exact same responsive `<picture>` pipeline
every ordinary content image gets, not a second image mechanism. Text
color and scrim opacity are fixed values (`#fff` text, `rgba(0,0,0,0.45)`
scrim) — deliberately NOT sourced from `--color-text`/`--color-bg` the
way every other color on this site is, since a photo background needs
light text regardless of which scheme the rest of the page is currently
in. `background` validated the same way `href`/`src` already are
(`allowedSchemesAppliedToAttributes`), so a `javascript:`-scheme value is
stripped like any other unsafe URL. Wired into both post-shaped and docs
build loops in `build.ts`. `describe_components`'s `section` entry
updated to document it. Full suite 725/725; typecheck clean.

## Just shipped (2026-07-30, eighteenth item)

**Mid-term cleared — both tool-surface consolidation candidates
resolved** (one merged, one deliberately not, after actually reading the
code rather than assuming the two servers matched).

- **`add_image_url`/`add_image_data` → `add_image` (merged, remote
  server only — the local server never had this pair, it has its own
  `upload_image`).** Confirmed a clean parameter-shape change, not new
  logic: both already called the exact same `commitImageBytes` helper,
  differing only in how the buffer gets sourced. New `add_image` takes
  either `imageUrl` or `imageData` (exactly one required, explicit
  either/or validation, not a silent default) and dispatches to the
  same two underlying functions as before. Every cross-file comment
  referencing the old pair by name updated too (`lib/components.ts`,
  `lib/site.ts`, `lib/posts.ts`, both tool files) — `add_image` on the
  remote server, `upload_image`/`add_image` where a comment covers both
  servers generically.
- **`publish_content`/`submit_for_review` — merged on the local server,
  deliberately left as two tools on the remote server.** Checked the
  actual behavior on both servers before assuming they matched, and
  they don't: on the **local** server, `submit_for_review` was
  genuinely just `publish(slug, 'pr', ...)` — an alternate *mode* of
  the exact same single call, so `publish_content` gained an optional
  `mode` parameter (mirrors this project's own `PUBLISH_MODE`
  config-switch philosophy at the tool-surface level) and
  `submit_for_review` was retired. On the **remote** server,
  `submit_for_review` opens a PR and deliberately *stops* — a real
  two-phase workflow (open-and-wait-for-review, then a later
  `publish_content` call reuses that same PR to merge it), not two
  paths to the same outcome. Collapsing that into one `mode` parameter
  would make `publish_content` sometimes merge and sometimes not
  depending on a flag — a real behavior change, not the "closer to a
  parameter-shape change than new logic" the wishlist's own
  (deliberately hedged, "could arguably") framing asked for — so it
  stays two tools there, with a comment explaining why rather than a
  silent asymmetry between the two servers.

No README/spec staleness found or introduced: README.md never
referenced `submit_for_review` as its own tool (only `publish_content`/
`PUBLISH_MODE`, both still accurate); `carapace-spec.md`'s references
are historical "done already, recorded" narrative describing what
shipped at the time, not living documentation that needs retroactive
edits for a later tool-surface change.

No dedicated tests added — this tool-wrapper layer has no test files of
its own anywhere in this codebase (every other tool-definition-only
change this session followed the same pattern); the underlying
`contentOps.publish`/`addImageFromUrl`/`addImageFromData` are unchanged
and already covered. Typechecked; full suite still 718/718.

## Just shipped (2026-07-30, seventeenth item)

**The rest of the primitives wishlist, batched together** (badge,
avatar, table styling + caption, sticky, toggle overlay/modal,
contact-form per-instance access-key) — the last items from the
consolidated marketing-test handoff.

- **Badge** — `<badge class="badge-info|warning|danger|success">`, the
  same enumerated-class pattern as callout, at inline scale, reusing
  callout's exact `--callout-*` color tokens rather than a second color
  vocabulary. A new dedicated tag, not a class on an existing inline
  element — this project has no generic inline wrapper (no `span`) to
  attach a class to instead. Optional class (omit for a plain neutral
  badge), same posture as card's own class.
- **Avatar** — `<avatar src alt size="sm|md|lg">`, expanded at build
  time (`site/avatar.ts`, same shape as `image-compare.ts`) into a real
  `<img>` *before* `processPostImages` runs, so it rides the exact same
  responsive `<picture>` pipeline every ordinary content image already
  gets — not a second image mechanism. `src`/`alt` both required (no
  valid partial form, same contract as video-embed/image-compare).
- **Table styling + `caption`** — previously bare browser-default
  styling. Header row shading, row-separator borders, cell padding, all
  from existing tokens (so dark mode is correct for free); `table`
  becomes `overflow-x: auto` (the same self-contained-scroll pattern
  `carousel`/`stack[direction='row']` already use) instead of pushing
  the page wider on a narrow viewport. `caption` added to the allowlist
  (real HTML, no attributes of its own, same posture as
  `figure`/`figcaption`) — a screen reader announces it as
  programmatically tied to its table, unlike a disconnected `<p>`.
- **Sticky** — `sticky="top"|"bottom"` on `stack`/`section` only (a
  persistent header, a mobile CTA bar) — not on `wrap`/`card`/`column`/
  `grid`, none of which is the "one persistent chrome element" this is
  actually for. Solid `--color-bg` background is a deliberate default,
  not an omission: a fully transparent sticky element overlapping
  scrolling content is never what "pin this to the edge" actually means
  in practice.
- **Toggle `overlay`** — `<toggle target="#x" overlay>` renders `target`
  as a centered modal with a backdrop instead of an inline show/hide
  (a demo-video modal, a signup lightbox). Same proven click-to-show
  mechanism, new rendering mode — not a new component. One shared
  backdrop (not one per toggle; opening a second overlay while one's
  open closes the first rather than stacking), closes on Escape or a
  backdrop click, moves focus into the modal on open and back to the
  trigger on close. Real, if not a full focus-trap (tabbing can still
  reach page content behind the backdrop) — the wishlist's own framing
  ("same proven logic, new rendering mode") set that scope, not a
  from-scratch dialog primitive.
- **Contact-form `access-key`** — real gap found live: `web3formsAccessKey`
  was a single sitewide value, so every form on a site routed to the
  same inbox, with no way to send e.g. a Sales form and a Support form
  to different destinations (a real thing Web3Forms itself supports —
  different keys, different inboxes, one account). `access-key` is the
  optional per-instance override; the sitewide default still applies
  when it's omitted. `checkContactFormAccessKey`'s warning updated to
  recognize it too, so a form with only a per-instance key correctly
  doesn't warn about a missing sitewide one.
- **Confirmed, zero code needed:** ratings need no `variant="half"` —
  `star-half` already exists as a real Lucide icon name; `icon`'s own
  description now says so explicitly rather than leaving it implicit.

Every item verified live, not just unit-tested where JS/CSS interaction
was involved (this project has no browser-behavior test infrastructure —
same standing practice as the fourteenth item's CSS bugs): a real
compiled build, real tokens injected, in an actual browser. Badges/
avatars/table confirmed visually; sticky confirmed by scrolling 800px
and checking the header stayed pinned; the overlay modal confirmed
end-to-end — opens centered with a backdrop, moves focus in, Escape
closes it and returns focus to the trigger, a backdrop click does the
same, the trigger's own `is-active`/`aria-pressed` state resets
correctly either way.

Typechecked/tested (718 tests, 26 new).

## Just shipped (2026-07-30, sixteenth item)

**Two items from the primitives wishlist closed — one for free, one a
real new primitive, both from the same marketing-test handoff.**

- **Icon and filter-search — false alarms, zero code needed.** The
  handoff listed icon as "the highest-value gap by a real margin" and
  flagged filter-search as possibly missing. Both were already fully
  built and live (2026-07-29) — icon rides the real ~1750-icon Lucide
  set with a `search_icons` MCP tool for discovery, not a small curated
  list as the wishlist assumed. Verified live, not just by reading code:
  `describeComponents()` lists both; `site/icons.ts::processIcons`
  actually expands `<icon name="check">` into a real inline `<svg
  stroke="currentColor">` (inherits text color, exactly as asked).
- **A real `<grid>` primitive — scoped with the site owner before
  building, per Mid-term's own process.** CSS Grid genuinely doesn't
  decompose into stack/wrap (confirmed, not assumed): a flex row can
  wrap organically but can't give equal-width columns that
  *redistribute count* by available space with zero breakpoints
  authored — `columns="auto-fit"` is the actual reason this exists.
  Scoped down deliberately, not the rest of CSS Grid's surface (no
  named `grid-template-areas`, no explicit row/column placement, no
  alignment overrides) — those would mean exposing raw track syntax,
  breaking the enumerated-vocabulary rule every other primitive here
  follows, for value this doesn't clearly need yet. Shipped:
  `columns="2"|"3"|"4"|"auto-fit"`, the existing `gap`/`reveal`/`id`/
  `hidden`/`filter` set every general container already has, and a new
  `span="2"|"3"|"4"` attribute on `card`/`column` (not a new tag — the
  same "generalize an existing primitive" move `column`'s own `width`
  already made for flex rows) for a child that should occupy more than
  one track. `grid[hidden]` proactively got this session's earlier
  `[hidden]`-cascade fix applied from the start, not discovered as a bug
  later. Verified with a real browser against the real compiled CSS, not
  just unit tests: fixed columns render as equal tracks and wrap onto
  new rows correctly, `auto-fit` genuinely redistributed from 4 columns
  to 2 when the viewport narrowed (no configuration involved), `span="2"`
  correctly widened one card, and a `hidden` grid correctly rendered
  nothing.

Typechecked/tested (692 tests, 22 new).

## Just shipped (2026-07-30, fifteenth item)

Four more items from the same consolidated marketing-test handoff as the
fourteenth item above, all bugs, all fixed:

- **Boolean-attribute serialization confusion (bugs 2+3, fixed together).**
  Root-caused via sanitize-html's own source (not guessed): `hidden` is
  on its default `nonBooleanAttributes` list (a real HTML5 attribute
  that can carry a genuine value, `hidden="until-found"`), so it always
  re-serializes as `hidden=""`; every other boolean attribute here
  (`loop`, and the custom `scroll`/`copy`/`share`/`print`/`next`/
  `previous`/`pause-on-hover`/`filter`/`required`) is either a real
  HTML5 attribute not on that list or a name the library has never
  heard of, so it canonicalizes those to bare instead. Two different,
  both-correct library behaviors an author had to memorize per
  attribute. Fixed at the root, not with a better error message:
  `lib/content-validation.ts::assertValidHtml` now normalizes every
  known boolean attribute to one canonical form on both sides *before*
  comparing submitted vs. sanitized — either serialization is silently
  accepted for any of them now, and the confusing diff this used to
  produce simply never happens, for genuinely benign cases. A real
  security-relevant diff (disallowed tag/attribute, escaped character)
  still rejects exactly as before — nothing about allowlist membership
  changed, only cosmetic serialization of already-allowed attributes.
- **`contact-form` silently disappearing with no signal (bug 4).** Same
  "warn, don't block" mechanism `lib/style-lint.ts` already established
  for `create_entry`/`edit_entry`'s `warnings` field — new
  `checkContactFormAccessKey(html, accessKey)` (`content-validation.ts`,
  dependency-free, Worker-bundle-safe) flags an entry with a
  `<contact-form>` and no `site.web3formsAccessKey` configured, wired
  into both MCP servers.
- **Soft-delete discoverability + page-shaped URL gotcha (bugs 5+6).**
  `describe_collections`' `baseFields` never listed `draft`/`archived`
  even though both are real, universal `EntryMetadata` fields any
  collection can already use — `archived` in particular already *is*
  the "removed from production, still recoverable via git history"
  mechanism the site owner asked for; the gap was pure discoverability,
  not a missing feature. Both now listed. Separately, `CollectionDescription`
  gained an optional `note` field, populated for the static `pages`
  collection specifically: registering your own page-shaped collection
  via `edit_collections` (e.g. `{ name: "pricing", shape: "page" }`)
  gets its own name as the URL prefix directly (`/pricing/`), instead of
  every page bucketed under the shared `/pages/` prefix.
- **Bug 7 (no way to verify runtime behavior before publishing) — no new
  tooling built; the existing methodology already covers it.** Every
  interactive-behavior bug found this session (the fourteenth item
  above, and this one) was root-caused and verified with a real browser
  (chrome-devtools MCP) — broken state confirmed, fix applied, fixed
  state confirmed, not inferred from source reading. That's already the
  standing, repeatable verification practice; a next session hitting a
  primitive that "passed the allowlist" but might not work at runtime
  should reach for the same tool, not wait for dedicated new tooling to
  exist first.

Bug 5's other half (a real hard-delete, purging git history entirely)
deliberately stays unbuilt — the site owner's own framing: MCP should be
able to remove an entry from production/staging freely (already true via
`archived`), but a true hard delete needs human approval, which today
means simply not exposing that capability via MCP at all, not building
it gated. Nothing to add here unless that changes.

Typechecked/tested (684 tests, 10 new).

## Just shipped (2026-07-30, fourteenth item — real production incident)

**Every interactive state primitive was silently non-functional on the
live site, and mobile layout broke past the viewport — both pure CSS
bugs, found via real content built during the first marketing test.**

**Bug 1 — toggle/select-group's `hidden` target never actually hid
anything.** Reported as "clicking does nothing." Root-caused with a real
browser (chrome-devtools MCP), not by re-reading the JS: `toggle.js`/
`select-group.js` were setting `target.hidden` correctly the entire
time — `el.hidden` was `true`, `aria-pressed`/`is-active`/`checked`
state all updated correctly on click. The browser's own
`[hidden] { display: none }` rule lives in the lowest-precedence origin
(the UA stylesheet); `stack`/`wrap`/`carousel`/`card`/`column` all set
`display` unconditionally in `globals.css` (`section` doesn't, and was
unaffected) — any author rule setting the same property always beats a
UA rule, regardless of specificity. Net effect: the DOM property was
correct, `getComputedStyle().display` was still `block`/`flex`. Fixed
with the standard, correct pattern: an explicit `[hidden]` override rule
in the author stylesheet, so it wins the same cascade battle back.
Verified in real isolation (a bare repro file, no CSP involved) before
and after — confirmed broken, then confirmed fixed.

**Bug 2 — mobile layout could overflow past the viewport.** A row
`stack` (3 cards not fitting 375px) and `pre` code blocks (unwrapped
long lines) both pushed `<body>`'s own scroll width past the viewport —
confirmed live via `document.body.scrollWidth` vs `clientWidth` at a
real mobile viewport size, not guessed at. `carousel`/`marquee-strip`
already contained their own overflow correctly (proven existing
pattern); the fix extends that same treatment: `pre` gets
`overflow-x: auto` (code can't reflow, so scroll is the only real
option). `stack[direction='row']` gets **reflow first, scroll as
last resort** (site owner's explicit priority) — `flex-wrap: wrap`
lets cards drop to a new line when they don't fit (a no-op when they
already do), `overflow-x: auto` stays only as the genuine fallback for
a single child still too wide even alone on its own line. Plus an outer
`html { overflow-x: hidden }` safety net so an unanticipated future
wide element clips at the edge instead of ever breaking the whole
page's width again. Verified live: `body.scrollWidth` went from 460 (vs
288 viewport) to exactly 288, and the row stack's children confirmed
landing on three different `top` positions (real reflow, not scroll).

**Real gotcha hit during verification, not just the fix itself:**
`packages/core`'s own `dist/site/styles` is a *copy*, made by
`packages/core`'s own `npm run build` (`cp -r site/styles
dist/site/styles`) — editing `packages/core/site/styles/globals.css`
and rebuilding only the *site* does nothing until `packages/core`
itself is rebuilt first. Cost real time mid-session; worth remembering
for the next CSS-only fix too.

**Deliberately not fixed this pass, flagged as a real open question
instead of a quick patch:** the site owner separately raised that
`hidden` content (tab panels, reveal panels) should stay
discoverable to screen readers/crawlers, not just visually collapse.
Real distinction worth keeping straight: **tabs hiding their inactive
panel is the standard, correct ARIA tabs pattern** (matches the W3C
ARIA Authoring Practices tabs pattern, and how essentially every
real-world tabs implementation works) — not a bug. **A "read more"/
reveal panel hiding real content behind a click is a genuine, different
SEO concern** (Google's own guidance is explicit about this). The
likely right fix for *that* specific case is native `<details>`/
`<summary>` semantics (already proven in this codebase for the docs
sidebar accordion) instead of `toggle`'s `hidden`-based mechanism —
content stays in the DOM/crawlable/screen-reader-discoverable even
collapsed. Real, separate follow-up work (touches `toggle.js`'s
semantics, not just CSS), not bundled into this fix.

No test suite coverage added — this project has no CSS/visual-
regression test infrastructure; verified the same way every other
interactive-behavior bug in this project has been, a real browser
(chrome-devtools MCP), both broken and fixed states confirmed directly,
not inferred from source reading. 674 existing tests still pass
(CSS-only change, no TS touched).

## Just shipped (2026-07-30, thirteenth item)

**SEO/structured-data additions — partial, per the Long-term bullet's own
"riding existing infra" test.** Two of the five candidates shipped; two
were found to genuinely need new infrastructure the bullet assumed away,
so they were deliberately not forced in; the fifth doesn't apply yet.

- **VideoObject alongside video-embed** — shipped. `site/embeds.ts` gained
  `extractVideoEmbeds(html)`, reading `<video-embed>` straight from an
  entry's original authored HTML (before `processVideoEmbeds` replaces it
  with a real `<iframe>`, which loses the provider/id semantics). YouTube
  gets a real `thumbnailUrl` for free (`i.ytimg.com/vi/<id>/hqdefault.jpg`
  — a stable, well-known, no-API-key URL pattern); Loom has no equivalent
  static pattern, so its VideoObject omits `thumbnailUrl` rather than
  guessing at one. `structured-data.ts::videoObjectJsonLd` builds the
  actual schema.org object; `post.default.ts`/`docs.default.ts` both
  gained an `extraJsonLd?: JsonLd[]` param (same "caller-computed, pure
  template function" pattern as `related`/`nav`); `site/build.ts` wires
  it in for both post-shaped and docs entries.
- **Image sitemap entries (`<image:image>`)** — shipped, and turned out
  less trivial than the bullet implied: the real served image URL isn't
  the bare uploaded filename, it's a specific responsive variant
  (`<stem>-<width>w.<ext>`) whose width depends on the source image's own
  dimensions (`images.ts`'s `withoutEnlargement: true` means the actual
  written widths aren't a fixed, guessable set). Getting this right meant
  reusing the exact same filesystem-aware `resolveLocalImageSrc()`
  build.ts already calls for markdown-sibling generation, not a
  convention-based guess — `seo.ts` stays a pure, filesystem-free module
  by design (its own docstring), so build.ts resolves every entry's real
  image URLs into a `Map<pageUrl, string[]>` during the per-post loop
  (right after `processPostImages` has written the variants to disk) and
  hands the whole map to `generateSitemap` as a new optional param.
  Verified against real production content — zero `<image:image>` tags
  emitted, correctly: the real content repo has no local images uploaded
  yet, so there was nothing to find, not a bug.
- **`WebSite` + `SearchAction` on the homepage — deliberately NOT shipped,
  found to need real new infrastructure.** The bullet assumed this was
  "cheap given Pagefind already exists," but checked directly: Google's
  `SearchAction` requires a real, navigable URL template
  (`/search?q={search_term_string}`) it can send a visitor's query to
  directly — this site's search is 100% client-side (Pagefind's in-page
  popover, `site/public/search.js`), with no server-rendered
  `/search/`-style results page or URL at all. Shipping `SearchAction`
  without one would be invalid/non-functional markup, not a real
  Sitelinks Search Box. Real follow-up work if wanted: a dedicated search
  results page, not a JSON-LD addition.
- **`Person`/author entity — skipped, doesn't apply yet.** The bullet's
  own language was conditional ("if posts ever carry real author
  attribution") — checked directly: `EntryMetadata` has no author field
  today, so there's nothing to attach a `Person` entity to. Revisit if/
  when real author attribution becomes a real feature.
- **`HowTo` schema for Getting Started — not attempted this pass**, held
  back for time rather than a real blocker; auto-deriving `HowToStep`s
  from a specific docs page's own `<ol>` structure is mechanically
  feasible (same shape as `faqJsonLd`'s existing pattern) but wasn't
  scoped/built this session.

Typechecked/tested (674 tests, 18 new). A real local build against real
pulled content (this repo's own dogfooded site) confirmed the wiring
runs clean end-to-end with zero crashes, not just passing unit tests.

## Just shipped (2026-07-30, twelfth item — real production incident)

**A broken/misconfigured R2 credential could crash the entire site
build — fixed.** Found live, mid-session, during the first real
MCP-agent marketing test: the Cloudflare Pages production build started
failing right after R2 env vars were added to the Pages dashboard.
`site/image-cache-remote.ts`'s `pullImageCache`/`pushImageCache`/
`pruneImageCache` all called `listRemoteKeys()` unguarded — each
function's own docstring already promised "no-ops silently... still
works fine without it" for the *unconfigured* case, but that promise
never covered *misconfigured* (present-but-invalid credentials), which
threw uncaught and took the whole build down with it. An optional,
opt-in build-speed cache should never be able to fail an otherwise-good
build. Fixed by wrapping each function's `listRemoteKeys` (and
`pruneImageCache`'s `getManifest`) call in try/catch — a failure now
warns and no-ops for that build, exactly the same posture the code
already had for an individual failed GET/PUT. Confirmed live, not just
by unit test: a real local build against real content, with the exact
same bad credentials that were crashing the Pages build, now completes
successfully (`Built 11 blog, 0 comparisons, 0 pages and 12 docs page(s)
to dist/`) instead of throwing. The one existing test that asserted the
old throw-on-401 behavior was updated to assert warn-and-no-op instead;
two new tests added (push/prune's equivalent list-failure paths, which
had no coverage at all before). Typechecked/tested (663 tests, 3 net
new). carapace-cms bumped to 1.20.1 (patch — bug fix, not new surface).

## Just shipped (2026-07-30, eleventh item)

**`pages` shape now user-registrable via `edit_collections`**, not just the
static built-in `pages` collection (tenth item, below). `DynamicCollection`
(`lib/collections.ts`) gains an optional `shape?: 'post' | 'page'`,
defaulting to `'post'` — every previously-registered collection (e.g.
`comparisons`... except `comparisons` turned out to already be a static
`COLLECTION_SCHEMAS` entry, not dynamic — see the note below) keeps its
exact current behavior. `site/build.ts`'s dynamic-collection mapping gets
one new line, `flat: dc.shape === 'page'`, riding the exact same
`PostGroup.flat` mechanism the static `pages` collection already uses —
no new rendering path. `edit_collections`'s schema/description updated on
both MCP servers. Tests added in `lib/collections.test.ts` for the new
validation branch. Typechecked/tested (661 tests, 4 new).

**Real field feedback that surfaced during this session's first live
MCP-agent test:** the agent tried `edit_collections` to register
`comparisons` and got rejected with "already reserved/existing" — because
`comparisons` is a static `COLLECTION_SCHEMAS` entry (an Engineer-added
collection, category/source fields), not something dynamic. This is
correct, intended behavior, but it surfaced a real gap in the site
owner's mental model of how much of the collection system is actually
user-extensible today — see the next Near-term item.

## Just shipped (2026-07-29, tenth item)

**A `pages` collection — scoped-down v1** (Long-term item, see that entry
below for the full before/after). Deliberately the cheapest possible slice:
no organisms-as-data, no template-selection, a flat collection riding
100% existing infrastructure — `carapace-spec.md`'s "every feature rides an
existing primitive" and "fixed tool count" rules held exactly as intended,
nothing here required a new MCP tool or a new subsystem.

`lib/schema-registry.ts`: `CollectionSchema.shape` gained a third member,
`'page'` (alongside `'post'`/`'docs'`); a static `pages: { shape: 'page',
displayName: 'Pages', fields: [] }` entry in `COLLECTION_SCHEMAS`; the old
`post`-only filter generalized into `collectionNamesOfShape(shape)`
(`postShapedCollectionNames()` kept as a thin wrapper — `site/build.ts`'s
existing import didn't need to change). Deliberately **not**
`edit_collections`-registrable — every user-registered dynamic collection
is still hardcoded post-shaped by design (`lib/collections.ts`'s own
docstring); a real `pages` entry today still needs a developer to add the
one `COLLECTION_SCHEMAS` line. Making it dynamically definable is real
follow-up work, intentionally not bundled in here.

`site/build.ts`/`site/seo.ts`: page-shaped collections render through the
exact same per-post pipeline post-shaped ones already use (images,
markdown sibling, OG image, JSON-LD) — the only new mechanism is a `flat`
flag on `PostGroup` that suppresses the group's index page and category
clustering (pages have no `category` field to cluster by anyway) and
excludes the group from the RSS feed, since a static marketing page
showing up in someone's feed reader would be actively wrong. Sitemap and
llms.txt stay shape-agnostic — each page entry gets its own sitemap URL
and llms.txt section exactly like a blog/comparisons entry would.

MCP tool surface needed zero changes to reach `pages` — verified, not just
assumed: every tool's `collection` param is already `z.string().optional()`
with no hardcoded enum, and `content-ops.ts`/`content-ops-remote.ts`'s
create/edit/list/delete all take `collection` generically. A new
integration test (`lib/content-ops.test.ts`) round-trips a real `pages`
entry through `createPost`/`readPost`/`listPosts` against a real temp git
repo, not just schema-registry unit tests, to prove the write path itself
needed no changes.

Typechecked/tested (657 tests, 8 new)/lint not yet re-run this pass.
**No real content created** — deliberately left content authoring for the
site owner's own upcoming MCP-agent dogfood session (the first real
marketing test), rather than seeding `carapace-content` with a synthetic
page. A local `carapace dev`/`carapace build` smoke test was attempted but
blocked before reaching any of this code: `pullImageCache()` fails with a
401 against R2 (`packages/core/site/image-cache-remote.ts`) — an expired/
invalid credential in this environment's `.env.local`, unrelated to this
change and not touched. Worth a fresh look before the next real build.

carapace-cms's `package.json` bumped to 1.19.0 — published to npm this
same session, alongside 1.18.0 (nested output paths + nav
dropdown/grouping), both confirmed live via `npm view carapace-cms
versions`. See the Near-term handoff note below.

## Previously shipped (2026-07-30, ninth item)

**Nav dropdown/grouping** — the second and last Mid-term item from the
2026-07-29 scoping session, built exactly as confirmed: `NavItem`
(`lib/nav.ts`) is now recursive — either a leaf (`{label, href}`, the
original and still-default shape) or a group (`{label, items:
NavItem[]}`), no depth cap. `cta` stays a `NavLeaf` specifically — the call
to action can never be a dropdown, enforced by a dedicated
`assertValidNavLeaf` (calls the same recursive `assertValidNavItem`, then
rejects the group variant). The "content-aware entries" idea (a nav item
dynamically tracking "all docs in category X") stayed descoped, per the
2026-07-29 note — this is a data-shape change, not a live query.

Threaded through: `read_nav`/`edit_nav` on both MCP servers via a
`z.lazy()`-based recursive Zod schema (`navItemSchema`, duplicated between
`mcp-server/tools.ts` and `workers/mcp-remote/tools.ts` — same existing
precedent as every other schema shared between the two servers, e.g.
`create_entry`); `site/templates/layout.default.ts` renders a group as a
native `<details class="site-nav-group" name="site-nav">`/`<summary>`
dropdown — the exact same "native disclosure, zero JS, shared `name` for
mutual exclusivity" mechanism the docs sidebar accordion already
established (`site/templates/docs.default.ts::renderSidebar`), reusing one
flat `name="site-nav"` across every group regardless of nesting depth
(matches that file's own precedent, simpler than a per-level exclusivity
scheme); `site/styles/header.css` got the dropdown's CSS, matching
`docs.css`'s `::details-content`/`interpolate-size` animated-collapse
convention and reusing `.site-search-results`'s absolute-positioned-popover
token choices (`--color-bg`, `--radius-md`, `--shadow-md`) rather than
inventing new values. `resolveNavHref` (the docs-landing-page placeholder
substitution) gained a recursive counterpart, `resolveNavItemHref`, so it
reaches a leaf at any depth, not just the top level.

Typechecked/tested (649 tests, 15 new)/lint-clean. Real browser
verification done per the standing workflow (not just a screenshot):
built a real test nav with a two-level-deep group locally, loaded it in an
actual browser (chrome-devtools MCP), and confirmed — via the accessibility
tree, not just visually — mouse click open/close toggling, full keyboard
operation (Tab reaches the `<summary>`, Enter opens it, Tab continues into
the dropdown's own links, Tab exits cleanly to the next top-level item),
correct `resolveNavItemHref` docs-landing substitution through a nested
leaf, and correct rendering in both light and dark color schemes. Test nav
content and the temporary local-build symlink used for verification were
both reverted afterward — nothing left over in either repo.

**Publish state: code shipped, NOT yet published to npm** — same posture
as the nested-output-paths item, held for the same reason (a real,
externally-visible action, not bundled into "write and verify the code").
Both this item and nested output paths are sitting in the working tree
together now; next step is deciding whether to publish them as one
release or two.

## Previously shipped (2026-07-30, eighth item)

**Nested/hierarchical output paths** — the Mid-term/Near-term item scoped
2026-07-29, built exactly as confirmed: a separate, optional `path` field
(`EntryMetadata.path`, `content-validation.ts::assertValidPath` — kebab-case
segments joined by `/`, e.g. `guides/getting-started`) that controls the
output URL independently from `slug`. `slug` is unchanged — still the flat
identifier for git branch names, editing, and lookups
(`content-ops.ts`/`content-ops-remote.ts` storage stays slug-keyed); unset
`path` falls back to the old flat `/<collection>/<slug>/` shape via the new
`lib/posts.ts::outputPath()` helper. Threaded through: `create_entry`/
`edit_entry` on both MCP servers; every URL-building site (`site/build.ts`'s
dist dir/canonical URL construction, `site/seo.ts`'s sitemap/llms.txt/RSS,
every template that links to another entry — docs sidebar/prev-next/index,
blog-index, category, post's related-posts); `DocsNavItem` gained its own
`path` field (`slug` stays for `aria-current`/prev-next identity matching).
Typechecked/tested (640 tests, 13 new)/lint-clean; a real end-to-end build
(`carapace` site repo, real content, R2 image-cache calls stubbed off since
no credentials in this session) confirmed a nested `path` entry actually
lands at the right dist path and is correctly linked from the sitemap, RSS,
and blog index.

One real regression caught and fixed during verification, not just
theorized: `site/link-check.ts`'s internal-link checker used a slug-only
regex (`[a-z0-9-]+`, no `/`) that could never match a nested href at all —
which meant links to the docs area's auto-generated reference pages
(`/docs/reference/style-guide/` etc., which are real nested-looking paths
that predate this feature) were silently never validated. Widening the
regex to support `path`'s nested segments made it start matching those
hrefs for the first time, which then failed since reference pages aren't
backed by real Post entries — caught by the real build's own broken-link
check, not by unit tests (link-check.ts had none before this session; it
does now, `site/link-check.test.ts`). Fixed with a
`LinkCheckCollection.extraPaths` escape hatch, fed `REFERENCE_PAGES.map(p
=> p.path)` from `site/build.ts`.

**Known gap, deliberately not closed this pass:** the ISR Worker
(`workers/isr/`) — hosted-flow production page serving — still routes and
looks up entries by `slug` only (`ROUTE_PATTERN`, `getPublishedPost`),
unaware of `path`. Its GitHub-API read (`getDraftPost`) fetches a single
known file path directly; supporting `path`-based routing there needs
either a directory listing to build a path→slug index (extra request per
miss, cacheable) or some other reverse-lookup mechanism — a real design
question, not threaded through speculatively. The Preview Worker
(`workers/preview/`) is unaffected by this gap: it's intentionally
slug-keyed always (draft branch names are `draft/<collection>/<slug>`,
preview is about editing identity, not public URL shape), so no analogous
change was needed or made there.

## Previously shipped (2026-07-29, seventh item)

**Auto-generated image descriptions + alt text at upload time** — the
Mid-term "Image captions/descriptions" item, scoped with the site owner and
built exactly as confirmed. Two motivations, one mechanism: a searchable
image library (an MCP agent picking the right image out of hundreds/
thousands needs real text context, not a filename) and auto-generated alt
text for accessibility/SEO/AIO instead of relying on hand-written alt. The
same generated context drives both. Typechecked/tested (627 tests, 28
new)/lint-clean; real package build + a real cross-repo build (the
`carapace` site repo local-linked to this package, `carapace.js build`
against real pulled content) confirmed the site still builds end-to-end
with the feature present but silently off. carapace-cms bumped to 1.17.0:

- **Adopter-supplied Anthropic API key, NOT a Cloudflare Workers AI
  binding.** Deliberately the opposite posture from carapace-spec.md's
  demo-sandbox "whose LLM bill is it" idea (CF's own free binding, no key):
  a new `site.imageDescriptionApiKey` (site single, `read_site`/`edit_site`
  on both servers) — the adopter brings their own key and bears their own
  per-upload cost, same bring-your-own precedent as `web3formsAccessKey`/
  `turnstileSiteKey`. No key = feature silently off, no calls, no cost,
  exactly like Turnstile's existing precedent. Unlike the Web3Forms key,
  this one is a real secret living in the git-tracked site single —
  documented as such, not glossed over.
- **`lib/describe-image.ts::describeImage`** — Anthropic Messages API via
  plain `fetch` (no SDK dependency), so the identical function serves both
  the local Node and the remote Worker MCP servers, same reason
  content-ops-remote.ts already uses raw fetch + btoa. Vision content block
  (base64 image + prompt), model `claude-haiku-4-5-20251001` (cheap/fast,
  right for a per-upload background task), asks for a structured
  `{description, altText}` and parses leniently (handles a ```json fence or
  prose-wrapped JSON). Returns null on a non-OK response or unparseable
  output; **never fails the upload** — every caller catches and no-ops on
  any error (bad key, network, rate limit), the image commit always still
  succeeds.
- **Wired at upload time, once (not build time):** `content-ops.ts::addImage`
  (local, right after the sharp EXIF-strip/write) and
  `content-ops-remote.ts::commitImageBytes` (the single choke point
  add_image_url/add_image_data funnel through, right after the Contents API
  PUT). Result merged into the entry's `index.json` under a new
  `images?: Record<string, {description, altText}>` on `EntryMetadata`
  (unvalidated pass-through, same trust-the-caller posture as
  seoMetadata) — locally committed alongside the image atomically, remotely
  merged via the same retry-safe putFileWithRetry read-modify-write shape
  editPost uses.
- **Auto-alt-text backfill at write time** — `lib/alt-text-backfill.ts`,
  regex-based (NOT jsdom) specifically so it runs in the remote Worker's
  write path too, the same constraint that made the icon primitive
  regex-based. `create_entry`/`edit_entry` (both servers) fill
  `images[filename].altText` into any `<img src="filename">` that has no alt
  or an empty one, run BEFORE `assertValidHtml` so the filled alt satisfies
  the existing missing-alt gate. Never overwrites an author's real alt —
  only fills what's missing/empty; escapes the injected value so the
  backfilled HTML stays sanitizer-stable (verified against a real
  re-sanitize in the tests). An `<img>` referencing an *undescribed* image
  still correctly hits the missing-alt gate.
- **`search_images(query)` / `list_images()`** on both servers — grep-shaped
  substring search over every entry's image metadata across every
  collection, drafts included, following searchEntries' exact iterate-all-
  branches shape (not just `main`). Returns collection/slug/filename/
  description/altText, enough to construct a reference without a round-trip.
  Read-only, so they land in writer-and-up automatically via
  builtinPermissionSets' live computation (same as search_entries) — no tier
  list edit needed.
- **Local override seam, one path only, honestly gap-flagged.**
  `describeImage` is swappable via the existing `resolveOverridableModule`
  convention under `'lib/describe-image.ts'` for the **local Node path
  only** — confirmed `resolveOverridableModule` doesn't hardcode a
  `site/`-relative assumption (it joins cwd + the conventional path), so a
  `lib/`-relative path works as-is. The remote/Worker path does **not** get
  this swap: Wrangler bundles Workers statically at deploy time, no
  filesystem check possible at request time — the same documented
  constraint the Preview Worker already lives with, recorded explicitly in
  describe-image.ts's own comment rather than glossed over, same honesty
  convention as the video-embed/image-compare Preview Worker gaps.
- **Honest corners:** the `describeImage` signature param is `Uint8Array`,
  not the originally-sketched `Buffer` — a deliberate widening so the same
  function is Buffer-free for Worker compat (Buffer is a Uint8Array
  subclass, so the local sharp path still passes fine). Remote-path *wiring*
  (commitImageBytes describe/store, remote search_images) isn't unit-tested
  — the remote test file has no gh-mocking infrastructure — but it mirrors
  the local path exactly and reuses the same pure `describe-image.ts`/
  `alt-text-backfill.ts` modules, which ARE unit-tested directly (mocked
  fetch, no real API calls). Not hidden: flagged here as the one real
  coverage asymmetry.

## Just shipped (2026-07-29, sixth item)

**The `site/public/*.js` copy-coverage test gap, closed** — the one
concrete, non-design-decision item flagged at the end of the previous
session (filter.js's real 404 wasn't caught by 589 green tests). A new
`packages/core/site/build.test.ts` reads `build.ts`'s own source, extracts
every `fs.copyFileSync(..., path.join(DIST, 'name.js'))` target via
regex, and asserts it's a superset of `fs.readdirSync('site/public')` —
so a new script with no copy line now fails `npm test`, not just a real
browser network-tab check. Verified the test actually catches the
regression class (temporarily removed `filter.js`'s own copy line,
confirmed a real failure, restored it) before trusting it. Typechecked/
tested (599 tests, 1 new)/lint-clean; carapace-cms bumped to 1.16.1 (no
runtime behavior change, test-only).

## Just shipped (2026-07-29, fifth item)

**Countdown-to-a-real-date, as an extension to `counter`** — a confirmed
reversal of the 2026-07-27 decision to drop this in favor of counter's
general form; the site owner's explicit 2026-07-29 call was to rebuild it
riding the existing primitive (a second mode on `counter`) rather than
reintroduce a separate narrow tag. Typechecked/tested (598 tests, 8
new)/lint-clean; verified with a real, live countdown in a real browser
(not just a screenshot) — watched a 45-second countdown tick down in real
time across several seconds and correctly clamp at zero rather than going
negative, plus a 100-day-out countdown rendering its days segment
correctly. carapace-cms bumped to 1.16.0:

- **`until` (an ISO-8601 date or datetime, optionally with milliseconds
  and a timezone offset/Z)** — a new optional attribute on `counter`.
  When present it switches the element from "animate between two numbers
  once" to "tick down real d/h/m/s to that date every second,
  indefinitely" — `target`/`from`/`speed`/`format`/`loop` are all simply
  ignored in this mode (same "unused, not an error" posture as
  select-group's own `interval` without `autoplay`), and the existing
  scroll-into-view/`autoplay` start rule applies unchanged either way.
  Deliberately does **not** fail open on `prefers-reduced-motion` the way
  the count-up mode does — a once-a-second digit update is a plain
  digital clock, not the kind of animation that preference targets.
- **A real gap found and fixed before it shipped**: the first
  `COUNTER_UNTIL_PATTERN` draft didn't accept milliseconds
  (`.000`) — but `Date.toISOString()`, the most natural way to *compute*
  an `until` value, always emits them. Caught while building a real test
  fixture with a computed near-future timestamp, not by inspection; fixed
  and covered by a dedicated test before it reached a real author.
- **A real ReferenceError bug caught in code review before shipping**:
  `runCountdown`'s first `tick()` call referenced `timer` (for
  `clearInterval`) before `const timer = setInterval(...)` had run — fine
  whenever the target date is still in the future on load, but a genuine
  crash for an `until` date already in the past. Fixed by declaring `let
  timer` before the first call.

## Just shipped (2026-07-29, fourth item)

**Filter/search over a card list** — confirmed shape (both text match and
an optional category attribute, not one or the other) built exactly as
scoped. Typechecked/tested (590 tests, 12 new)/lint-clean; a real full
site build plus a real Chrome DevTools interaction test (not just a
screenshot) verified category pills, text search, and their combination
all correctly show/hide real cards — caught and fixed two real bugs along
the way (below) that a static screenshot alone would have missed.
carapace-cms bumped to 1.15.0:

- **`filter` (boolean, on stack/wrap)** marks a list as live-filterable —
  not a new container tag, reusing the existing layout primitives.
  **`category` (on card)** is the item's own filter tag — freeform but
  pattern-validated (`CATEGORY_PATTERN`), same "real content, not an
  enumeration" posture as `target`/`remember`. A card with no `category`
  always shows regardless of the active category filter (opted out of
  category filtering entirely, not "matches nothing") — real behavior
  found broken during browser verification (see below), now covered by
  a passing interaction test.
- **`filter-value` (on select-option)** repurposes select-group's
  existing one-of-many pill mechanism for category filtering: when an
  option's `target` is a filter-marked container, selecting it sets that
  container's category filter instead of the plain show/hide-target
  behavior `select-group.js` already had — a select-group of category
  pills over one always-visible list, not N separate panels. An option
  with `target` but no `filter-value` is the "show all" reset pill.
- **`filter-search` — the one genuinely new tag this needed** (a live
  text-search box), and even that isn't a raw `<input>` in sanitized
  content — still permanently rejected everywhere else. `site/public/
  filter.js` creates a real `<input type="search">` *inside* the custom
  element at runtime, same "reserved tag is the trust boundary, script
  fills in the real element" shape toggle/counter already use, not
  contact-form's build-time-transform shape — so unlike video-embed/
  image-compare/contact-form, it carries no Preview Worker gap.
- **Two real bugs found and fixed during real-browser verification, not
  just unit tests**: (1) the "uncategorized cards always show" behavior
  documented in `describeComponents()` wasn't actually implemented —
  `applyFilters` treated a missing `category` attribute as "matches
  nothing" instead of "opted out," hiding cards it should have kept
  visible; fixed and confirmed live. (2) **`filter.js` never reached the
  built site at all on the first real build** — a 404, not a silent
  no-op — because `site/build.ts` copies each `site/public/*.js` file to
  `dist/` via an explicit, individually-named `fs.copyFileSync` call per
  script (the override-precedence mechanism, spec item 18a), not a
  blanket directory copy; a new script needs its own entry in that list
  or it's simply never shipped. Real, previously-undocumented gap this
  surfaced: **no test coverage asserts every `site/public/*.js` file has
  a matching copy line** — flagged in Near-term below, not fixed here.

## Just shipped (2026-07-29, third item)

**Icon primitive** — the site owner's own explicit v1 ask, scoped with three
real decisions (library, whole-set-vs-subset, enumerated-vs-freeform name)
before building, per that session's own request. Typechecked/tested (578
tests, 31 new)/lint-clean; a real full site build (real pulled content) plus
a real Chrome DevTools screenshot of the rendered output verified icons
render correctly (theme-inherited `currentColor`, all three sizes visibly
distinct, standalone `label` producing a real accessible name, an invalid
name dropped cleanly by the sanitizer before it ever reached the build).
carapace-cms bumped to 1.14.0:

- **Library: Lucide (`lucide-static`)** — the site owner's pick over
  Heroicons, per §2's dependency policy (~1750 icons, MIT, dedicated
  maintaining org). **Whole set ships, tree-shaken per use** — bundled as
  `lucide-static`'s own `icon-nodes.json` structural data (not raw SVG
  files), so a build only ever emits the SVG for names actually referenced
  in content; no curated subset to maintain.
- **`name` is freeform, not a hardcoded enum** — a real, deliberate
  departure from every other enumerated vocabulary in this project (a
  ~1750-name literal union is impractical to hand-maintain), but still
  validated against the real bundled name set at both write time
  (`lib/sanitize.ts`) and render time (`site/icons.ts`) — same "reject
  anything not real" posture, checked against a live set instead of a
  literal list (`lib/icons.ts::isValidIconName`).
- **Real discoverability answer, not just scope**: real live feedback
  mid-session — "will 1500 icons be easy for an MCP agent to figure out?"
  — landed as a new **`search_icons(query)`** tool on both MCP servers,
  over `lucide-static`'s own upstream keyword tags per icon (real,
  maintained-upstream metadata — e.g. "cart" also finds `shopping-cart`
  via its own tags — not invented here). `describe_components`'s own icon
  entry points here instead of trying to enumerate example names.
- **No Preview Worker gap** — a genuine difference from video-embed/
  image-compare/contact-form, all three of which need jsdom (Node-only)
  and render as an inert placeholder in preview. Icon's real work
  (`renderIconSvg`) is dependency-free JSON lookup + string templating, so
  `site/icons.ts`'s transform is deliberately regex-based instead (content
  is already sanitize-html-serialized by the time it runs, a fully known,
  fixed shape) — the exact same code now runs in the Preview Worker too
  (`workers/preview/index.ts`), closing this gap class for this one
  primitive rather than adding to it.
- **Decorative-by-default, real accessible name on request**: no `label`
  → `aria-hidden="true" focusable="false"` (the common case, an icon
  paired with its own visible text); `label` present → `role="img"
  aria-label="..."` for a standalone/meaningful icon. `size` (sm/md/lg,
  16/24/32px) is an enumerated preset, same style/timing-choice shape as
  gap/counter-speed, not a raw pixel value.

## Just shipped (2026-07-29, second item)

**Scroll/reading progress bar** — the one remaining Near-term item that
didn't need a site-owner design decision first (unlike filter/search's
shape, the countdown reversal, or the icon primitive's scope — all still
open, see Near-term below). Built exactly as already scoped: CSS-first,
no JS. Typechecked/tested (547 tests, unchanged — no sanitizer surface,
pure site chrome)/lint-clean; a real build verified the markup lands on
blog posts and single docs pages and *not* the home page or docs index.
carapace-cms bumped to 1.13.0:

- **`animation-timeline: scroll(root)`** (`site/styles/globals.css`)
  drives a thin fixed bar's `scaleX` directly off document scroll
  position — no script at all, not even an opt-in one. Gated behind
  `@supports (animation-timeline: scroll())`; the base (unsupported)
  rule is a fully-collapsed, invisible bar, so a browser without support
  just never shows one rather than showing something stuck or broken.
  Also respects `prefers-reduced-motion` (hidden entirely) — a
  conservative call given the project's existing motion-sensitivity bar
  elsewhere (reveal.js, marquee-strip's pause control), even though a
  scroll-linked (not autoplaying) effect is a real edge case for that
  media query.
- **Opt-in per template**, not sitewide chrome like back-to-top:
  `LayoutOptions.readingProgress` (`site/templates/layout.default.ts`),
  set by `renderPost` and `renderDocsPage` (single long-form pages) only
  — not the home page, blog index, or docs index, where there's nothing
  to "read progress" through.

## Just shipped (2026-07-29, first item)

**contact-form and carousel next/prev advance** — the top two Near-term
items, built in the order the site owner asked for (contact-form first,
despite the roadmap's own "cheapest first" note, since it was flagged as
higher-priority). Typechecked/tested (547 tests, 40+ new)/lint-clean; a
real full site build (real pulled content, real Web3Forms/Turnstile
wiring) plus a synthetic smoke test against the compiled `dist/` (not
just source TS) verified sanitizer → build-time transform → runtime
script end to end; carapace-cms bumped to 1.12.0:

- **`contact-form`/`form-field`** — a real new primitive, video-embed's
  exact shape: an inert enumerated tag pair the sanitizer allows
  (`lib/sanitize.ts`), expanded at build time (`site/contact-form.ts`,
  jsdom-based, same Preview Worker gap class as video-embed/image-compare)
  into a real, standard `<form>`/`<input>`/`<textarea>`/`<select>` that
  POSTs to Web3Forms — `<form>`/`<input>`/`<select>`/`<textarea>` stay
  permanently rejected everywhere else. Both open UX calls decided:
  **inline AJAX success/error** (`site/public/contact-form.js` enhances
  an already-functional native-POST form — works before the script has
  even loaded, same progressive-enhancement posture as the docs sidebar's
  CSS-first collapse), and **multiple `contact-form`s per page allowed**
  (no artificial cap). `form-field`'s text content is its label (matching
  toggle/counter's own "content is the label" convention), except
  `type="hidden"`, which has none. An unconditional honeypot (a hidden
  checkbox, Web3Forms' own documented convention) ships on every form,
  `display: none` (not merely visually-hidden) so it's a pure bot trap,
  not an accessibility hazard.
- **Optional Cloudflare Turnstile**, added mid-session after the site
  owner asked what would meaningfully raise the spam bar beyond the
  honeypot. Real finding that changed the plan: Turnstile is a **Web3Forms
  Pro-tier feature** (not free-tier) — building it in unconditionally
  would force every adopter onto a paid Web3Forms plan, or would require
  Carapace to verify the token itself via a Worker in the visitor path
  (reopening the "no per-request compute in the visitor path" non-goal).
  Confirmed instead that Web3Forms verifies the token server-side on its
  own, so a purely optional, site-owner-opted-in `turnstileSiteKey` (site
  singleton, same public-key posture as the Web3Forms access key) stays
  fully static — the Turnstile script itself loads conditionally, only on
  a page whose body actually renders the widget, not sitewide like every
  other primitive's own script.
- **`site` singleton gains `web3formsAccessKey`/`turnstileSiteKey`**
  (`lib/site.ts`, `read_site`/`edit_site` on both MCP servers) — same
  Designer-tier treatment as `siteName`/`siteUrl`.
- **Carousel next/prev advance** — confirmed not a new primitive, exactly
  as scoped: `toggle` gained two more mutually-exclusive click actions,
  `next`/`previous` (joining copy/share/print/scroll), which advance a
  targeted `select-group`'s selection by one (wrapping at either end)
  instead of toggling boolean state — reuses `select-group`'s own click
  handler via a real synthetic `.click()`, no duplicated selection logic.
  `select-group` also gained optional `autoplay`/`interval` (an
  enumerated timing preset, same shape as `counter`'s own `speed`) for a
  self-advancing slideshow — pauses on hover/focus, and a genuine
  pointer/keyboard interaction (not `toggle`'s own synthetic click) stops
  it permanently, WCAG-conscious without needing marquee-strip's
  mandatory pause-button treatment (this is discrete, infrequent state
  change, not continuous motion). Surfaced a real, previously-missing
  gap along the way: `select-group` had no `id` attribute at all (the
  2026-07-27 batch added `id` to stack/wrap/card/column/section but not
  select-group, since nothing needed to target one yet) — added.
- **A real, found-and-fixed CSS scoping bug**, unrelated to either
  feature but caught while placing `contact-form`'s own styles:
  `video-embed`'s CSS lived inside `post.css`'s `.post`-scoped block,
  silently unstyled on docs pages (`<article class="docs-page">`, not
  `.post`) ever since docs pages started rendering `video-embed` too.
  Moved to `globals.css` as an unscoped tag selector, matching
  image-compare/marquee-strip/counter/toggle's own existing convention.
- **`scripts/spike-github-api.ts` deleted** — a real, unrelated finding
  while getting a clean `npm run typecheck` run: fully superseded by
  `lib/content-ops-remote.ts`, already documented in the spec/dev-blog as
  historical record, and its own pre-existing type errors were the thing
  actually blocking the chained typecheck script from reaching the
  packages/core checks that mattered. Nothing imports it.

## Previously shipped (2026-07-28, fourth item)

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

**Handoff note, 2026-07-30 session — READ THIS AND `carapace-spec.md`
FIRST, before doing anything else.** This was one very long session —
`pages` v1 + dynamic page-shaped collections, SEO/structured-data
additions (`VideoObject`, image sitemap entries), the site's *first
real marketing test* (an MCP agent building actual content against the
live site), a real production incident found by that test (every
interactive primitive silently non-functional + mobile layout overflow
— both pure CSS, both fixed and verified live), a full consolidated
bug/wishlist batch from that same test (boolean-attribute sanitizer
confusion, contact-form warnings, soft-delete/URL-prefix discoverability,
a real `<grid>` primitive, badge/avatar/table-styling/sticky/
toggle-overlay/contact-form-access-key), and finally **Mid-term cleared
entirely** (`add_image_url`/`add_image_data` → `add_image` merged;
`publish_content`/`submit_for_review` merged on the local server only,
deliberately left as two tools remotely — see that item's own entry for
why the two servers genuinely differ here). See "Just shipped" above,
tenth through eighteenth, for full detail on each — don't re-derive any
of this from scratch, it's all recorded.

**Organisms-as-data's one confirmed gap — a hero with a background
image — shipped 2026-07-30** (see "Just shipped," nineteenth item).
Template selection and the unified generic MCP tool surface are still
fully unscoped, and are the next open items on Long-term.

**Publish state: confirmed live and matching `main` as of 2026-07-30**
(`npm view carapace-cms version` → 1.24.0). Re-check before assuming a
later local commit is live — this note only reflects what was true at
the time it was written.

Near-term itself is still fully closed except editor-tier tuning
(genuinely blocked on real multi-person usage, not a decision — see below).

1. **Icon primitive — shipped, see "Just shipped" above.**
2. **Filter/search over a card list — shipped, see "Just shipped" above.**
3. **Countdown-to-a-real-date — shipped, see "Just shipped" above.**
4. **Editor-tier tuning** — genuinely blocked on real multi-person usage
   existing, not on a decision. Nothing to do here until that usage shows
   up.

**The `site/public/*.js` copy-coverage gap — fixed, see "Just shipped" above.**

One pre-existing repo-hygiene item surfaced and resolved this session: a
local `.gemini/settings.json` sitting untracked in `packages/core/` (not
project content) was removed. `packages/core`'s own `dist/` is
regenerated by every build and was deleted at the end of this session
rather than committed, same as always.

One coverage asymmetry carried forward from the image-descriptions batch:
the remote/Worker wiring (`commitImageBytes`'s describe/store step, remote
`search_images`) has no dedicated unit test — the remote test file has no
GitHub-API mocking harness yet. It reuses the same unit-tested pure
functions as the local path, so risk is low, but a real mocking harness
for `content-ops-remote.test.ts` would close this properly if it's ever
worth the investment.

**Standing design rule, restated here because it's the actual instruction
for everything below, not just prose (site owner, 2026-07-29) — see
carapace-spec.md §2's "decompose before you build" addition:** before
adding a new tag/attribute for any requested UI pattern, check whether it
composes from what's already shipped, possibly plus one small extension to
an existing primitive's own attribute set — the same discipline that
turned "build a carousel-advance component" into "extend toggle with two
more actions" (shipped above), not a new tag. Build genuinely new primitives, not
one-off named widgets, when something really doesn't decompose — and keep
each primitive general enough to cover use cases nobody asked for yet
(the whole reason toggle/select-group/counter/reveal already cover far
more than they were individually scoped for).

The JS-primitives backlog (Reveal/Counter/Toggle/Select-group 2026-07-27,
Marquee/Image-compare 2026-07-28, contact-form/carousel-advance
2026-07-29 — see [[carapace_js_primitives_roadmap]]) continues with what's
left from the "what do most marketing sites actually need" pass:

- **Icon primitive — shipped 2026-07-29, see "Just shipped" above.**
- **Filter/search over a card list — shipped 2026-07-29, see "Just
  shipped" above.**
- **Countdown-to-a-real-date — shipped 2026-07-29, see "Just shipped"
  above.** A real reversal of the 2026-07-27 deletion, rebuilt as an
  ISO-8601 `until` mode on `counter` itself rather than a new tag — kept
  the "ride an existing primitive" reasoning intact while covering the
  real-date case explicitly.
- **Editor-tier real-world tuning — blocked, not skipped.** `writer`/
  `editor`/`designer`/`dev` tool splits
  (`workers/mcp-remote/tools.ts::builtinPermissionSets`) are a reasoned
  first cut, not field-validated. This genuinely needs a real multi-person
  team actually using `edit_permissions` assignments to surface which
  tools belong in which tier — there's no way to manufacture that signal
  synthetically, so this stays flagged rather than forced. Revisit once
  that real usage exists; not blocking anything else in this list.

## Mid-term — real design decisions, scope with the site owner before building

- **Nested/hierarchical output paths — shipped 2026-07-30, see "Previously
  shipped" (eighth item) above.** Landed exactly as scoped: a separate,
  optional `path` field, independently settable — `slug` stays the flat
  identifier and never doubles as URL structure. Not yet published to npm
  (see the Near-term handoff note). One follow-up gap recorded there too:
  the ISR Worker's production page routing is still slug-only.
- **Nav: dropdown/nested items — shipped 2026-07-30, see "Just shipped"
  (ninth item) above.** Landed exactly as scoped: a recursive leaf-or-group
  `NavItem` (`{label, href}` or `{label, items: [...]}`, no depth cap), CTA
  stays a single link, "content-aware entries" stayed descoped. Real
  keyboard/focus browser verification done, not just a screenshot. Not yet
  published to npm (see the Near-term handoff note).
- **Image captions/descriptions at upload time — shipped 2026-07-29, see
  "Just shipped" (seventh item) above.** Landed with one real deviation from
  this bullet's original framing, recorded honestly: the design question of
  "Workers AI's vision models, no standing cost, no API key" was **resolved
  the other way** in scoping with the site owner — it's an *adopter-supplied*
  Anthropic API key (`site.imageDescriptionApiKey`), bring-your-own and
  adopter-billed, the exact opposite posture from the demo-sandbox's
  no-key/no-cost CF binding. `search_images`/`list_images` shipped alongside
  on both servers as this bullet anticipated. One open gap carried forward:
  the description-function override seam works only on the local Node path;
  the remote/Worker path can't do a request-time filesystem check (Wrangler
  static bundling), the same documented Preview-Worker constraint.

- **Tool-surface consolidation candidates**, surfaced from real hands-on use
  this session (not theorized in the abstract) comparing notes against
  Strapi's own MCP tool count (~180 on a ~10-type CMS — the spec's own
  cited reference point, confirmed by the site owner actually trying it).
  Carapace holds up well already (~16-22 tools covering unlimited
  collections, not hundreds), but a few concrete merges surfaced:
  - **`create_draft` is NOT redundant — confirmed by reading the code
    (2026-07-29), not by re-testing live.** `content-ops-remote.ts::
    resolveWriteBranch` (called by `editPost` whenever no branch is
    explicitly passed) checks for an existing `draft/<collection>/<slug>`
    branch and falls back straight to `'main'` if none exists — it never
    creates one. `content-ops.ts::editPost`/`assertSlugEditable` (local
    git CLI) behave the same way: they write to whatever's currently
    checked out, main included, and never branch on your behalf. So the
    "just worked" feeling from the previous session was `edit_entry`
    writing directly to main the whole time — an immediate publish, not a
    silent draft. Dropping `create_draft` from the common flow would
    silently turn every edit into a direct-to-main change; it stays as
    the one thing standing between a write and going live. Not a
    consolidation candidate.
  - **`read_tokens`/`edit_tokens`, `read_nav`/`edit_nav`, `read_site`/
    `edit_site`, `read_permissions`/`edit_permissions`, `read_taxonomies`/
    `edit_taxonomies` — scoped 2026-07-29, decision: don't build a generic
    `read_singleton`/`edit_singleton`.** Read the actual schemas
    (`mcp-server/tools.ts:216-390`) before deciding: each pair carries a
    fully distinct, richly-typed Zod schema (nested `{ light, dark }`
    color objects, typed nav-item arrays, per-field descriptions) — a
    generic `edit_singleton(name, data)` would collapse `data` to
    `z.record(z.string(), z.any())`, losing exactly the per-field
    validation/errors that Long-term item 4 (the *bigger* unified-tool-
    surface idea) explicitly names as **"real strengths in field
    feedback; a generic tool that degrades to 'invalid input' would be a
    regression."** Also a scale mismatch: the fixed-tool-count rule
    (spec §2) exists to stop tool count growing *per content type* —
    already solved generically by entry CRUD. Singletons are a small,
    closed set (5 today, rarely growing), so 10 named tools → 2 generic
    ones saves less than it looks like, at a real discoverability cost.
    Site owner's call: keep the 5 named pairs as-is; revisit only inside
    Long-term item 4, which already has a plan for preserving typed
    errors. Not a standalone consolidation candidate.
  - **`add_image_url`/`add_image_data` → `add_image` — merged 2026-07-30,
    see "Just shipped" (eighteenth item) above.** Confirmed a clean
    parameter-shape change, exactly as anticipated here — both already
    shared `commitImageBytes`.
  - **`publish_content`/`submit_for_review` — merged 2026-07-30 on the
    local server only, see "Just shipped" (eighteenth item) above.**
    Checking the actual behavior (not assumed) found the two servers
    genuinely differ here: the local server's `submit_for_review` truly
    was just an alternate mode of the same call, merged as anticipated;
    the remote server's is a real two-phase open-then-later-merge
    workflow, not two paths to one outcome, so it deliberately stays
    two tools there.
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

- **Organisms as data — re-scoped 2026-07-30, closed.** Checked directly
  (not assumed) whether this bullet's original premise still held after
  everything shipped this session (`grid`, `badge`, `avatar`, `sticky`,
  `icon`) — it didn't, mostly. Composed a real hero/feature-grid/
  testimonial-row/CTA-band from existing molecules alone: 3 of 4 were
  already genuinely solid (`grid`+`card`+`icon` for a feature grid,
  `avatar`+`card`+`carousel` for testimonials, `stack`+`section`+button
  classes for a CTA band) — no new primitive needed, "organisms as data"
  as originally conceived (a whole new Designer-authored composition
  system) wasn't the right-sized answer to what was actually left. The
  one real, confirmed capability gap — a hero with a background image
  (text-over-image) — **shipped 2026-07-30** (see "Just shipped,"
  nineteenth item): an optional `background` attribute on `section`,
  riding the existing image-upload/responsive-pipeline convention, same
  "expand at build time" shape as `avatar`, plus a forced-light-text +
  scrim treatment so it works regardless of light/dark color scheme.
  Deliberately not the reuse-friction angle (a `recipes`/worked-examples
  addition to `describe_components`) and not a new composition
  mechanism — nothing further planned here.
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
  **Data layer shipped as a scoped-down v1 (2026-07-29):** `pages` is a
  static `COLLECTION_SCHEMAS` entry (`lib/schema-registry.ts`, shape
  `'page'`) — flat entries, no organisms-as-data, no template-selection,
  riding the exact same create/edit/read/list MCP tools and per-post
  build.ts pipeline as blog/comparisons. Deliberately NOT registrable via
  `edit_collections` (that's still hardcoded post-shaped by design,
  `lib/collections.ts`) — a real `pages` entry today still needs a
  developer to add one line to `COLLECTION_SCHEMAS`. `PostGroup.flat`
  (`site/seo.ts`) suppresses the group index page, category clustering,
  and RSS inclusion for page-shaped groups. The organisms/template-selection
  work above is still the real remaining gap — this only closes the
  "can create/edit/publish a flat page through MCP" slice of it.
- **Custom post types, WordPress-style — turns out this is already real,
  verified 2026-07-30, not previously noticed.** Written as if unbuilt, but
  `edit_collections` (arbitrary name → top-level URL prefix, any shape as
  of the eleventh "just shipped" item above) plus the existing per-entry
  `path` field (`content-validation.ts::assertValidPath` — kebab-case
  segments joined by `/`, genuinely **arbitrary-depth, not capped at one
  level** the way this bullet originally assumed) already compose into
  exactly what this item asked for: an adopter can register `resources`
  today and get a real entry at `/resources/guide-to-styling` (or deeper),
  with zero code changes. Confirmed with a real integration test, not just
  by reading the code (`lib/content-ops.test.ts`, "custom post types via
  edit_collections + nested path"), registering a dynamic collection and
  round-tripping a nested-path entry through the real create/read path.
  What's still actually missing, if this needs to go further: nav/sidebar
  linking for a new section is a separate manual `edit_nav` step (not
  auto-generated), and there's no docs-style sidebar/TOC option for
  dynamic collections (post/page shape only) — both real, but neither is
  what this bullet was originally about.
- **A unified generic MCP tool surface — the singles half shipped
  2026-07-31, see "Just shipped" (twentieth item) above.** Entries
  (create_entry/read_entry/edit_entry/delete_entry/list_entries) were
  already generic across blog/docs/pages/custom collections on both
  servers before this session — the real remaining per-shape pair was
  the six "singles" (tokens/nav/site/taxonomies/collections/
  permissions), collapsed into `read_single`/`edit_single` for the first
  five, full per-field validation preserved (not degraded to generic
  "invalid input" — confirmed, not just hoped for). permissions stays
  deliberately split out onto its own dedicated pair — a real security-
  boundary finding, not an oversight: role-gating on the remote server
  filters by tool name before a handler runs, so folding permissions in
  would mean granting style-tier access also grants edit_permissions.
  `about` was this bullet's own original illustrative wording, never a
  real tool — there's no about single today (About is a template, not
  yet content — see the "Template selection as content, not code" bullet
  above). What's left of this bullet, if anything: whether template
  selection's own future single(s) should also route through
  read_single/edit_single once that work happens, decided then, not now.
- **SEO/structured-data additions — partially shipped 2026-07-30, see "Just
  shipped" (thirteenth item) above for the full breakdown.** `VideoObject`
  alongside `video-embed` and image sitemap entries (`<image:image>`) are
  done. `WebSite`+`SearchAction` turned out to need real new infrastructure
  (a navigable `/search/`-style results URL — this site's search is
  100% client-side today) this bullet had assumed away; not shipped, real
  follow-up if wanted. `Person`/author entity still doesn't apply
  (`EntryMetadata` has no author field). **`HowTo` for Getting Started —
  checked directly 2026-07-30, this bullet's premise was wrong.** The
  real live `content/docs/getting-started/index.html` has no numbered
  list at all — it's H2-sectioned prose ("What create-carapace built,"
  "Editing content," "Publishing," etc.), not the "already shaped as
  numbered steps" this bullet assumed. `faqJsonLd`'s own integration
  pattern (`about.default.ts`) is a hardcoded literal array, not
  auto-extracted from real content — copying that shape for `HowTo`
  would mean hand-maintaining a second, parallel description of Getting
  Started's steps that could silently drift from the real prose, the
  exact class of problem the drift-detection bullet right below this
  one exists to catch. Not built. Real path forward, if this still
  matters: either rewrite Getting Started's real content as an actual
  numbered list first (a content decision, not an engineering one), or
  auto-extract `HowToStep`s from whatever structure the page actually
  has (H2s-as-steps, e.g.) — genuinely undecided, not just unscoped.
- **Spec-vs-shipped-reality drift detection.** A script diffing
  `describe_collections`/`describe_components`'s live output against what the
  spec's prose claims, flagging mismatches automatically instead of relying on
  someone noticing during an addendum pass.

## Explicitly not planned

See `carapace-spec.md` §3 (non-goals) and `carapace-philosophy.md` — no plugin
marketplace, no granular per-user approval chains, no e-commerce/transactional
data, no real-time/high-frequency publishing, no visual drag-and-drop builder.
These are permanent stances, not items waiting for a future version.
