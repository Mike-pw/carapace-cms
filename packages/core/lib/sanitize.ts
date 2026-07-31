import sanitizeHtmlLib from 'sanitize-html';
import type { IOptions, AllowedAttribute } from 'sanitize-html';
import { isValidIconName, ALLOWED_ICON_SIZES } from './icons.ts';

// @types/sanitize-html@2.16.1's own IOptions is missing `allowedEmptyAttributes`
// (real option, present in the actual library — sanitizeHtml.defaults.allowedEmptyAttributes
// exists at runtime and was verified directly against the installed package's own
// source, not guessed) — a genuine gap in the type package, not this project's own
// typo. Module augmentation instead of casting SANITIZE_OPTIONS wholesale, so
// every other option here keeps its real type checking.
declare module 'sanitize-html' {
  interface IOptions {
    allowedEmptyAttributes?: string[];
  }
}

/**
 * sanitize-html instead of DOMPurify+jsdom (as of 2026-07-20) — the same
 * allowlist, same behavior, but this one runs in a Cloudflare Worker.
 * jsdom is Node-only; a Worker-hosted remote MCP server (spec §10 item
 * 17) needs to run this exact sanitizer at write time, since it's the
 * actual allowlist-enforcement point for create_entry/update_entry there,
 * same as it is locally — "trust write-time sanitization" only works if
 * write-time sanitization can actually run wherever writes happen.
 * Verified directly in a real Worker (wrangler dev, not just typechecked)
 * before this replaced the DOMPurify implementation, and against this
 * file's own pre-existing test suite (lib/sanitize.test.ts, unchanged) to
 * confirm identical behavior — same allowed tags, same per-tag class/
 * attribute-value enumeration, same URI scheme restriction, same stripped
 * content for every disallowed case already covered there. A real bonus,
 * not just a portability fix: sanitize-html's `allowedClasses` and typed
 * `{ name, values }` attribute entries express the enumerated-value
 * vocabularies (spec §5.2) declaratively — no custom hook needed, unlike
 * the DOMPurify version this replaced.
 */

