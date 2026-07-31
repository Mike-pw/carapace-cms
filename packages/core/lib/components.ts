import {
  ALLOWED_VIDEO_PROVIDERS,
  VIDEO_ID_PATTERNS,
  ALLOWED_STACK_DIRECTIONS,
  ALLOWED_GAP_SIZES,
  ALLOWED_COLUMN_WIDTHS,
  ALLOWED_SECTION_WIDTHS,
  ALLOWED_CARD_CLASSES,
  ALLOWED_REVEAL_VALUES,
  ALLOWED_COUNTER_SPEEDS,
  ALLOWED_COUNTER_FORMATS,
  ALLOWED_MARQUEE_SPEEDS,
  ALLOWED_MARQUEE_DIRECTIONS,
  ALLOWED_FORM_FIELD_TYPES,
  ALLOWED_SELECT_GROUP_INTERVALS,
  ALLOWED_ICON_SIZES,
  ALLOWED_GRID_COLUMNS,
  ALLOWED_SPAN_VALUES,
  ALLOWED_BADGE_CLASSES,
  ALLOWED_STICKY_VALUES,
} from './sanitize.ts';

/** Shared by toggle/select-option — the same target/remember grammar, described once. */
const TARGET_LINK_ATTR = {
  name: 'target',
  required: false,
  description: 'An id-reference (e.g. "#pricing-panel") to a stack/wrap/card/column/section carrying a matching id — this element\'s state shows/hides that target. Omit for a toggle/select-option with no linked element (e.g. a plain like button, or a filter pill with no panel).',
};
const REMEMBER_ATTR = {
  name: 'remember',
  required: false,
  description: 'A short key (e.g. "sidebar-collapsed") — persists this element\'s state in the visitor\'s browser (localStorage) across page loads/visits, overriding the author-declared default once a visitor has made a real choice. Omit for state that should reset on every page load.',
};

/** Shared by card/column — how many grid tracks this child spans, meaningful only as a direct child of <grid>. */
const SPAN_ATTR = {
  name: 'span',
  required: false,
  description: `One of: ${ALLOWED_SPAN_VALUES.join(', ')}. Meaningful only as a direct child of grid — how many of its columns this child occupies (e.g. one wide featured card in an otherwise even-width row). Ignored (and harmless) anywhere else, same "fails cleanly, not silently corrupted" contract as column's own width attribute outside a row stack.`,
};

/** Shared by stack/section — pins the element to the viewport edge while surrounding content scrolls past. */
const STICKY_ATTR = {
  name: 'sticky',
  required: false,
  description: `One of: ${ALLOWED_STICKY_VALUES.join(', ')}. Pins this element to the named viewport edge while the rest of the page scrolls past it — a persistent header (stack), or a mobile CTA bar/hero block (section). Omit for normal in-flow positioning.`,
};

/** Shared across stack/wrap/card/column/section's own attribute lists below — see reveal.js's own module comment for the mechanism. */
const REVEAL_ATTR = {
  name: 'reveal',
  required: false,
  description: `Fade/slide the element in once it scrolls into view — one of: ${ALLOWED_REVEAL_VALUES.join(', ')}. Omit for no scroll animation. Not available on carousel (its own scroll-snap behavior already owns "content enters as you scroll").`,
};

/** Shared across stack/wrap/card/column/section — what makes any of them a valid toggle/select-option `target`. */
const ID_ATTR = {
  name: 'id',
  required: false,
  description: 'A short, lowercase, hyphenated identifier (e.g. "pricing-panel") — makes this element referenceable as a toggle/select-option target="#pricing-panel". Optional; only needed on an element something else links to.',
};
const HIDDEN_ATTR = {
  name: 'hidden',
  required: false,
  description: 'Boolean attribute (presence = true). Starts this element hidden (real HTML hidden, not a style choice) — the usual state for a toggle/select-option target that should start collapsed/closed.',
};

/** Shared by stack/wrap — marks the container as a live-filterable list for filter-search/select-option's filter-value (see the filter-search entry below). */
const FILTER_ATTR = {
  name: 'filter',
  required: false,
  description: 'Boolean attribute (presence = true). Marks this list as filterable — pair with a filter-search element (target pointing here) for live text search, and/or a select-group of select-option pills (target pointing here, filter-value set to a category) for category filtering. Each direct child can carry its own category attribute (see card) to participate in category filtering; children without one are always shown regardless of the category filter.',
};

