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
  // Spec §10 item 14 — the first purpose-built component: a *reserved*
  // element the sanitizer specifically recognizes and tightly validates,
  // not a door opened to raw <iframe> (still explicitly rejected — see
  // mcp-server/resources.ts's style-guide resource). An author writes
  // this inert, safe tag; site/embeds.ts transforms it into a real
  // <iframe> at build time, the same "safe input, real output generated
  // downstream" shape already established for <img> -> <picture>
  // (site/images.ts).
  'video-embed',
] as const;

export const ALLOWED_ATTR = ['href', 'src', 'alt', 'class', 'scope', 'provider', 'id', 'title'] as const;

// Deliberately just one provider for v1 — "a few basics will go a long
// way" (spec §9's product-strategy framing), not an attempt to cover
// every video host up front. A real, reviewed code change (plus the
// matching case in site/embeds.ts's URL-building) is what it takes to
// add another, same growth model as every other enumerated vocabulary
// here.
export const ALLOWED_VIDEO_PROVIDERS = ['youtube'] as const;

// YouTube's own video ID format: exactly 11 characters from this set.
// Strict, not "close enough" — this value ends up interpolated directly
// into a build-time-generated iframe src URL (site/embeds.ts), so it's
// validated with the same rigor as anything else that becomes part of a
// URL a browser will actually request.
export const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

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

const allowedAttributes: Record<string, AllowedAttribute[]> = {
  a: ['href'],
  img: ['src', 'alt'],
  code: ['class'],
  pre: ['class'],
  blockquote: ['class'],
  th: ['scope'],
  'video-embed': ['provider', 'id', 'title'],
};

const allowedClasses: Record<string, string[]> = {
  code: [...ALLOWED_CODE_LANGUAGE_CLASSES],
  pre: [...ALLOWED_CODE_LANGUAGE_CLASSES],
  blockquote: [...ALLOWED_CALLOUT_CLASSES],
};

const ALLOWED_SCOPE_VALUES = ['col', 'row'];

/**
 * All three attributes are required for a video-embed to mean anything at
 * all (unlike `scope`, there's no valid "video-embed with no id") — so an
 * invalid one removes the *whole element* via exclusiveFilter below,
 * rather than clearing just the bad attribute the way th/scope does.
 */
function isValidVideoEmbed(attribs: Record<string, string>): boolean {
  return (
    (ALLOWED_VIDEO_PROVIDERS as readonly string[]).includes(attribs.provider) &&
    VIDEO_ID_PATTERN.test(attribs.id ?? '') &&
    Boolean(attribs.title?.trim())
  );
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
  // scope's enumerated-value restriction (spec §12: only meaningful on th,
  // only as col/row) is enforced by hand here rather than via
  // allowedAttributes' built-in `{ name, values }` form — a real bug in
  // that feature (verified by reading sanitize-html's own source, not
  // guessed): it clears a disallowed value but only deletes the attribute
  // if it was *already* empty before the value check ran, so a rejected
  // value like "bogus" ends up rendered as a bare `scope` rather than
  // removed. transformTags gives full manual control instead.
  transformTags: {
    th: (tagName, attribs) => {
      if (attribs.scope !== undefined && !ALLOWED_SCOPE_VALUES.includes(attribs.scope)) {
        const rest = Object.fromEntries(Object.entries(attribs).filter(([key]) => key !== 'scope'));
        return { tagName, attribs: rest };
      }
      return { tagName, attribs };
    },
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
  return html.replace(/(<img\b[^>]*?)\s*\/>/g, '$1>');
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