export const ALLOWED_TAGS = [
  'p', 'h1', 'h2', 'h3', 'h4', 'strong', 'em', 'a',
  'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'img',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  // caption (2026-07-30) — the semantically correct way to title a
  // table: a screen reader announces it as programmatically tied to
  // that table, unlike a preceding, disconnected <p>. Same "standard
  // HTML, no attributes of its own" posture as figure/figcaption below.
  'caption',
  // Standard HTML, not invented tags (unlike the layout primitives below)
  // — an author already knows what these mean, so unlike stack/wrap/
  // etc. they get no describeComponents() entry, just this allowlist
  // entry. No attributes of their own (see allowedAttributes below): pure
  // semantic wrappers. figure/figcaption for an image with a caption;
  // aside for a pull quote or a tangential note within a post — real
  // page-landmark elements (article/main/nav/header/footer) stay
  // deliberately excluded, since the template shell (layout.default.ts)
  // already owns the one real <article>/landmark per page and a content
  // author emitting a second one means nothing.
  'figure', 'figcaption', 'aside',
  // Standard HTML, same posture as figure/figcaption/aside above — no
  // describeComponents() entry, an author already knows what these mean.
  // Real need confirmed live (2026-07-25 field feedback): both wanted
  // while writing a real post, `hr` as a section break (only `<h2>` was
  // available before this), `details`/`summary` to let long demo sections
  // collapse by default — native, zero JS, exactly this project's own
  // ethos for interactivity that doesn't need real client-side state.
  'hr', 'details', 'summary',
  // Spec §10 item 14 — the first purpose-built component: a *reserved*
  // element the sanitizer specifically recognizes and tightly validates,
  // not a door opened to raw <iframe> (still explicitly rejected — see
  // mcp-server/resources.ts's style-guide resource). An author writes
  // this inert, safe tag; site/embeds.ts transforms it into a real
  // <iframe> at build time, the same "safe input, real output generated
  // downstream" shape already established for <img> -> <picture>
  // (site/images.ts).
  'video-embed',
  // Layout primitives — reserved elements the sanitizer recognizes, same
  // "safe input written directly by an author" posture as video-embed,
  // but unlike it these need no build-time transform: they're plain flex
  // containers with no non-CSS behavior, so the tag itself (styled by
  // site/styles/globals.css via tag-name + attribute selectors) IS the
  // real output, not an inert placeholder for one. `class` staying
  // reserved for the code/pre/blockquote vocabulary below is exactly why
  // these are dedicated tags rather than `<div class="stack">` — a
  // generic div+class escape hatch would let an author (or a model)
  // reach for arbitrary/nonexistent classes; a fixed tag with a fixed,
  // enumerated attribute vocabulary can't.
  'stack',
  'wrap',
  'card',
  'carousel',
  'column',
  'section',
  // A real new primitive (2026-07-30, scoped with the site owner) — CSS
  // Grid genuinely doesn't decompose into stack/wrap: a flex row can
  // wrap organically but can't give equal-width columns that
  // *redistribute count* by available space with no breakpoints
  // (`columns="auto-fit"`, the actual reason this exists — a marketing
  // feature grid/pricing row/logo wall that just works at any width).
  // Deliberately NOT the rest of CSS Grid's surface (named
  // grid-template-areas, explicit row/column placement, alignment
  // overrides) — those would mean either exposing raw track syntax
  // (breaks the enumerated-vocabulary rule every other primitive here
  // follows) or a much bigger validation surface for real-world value
  // this doesn't clearly need yet. `span` (below, on card/column) is
  // the one addition grid's children get — matches `column`'s own
  // existing "how wide is this child" role in a flex row, generalized
  // to "how many grid tracks does this child span."
  'grid',
  // First JS-behavior primitive off spec item 14's ranked backlog —
  // reserved tag interpreted by site/public/counter.js, same "content
  // author never writes script" trust shape as video-embed, but like the
  // layout primitives above, no build-time transform: the tag itself,
  // populated by a small onload script, IS the real output. A general
  // animated-number ticker (counts either direction between `from` and
  // `target`, optional `loop`/`autoplay`) rather than a narrower
  // single-purpose "impressive stat" or "countdown to a date" component —
  // real 2026-07-27 feedback that the general form (reusable timing
  // mechanism, not just a stats display) is more broadly useful than a
  // separate wall-clock countdown-to-a-real-date primitive, which was
  // built, then deliberately dropped as too narrow a use case. Content
  // vs. style split follows the roadmap's own settled rule (a number
  // that's *content* — from/target — stays raw and validated; a number
  // that's a *style/timing choice* — speed — becomes an enumerated
  // preset, not a free value).
  'counter',
  // The general state primitives (2026-07-27) — deliberately two, not the
  // originally-ranked backlog's six-plus named widgets (Tabs, Lightbox,
  // Accordion-strict, Remember as its own thing). toggle is a boolean
  // variable; select-group/select-option is a one-of-many variable. Both
  // support an optional `target` (an id-reference to any other card/
  // stack/wrap/column/section carrying a matching `id`) so their state
  // can show/hide *any* element, not just themselves — Tabs, a Lightbox,
  // filter pills, a mobile nav drawer, a "read more" expand are all
  // compositions of these two plus plain HTML, not bespoke tags apiece.
  // Accordion-strict's "only one open at a time" is already free via
  // `<details name="...">` (see docs sidebar); Remember is a `remember`
  // modifier attribute both of these accept, not a third primitive.
  // Deliberate product bet, stated directly by the site owner
  // (2026-07-27): a handful of flexible, composable primitives so a
  // connected model can reach for use cases nobody designed for up front,
  // rather than growing the registry one narrow named widget at a time.
  'toggle',
  'select-group',
  'select-option',
  // The last two Near-term JS-primitive candidates (2026-07-28) — the two
  // that genuinely don't decompose into toggle/select-group/counter/reveal.
  // marquee-strip is real continuous motion, so unlike every primitive
  // above it ships a mandatory pause control (marquee.js always injects
  // one) rather than an opt-in attribute — WCAG 2.2.2 (Pause, Stop, Hide)
  // isn't optional the way a visual variant is, so it's not left to an
  // author to remember. image-compare is the other real gap: unlike every
  // JS-behavior primitive so far, its two images need the same real,
  // responsive <picture> treatment site/images.ts already gives ordinary
  // content images — so unlike counter/toggle (pure runtime JS, no
  // build-time transform), it follows video-embed's shape instead:
  // site/image-compare.ts expands it into two real <img> tags at build
  // time (which then flow through the ordinary image pipeline exactly
  // like a hand-written <img>), and image-compare.js only adds the
  // drag/keyboard divider on top of that already-optimized markup.
  'marquee-strip',
  'image-compare',
  // A real new primitive (ROADMAP.md Near-term, scoped 2026-07-29) — the
  // one case in this batch that genuinely doesn't decompose into
  // toggle/select-group/counter/reveal, same category as video-embed/
  // image-compare. `<form>`/`<input>`/`<select>`/`<textarea>` stay
  // permanently rejected (no backend, no API layer, nothing to submit
  // to) — this doesn't loosen that. Instead it's video-embed's exact
  // shape: an inert enumerated tag the sanitizer allows, expanded into a
  // real `<form>` with real, standard form controls at build time
  // (site/contact-form.ts), POSTing to Web3Forms — a vetted *external*
  // service, so the static-output rule stays intact and there's still no
  // Carapace-side API layer. `contact-form` is the container; each
  // `form-field` child describes one field from a closed vocabulary
  // (type/name/required/options/value below) rather than raw markup.
  'contact-form',
  'form-field',
  // Icon primitive (ROADMAP.md Near-term, scoped and built 2026-07-29) —
  // video-embed's exact shape: an inert, reserved tag the sanitizer
  // allows, expanded into a real inline <svg> at build time
  // (site/icons.ts). `name` is freeform (not a hardcoded enum — a
  // ~1750-icon library makes that impractical) but validated against the
  // real bundled Lucide set (lib/icons.ts::isValidIconName) at both write
  // time (here) and render time — same "reject anything not real"
  // posture as every enumerated vocabulary in this file, just checked
  // against a live set instead of a literal list. See lib/icons.ts for
  // the library choice and discoverability story (search_icons tool).
  'icon',
  // Filter/search over a card list (ROADMAP.md Near-term, scoped and
  // built 2026-07-29) — confirmed shape: both free-text match and an
  // optional category attribute, one mechanism. Deliberately not a new
  // container tag: wrap/stack gained a `filter` boolean attribute
  // (below) that marks them as a live-filterable list, and card gained
  // `category` (below) for the category half. `filter-search` is the
  // one genuinely new tag this needed — a real live-search box — but it
  // is NOT a raw `<input>` in sanitized content (still permanently
  // rejected, same line contact-form/form-field already carved its own
  // narrow exception into): filter.js creates a real `<input
  // type="search">` *inside* this custom element at runtime, same "the
  // reserved tag IS the trust boundary, script fills in the real
  // interactive element" shape as toggle/counter (pure runtime JS, no
  // build-time transform, no Preview Worker gap).
  'filter-search',
  // badge (2026-07-30) — see ALLOWED_BADGE_CLASSES above for the full
  // reasoning. No build-time transform (unlike avatar below): the tag
  // itself, styled by class, IS the real output, same as stack/wrap/card.
  'badge',
  // avatar (2026-07-30) — a consistent circular image treatment
  // (testimonials, team pages, author bios), riding the exact same
  // responsive <picture> pipeline every ordinary content <img> already
  // gets rather than a second image mechanism: site/avatar.ts expands
  // this into a real <img> (wrapped in an identifying div, since
  // processPostImages replaces an <img> with a whole new <picture>
  // element rather than editing it in place) *before* processPostImages
  // runs, same "expand first, let the real pipeline take over" shape as
  // image-compare.ts.
  'avatar',
] as const;

