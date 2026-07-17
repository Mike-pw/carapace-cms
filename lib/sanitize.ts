import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('');
const purify = createDOMPurify(window);

export const ALLOWED_TAGS = [
  'p', 'h1', 'h2', 'h3', 'h4', 'strong', 'em', 'a',
  'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'img',
] as const;

// class is here so DOMPurify considers it at all — the uponSanitizeAttribute
// hook below is what actually restricts it to code/pre + an enumerated value.
export const ALLOWED_ATTR = ['href', 'src', 'alt', 'class'] as const;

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

// Allow only http(s):// URLs or schemeless (relative) URLs; reject javascript:,
// data:, mailto:, vbscript:, etc. This is DOMPurify's documented ALLOWED_URI_REGEXP
// customization point, narrowed from its own default regex.
const SAFE_URI_REGEXP = /^(?:(?:https?):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i;

purify.addHook('uponSanitizeAttribute', (node, data) => {
  if (data.attrName !== 'class') return;
  const tag = node.tagName.toLowerCase();
  const allowed =
    ((tag === 'code' || tag === 'pre') &&
      (ALLOWED_CODE_LANGUAGE_CLASSES as readonly string[]).includes(data.attrValue)) ||
    (tag === 'blockquote' && (ALLOWED_CALLOUT_CLASSES as readonly string[]).includes(data.attrValue));
  data.keepAttr = allowed;
});

export function sanitizeHtml(dirty: string): string {
  return purify.sanitize(dirty, {
    ALLOWED_TAGS: [...ALLOWED_TAGS],
    ALLOWED_ATTR: [...ALLOWED_ATTR],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: SAFE_URI_REGEXP,
  });
}

/**
 * alt is allowed on <img> but DOMPurify's allowlist has no concept of a
 * *required* attribute — this is a separate check, not a sanitizer rule.
 * Returns the src of every image missing non-empty alt text (empty array
 * if none) rather than throwing, so the caller (lib/content-ops.ts, which
 * owns ContentValidationError) decides how to report it.
 */
export function findImagesWithoutAlt(html: string): string[] {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  return Array.from(dom.window.document.querySelectorAll('img'))
    .filter((img) => !img.getAttribute('alt')?.trim())
    .map((img) => img.getAttribute('src') ?? '(missing src)');
}