/**
 * The component registry (spec §10 item 14): "one artifact, three
 * consumers" (§9) — Engineer produces the contract via code review
 * (lib/sanitize.ts's own allowlist entries + site/embeds.ts's build-time
 * transform ARE that reviewed contract), Designer would edit within it
 * once a params/tokens surface exists for a component (none do yet — no
 * component here has Designer-editable parameters), Writer reads it to
 * discover what's available without prior knowledge — this function is
 * that read path, exposed as an MCP tool (describe_components, both
 * servers) since the remote server has no MCP *resource* infrastructure
 * at all yet (a real, separate gap — see mcp-server/resources.ts's own
 * `components` resource for the local-only equivalent).
 *
 * video-embed plus a small set of layout primitives (stack/wrap/card/
 * carousel/column/section) — matches the "a few basics will go a long
 * way" scope discipline already applied to tokens. The layout primitives
 * deliberately expose only structural/behavioral props (direction, gap,
 * width, reveal) — never visual ones (color, background): those are a
 * Designer-tier concern, driven by CSS/tokens, not a per-instance
 * attribute a Writer or a model picks.
 *
 * reveal (2026-07-27, on stack/wrap/card/column/section) is the first
 * JS-behavior primitive off the ranked backlog — chosen first
 * specifically because it's the one that exercises the new
 * durations/easings/opacities tokens end to end (site/public/reveal.js,
 * lib/tokens.ts). No new tag: an attribute on an existing primitive,
 * same component-registry philosophy as everything else here.
 *
 * counter (2026-07-27) is the second — a real new tag this time, since
 * unlike reveal it needs to render content (an animated number), not
 * just modify how existing content transitions. Deliberately built and
 * kept general — "a variable that counts from A to B, optionally on a
 * loop" — rather than a narrower single-purpose stat-display or
 * date-countdown component (a wall-clock countdown-to-a-real-date
 * version was built, then deliberately dropped: judged too narrow a use
 * case next to the general form). The explicit product bet behind
 * keeping every primitive here general rather than proliferating narrow
 * ones: a handful of flexible, composable building blocks lets a
 * connected model reach for use cases nobody designed for up front,
 * the same "few basics will go a long way" philosophy this whole
 * registry already runs on, applied one level more deliberately.
 *
 * toggle and select-group/select-option (2026-07-27, same session) push
 * that bet further: two general *state* primitives — a boolean and a
 * one-of-many — each optionally linked via `target` (an id-reference) to
 * any stack/wrap/card/column/section carrying a matching `id`, so their
 * state can show/hide *any* element, not just themselves. Tabs, a
 * lightbox, a mobile nav drawer, filter pills, a "read more" expand are
 * all compositions of these two plus plain HTML — not bespoke tags
 * apiece, which is what the originally-ranked backlog (Tabs, Lightbox,
 * Accordion-strict, Remember as its own thing) would have produced.
 * copy/share/print on toggle are the same instinct applied to three
 * common site utilities: reuse the one click-trigger mechanism instead
 * of three more tags. Accordion-strict's "one open at a time" already
 * exists for free via `<details name="...">` (the docs sidebar). Remember
 * is a `remember` modifier both state primitives accept, not a third one.
 *
 * marquee-strip and image-compare (2026-07-28) close out the ranked
 * JS-primitives backlog — the two candidates that never decomposed into
 * toggle/select-group/counter/reveal, since neither is a state machine:
 * marquee-strip is real continuous motion, image-compare is real
 * drag-state handling. marquee-strip's pause control isn't an attribute
 * an author opts into — it's unconditional, since WCAG's pause
 * requirement for auto-moving content isn't something to leave to an
 * author's discretion. image-compare's two images get the site's real
 * responsive-image pipeline (site/images.ts), not raw JS-set src — see
 * site/image-compare.ts's own comment for why that's a build-time
 * transform (video-embed's shape) rather than pure runtime JS (counter/
 * toggle's shape).
 *
 * contact-form (ROADMAP.md Near-term, scoped 2026-07-29) is a real new
 * primitive too — forms sat outside the spec entirely until now, since
 * `<form>`/`<input>` stay permanently rejected (no backend, no API
 * layer). contact-form/form-field expand into a real, standard form at
 * build time (video-embed's shape, site/contact-form.ts) that POSTs to
 * Web3Forms, a vetted external service — the one exception to "content
 * never targets a raw <input>", handled the same way video-embed is the
 * one exception to "content never gets a raw <iframe>".
 *
 * icon (ROADMAP.md Near-term, scoped and built 2026-07-29) is the last
 * item off this backlog — video-embed's exact shape: an inert tag
 * expanded into a real inline <svg> at build time (site/icons.ts).
 * `name` is real content, not an enumerated attribute like every other
 * closed vocabulary in this registry — a ~1750-icon library (Lucide, the
 * site owner's own pick) makes a literal allowlist here impractical, so
 * it's validated as data instead (lib/icons.ts::isValidIconName), same
 * "reject anything not real" posture, just checked against a live set.
 * The real discoverability question this raised (site owner, 2026-07-29:
 * "will 1500 icons be easy for an MCP agent to figure out?") is answered
 * by the `search_icons` tool (both MCP servers), not by this registry —
 * this entry's own description points there rather than trying to
 * enumerate example names, the same way describe_taxonomies exists
 * instead of hardcoding taxonomy values here.
 *
 * filter/search over a card list (ROADMAP.md Near-term, scoped and built
 * 2026-07-29, confirmed shape: both text match and an optional category
 * attribute) is the one primitive in this whole registry that genuinely
 * doesn't decompose into anything already shipped — but most of it still
 * rides existing primitives rather than becoming a wholesale new
 * component: `filter` (a boolean attribute on stack/wrap) marks a list as
 * filterable, `category` (on card) is the item-level filter tag, and
 * `filter-value` (on select-option) repurposes select-group's own
 * one-of-many pill mechanism for category filtering, when its target is a
 * filter container. `filter-search` is the one real new tag this needed —
 * a live text-search box — and even that isn't a raw `<input>` in
 * sanitized content (still permanently rejected everywhere else):
 * site/public/filter.js creates a real `<input type="search">` inside it
 * at runtime, same "reserved tag is the trust boundary, script fills in
 * the real element" shape toggle/counter already use, not a build-time
 * transform — so unlike video-embed/image-compare/contact-form, it
 * carries no Preview Worker gap.
 */
