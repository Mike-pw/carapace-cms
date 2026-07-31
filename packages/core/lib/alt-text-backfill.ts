/**
 * Auto-alt-text backfill at content-write time (ROADMAP.md Mid-term "Image
 * captions/descriptions", scoped 2026-07-29). When create_entry/update_entry
 * writes HTML and an `<img src="filename">` has no `alt` (or an empty one)
 * AND the entry's metadata carries `images[filename].altText` (generated at
 * upload time by lib/describe-image.ts), fill that alt text into the HTML
 * before it's stored — so an author who references an already-described
 * image gets accessible alt text for free, without hand-writing it or
 * re-deriving it wherever the image happens to be used. An author's own
 * real alt text is never overwritten; this only fills what's missing/empty.
 *
 * **Regex-based, not jsdom-based — on purpose.** This runs at content-ops
 * write time, and that write path must work in the remote Cloudflare
 * Worker too (lib/content-ops-remote.ts), where jsdom (Node-only) can't
 * run — the exact same constraint that made the icon primitive's transform
 * regex-based instead of jsdom-based (carapace-spec.md's icon section).
 * The HTML here is already sanitize-html-serialized by the time it reaches
 * this function (createPost/editPost run backfill just before validation),
 * so attribute quoting is a fixed, known shape (double-quoted), which is
 * exactly what makes a regex safe here — same reasoning icon's own
 * regex-over-a-known-serialized-shape relies on.
 */

export interface EntryImageDescriptions {
  [filename: string]: { description: string; altText: string };
}

/**
 * HTML-escape a generated alt value the same way sanitize-html serializes
 * an attribute value, so the injected `alt="..."` survives the
 * re-sanitization assertValidHtml performs right after this runs (a raw `"`
 * or `<` in the alt would otherwise be rewritten by the sanitizer and fail
 * the `sanitized === submitted` check). Escapes the four characters
 * htmlparser2/sanitize-html escape in attribute values.
 */
function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Reads the src attribute value out of a single `<img ...>` tag string (double-quoted, per sanitize-html output). */
function readSrc(imgTag: string): string | null {
  const m = imgTag.match(/\bsrc\s*=\s*"([^"]*)"/i);
  return m ? m[1] : null;
}

/** True if the tag already carries a non-empty alt — an author's real alt text we must never clobber. */
function hasRealAlt(imgTag: string): boolean {
  const m = imgTag.match(/\balt\s*=\s*"([^"]*)"/i);
  return m !== null && m[1].trim().length > 0;
}

/** Whether the tag has an alt attribute at all (even an empty alt="") — determines fill-in-place vs insert. */
function hasAltAttr(imgTag: string): boolean {
  return /\balt\s*=/i.test(imgTag);
}

/**
 * Looks up an image's stored altText by the `src` value. Images are keyed
 * by filename and referenced as a bare filename alongside index.html/.json
 * (spec §5.1), but tolerate a path-prefixed src by also trying the last
 * path segment — never guesses beyond that.
 */
function altTextForSrc(src: string, images: EntryImageDescriptions): string | undefined {
  const direct = images[src]?.altText;
  if (direct) return direct;
  const base = src.slice(src.lastIndexOf('/') + 1);
  if (base !== src) return images[base]?.altText;
  return undefined;
}

/**
 * Returns the HTML with alt text backfilled into any `<img>` that is
 * missing it and has a matching described image. Pure and idempotent: an
 * img with real alt, or no matching description, is returned untouched.
 * Safe to call with no images map (returns the HTML unchanged).
 */
export function backfillAltText(html: string, images: EntryImageDescriptions | undefined): string {
  if (!images || Object.keys(images).length === 0) return html;

  return html.replace(/<img\b[^>]*>/gi, (imgTag) => {
    if (hasRealAlt(imgTag)) return imgTag; // never overwrite an author's alt
    const src = readSrc(imgTag);
    if (!src) return imgTag;
    const alt = altTextForSrc(src, images);
    if (!alt) return imgTag; // nothing described for this src — leave as-is
    const escaped = escapeAttr(alt);

    if (hasAltAttr(imgTag)) {
      // Replace an empty alt="" in place.
      return imgTag.replace(/\balt\s*=\s*"[^"]*"/i, `alt="${escaped}"`);
    }
    // Insert alt right after src, matching where a hand-written <img> puts it.
    return imgTag.replace(/(\bsrc\s*=\s*"[^"]*")/i, `$1 alt="${escaped}"`);
  });
}