export const ALLOWED_ATTR = [
  'href', 'src', 'alt', 'class', 'scope', 'provider', 'id', 'title',
  'direction', 'gap', 'width', 'open', 'reveal', 'target', 'from', 'speed',
  'format', 'loop', 'autoplay', 'hidden', 'remember', 'copy', 'share', 'print', 'scroll',
  'pause-on-hover', 'before-src', 'before-alt', 'after-src', 'after-alt',
  'type', 'name', 'required', 'options', 'value',
  // Carousel next/prev advance (ROADMAP.md Near-term, scoped 2026-07-29)
  // — confirmed NOT a new primitive: two more mutually-exclusive toggle
  // click actions (joining copy/share/print/scroll) that, when toggle's
  // existing `target` points at a select-group, advance its selection by
  // one instead of toggling boolean state. `interval` is select-group's
  // own optional autoplay timing preset, same shape as counter's speed —
  // see ALLOWED_SELECT_GROUP_INTERVALS below.
  'next', 'previous', 'interval',
  // icon's own attributes: `name` is real content (which icon — validated
  // as data, not an enumeration, see lib/icons.ts), `size` is a
  // style/timing-shaped preset (see ALLOWED_ICON_SIZES below), `label`
  // gives the icon a real accessible name when it's meaningful on its own
  // rather than decorative (paired with visible text) — freeform text
  // like video-embed's title, not an enumeration.
  'size', 'label',
  // Filter/search (2026-07-29): `filter` (boolean, on wrap/stack) marks a
  // container as a live-filterable list. `category` (on card) is the
  // item's own filterable tag — real content, an author-chosen slug, not
  // an enumeration (same "validated as data" posture as target/remember,
  // via CATEGORY_PATTERN below), since the set of categories is
  // per-site/per-list, not fixed project-wide. `filter-value` (on
  // select-option) pairs an existing select-group/select-option pill with
  // a category to filter to; a select-option with target but no
  // filter-value is the "show all" reset pill. filter-search's own
  // attributes (target) are already covered above.
  'filter', 'category', 'filter-value',
  // counter's real-date countdown mode (2026-07-29) — see
  // COUNTER_UNTIL_PATTERN/isValidCounterUntil below.
  'until',
  // grid (2026-07-30): `columns` is grid's own track-count/auto-fit
  // choice (ALLOWED_GRID_COLUMNS below); `span` (on card/column, not
  // grid itself) is how many tracks that child occupies
  // (ALLOWED_SPAN_VALUES below) — same "enumerated preset attribute on
  // an existing primitive" shape as every other style/layout choice in
  // this file, not raw grid-template/grid-column syntax.
  'columns', 'span',
  // sticky (2026-07-30) — see ALLOWED_STICKY_VALUES above.
  'sticky',
  // access-key (2026-07-30) — contact-form's optional per-instance
  // Web3Forms key override, real content (a real key value, validated
  // as non-empty, not an enumeration) same as target/remember.
  'access-key',
  // overlay (2026-07-30) — toggle's modal/lightbox rendering mode, see
  // its own allowedAttributesMap entry for the full reasoning.
  'overlay',
  // background (2026-07-30) — section's optional hero background image,
  // real content (a filename, same "validated via allowedSchemesApplied
  // ToAttributes below, not an enumeration" posture as src/href), see
  // site/section-background.ts for the build-time expansion.
  'background',
] as const;

// category/filter-value's own grammar — same short, lowercase,
// hyphenated-slug shape as ELEMENT_ID_PATTERN/REMEMBER_KEY_PATTERN, kept
// as its own named pattern (not reused directly) since it means something
// different (an author-chosen category label, not an id or a storage key)
// even though the actual grammar happens to match.
export const CATEGORY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

export function isValidCategory(value: string): boolean {
  return CATEGORY_PATTERN.test(value);
}

// icon's size — sm/md/lg, an enumerated preset like gap/counter-speed,
// never a raw pixel value an author picks.
export { ALLOWED_ICON_SIZES } from './icons.ts';

// select-group's own optional autoplay interval — a style/timing choice
// (same "enumerated preset, not a raw value" rule as counter's speed and
// marquee-strip's speed), not meaningful without the `autoplay` attribute
// (already allowed, shared with counter) also being present.
export const ALLOWED_SELECT_GROUP_INTERVALS = ['slow', 'normal', 'fast'] as const;

// form-field's type vocabulary — the whole reason contact-form doesn't
// need raw <input>/<select>/<textarea>: a closed set covering the real
// shapes a contact form needs (a plain line, an email address, a longer
// message, a closed choice, an author-set value the visitor never sees),
// not an open door to arbitrary input types (color/range/date/etc. have
// no real use case named for this component yet — a deliberate, reviewed
// addition here if one shows up, same growth model as every other
// enumerated set in this file).
export const ALLOWED_FORM_FIELD_TYPES = ['text', 'email', 'textarea', 'select', 'hidden'] as const;

// form-field's name — becomes the real <input>/<select>/<textarea> name
// attribute Web3Forms reads server-side, so it needs to be a safe,
// predictable identifier, not arbitrary text. Lowercase-start, same
// "safe short identifier" posture as ELEMENT_ID_PATTERN, but underscores
// too (Web3Forms' own convention for multi-word field names, e.g.
// "from_name" — the name that actually gets sent, not a cosmetic choice).
export const FORM_FIELD_NAME_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;

// marquee-strip's speed prop — a style/timing choice like counter's own
// speed, so it's an enumerated preset rather than a raw px/sec value an
// author picks. marquee.js keeps its own px/sec scale (continuous motion
// reads on a different feel than counter's fixed-duration count-up), not
// a shared constant with counter's SPEED_MS.
export const ALLOWED_MARQUEE_SPEEDS = ['slow', 'normal', 'fast'] as const;

// marquee-strip's direction — which way content visually travels. Two
// values only (not up/down): every real use case named for this primitive
// (logo strips, testimonial tickers) is a horizontal row.
export const ALLOWED_MARQUEE_DIRECTIONS = ['left', 'right'] as const;

// stack's direction prop (default column when omitted — see globals.css).
export const ALLOWED_STACK_DIRECTIONS = ['column', 'row'] as const;

// gap prop shared by stack/wrap/carousel — backs the gap-sm/md/lg length
// tokens (lib/tokens.ts), not a raw CSS value: an author picks a size, a
// Designer tunes what it resolves to.
export const ALLOWED_GAP_SIZES = ['sm', 'md', 'lg'] as const;

// column's width prop — clean fractions only, halves/thirds/quarters/
// fifths, drawn there deliberately: once any percentage is allowed this
// stops being a fixed vocabulary and becomes "type any CSS," which is
// exactly what the enumerated-props approach exists to avoid. A real need
// for a ratio outside this set is a deliberate, reviewed addition here,
// same growth model as every other enumerated set in this file.
export const ALLOWED_COLUMN_WIDTHS = [
  'half',
  'third',
  'two-thirds',
  'quarter',
  'three-quarters',
  'two-fifths',
  'three-fifths',
] as const;

// section's width prop — standard (the site's normal reading column),
// wide (docs.css's 3-rail width), full-bleed (breaks out to the viewport
// edge). Backed by the existing --content-width/--wide-content-width
// custom properties, not new tokens of their own.
export const ALLOWED_SECTION_WIDTHS = ['standard', 'wide', 'full-bleed'] as const;

// sticky (2026-07-30) — pins a stack/section to the viewport edge while
// its surrounding content scrolls past (a persistent header, a mobile
// CTA bar) — top or bottom, the only two edges that make sense for this;
// left/right stay unsupported since nothing asked for a sticky sidebar
// rail outside the docs layout's own already-existing, unrelated
// mechanism (site/styles/docs.css's .docs-sidebar).
export const ALLOWED_STICKY_VALUES = ['top', 'bottom'] as const;

