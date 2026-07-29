import { renderIconSvg } from '../lib/icons.ts';

/**
 * Icon primitive (ROADMAP.md Near-term, scoped and built 2026-07-29) —
 * video-embed's own build-time-transform shape: `<icon name="...">` is
 * the inert tag an author writes; this expands it into a real inline
 * <svg> (lib/icons.ts::renderIconSvg).
 *
 * Unlike video-embed/image-compare/contact-form, this is regex-based, not
 * jsdom-based — a real, deliberate difference, not an oversight. Content
 * already passed through sanitize-html by the time this runs, so the
 * shape is fully known and constrained: `<icon ...></icon>`, attributes
 * always double-quoted (sanitize-html's own serializer, see
 * lib/sanitize.ts's own comment on normalizeSelfClosingTags), no
 * children, no nesting. A regex is a completely reliable parse for that
 * fixed shape — and paying for a full DOM parse here (jsdom, Node-only)
 * would reopen the same Preview Worker gap class video-embed/
 * image-compare/contact-form already carry. Since icon's real transform
 * (lib/icons.ts::renderIconSvg) is itself dependency-free JSON lookup +
 * string templating, this stays runnable in a Cloudflare Worker too —
 * genuinely closes that gap for this one primitive rather than adding to
 * it (see workers/preview/index.ts, which now calls this directly).
 */
const ICON_TAG_PATTERN = /<icon\b([^>]*)><\/icon>/g;
const ATTR_PATTERN = /([a-z-]+)="([^"]*)"/g;

function parseAttrs(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of attrString.matchAll(ATTR_PATTERN)) {
    attrs[match[1]] = match[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }
  return attrs;
}

export function processIcons(html: string): string {
  if (!html.includes('<icon')) return html;

  return html.replace(ICON_TAG_PATTERN, (match, attrString: string) => {
    const attrs = parseAttrs(attrString);
    if (!attrs.name) return match;
    const svg = renderIconSvg(attrs.name, { size: attrs.size, label: attrs.label });
    return svg || match;
  });
}
