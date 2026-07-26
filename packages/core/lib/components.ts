import {
  ALLOWED_VIDEO_PROVIDERS,
  VIDEO_ID_PATTERNS,
  ALLOWED_STACK_DIRECTIONS,
  ALLOWED_GAP_SIZES,
  ALLOWED_COLUMN_WIDTHS,
  ALLOWED_SECTION_WIDTHS,
  ALLOWED_CARD_CLASSES,
} from './sanitize.ts';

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
 * way" scope discipline already applied to tokens (colors/lengths
 * shipped, transitions/keyframes named but not built) rather than
 * building out the full spec item 14 candidate list (scroll-reveal,
 * counter, countdown, copy-to-clipboard, image-compare, parallax,
 * marquee, lightbox) speculatively. The layout primitives deliberately
 * expose only structural props (direction, gap, width) — never visual
 * ones (color, background): those are a Designer-tier concern, driven by
 * CSS/tokens, not a per-instance attribute a Writer or a model picks.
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
      ],
      example: '<stack direction="row" gap="lg"><p>One</p><p>Two</p></stack>',
    },
    wrap: {
      tag: 'wrap',
      description:
        'A row of children that wraps naturally as space runs out — no fixed column count. Good for tag lists, filter pills, or a grid of cards that should reflow on its own rather than breaking at a fixed viewport width.',
      attributes: [{ name: 'gap', required: false, description: `One of: ${ALLOWED_GAP_SIZES.join(', ')}. Defaults to md.` }],
      example: '<wrap gap="sm"><card>One</card><card>Two</card><card>Three</card></wrap>',
    },
    card: {
      tag: 'card',
      description: 'A padded, bordered surface for a self-contained chunk of content — put a stack inside for its own internal layout. No structural attributes; its layout is Designer-controlled, not per-instance. class is the one exception — a single enumerated style variant, not a general styling escape hatch.',
      attributes: [{ name: 'class', required: false, description: `One of: ${ALLOWED_CARD_CLASSES.join(', ')}. Optional — a highlighted/recommended option among several, e.g. calling out one pricing tier.` }],
      example: '<card class="card-featured"><stack><p>A short pitch.</p><a href="/docs/">Learn more</a></stack></card>',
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
      attributes: [{ name: 'width', required: true, description: `One of: ${ALLOWED_COLUMN_WIDTHS.join(', ')}.` }],
      example: '<stack direction="row"><column width="two-thirds"><p>Main text.</p></column><column width="third"><p>Side note.</p></column></stack>',
    },
    section: {
      tag: 'section',
      description:
        'A width preset for breaking a block out of (or matching) the page\'s normal reading column — standard matches the surrounding body copy, wide matches the docs 3-column layout\'s outer width, full-bleed breaks all the way to the viewport edge (e.g. for a hero image).',
      attributes: [{ name: 'width', required: true, description: `One of: ${ALLOWED_SECTION_WIDTHS.join(', ')}.` }],
      example: '<section width="full-bleed"><img src="hero.jpg" alt="A wide hero image"></section>',
    },
  };
}