// grid's columns prop — a fixed track count, or 'auto-fit' (CSS Grid's
// real value-add over stack/wrap: equal-width columns that redistribute
// count by available space, no breakpoints needed). Same "clean
// enumerated set, not raw track syntax" reasoning as ALLOWED_COLUMN_WIDTHS
// above — grid-template-columns itself never reaches content directly.
export const ALLOWED_GRID_COLUMNS = ['2', '3', '4', 'auto-fit'] as const;

// span — how many grid tracks a card/column spans as a grid child,
// capped at the largest fixed column count grid itself offers (4);
// meaningless (and CSS-ignored) inside 'auto-fit', same as it would be
// meaningless past whatever fixed column count is actually in play.
export const ALLOWED_SPAN_VALUES = ['2', '3', '4'] as const;

// reveal — a fade/slide-on-scroll attribute shared by every layout
// primitive that's a real block-level container (stack/card/wrap/column/
// section; not carousel, whose own scroll-snap behavior already competes
// for the same "content enters as you scroll" attention). Not a new tag
// (spec item 14's own component-registry philosophy: growth is a new
// attribute on an existing primitive when one fits, not a wrapper
// element for its own sake) — reveal.js (site/public/) is the one
// script that interprets it, same "reserved attribute, package-authored
// script" trust shape as video-embed's build-time transform. Values name
// the direction content moves *from* as it becomes visible, not a CSS
// property — an author picks a direction, a Designer tunes what it
// resolves to (duration/easing/opacity tokens) via update_single (name: "tokens").
export const ALLOWED_REVEAL_VALUES = ['fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right'] as const;

// Started as just one provider for v1 — "a few basics will go a long way"
// (spec §9's product-strategy framing), not an attempt to cover every
// video host up front. Loom added 2026-07-26 (real request, confirmed
// wanted for real screencasts) as proof the growth model actually works:
// a real, reviewed code change here plus the matching entry in
// VIDEO_ID_PATTERNS and site/embeds.ts's per-provider URL-building — not
// a config toggle, on purpose. Self-hosted video is a distinct, larger
// feature (a real `<video>` tag playing an uploaded file, not a
// third-party iframe by ID) — deliberately not attempted as part of this
// same growth step.
export const ALLOWED_VIDEO_PROVIDERS = ['youtube', 'loom'] as const;

// Each provider's own real ID format — never one pattern loosely covering
// both, since that would accept a YouTube-shaped id for a Loom embed (or
// vice versa) and only fail later, opaquely, wherever the URL actually
// gets built. Every value here ends up interpolated directly into a
// build-time-generated iframe src URL (site/embeds.ts), so each is
// validated with the same rigor as anything else that becomes part of a
// URL a browser will actually request.
export const VIDEO_ID_PATTERNS: Record<(typeof ALLOWED_VIDEO_PROVIDERS)[number], RegExp> = {
  // YouTube's own video ID format: exactly 11 characters from this set.
  youtube: /^[A-Za-z0-9_-]{11}$/,
  // Loom's own video ID format: a 32-character lowercase hex string (a
  // UUID with the dashes removed) — confirmed against real Loom share
  // URLs, not guessed.
  loom: /^[a-f0-9]{32}$/,
};

// counter's speed prop — a style/timing choice, so it's an enumerated
// preset (like gap's sm/md/lg), never a raw millisecond value an author
// picks. Deliberately NOT backed by the duration-fast/normal/slow tokens
// (lib/tokens.ts): those are sized for micro-interactions (150/300/600ms
// hover transitions), an order of magnitude too fast to read as a
// satisfying multi-second count-up — counter.js's own SPEED_MS keeps its
// own, much longer, fixed scale rather than reusing a token grammar built
// for a different job.
export const ALLOWED_COUNTER_SPEEDS = ['slow', 'normal', 'fast'] as const;

// counter's format prop — plain/comma/abbreviated (1200 / 1,200 / 1.2K),
// each backed by a real Intl.NumberFormat option in counter.js, not a
// hand-rolled string formatter.
export const ALLOWED_COUNTER_FORMATS = ['plain', 'comma', 'abbreviated'] as const;

// counter's target/from — real content (the numbers themselves), not a
// style choice, so they're validated as data rather than picked from an
// enumeration. Plain non-negative integer, capped at 15 digits (an
// absurdly large but still-finite bound — no realistic count needs more,
// and it keeps the value trivially safe to parseInt without overflow
// surprises). `from` is optional (defaults to "0" in counter.js) — when
// present it's validated with the same rigor as target, since it's
// exactly as much "real content" as target is; direction (counts up or
// down) is derived from comparing the two, not a separate attribute.
export const COUNTER_TARGET_PATTERN = /^\d{1,15}$/;

// counter's until — a real-date countdown mode (ROADMAP.md Near-term, a
// confirmed reversal of the 2026-07-27 decision to drop a dedicated
// countdown-to-a-real-date primitive in favor of counter's general form;
// the site owner's own explicit 2026-07-29 call was to extend counter
// with this rather than reintroduce a separate narrow tag — same "ride an
// existing primitive" rule, applied to the reversal itself). Real content
// (the date itself), not a style choice, so it's validated as data like
// target/from — date-only (midnight UTC) or a full datetime, optionally
// with a timezone offset or Z. When present, until takes over from
// target/from/loop/format entirely (counter.js ticks down to a real wall-
// clock date instead of animating between two numbers) — those become
// simply inert rather than an error, same "unused, not wrong" posture as
// select-group's own interval without autoplay.
// Milliseconds (`.\d{3}`) are genuinely part of ISO-8601, not an edge
// case skipped for simplicity — JavaScript's own `Date.toISOString()`
// always emits them, a real, likely source of `until` values (an author
// or a model computing "N days from now" programmatically), so rejecting
// them would reject the most natural way to produce a valid value here.
export const COUNTER_UNTIL_PATTERN = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?(Z|[+-]\d{2}:\d{2})?)?$/;

