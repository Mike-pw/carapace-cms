import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('');
const purify = createDOMPurify(window);

export const ALLOWED_TAGS = [
  'p', 'h1', 'h2', 'h3', 'h4', 'strong', 'em', 'a',
  'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'img',
] as const;

export const ALLOWED_ATTR = ['href', 'src', 'alt'] as const;

// Allow only http(s):// URLs or schemeless (relative) URLs; reject javascript:,
// data:, mailto:, vbscript:, etc. This is DOMPurify's documented ALLOWED_URI_REGEXP
// customization point, narrowed from its own default regex.
const SAFE_URI_REGEXP = /^(?:(?:https?):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i;

export function sanitizeHtml(dirty: string): string {
  return purify.sanitize(dirty, {
    ALLOWED_TAGS: [...ALLOWED_TAGS],
    ALLOWED_ATTR: [...ALLOWED_ATTR],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: SAFE_URI_REGEXP,
  });
}
