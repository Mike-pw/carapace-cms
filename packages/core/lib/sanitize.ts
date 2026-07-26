import sanitizeHtmlLib from 'sanitize-html';
import type { IOptions, AllowedAttribute } from 'sanitize-html';

/**
 * sanitize-html instead of DOMPurify+jsdom (as of 2026-07-20) — the same
 * allowlist, same behavior, but this one runs in a Cloudflare Worker.
 * jsdom is Node-only; a Worker-hosted remote MCP server (spec §10 item
 * 17) needs to run this exact sanitizer at write time, since it's the
 * actual allowlist-enforcement point for create_entry/edit_entry there,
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
] as const;

export const ALLOWED_ATTR = ['href', 'src', 'alt', 'class', 'scope', 'provider', 'id', 'title', 'direction', 'gap', 'width', 'open'] as const;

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

export function isValidVideoId(provider: string, id: string): boolean {
  const pattern = VIDEO_ID_PATTERNS[provider as keyof typeof VIDEO_ID_PATTERNS];
  return pattern !== undefined && pattern.test(id);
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

// Third example of the same pattern: link-mode only, on <a> — no bare
// "button" (content always picks a real variant, never an unstyled shape)
// and no real <button> tag at all. An interactive control needs
// client-side state/JS to do anything, which static MCP-authored content
// has no way to attach — same reasoning that ruled out form controls
// entirely (lib/components.ts's own module comment).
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
  stack: ['direction', 'gap'],
  wrap: ['gap'],
  carousel: ['gap'],
  column: ['width'],
  section: ['width'],
  // card's only attribute — an enumerated style variant (allowedClasses
  // below), same shape as blockquote's callouts. No structural attributes:
  // it's a surface, nothing to configure about its layout.
  card: ['class'],
};

const allowedClasses: Record<string, string[]> = {
  code: [...ALLOWED_CODE_LANGUAGE_CLASSES],
  pre: [...ALLOWED_CODE_LANGUAGE_CLASSES],
  blockquote: [...ALLOWED_CALLOUT_CLASSES],
  a: [...ALLOWED_BUTTON_CLASSES],
  card: [...ALLOWED_CARD_CLASSES],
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

const SANITIZE_OPTIONS: IOptions = {
  allowedTags: [...ALLOWED_TAGS],
  allowedAttributes,
  allowedClasses,
  exclusiveFilter: (frame) => frame.tag === 'video-embed' && !isValidVideoEmbed(frame.attribs),
  // Only http(s); relative/schemeless URLs (no "scheme:" prefix at all)
  // aren't scheme-restricted in the first place, so they pass through
  // without needing a separate allowance. Blocks javascript:, data:,
  // mailto:, vbscript:, etc. — same intent as the DOMPurify version's
  // custom ALLOWED_URI_REGEXP, expressed as this library's own
  // purpose-built option instead of a hand-rolled regex.
  allowedSchemes: ['http', 'https'],
  allowedSchemesAppliedToAttributes: ['href', 'src'],
  allowProtocolRelative: false,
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
      attribs: stripInvalidValue(stripInvalidValue(attribs, 'direction', ALLOWED_STACK_DIRECTIONS), 'gap', ALLOWED_GAP_SIZES),
    }),
    wrap: (tagName, attribs) => ({ tagName, attribs: stripInvalidValue(attribs, 'gap', ALLOWED_GAP_SIZES) }),
    carousel: (tagName, attribs) => ({ tagName, attribs: stripInvalidValue(attribs, 'gap', ALLOWED_GAP_SIZES) }),
    column: (tagName, attribs) => ({ tagName, attribs: stripInvalidValue(attribs, 'width', ALLOWED_COLUMN_WIDTHS) }),
    section: (tagName, attribs) => ({ tagName, attribs: stripInvalidValue(attribs, 'width', ALLOWED_SECTION_WIDTHS) }),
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