export function isValidCounterUntil(value: string): boolean {
  return COUNTER_UNTIL_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

// A valid counter is either the classic animate-between-two-numbers form
// (target required, from optional) or the until form (a real date) —
// never neither. Checked as an OR, not layered validation, since the two
// modes are genuine alternatives, not a base form plus an extension.
export function isValidCounter(attribs: Record<string, string>): boolean {
  if (attribs.until !== undefined) return isValidCounterUntil(attribs.until);
  return COUNTER_TARGET_PATTERN.test(attribs.target ?? '') && (attribs.from === undefined || COUNTER_TARGET_PATTERN.test(attribs.from));
}

// The id an element (card/stack/wrap/column/section) makes itself
// referenceable by, for toggle/select-option's own `target` to point at —
// a plain, lowercase, kebab-case slug (same shape as a collection/
// taxonomy slug elsewhere in this project), safe to use directly as a
// CSS id selector and a DOM id with no escaping concerns.
export const ELEMENT_ID_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

export function isValidElementId(id: string): boolean {
  return ELEMENT_ID_PATTERN.test(id);
}

// toggle/select-option's own `target` — an id-reference, not an id
// itself: the exact same slug grammar with a leading `#`, matching
// standard CSS/URL-fragment id-reference syntax (`href="#section"`
// already works this way elsewhere in HTML, this is the same convention).
export const TARGET_REF_PATTERN = /^#[a-z][a-z0-9-]{0,63}$/;

export function isValidTargetRef(target: string): boolean {
  return TARGET_REF_PATTERN.test(target);
}

// remember's key — same slug grammar again (no leading #, it's a plain
// localStorage key, not a DOM reference) — one consistent "safe short
// identifier" pattern reused three ways (element id, target reference,
// remember key) rather than three different ad hoc grammars.
export const REMEMBER_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

export function isValidRememberKey(key: string): boolean {
  return REMEMBER_KEY_PATTERN.test(key);
}

export function isValidVideoId(provider: string, id: string): boolean {
  const pattern = VIDEO_ID_PATTERNS[provider as keyof typeof VIDEO_ID_PATTERNS];
  return pattern !== undefined && pattern.test(id);
}

// image-compare's before-src/after-src aren't named "src", so they don't
// get sanitize-html's own allowedSchemesAppliedToAttributes treatment
// (that option only ever inspects attributes literally named href/src,
// regardless of tag) — same http(s)-or-schemeless rule as every other
// URL-bearing attribute in this file, enforced by hand instead.
function hasSafeUrlScheme(url: string): boolean {
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url);
  if (!schemeMatch) return true;
  const scheme = schemeMatch[1].toLowerCase();
  return scheme === 'http' || scheme === 'https';
}

// icon is meaningless without a real name — same "no valid partial form"
// shape as video-embed, so an unrecognized name drops the whole element
// via exclusiveFilter below rather than rendering a broken/empty svg.
function isValidIcon(attribs: Record<string, string>): boolean {
  return isValidIconName(attribs.name ?? '');
}

// filter-search is meaningless without a real target to filter — same
// "no valid partial form" shape as video-embed/icon, so a missing or
// malformed target drops the whole element via exclusiveFilter below.
function isValidFilterSearch(attribs: Record<string, string>): boolean {
  return isValidTargetRef(attribs.target ?? '');
}

// avatar needs both a real src and real alt text to mean anything — same
// "no valid partial form" shape as video-embed/image-compare. src's URL
// scheme is already covered by allowedSchemesAppliedToAttributes below
// (it's the literal `src` attribute name, unlike image-compare's custom
// before-src/after-src), so unlike isValidImageCompare this doesn't need
// its own hasSafeUrlScheme check.
function isValidAvatar(attribs: Record<string, string>): boolean {
  return Boolean(attribs.src) && Boolean(attribs.alt?.trim());
}

// All four attributes are required for image-compare to mean anything —
// same "no valid partial form" shape as video-embed, so an invalid one
// drops the whole element via exclusiveFilter below rather than clearing
// just the bad attribute.
function isValidImageCompare(attribs: Record<string, string>): boolean {
  return (
    Boolean(attribs['before-src']) &&
    Boolean(attribs['before-alt']?.trim()) &&
    Boolean(attribs['after-src']) &&
    Boolean(attribs['after-alt']?.trim()) &&
    hasSafeUrlScheme(attribs['before-src']) &&
    hasSafeUrlScheme(attribs['after-src'])
  );
}

// A form-field is meaningful only with a real type and a real name — same
// "no valid partial form" shape as video-embed/image-compare, so an
// invalid one drops the whole field via exclusiveFilter below rather than
// rendering a half-broken input. select additionally needs at least one
// real option (a <select> with none is meaningless); hidden additionally
// needs a real value (it has no visible label to give it meaning
// otherwise — see site/contact-form.ts, which is the only place `value`
// is actually read).
function isValidFormField(attribs: Record<string, string>): boolean {
  const type = attribs.type;
  if (!(ALLOWED_FORM_FIELD_TYPES as readonly string[]).includes(type)) return false;
  if (!attribs.name || !FORM_FIELD_NAME_PATTERN.test(attribs.name)) return false;
  if (type === 'select') {
    const options = (attribs.options ?? '').split(',').map((o) => o.trim()).filter(Boolean);
    if (options.length === 0) return false;
  }
  if (type === 'hidden' && !attribs.value?.trim()) return false;
  return true;
}

// The first purpose-built growth step named in the spec (§5.2): `class` is
// allowed, but only on code/pre, and only from an enumerated set of known
// values — never a free-form class attribute. A free-form class would let a
// model emit classes that don't exist or do nothing, which defeats the point
// of surfacing a vocabulary (§5.4 style-guide resource) in the first place:
// the model should be choosing from something real, not guessing at CSS that
// may or may not be there.
export const ALLOWED_CODE_LANGUAGE_CLASSES = [
  'language-js',
  'language-ts',
  // Real gap found live (2026-07-22): a connected session naturally wrote
  // `language-typescript` — GitHub's own fenced-code-block convention,
  // and Prism.js's default identifier — and got it silently stripped,
  // since only the `-ts` shorthand was allowed. Added as an additional
  // alias, not a replacement: no renderer in this project is keyed to
  // either specific value today (grepped — no Prism/highlight.js/per-
  // language CSS exists yet, these are inert semantic labels), so widening
  // the allowlist carries no rendering-behavior risk.
  'language-typescript',
  'language-jsx',
  'language-tsx',
  'language-python',
  'language-bash',
  'language-json',
  'language-html',
  'language-css',
  'language-plaintext',
] as const;

// Second example of the same pattern (spec §5.2): callouts/warning boxes as
// a specific, enumerated set of classes on blockquote — not a generic
// styled div, and not a free-form class value.
export const ALLOWED_CALLOUT_CLASSES = [
  'callout-info',
  'callout-warning',
  'callout-danger',
  'callout-success',
] as const;