export interface ComponentDescription {
  tag: string;
  description: string;
  attributes: { name: string; required: boolean; description: string }[];
  example: string;
}

export function describeComponents(): Record<string, ComponentDescription> {
  return {
    'video-embed': {
      tag: 'video-embed',
      description:
        'An embedded video. Write this inert tag directly in post HTML — it is transformed into a real, safe <iframe> at build time (site/embeds.ts). Writing a raw <iframe> yourself is rejected.',
      attributes: [
        { name: 'provider', required: true, description: `One of: ${ALLOWED_VIDEO_PROVIDERS.join(', ')}` },
        {
          name: 'id',
          required: true,
          description: `The video ID — format depends on provider: youtube matches ${VIDEO_ID_PATTERNS.youtube.source}, loom matches ${VIDEO_ID_PATTERNS.loom.source}.`,
        },
        { name: 'title', required: true, description: "A real, non-empty title — becomes the embedded iframe's accessible name." },
      ],
      example: '<video-embed provider="youtube" id="dQw4w9WgXcQ" title="Never Gonna Give You Up"></video-embed>',
    },
    stack: {
      tag: 'stack',
      description:
        'A flex container for laying out its children with consistent spacing — vertical by default. Put plain content (p, img, a, other primitives) inside. Does not wrap; use wrap instead for a row that should reflow on narrow screens.',
      attributes: [
        { name: 'direction', required: false, description: `One of: ${ALLOWED_STACK_DIRECTIONS.join(', ')}. Defaults to column.` },
        { name: 'gap', required: false, description: `One of: ${ALLOWED_GAP_SIZES.join(', ')}. Defaults to md.` },
        REVEAL_ATTR,
        ID_ATTR,
        HIDDEN_ATTR,
        FILTER_ATTR,
        STICKY_ATTR,
      ],
      example: '<stack direction="row" gap="lg" reveal="fade"><p>One</p><p>Two</p></stack>',
    },
    wrap: {
      tag: 'wrap',
      description:
        'A row of children that wraps naturally as space runs out — no fixed column count. Good for tag lists, filter pills, or a grid of cards that should reflow on its own rather than breaking at a fixed viewport width.',
      attributes: [{ name: 'gap', required: false, description: `One of: ${ALLOWED_GAP_SIZES.join(', ')}. Defaults to md.` }, REVEAL_ATTR, ID_ATTR, HIDDEN_ATTR, FILTER_ATTR],
      example: '<wrap gap="sm"><card>One</card><card>Two</card><card>Three</card></wrap>',
    },
    card: {
      tag: 'card',
      description: 'A padded, bordered surface for a self-contained chunk of content — put a stack inside for its own internal layout. No other structural attributes; its layout is Designer-controlled, not per-instance. class is one exception — a single enumerated style variant, not a general styling escape hatch.',
      attributes: [
        { name: 'class', required: false, description: `One of: ${ALLOWED_CARD_CLASSES.join(', ')}. Optional — a highlighted/recommended option among several, e.g. calling out one pricing tier.` },
        REVEAL_ATTR,
        ID_ATTR,
        HIDDEN_ATTR,
        {
          name: 'category',
          required: false,
          description: 'A short, lowercase, hyphenated tag (e.g. "design") — meaningful only as a direct child of a filter-marked stack/wrap/grid (see the filter attribute there): a select-group category pill with filter-value set to this value shows this card and hides cards with a different category. Omit on a card that should always show regardless of the active category filter.',
        },
        SPAN_ATTR,
      ],
      example: '<card class="card-featured" reveal="slide-up"><stack><p>A short pitch.</p><a href="/docs/">Learn more</a></stack></card>',
    },
    carousel: {
      tag: 'carousel',
      description:
        'A horizontally swipeable row — native touch scrolling on mobile, no JavaScript. Good for a wide, fixed-size image (e.g. a 1200px screenshot) that should stay full-size and scroll rather than shrink to fit — an <img> inside a carousel does not get the site\'s usual shrink-to-fit behavior. Also works for a row of cards too cramped to wrap. Each direct child becomes one scroll-snapped item.',
      attributes: [{ name: 'gap', required: false, description: `One of: ${ALLOWED_GAP_SIZES.join(', ')}. Defaults to md.` }],
      example: '<carousel gap="md"><img src="one.jpg" alt="First"><img src="two.jpg" alt="Second"></carousel>',
    },
    grid: {
      tag: 'grid',
      description:
        'A real CSS Grid container — equal-width columns that stay aligned in both directions, unlike wrap\'s organic reflow. columns="auto-fit" is the one genuinely different capability from stack/wrap: it redistributes how many columns fit by available space with no breakpoints needed at all — the right default for a feature grid, pricing row, or logo wall that should just work at any width. Prefer wrap for a simple reflowing list; reach for grid when items need to stay strictly aligned into rows and columns, or when a child needs to span more than one column (see span, on card/column).',
      attributes: [
        { name: 'columns', required: true, description: `One of: ${ALLOWED_GRID_COLUMNS.join(', ')}. A fixed count, or auto-fit for a responsive column count with no breakpoints.` },
        { name: 'gap', required: false, description: `One of: ${ALLOWED_GAP_SIZES.join(', ')}. Defaults to md.` },
        REVEAL_ATTR,
        ID_ATTR,
        HIDDEN_ATTR,
        FILTER_ATTR,
      ],
      example: '<grid columns="auto-fit" gap="md"><card>One</card><card>Two</card><card span="2">Wide, spans two columns</card><card>Four</card></grid>',
    },
    column: {
      tag: 'column',
      description:
        'A fractional-width child of a stack (direction="row") or wrap — for deliberate splits like a half/half or 33/33/33 layout, not natural reflow (use wrap alone for that). Only meaningful inside one of those two flex containers: width is set via flex-basis, a flex-item-only property, so a column outside either one fails cleanly (renders as an ordinary full-width block, nothing broken or corrupted) but silently loses its intended fraction — checked directly, not assumed. Also doubles as a grid child (see span) when nested inside <grid> instead.',
      attributes: [{ name: 'width', required: true, description: `One of: ${ALLOWED_COLUMN_WIDTHS.join(', ')}.` }, REVEAL_ATTR, ID_ATTR, HIDDEN_ATTR, SPAN_ATTR],
      example: '<stack direction="row"><column width="two-thirds"><p>Main text.</p></column><column width="third"><p>Side note.</p></column></stack>',
    },
    section: {
      tag: 'section',
      description:
        'A width preset for breaking a block out of (or matching) the page\'s normal reading column — standard matches the surrounding body copy, wide matches the docs 3-column layout\'s outer width, full-bleed breaks all the way to the viewport edge. With background set, this becomes a text-over-image hero: the section\'s own content (headline, subtext, buttons) is layered over the image with a scrim behind it for legibility, and the text is always forced light — regardless of the page\'s own light/dark color scheme, since a photo background needs light text either way.',
      attributes: [
        { name: 'width', required: true, description: `One of: ${ALLOWED_SECTION_WIDTHS.join(', ')}.` },
        {
          name: 'background',
          required: false,
          description:
            'Filename of an image already attached to this entry via upload_image/add_image, same as an ordinary content <img>. Turns this section into a text-over-image hero (see description) — expands into a real <img> at build time (site/section-background.ts), riding the exact same responsive <picture> pipeline every ordinary content image already gets. Omit for a plain section with no background.',
        },
        REVEAL_ATTR,
        ID_ATTR,
        HIDDEN_ATTR,
        STICKY_ATTR,
      ],
      example: '<section width="full-bleed" background="hero.jpg"><h1>Ship content without a developer</h1><p>Carapace lets writers publish directly.</p></section>',
    },
    counter: {
      tag: 'counter',
      description:
        'An animated number that counts from one value to another, OR (with until instead of target/from) a live countdown to a real date — text content becomes its label either way. In the number mode: counts up or down depending on from vs. target; by default it starts once the element scrolls into view (autoplay skips that and starts immediately on page load). A general "animate a variable over time" primitive, not just for impressive stats — a loading indicator, a repeating loop (loop) are the same mechanism. In the date mode (until set): target/from/loop/format are ignored, and the element instead ticks down real d/h/m/s to that date every second, indefinitely, using the same scroll-into-view/autoplay start rule.',
      attributes: [
        { name: 'target', required: false, description: 'A non-negative whole number — the value the count ends at. Required unless until is set.' },
        { name: 'from', required: false, description: 'A non-negative whole number — the value the count starts at. Defaults to 0. Set higher than target to count down instead of up. Ignored when until is set.' },
        { name: 'speed', required: false, description: `One of: ${ALLOWED_COUNTER_SPEEDS.join(', ')}. Defaults to normal. Ignored when until is set.` },
        { name: 'format', required: false, description: `One of: ${ALLOWED_COUNTER_FORMATS.join(', ')} (1200 / 1,200 / 1.2K). Defaults to plain. Ignored when until is set.` },
        { name: 'loop', required: false, description: 'Boolean attribute (presence = true). Repeats the count indefinitely instead of stopping at target. Ignored when until is set — a real date is not cyclic.' },
        { name: 'autoplay', required: false, description: 'Boolean attribute (presence = true). Starts immediately on page load instead of waiting for the element to scroll into view. Applies in both modes.' },
        {
          name: 'until',
          required: false,
          description: 'An ISO-8601 date ("2027-01-01") or datetime, optionally with a timezone offset or Z ("2027-01-01T09:00:00-05:00"). When set, this becomes a live countdown to that real date instead of animating between two numbers — target/from/speed/format/loop are all ignored. Use this for a real launch/sale countdown; use target/from for everything else (stats, loaders, repeating loops).',
        },
      ],
      example: '<counter target="1200" format="comma" speed="slow">Happy Users</counter>',
    },
    toggle: {
      tag: 'toggle',
      description:
        'A general boolean state control — text content becomes its label. On its own, clicking flips its own pressed/active state (e.g. a like button). With target, clicking also shows/hides that linked element (e.g. a "read more" expand, a lightbox, a dismissible banner) — this is how Tabs/Lightbox/drawers get built here, not as their own components. copy/share/print/scroll/next/previous switch the click to that action instead — at most one of copy/share/print/scroll/next/previous on a given toggle. next/previous are how a carousel gets sequential prev/next buttons: point target at a select-group and clicking advances its selection by one instead of toggling boolean state.',
      attributes: [
        TARGET_LINK_ATTR,
        REMEMBER_ATTR,
        { name: 'open', required: false, description: 'Boolean attribute (presence = true). Starts pressed/active — only meaningful when target is omitted; with a target, that element\'s own hidden attribute is the source of truth for initial state instead.' },
        { name: 'copy', required: false, description: 'Boolean attribute (presence = true). Clicking copies target\'s text (or, without a target, this toggle\'s own text) to the clipboard, generalizing the code-block copy button to any content.' },
        { name: 'share', required: false, description: "Boolean attribute (presence = true). Clicking opens the visitor's native share sheet (page URL/title, plus this toggle's own text) where supported, otherwise copies the page URL." },
        { name: 'print', required: false, description: 'Boolean attribute (presence = true). Clicking opens the browser\'s print dialog for the current page.' },
        { name: 'scroll', required: false, description: 'Boolean attribute (presence = true). Clicking smooth-scrolls target into view, or to the page top when target is omitted — a real, composable "back to top" or "jump to section" control, e.g. <toggle scroll>Back to top</toggle>.' },
        { name: 'next', required: false, description: 'Boolean attribute (presence = true). Clicking advances target (must be a select-group) to the next option, wrapping around at the end — a carousel/slideshow "next" button.' },
        { name: 'previous', required: false, description: 'Boolean attribute (presence = true). Clicking moves target (must be a select-group) to the previous option, wrapping around at the start — a carousel/slideshow "previous" button.' },
        {
          name: 'overlay',
          required: false,
          description: 'Boolean attribute (presence = true). Meaningful only with target set: renders it as a centered modal with a backdrop instead of an inline show/hide — a demo-video modal, a signup lightbox. Closes on Escape or a backdrop click, and returns focus to this toggle when it does. Ignored (and harmless) without a target.',
        },
      ],
      example:
        '<select-group id="hero-slides" remember="hero-slide"><select-option open>Slide 1</select-option><select-option>Slide 2</select-option></select-group><toggle target="#hero-slides" previous>Prev</toggle><toggle target="#hero-slides" next>Next</toggle>',
    },
    'select-group': {
      tag: 'select-group',
      description:
        'A one-of-many state control — a group of select-option children, exactly one active at a time (clicking one deactivates the others). With target on its options, this becomes Tabs, a segmented control, or filter pills, depending only on how the targets are arranged/styled — not a different component per use case. Give it an id and a toggle elsewhere can target it with next/previous for a carousel\'s prev/next buttons, or set autoplay for a self-advancing slideshow.',
      attributes: [
        REMEMBER_ATTR,
        ID_ATTR,
        { name: 'autoplay', required: false, description: 'Boolean attribute (presence = true). Advances to the next option automatically on a timer. Pauses on hover/focus, and stops permanently once a visitor interacts with an option directly — never fights a visitor who has taken control. Respects prefers-reduced-motion (does not autoplay at all).' },
        { name: 'interval', required: false, description: `One of: ${ALLOWED_SELECT_GROUP_INTERVALS.join(', ')}. Defaults to normal. Only meaningful with autoplay present.` },
      ],
      example:
        '<select-group remember="pricing-period"><select-option target="#monthly" open>Monthly</select-option><select-option target="#yearly">Yearly</select-option></select-group><card id="monthly">$10/mo</card><card id="yearly" hidden>$8/mo, billed yearly</card>',
    },
    'select-option': {
      tag: 'select-option',
      description: 'One choice within a select-group — must be a direct child of one. See select-group for the full picture.',
      attributes: [
        TARGET_LINK_ATTR,
        { name: 'open', required: false, description: 'Boolean attribute (presence = true). Marks this the initially-selected option — only meaningful when no option in the group has a target; with targets, whichever target starts visible (not hidden) is the initial selection instead.' },
        {
          name: 'filter-value',
          required: false,
          description: 'A short, lowercase, hyphenated category value (e.g. "design") — only meaningful when target points at a filter-marked stack/wrap: selecting this option filters that list to cards with a matching category attribute, instead of the plain show/hide-target behavior. Omit (target still set) for the "show all" reset pill.',
        },
      ],
      example: '<select-group><select-option open>All</select-option><select-option>Active</select-option><select-option>Archived</select-option></select-group>',
    },
    'marquee-strip': {
      tag: 'marquee-strip',
      description:
        'A horizontally auto-scrolling strip of content — a logo wall, a testimonial ticker, a running list of short items. Put plain content (img, p, other inline primitives) inside; it scrolls continuously and loops seamlessly. Always ships a real, visible pause control regardless of attributes (WCAG 2.2.2 — continuous motion must be user-stoppable), so there is no way to author an un-pausable marquee.',
      attributes: [
        { name: 'speed', required: false, description: `One of: ${ALLOWED_MARQUEE_SPEEDS.join(', ')}. Defaults to normal.` },
        { name: 'direction', required: false, description: `One of: ${ALLOWED_MARQUEE_DIRECTIONS.join(', ')}. Defaults to left.` },
        { name: 'pause-on-hover', required: false, description: 'Boolean attribute (presence = true). Also pauses while hovered or keyboard-focused, in addition to the always-present pause button.' },
      ],
      example: '<marquee-strip speed="slow" pause-on-hover><img src="logo-1.png" alt="Acme Co"><img src="logo-2.png" alt="Globex"></marquee-strip>',
    },
    'image-compare': {
      tag: 'image-compare',
      description:
        'A draggable before/after image slider. Write this inert tag directly in post HTML with no children — the two images are rendered as real, responsive images at build time (the same pipeline as an ordinary content <img>), and a small script adds the drag/keyboard-operable divider on top.',
      attributes: [
        { name: 'before-src', required: true, description: 'Filename of the "before" image, already uploaded to this entry (same as any other local image), or an external https URL.' },
        { name: 'before-alt', required: true, description: 'Non-empty alt text for the "before" image.' },
        { name: 'after-src', required: true, description: 'Filename of the "after" image, already uploaded to this entry, or an external https URL.' },
        { name: 'after-alt', required: true, description: 'Non-empty alt text for the "after" image.' },
      ],
      example:
        '<image-compare before-src="room-before.jpg" before-alt="Living room before renovation" after-src="room-after.jpg" after-alt="Living room after renovation"></image-compare>',
    },
    'contact-form': {
      tag: 'contact-form',
      description:
        'A real, working contact form — wrap form-field children in this. Submits to Web3Forms (a vetted external service; the site singleton\'s web3formsAccessKey must be set via update_single (name: "site") first, or a per-instance access-key given directly, or the form is dropped at build time). The baseline form works via a real POST even before its enhancement script has run (Web3Forms\' own thank-you page); that script then upgrades it to an inline success/error message with no page navigation. A honeypot spam field is always added automatically — no attribute for it. An optional site-wide Turnstile challenge (site singleton\'s turnstileSiteKey, requires a paid Web3Forms plan) adds real bot-verification on top. More than one contact-form per page is fine.',
      attributes: [
        {
          name: 'access-key',
          required: false,
          description: 'Overrides the sitewide web3formsAccessKey default for this one form — real content (a real Web3Forms access key), not a style choice. Use when different forms on the site should route to different destination inboxes (e.g. a Sales form vs. a Support form) — Web3Forms itself supports multiple keys tied to different inboxes within one account. Omit to use the sitewide default.',
        },
      ],
      example:
        '<contact-form><form-field type="text" name="name" required>Your name</form-field><form-field type="email" name="email" required>Your email</form-field><form-field type="select" name="topic" options="Sales, Support, General">Topic</form-field><form-field type="textarea" name="message" required>Message</form-field><form-field type="hidden" name="source" value="pricing-page"></form-field></contact-form>',
    },
    'form-field': {
      tag: 'form-field',
      description:
        'One field within a contact-form — must be a direct child of one. Text content becomes its visible label (ignored for type="hidden", which has no visible label).',
      attributes: [
        { name: 'type', required: true, description: `One of: ${ALLOWED_FORM_FIELD_TYPES.join(', ')}.` },
        { name: 'name', required: true, description: 'A short, lowercase identifier (letters/digits/underscore/hyphen, starting with a letter) — the field name Web3Forms receives, e.g. "email" or "from_name".' },
        { name: 'required', required: false, description: 'Boolean attribute (presence = true). Not meaningful on type="hidden".' },
        { name: 'options', required: false, description: 'Comma-separated list of choices, e.g. "Sales, Support, General" — required when type="select" (dropped at build time without one), ignored otherwise.' },
        { name: 'value', required: false, description: 'A fixed, author-set value the visitor never sees — required when type="hidden" (e.g. tagging which page a submission came from, a fixed subject line; dropped at build time without one), ignored otherwise.' },
      ],
      example: '<form-field type="email" name="email" required>Your email</form-field>',
    },
    icon: {
      tag: 'icon',
      description:
        'An inline icon from the Lucide set (~1750 icons). Write this inert, empty tag directly in post HTML — it is transformed into a real inline <svg> at build time (site/icons.ts). Call the search_icons tool with a keyword first to find a real name (e.g. search_icons("cart") or search_icons("arrow")) rather than guessing — name is validated against the real bundled set, and an unrecognized name drops the whole element. Decorative by default (paired with visible text, e.g. inside a toggle or a card); set label when the icon carries meaning on its own (e.g. a standalone icon-only link) so it gets a real accessible name. A star rating needs no dedicated component — compose it from repeated <icon name="star">/<icon name="star-half"> inside a wrap (search_icons("star") for every real variant, don\'t assume names beyond these two).',
      attributes: [
        { name: 'name', required: true, description: 'A real Lucide icon name, e.g. "arrow-right" or "shopping-cart" — found via the search_icons tool, not guessed or hardcoded.' },
        { name: 'size', required: false, description: `One of: ${ALLOWED_ICON_SIZES.join(', ')}. Defaults to md.` },
        { name: 'label', required: false, description: 'Non-empty text — gives the icon a real accessible name (role="img" aria-label) for a standalone/meaningful icon. Omit when the icon is purely decorative next to its own visible text label (the common case) — it renders aria-hidden instead.' },
      ],
      example: '<toggle share><icon name="share-2"></icon> Share</toggle>',
    },
    badge: {
      tag: 'badge',
      description:
        'A small labeled inline chip — status indicators, plan labels, "New"/"Beta" tags. Text content is the label. class is optional (an enumerated color variant, same four-state palette as callout — info/warning/danger/success, sharing its exact color tokens); omit for a plain neutral badge.',
      attributes: [
        { name: 'class', required: false, description: `One of: ${ALLOWED_BADGE_CLASSES.join(', ')}. Omit for a plain neutral badge.` },
      ],
      example: '<badge class="badge-success">Active</badge>',
    },
    avatar: {
      tag: 'avatar',
      description:
        'A consistently circular, sized image — testimonials, team pages, author bios. Write this inert, empty tag directly in post HTML; it expands into a real <img> at build time (site/avatar.ts), riding the exact same responsive <picture> pipeline every ordinary content image already gets — not a second image mechanism.',
      attributes: [
        { name: 'src', required: true, description: 'Filename of an image already attached to this entry via upload_image/add_image, same as an ordinary content <img>.' },
        { name: 'alt', required: true, description: 'Real alt text — same accessibility requirement as any other image, never omitted or decorative-empty.' },
        { name: 'size', required: false, description: `One of: ${ALLOWED_ICON_SIZES.join(', ')}. Defaults to md.` },
      ],
      example: '<avatar src="jane.jpg" alt="Jane Doe, Head of Support" size="lg">',
    },
    'filter-search': {
      tag: 'filter-search',
      description:
        'A live text-search box over a filter-marked list — text content becomes its placeholder/accessible label. Write this inert, empty-of-real-input tag directly in post HTML; site/public/filter.js creates a real <input type="search"> inside it at runtime (never a raw <input> in sanitized content). Combine with a select-group of category pills (filter-value) pointed at the same target for text + category filtering together.',
      attributes: [{ name: 'target', required: true, description: 'An id-reference (e.g. "#products") to a stack/wrap carrying a matching id and the filter attribute.' }],
      example:
        '<filter-search target="#products">Search products</filter-search>\n<select-group><select-option target="#products" open>All</select-option><select-option target="#products" filter-value="hardware">Hardware</select-option><select-option target="#products" filter-value="software">Software</select-option></select-group>\n<wrap id="products" filter gap="md"><card category="hardware">Widget</card><card category="software">App</card></wrap>',
    },
  };
}
