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
      ],
      example: '<stack direction="row" gap="lg" reveal="fade"><p>One</p><p>Two</p></stack>',
    },
    wrap: {
      tag: 'wrap',
      description:
        'A row of children that wraps naturally as space runs out — no fixed column count. Good for tag lists, filter pills, or a grid of cards that should reflow on its own rather than breaking at a fixed viewport width.',
      attributes: [{ name: 'gap', required: false, description: `One of: ${ALLOWED_GAP_SIZES.join(', ')}. Defaults to md.` }, REVEAL_ATTR, ID_ATTR, HIDDEN_ATTR],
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
    column: {
      tag: 'column',
      description:
        'A fractional-width child of a stack (direction="row") or wrap — for deliberate splits like a half/half or 33/33/33 layout, not natural reflow (use wrap alone for that). Only meaningful inside one of those two flex containers: width is set via flex-basis, a flex-item-only property, so a column outside either one fails cleanly (renders as an ordinary full-width block, nothing broken or corrupted) but silently loses its intended fraction — checked directly, not assumed.',
      attributes: [{ name: 'width', required: true, description: `One of: ${ALLOWED_COLUMN_WIDTHS.join(', ')}.` }, REVEAL_ATTR, ID_ATTR, HIDDEN_ATTR],
      example: '<stack direction="row"><column width="two-thirds"><p>Main text.</p></column><column width="third"><p>Side note.</p></column></stack>',
    },
    section: {
      tag: 'section',
      description:
        'A width preset for breaking a block out of (or matching) the page\'s normal reading column — standard matches the surrounding body copy, wide matches the docs 3-column layout\'s outer width, full-bleed breaks all the way to the viewport edge (e.g. for a hero image).',
      attributes: [{ name: 'width', required: true, description: `One of: ${ALLOWED_SECTION_WIDTHS.join(', ')}.` }, REVEAL_ATTR, ID_ATTR, HIDDEN_ATTR],
      example: '<section width="full-bleed" reveal="fade"><img src="hero.jpg" alt="A wide hero image"></section>',
    },
    counter: {
      tag: 'counter',
      description:
        'An animated number that counts from one value to another — text content becomes its label. Counts up or down depending on from vs. target; by default it starts once the element scrolls into view (autoplay skips that and starts immediately on page load). A general "animate a variable over time" primitive, not just for impressive stats — a countdown timer (from a high number to 0), a loading indicator, a repeating loop (loop) are all the same mechanism.',
      attributes: [
        { name: 'target', required: true, description: 'A non-negative whole number — the value the count ends at.' },
        { name: 'from', required: false, description: 'A non-negative whole number — the value the count starts at. Defaults to 0. Set higher than target to count down instead of up.' },
        { name: 'speed', required: false, description: `One of: ${ALLOWED_COUNTER_SPEEDS.join(', ')}. Defaults to normal.` },
        { name: 'format', required: false, description: `One of: ${ALLOWED_COUNTER_FORMATS.join(', ')} (1200 / 1,200 / 1.2K). Defaults to plain.` },
        { name: 'loop', required: false, description: 'Boolean attribute (presence = true). Repeats the count indefinitely instead of stopping at target.' },
        { name: 'autoplay', required: false, description: 'Boolean attribute (presence = true). Starts immediately on page load instead of waiting for the element to scroll into view.' },
      ],
      example: '<counter target="1200" format="comma" speed="slow">Happy Users</counter>',
    },
    toggle: {
      tag: 'toggle',
      description:
        'A general boolean state control — text content becomes its label. On its own, clicking flips its own pressed/active state (e.g. a like button). With target, clicking also shows/hides that linked element (e.g. a "read more" expand, a lightbox, a dismissible banner) — this is how Tabs/Lightbox/drawers get built here, not as their own components. copy/share/print/scroll switch the click to that action instead (copies target\'s or its own text, opens the native share sheet, calls print, or smooth-scrolls to target or the page top) — at most one of copy/share/print/scroll on a given toggle.',
      attributes: [
        TARGET_LINK_ATTR,
        REMEMBER_ATTR,
        { name: 'open', required: false, description: 'Boolean attribute (presence = true). Starts pressed/active — only meaningful when target is omitted; with a target, that element\'s own hidden attribute is the source of truth for initial state instead.' },
        { name: 'copy', required: false, description: 'Boolean attribute (presence = true). Clicking copies target\'s text (or, without a target, this toggle\'s own text) to the clipboard, generalizing the code-block copy button to any content.' },
        { name: 'share', required: false, description: "Boolean attribute (presence = true). Clicking opens the visitor's native share sheet (page URL/title, plus this toggle's own text) where supported, otherwise copies the page URL." },
        { name: 'print', required: false, description: 'Boolean attribute (presence = true). Clicking opens the browser\'s print dialog for the current page.' },
        { name: 'scroll', required: false, description: 'Boolean attribute (presence = true). Clicking smooth-scrolls target into view, or to the page top when target is omitted — a real, composable "back to top" or "jump to section" control, e.g. <toggle scroll>Back to top</toggle>.' },
      ],
      example: '<toggle target="#pricing-detail">See what\'s included</toggle>',
    },
    'select-group': {
      tag: 'select-group',
      description:
        'A one-of-many state control — a group of select-option children, exactly one active at a time (clicking one deactivates the others). With target on its options, this becomes Tabs, a segmented control, or filter pills, depending only on how the targets are arranged/styled — not a different component per use case.',
      attributes: [REMEMBER_ATTR],
      example:
        '<select-group remember="pricing-period"><select-option target="#monthly" open>Monthly</select-option><select-option target="#yearly">Yearly</select-option></select-group><card id="monthly">$10/mo</card><card id="yearly" hidden>$8/mo, billed yearly</card>',
    },
    'select-option': {
      tag: 'select-option',
      description: 'One choice within a select-group — must be a direct child of one. See select-group for the full picture.',
      attributes: [
        TARGET_LINK_ATTR,
        { name: 'open', required: false, description: 'Boolean attribute (presence = true). Marks this the initially-selected option — only meaningful when no option in the group has a target; with targets, whichever target starts visible (not hidden) is the initial selection instead.' },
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
  };
}