// badge (2026-07-30) — the same enumerated-class pattern as callout
// above, at inline scale: a small labeled chip (plan labels, status
// indicators, "New" tags), reusing the exact same --callout-* color
// tokens rather than inventing a second color vocabulary for what's
// conceptually the same four-state palette (info/warning/danger/
// success) at a different visual scale. A new dedicated tag, not a
// class on an existing inline element — unlike callout (a real
// blockquote, repurposed), there's no existing inline HTML element this
// genuinely is, and this project has no generic inline wrapper (no
// `span`) to attach a class to instead — see ALLOWED_TAGS's own comment
// on why a fixed tag + enumerated attributes exists instead of a
// generic class escape hatch.
export const ALLOWED_BADGE_CLASSES = [
  'badge-info',
  'badge-warning',
  'badge-danger',
  'badge-success',
] as const;

// Third example of the same pattern: link-mode only, on <a> — no bare
// "button" (content always picks a real variant, never an unstyled shape)
// and no real <button> tag at all, permanently — same reasoning that
// keeps raw <form>/<input>/<select>/<textarea> off the allowlist forever
// too (lib/sanitize.ts's own ALLOWED_TAGS comment: growth is enumerated
// components, never a widened raw tag). That doesn't rule out real form
// *functionality* — see contact-form/form-field (spec/ROADMAP, scoped
// 2026-07-29, not yet built): a curated, reserved-tag component, video-
// embed's exact shape, not a loosening of this line.
export const ALLOWED_BUTTON_CLASSES = ['button-primary', 'button-secondary'] as const;

// Fourth example of the same pattern: a single enumerated style variant on
// card, not a generic class escape hatch — real need found live (real
// writing wanted a way to call out one "featured/highlighted" option among
// several, with no vocabulary for it). One value today; a real second
// variant is a deliberate, reviewed addition here, same growth model as
// every other enumerated set in this file.
export const ALLOWED_CARD_CLASSES = ['card-featured'] as const;

const allowedAttributes: Record<string, AllowedAttribute[]> = {
  a: ['href', 'class'],
  img: ['src', 'alt'],
  code: ['class'],
  pre: ['class'],
  blockquote: ['class'],
  th: ['scope'],
  // Boolean attribute (present = expanded) — an author writes it to
  // default a section open, same "no toggle logic to write" posture as
  // every other tag here; the browser's own native disclosure behavior
  // does the rest.
  details: ['open'],
  'video-embed': ['provider', 'id', 'title'],
  // id/hidden (2026-07-27) make any of these five a valid toggle/
  // select-option `target` — a plain, referenceable identity plus a real
  // native boolean-hidden starting state, both author-declared directly
  // rather than computed. Generic enough to add to every container here,
  // not just the ones actually used as a target in a given post.
  // filter (2026-07-29) — marks a stack/wrap as a live-filterable list
  // (filter.js scans its direct children); not on card/column/carousel/
  // section since nothing filters an already-item-shaped or already-
  // single-purpose container, only the two general list layouts.
  // sticky (2026-07-30, stack/section only — see ALLOWED_STICKY_VALUES)
  // — pins a persistent header (stack) or a hero/CTA block (section) to
  // the viewport edge; not on wrap/card/column/grid, none of which is
  // the "one persistent chrome element" sticky is actually for.
  stack: ['direction', 'gap', 'reveal', 'id', 'hidden', 'filter', 'sticky'],
  wrap: ['gap', 'reveal', 'id', 'hidden', 'filter'],
  carousel: ['gap'],
  column: ['width', 'reveal', 'id', 'hidden', 'span'],
  // background (2026-07-30) — an optional hero background image,
  // riding the exact "expand into a real <img> at build time" shape
  // avatar's own src does (site/section-background.ts); no presence
  // requirement paired with it (unlike avatar's src+alt), since a
  // section is already meaningful with no background at all.
  section: ['width', 'reveal', 'id', 'hidden', 'sticky', 'background'],
  // grid (2026-07-30) — columns is its own track-count/auto-fit choice;
  // otherwise the same id/hidden/reveal/filter set every general
  // container gets, same reasoning as stack/wrap above (filter marks it
  // as a live-filterable list too — a filter-search/select-group pill
  // list works exactly the same way over a grid of cards as over a
  // wrap of them).
  grid: ['columns', 'gap', 'reveal', 'id', 'hidden', 'filter'],
  // card's only structural attributes are reveal and span (2026-07-30,
  // span meaningful only as a grid child) — class is its enumerated
  // style variant (allowedClasses below), otherwise it's a surface,
  // nothing to configure about its layout. category (2026-07-29) is the
  // one exception: real content (which filter bucket this card belongs
  // to), not a style choice, meaningful only as a direct child of a
  // filter-marked stack/wrap/grid.
  card: ['class', 'reveal', 'id', 'hidden', 'category', 'span'],
  counter: ['target', 'from', 'speed', 'format', 'loop', 'autoplay', 'until'],
  // target/remember are id-references/keys — real content-adjacent
  // identity, not a style choice, so they're validated as data
  // (isValidTargetRef/isValidRememberKey) rather than an enumeration.
  // open (2026-07-27, reused from details' own convention) — presence
  // means "start active" for the no-target case (a toggle with nothing
  // to link, e.g. a like button); when a target IS set, the target's own
  // `hidden` attribute is the single source of truth for initial
  // visibility instead, so open is deliberately meaningless/unused in
  // that combination rather than needing to be kept in sync with it.
  // copy/share/print/scroll (2026-07-27) — common site utilities that
  // reuse toggle's own click-trigger mechanism instead of becoming their
  // own tags: at most one present switches the click from state-flip/
  // target-visibility to that action instead (toggle.js enforces the
  // "at most one" part; the sanitizer just allows all four, same as any
  // other boolean attribute here). copy copies target's (or the toggle's
  // own) text; share uses the real Web Share API where available; print
  // calls window.print(); scroll smooth-scrolls target into view, or the
  // page top when no target is set — e.g. `<toggle scroll>Back to
  // top</toggle>` composes a scroll-to-top control as ordinary content,
  // the same primitive a "scroll to this section" link uses with a target.
  // next/previous (2026-07-29, ROADMAP.md Near-term) — join
  // copy/share/print/scroll as click actions that reuse this same
  // mechanism rather than becoming their own tags. When target points at
  // a select-group, next/previous advance its selection by one instead
  // of toggling boolean state (toggle.js's own runAdvance) — the
  // "sequential advance" half of a carousel, on top of select-group's
  // pre-existing "one-of-N-panels-visible" half.
  // overlay (2026-07-30) — real lightbox/modal rendering mode for
  // toggle's own target mechanism (a demo-video modal, a signup
  // lightbox): renders target as a centered overlay with a backdrop
  // instead of an inline show/hide. Boolean, meaningless without a
  // target (toggle.js only acts on it when target is also set), same
  // "unused, not an error" posture as interval without autoplay.
  toggle: ['target', 'remember', 'open', 'copy', 'share', 'print', 'scroll', 'next', 'previous', 'overlay'],
  // autoplay (shared with counter)/interval (2026-07-29) — an optional
  // auto-advancing slideshow, same enumerated-preset shape as counter's
  // own autoplay/speed. Meaningless without autoplay present; interval
  // alone with no autoplay is simply inert, same posture as `open` being
  // unused when a toggle has a target. id (2026-07-29) — a real,
  // previously-missing gap the carousel-advance feature surfaced: the
  // 2026-07-27 batch added id to stack/wrap/card/column/section (making
  // each a valid toggle/select-option target) but not to select-group
  // itself, since nothing needed to target a select-group at the time —
  // a toggle's next/previous now does exactly that.
  'select-group': ['remember', 'autoplay', 'interval', 'id'],
  // filter-value (2026-07-29) — meaningful only when this option's target
  // is a filter-marked stack/wrap: selects that category instead of the
  // plain show/hide-target behavior. Absent (but target present, pointing
  // at a filter container) means "show all" — the reset pill. Inert (no
  // effect) when target isn't a filter container, same "unused, not an
  // error" posture as interval without autoplay.
  'select-option': ['target', 'open', 'filter-value'],
  'marquee-strip': ['speed', 'direction', 'pause-on-hover'],
  'image-compare': ['before-src', 'before-alt', 'after-src', 'after-alt'],
  // access-key (2026-07-30) — real gap found live: update_single (name: "site")'s
  // web3formsAccessKey is a single sitewide value, so every contact-form
  // on the site submitted through the same one, with no way to route
  // e.g. a Sales form and a Support form to different destination
  // inboxes (a real thing Web3Forms itself supports — different keys
  // tied to different inboxes within one account). Optional,
  // per-instance override of the sitewide default when present — same
  // "sitewide default, per-instance override" shape seoMetadata already
  // has over the site single's own defaults.
  'contact-form': ['access-key'],
  'form-field': ['type', 'name', 'required', 'options', 'value'],
  icon: ['name', 'size', 'label'],
  // filter-search carries no content of its own beyond its child text
  // (its label/placeholder-source) — target is its one real attribute,
  // required (see isValidFilterSearch below): meaningless without
  // pointing at the list it filters.
  'filter-search': ['target'],
  // badge's only attribute is class (its enumerated color variant, see
  // allowedClasses below) — optional, same "no class = plain/neutral
  // look" posture as card's own class.
  badge: ['class'],
  // avatar (2026-07-30) — src/alt are the exact same real attributes
  // <img> already has (this expands into a real <img>, see
  // site/avatar.ts); size is an enumerated preset, same shape as icon's
  // own size, deliberately reusing ALLOWED_ICON_SIZES rather than a
  // second identical sm/md/lg enum.
  avatar: ['src', 'alt', 'size'],
};

const allowedClasses: Record<string, string[]> = {
  code: [...ALLOWED_CODE_LANGUAGE_CLASSES],
  pre: [...ALLOWED_CODE_LANGUAGE_CLASSES],
  blockquote: [...ALLOWED_CALLOUT_CLASSES],
  a: [...ALLOWED_BUTTON_CLASSES],
  card: [...ALLOWED_CARD_CLASSES],
  badge: [...ALLOWED_BADGE_CLASSES],
};

const ALLOWED_SCOPE_VALUES = ['col', 'row'];

/**
 * All three attributes are required for a video-embed to mean anything at
 * all (unlike `scope`, there's no valid "video-embed with no id") — so an
 * invalid one removes the *whole element* via exclusiveFilter below,
 * rather than clearing just the bad attribute the way th/scope does.
 */
function isValidVideoEmbed(attribs: Record<string, string>): boolean {
  return isValidVideoId(attribs.provider, attribs.id ?? '') && Boolean(attribs.title?.trim());
}

/** Removes `name` from attribs when present but not one of `allowed` — leaves attribs untouched (same reference) otherwise. Shared by every enumerated-value transformTags entry below. */
function stripInvalidValue(attribs: Record<string, string>, name: string, allowed: readonly string[]): Record<string, string> {
  if (attribs[name] !== undefined && !allowed.includes(attribs[name])) {
    return Object.fromEntries(Object.entries(attribs).filter(([key]) => key !== name));
  }
  return attribs;
}

/** Same idea as stripInvalidValue, but for a regex-validated value (id/target/remember) rather than a fixed enumeration — the element itself still renders fine without one, so this strips just the bad attribute rather than dropping the whole element the way counter's exclusiveFilter check does for target. */
function stripInvalidPattern(attribs: Record<string, string>, name: string, pattern: RegExp): Record<string, string> {
  if (attribs[name] !== undefined && !pattern.test(attribs[name])) {
    return Object.fromEntries(Object.entries(attribs).filter(([key]) => key !== name));
  }
  return attribs;
}

const SANITIZE_OPTIONS: IOptions = {
  allowedTags: [...ALLOWED_TAGS],
  allowedAttributes,
  allowedClasses,
  exclusiveFilter: (frame) =>
    (frame.tag === 'video-embed' && !isValidVideoEmbed(frame.attribs)) ||
    (frame.tag === 'counter' && !isValidCounter(frame.attribs)) ||
    (frame.tag === 'image-compare' && !isValidImageCompare(frame.attribs)) ||
    (frame.tag === 'form-field' && !isValidFormField(frame.attribs)) ||
    (frame.tag === 'icon' && !isValidIcon(frame.attribs)) ||
    (frame.tag === 'filter-search' && !isValidFilterSearch(frame.attribs)) ||
    (frame.tag === 'avatar' && !isValidAvatar(frame.attribs)),
  // Only http(s); relative/schemeless URLs (no "scheme:" prefix at all)
  // aren't scheme-restricted in the first place, so they pass through
  // without needing a separate allowance. Blocks javascript:, data:,
  // mailto:, vbscript:, etc. — same intent as the DOMPurify version's
  // custom ALLOWED_URI_REGEXP, expressed as this library's own
  // purpose-built option instead of a hand-rolled regex.
  allowedSchemes: ['http', 'https'],
  allowedSchemesAppliedToAttributes: ['href', 'src', 'background'],
  allowProtocolRelative: false,
  // sanitize-html's own default `nonBooleanAttributes` list (a real,
  // library-internal detail — verified by reading its source, not
  // guessed) includes `hidden`, meaning a bare `<card hidden>` gets
  // silently dropped unless the attribute is also listed here as
  // allowed-to-be-empty. `open`/`loop`/`autoplay` don't have this
  // problem (not in that default list), so this is `hidden`-specific,
  // not a pattern the other boolean attributes here need too. `alt`
  // carried over explicitly — it's the library's own default value for
  // this option, and this option entry replaces (not merges with) that
  // default, so dropping it here would silently break empty `alt=""`
  // passing through for findImagesWithoutAlt to detect.
  allowedEmptyAttributes: ['alt', 'hidden'],
  // Every enumerated-value attribute below (scope, direction, gap, width)
  // is validated by hand via transformTags rather than allowedAttributes'
  // built-in `{ name, values }` form — a real bug in that feature
  // (verified by reading sanitize-html's own source, not guessed): it
  // clears a disallowed value but only deletes the attribute if it was
  // *already* empty before the value check ran, so a rejected value like
  // "bogus" ends up rendered as a bare attribute rather than removed.
  transformTags: {
    th: (tagName, attribs) => ({ tagName, attribs: stripInvalidValue(attribs, 'scope', ALLOWED_SCOPE_VALUES) }),
    stack: (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(
        stripInvalidValue(
          stripInvalidValue(
            stripInvalidValue(stripInvalidValue(attribs, 'direction', ALLOWED_STACK_DIRECTIONS), 'gap', ALLOWED_GAP_SIZES),
            'reveal',
            ALLOWED_REVEAL_VALUES,
          ),
          'sticky',
          ALLOWED_STICKY_VALUES,
        ),
        'id',
        ELEMENT_ID_PATTERN,
      ),
    }),
    wrap: (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(
        stripInvalidValue(stripInvalidValue(attribs, 'gap', ALLOWED_GAP_SIZES), 'reveal', ALLOWED_REVEAL_VALUES),
        'id',
        ELEMENT_ID_PATTERN,
      ),
    }),
    carousel: (tagName, attribs) => ({ tagName, attribs: stripInvalidValue(attribs, 'gap', ALLOWED_GAP_SIZES) }),
    grid: (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(
        stripInvalidValue(stripInvalidValue(attribs, 'columns', ALLOWED_GRID_COLUMNS), 'gap', ALLOWED_GAP_SIZES),
        'id',
        ELEMENT_ID_PATTERN,
      ),
    }),
    column: (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(
        stripInvalidValue(
          stripInvalidValue(stripInvalidValue(attribs, 'width', ALLOWED_COLUMN_WIDTHS), 'reveal', ALLOWED_REVEAL_VALUES),
          'span',
          ALLOWED_SPAN_VALUES,
        ),
        'id',
        ELEMENT_ID_PATTERN,
      ),
    }),
    section: (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(
        stripInvalidValue(
          stripInvalidValue(stripInvalidValue(attribs, 'width', ALLOWED_SECTION_WIDTHS), 'reveal', ALLOWED_REVEAL_VALUES),
          'sticky',
          ALLOWED_STICKY_VALUES,
        ),
        'id',
        ELEMENT_ID_PATTERN,
      ),
    }),
    card: (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(
        stripInvalidValue(
          stripInvalidPattern(stripInvalidValue(attribs, 'reveal', ALLOWED_REVEAL_VALUES), 'id', ELEMENT_ID_PATTERN),
          'span',
          ALLOWED_SPAN_VALUES,
        ),
        'category',
        CATEGORY_PATTERN,
      ),
    }),
    counter: (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidValue(stripInvalidValue(attribs, 'speed', ALLOWED_COUNTER_SPEEDS), 'format', ALLOWED_COUNTER_FORMATS),
    }),
    toggle: (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(stripInvalidPattern(attribs, 'target', TARGET_REF_PATTERN), 'remember', REMEMBER_KEY_PATTERN),
    }),
    'select-group': (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(
        stripInvalidPattern(stripInvalidValue(attribs, 'interval', ALLOWED_SELECT_GROUP_INTERVALS), 'remember', REMEMBER_KEY_PATTERN),
        'id',
        ELEMENT_ID_PATTERN,
      ),
    }),
    'select-option': (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidPattern(stripInvalidPattern(attribs, 'target', TARGET_REF_PATTERN), 'filter-value', CATEGORY_PATTERN),
    }),
    'marquee-strip': (tagName, attribs) => ({
      tagName,
      attribs: stripInvalidValue(stripInvalidValue(attribs, 'speed', ALLOWED_MARQUEE_SPEEDS), 'direction', ALLOWED_MARQUEE_DIRECTIONS),
    }),
    icon: (tagName, attribs) => ({ tagName, attribs: stripInvalidValue(attribs, 'size', ALLOWED_ICON_SIZES) }),
    avatar: (tagName, attribs) => ({ tagName, attribs: stripInvalidValue(attribs, 'size', ALLOWED_ICON_SIZES) }),
  },
};

// sanitize-html's serializer only supports two output modes for a tag —
// self-closing with a trailing slash (<img ... />) or a full open/close
// pair — with no third "HTML5 void element, no slash" option, unlike
// DOMPurify's default output. Purely cosmetic (both are valid HTML5), but
// this project's existing published content and tests both expect the
// no-slash form, so it's normalized here rather than changing what every
// future sanitize pass produces. Anchored to the <img> tag specifically,
// not a blanket string replace — verified safe against the one real edge
// case that mattered (literal "/>" text inside a <pre> block, which the
// sanitizer already HTML-entity-escapes before this ever runs, so it
// can't collide with this regex).
function normalizeSelfClosingTags(html: string): string {
  return html.replace(/(<(?:img|hr)\b[^>]*?)\s*\/>/g, '$1>');
}

export function sanitizeHtml(dirty: string): string {
  return normalizeSelfClosingTags(sanitizeHtmlLib(dirty, SANITIZE_OPTIONS));
}

/**
 * alt is allowed on <img> but the sanitizer's allowlist has no concept of
 * a *required* attribute — this is a separate check, not a sanitizer
 * rule. Reuses the sanitizer's own parse pass (onOpenTag fires as the
 * real underlying parser encounters each tag) rather than a second,
 * separate HTML parse — one parsing mechanism, not two. Returns the src
 * of every image missing non-empty alt text (empty array if none) rather
 * than throwing, so the caller (lib/content-ops.ts, which owns
 * ContentValidationError) decides how to report it.
 */
export function findImagesWithoutAlt(html: string): string[] {
  const missing: string[] = [];
  sanitizeHtmlLib(html, {
    ...SANITIZE_OPTIONS,
    onOpenTag: (name, attribs) => {
      if (name === 'img' && !attribs.alt?.trim()) missing.push(attribs.src ?? '(missing src)');
    },
  });
  return missing;
}
