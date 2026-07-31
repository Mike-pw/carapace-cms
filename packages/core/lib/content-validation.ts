import { sanitizeHtml, findImagesWithoutAlt } from './sanitize.ts';
import type { BaseEntryMetadata } from './posts.ts';

interface MetadataWithOptionalPath extends BaseEntryMetadata {
  path?: string;
}

/**
 * Pure, transport-agnostic validation — no git, no filesystem, no HTTP, no
 * sharp. Shared between lib/content-ops.ts (local git CLI) and
 * lib/content-ops-remote.ts (GitHub API) so there is exactly one copy of
 * every content-safety rule, never two that can silently drift apart.
 *
 * Image validation (`processImageUpload`) deliberately lives in a
 * separate file, lib/image-validation.ts, not here — it needs `sharp`, a
 * native binary addon that can't run in a Cloudflare Worker under any
 * configuration. Keeping this file sharp-free means anything that needs
 * *only* the sharp-free checks (assertValidSlug/Html/Metadata) — like
 * content-ops-remote.ts, imported by the Worker-hosted remote MCP server,
 * spec §10 item 17 — doesn't drag sharp into its bundle just because it's
 * in the same file. Confirmed necessary, not theoretical: a real
 * `wrangler dev` build failed on exactly this before the split, even
 * though nothing in that Worker's own code path used image upload at
 * all — a single unconditional top-level `import sharp` was enough on
 * its own, regardless of which of this file's other exports were used.
 */

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Same kebab-case segment rule as SLUG_PATTERN, joined by `/` for nesting —
// no leading/trailing/double slashes, so it always resolves to a clean URL.
export const PATH_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;

export class ContentValidationError extends Error {}
export class PostNotFoundError extends Error {}
export class PostExistsError extends Error {}
export class PostLockedError extends Error {}

export function assertValidSlug(slug: string): void {
  if (!SLUG_PATTERN.test(slug)) {
    throw new ContentValidationError(`Invalid slug "${slug}" — must be lowercase kebab-case`);
  }
}

export function assertValidPath(path: string): void {
  if (!PATH_PATTERN.test(path)) {
    throw new ContentValidationError(
      `Invalid path "${path}" — must be lowercase kebab-case segments separated by /, e.g. "guides/getting-started"`,
    );
  }
}

// Every attribute lib/components.ts documents as "Boolean attribute
// (presence = true)" — kept as an explicit, hand-maintained list here
// (not derived from components.ts at runtime) since it's a real, if
// small, coupling worth a human noticing if the two ever drift, not a
// silent one.
//
// Real friction found live (2026-07-30 field feedback): sanitize-html's
// own default `nonBooleanAttributes` list (see lib/sanitize.ts's own
// comment on `allowedEmptyAttributes`) includes `hidden` — a real
// HTML5 attribute that can carry a genuine value (`hidden="until-found"`)
// — so it always re-serializes as `hidden=""`, never bare. Every other
// boolean attribute here is either a real HTML5 attribute NOT on that
// list (`loop`) or a name the library has never heard of (the rest,
// all invented by this project), so sanitize-html canonicalizes *those*
// to the bare form instead. Two different, both-correct library
// behaviors an author would otherwise have to memorize per attribute —
// normalized away here instead, so either serialization is accepted
// for any of them; a real security-relevant diff (a disallowed
// tag/attribute, an escaped character) still rejects exactly as before.
const BOOLEAN_ATTRIBUTES = [
  'hidden', 'filter', 'loop', 'autoplay', 'open', 'copy', 'share',
  'print', 'scroll', 'next', 'previous', 'pause-on-hover', 'required',
];
const BOOLEAN_ATTR_EMPTY_VALUE = new RegExp(`\\s(${BOOLEAN_ATTRIBUTES.join('|')})=""`, 'g');

/** `attr=""` -> bare `attr`, comparison-only — never applied to what actually gets stored. */
function normalizeBooleanAttrs(html: string): string {
  return html.replace(BOOLEAN_ATTR_EMPTY_VALUE, ' $1');
}

const DIFF_CONTEXT_CHARS = 40;

// &nbsp; decodes to U+00A0 (non-breaking space), not a plain ASCII space
// (0x20) — an explicit escape here, not a literal character in source, so
// this can't silently get mangled by an editor/copy-paste normalizing it
// back to a plain space.
const NON_BREAKING_SPACE = String.fromCharCode(0xa0);

/**
 * Names a handful of specific, common sanitizer transformations right at
 * the point they happen — real friction found live (2026-07-25/26 field
 * feedback): two full HTML blobs to eyeball-diff worked, but a caller had
 * to guess what actually changed (an `&nbsp;` normalized to a space, a raw
 * `>` re-escaped). Not exhaustive by design — a tag/attribute removal
 * falls through to the generic message below, which still names the tag
 * involved; this only special-cases the handful of silent character-level
 * rewrites that gave literally no clue otherwise.
 */
function describeKnownDiffPattern(submitted: string, sanitized: string, at: number): string | null {
  const sub = submitted.slice(at);
  const san = sanitized.slice(at);
  if (sub.startsWith('&nbsp;') && san.startsWith(NON_BREAKING_SPACE)) {
    return '&nbsp; was normalized to a non-breaking space character';
  }
  if (sub.startsWith('>') && san.startsWith('&gt;')) return 'a raw > was escaped to &gt;';
  if (sub.startsWith('<') && san.startsWith('&lt;')) return 'a raw < was escaped to &lt;';
  if (sub.startsWith('&') && san.startsWith('&amp;') && !/^&(#\d+|[a-z]+);/i.test(sub)) {
    return 'a raw & was escaped to &amp;';
  }
  const tagMatch = sub.match(/^<\/?([a-zA-Z][a-zA-Z0-9-]*)/);
  if (tagMatch) return `the <${tagMatch[1]}> tag or one of its attributes was disallowed`;
  return null;
}

/** First index where the two strings diverge — the point sanitization actually changed something. */
function firstDiffIndex(a: string, b: string): number {
  const minLen = Math.min(a.length, b.length);
  let i = 0;
  while (i < minLen && a[i] === b[i]) i++;
  return i;
}

function explainHtmlDiff(submitted: string, sanitized: string): string {
  const at = firstDiffIndex(submitted, sanitized);
  const known = describeKnownDiffPattern(submitted, sanitized, at);
  const start = Math.max(0, at - DIFF_CONTEXT_CHARS);
  const subContext = submitted.slice(start, at + DIFF_CONTEXT_CHARS);
  const sanContext = sanitized.slice(start, at + DIFF_CONTEXT_CHARS);

  return [
    known ? `Specifically: ${known}.` : null,
    `First difference at character ${at}:`,
    `  submitted:     ...${subContext}...`,
    `  would become:  ...${sanContext}...`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

export function assertValidHtml(html: string): void {
  const sanitized = sanitizeHtml(html);
  if (sanitized !== html && normalizeBooleanAttrs(sanitized) !== normalizeBooleanAttrs(html)) {
    throw new ContentValidationError(
      `Content contains disallowed HTML and was rejected.\n${explainHtmlDiff(html, sanitized)}\n--- full submitted ---\n${html}\n--- full would become ---\n${sanitized}`,
    );
  }

  // alt is allowlisted but not enforced by the sanitizer itself — a
  // separate, deliberate accessibility gate, same mechanism-over-memory
  // instinct as the allowlist: don't rely on an author remembering.
  const missingAlt = findImagesWithoutAlt(html);
  if (missingAlt.length > 0) {
    throw new ContentValidationError(
      `Image(s) missing alt text: ${missingAlt.join(', ')}. Every <img> needs a non-empty alt attribute.`,
    );
  }
}

/**
 * Real friction found live (2026-07-30 field feedback): site/contact-form.ts
 * leaves a `<contact-form>` completely untransformed (an inert, invisible
 * custom element) when no access key — sitewide or per-instance — is
 * available — a deliberate, correct build-time decision (never emit a
 * form that can't submit anywhere), but with no signal to whoever
 * authored the entry that it's missing; they'd only discover it by
 * checking the live page. Same "warn, don't block" posture as
 * lib/style-lint.ts, surfaced the same way (create_entry/update_entry's
 * own `warnings` field). A plain string check, not real HTML parsing
 * (unlike site/contact-form.ts's own jsdom-based transform) — this has
 * to stay import-safe for the Worker-bundled remote MCP server, which
 * jsdom is not. Doesn't warn when a per-instance `access-key="..."`
 * attribute is present (site/contact-form.ts's own override, 2026-07-30)
 * even without a sitewide default — a plain substring check is
 * deliberately loose here (matches any contact-form's access-key
 * anywhere in the entry, not scoped to which specific tag it's on): a
 * false-negative (skip a warning that should've fired) costs nothing
 * more than the same live-page check this function exists to save, and
 * multi-form entries needing a per-form check are a real but much
 * narrower case than the common single-form one this covers today.
 */
export function checkContactFormAccessKey(html: string, accessKey: string | undefined): string[] {
  const hasInstanceKey = /\baccess-key\s*=\s*["'][^"']+["']/.test(html);
  if (html.includes('<contact-form') && !accessKey?.trim() && !hasInstanceKey) {
    return [
      'This entry has a <contact-form>, but no Web3Forms access key is configured (site.web3formsAccessKey via update_single with name: "site", or a per-form access-key attribute) — it will render as nothing on the live site until one is set.',
    ];
  }
  return [];
}

export function assertValidMetadata(metadata: MetadataWithOptionalPath): void {
  if (!metadata.title) throw new ContentValidationError('metadata.title is required');
  if (!/^\d{4}-\d{2}-\d{2}/.test(metadata.date ?? '')) {
    throw new ContentValidationError('metadata.date must be ISO 8601 (e.g. 2026-07-15)');
  }
  if (metadata.path !== undefined) assertValidPath(metadata.path);
}

// Moved here from lib/image-validation.ts (2026-07-22), which they were
// originally defined in — that file's unconditional top-level `import
// sharp` means importing *anything* from it, even these two sharp-free
// exports, drags sharp into any bundle that imports it, same class of
// problem the content-validation.ts/image-validation.ts split already
// exists to prevent. content-ops-remote.ts's new URL-based image
// ingestion (spec item 15) needs exactly these two checks, without
// sharp, so they live here now; image-validation.ts re-exports both so
// its existing importers (lib/content-ops.ts, mcp-server/tools.ts) are
// unaffected.

// Lowercase-only (matches SLUG_PATTERN's convention, avoids case-sensitivity
// drift between a case-insensitive local FS and case-sensitive CI/deploy).
// No .gif (sharp silently flattens animated GIFs to one frame — a surprising
// bug, not a feature worth building around yet) and no .svg (vector, a
// different problem, separate future scope).
export const IMAGE_FILENAME_PATTERN = /^[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp)$/;

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // matches mcp-server/index.ts's json body limit sizing

export function assertValidImageFilename(filename: string): void {
  // Belt-and-suspenders: the pattern below already can't match a `/`, but a
  // literal `..`/`\` check costs nothing and matches the paranoia level
  // assertValidSlug already applies to path-derived input.
  if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    throw new ContentValidationError(`Invalid image filename "${filename}" — must not contain path separators`);
  }
  if (!IMAGE_FILENAME_PATTERN.test(filename)) {
    throw new ContentValidationError(
      `Invalid image filename "${filename}" — must be lowercase alphanumeric (with . _ -) and end in .png, .jpg, .jpeg, or .webp`,
    );
  }
}

/**
 * Magic-byte sniffing — no sharp available in a Worker, so this is the
 * Worker-compatible substitute for the extension/content mismatch check
 * processImageUpload does with a real decode (lib/image-validation.ts).
 * Checks just enough of each format's fixed header to tell PNG/JPEG/WEBP
 * apart; doesn't attempt to validate the rest of the file actually
 * decodes as a well-formed image (a genuinely truncated/corrupt file with
 * a valid magic number still commits, then fails loudly at site build
 * time in site/images.ts's own sharp decode instead of here — a real,
 * accepted trade-off for not carrying sharp into a Worker). Shared
 * between content-ops-remote.ts::addImageFromUrl and
 * workers/image-upload's own upload handler — same check, same trade-off,
 * both places that receive raw bytes with no sharp available.
 */
export function sniffImageFormat(bytes: Uint8Array): 'png' | 'jpeg' | 'webp' | undefined {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  return undefined;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

/**
 * Strips EXIF (APP1) segments from a JPEG — the pure-JS/WASM-free
 * follow-up content-ops-remote.ts's own commitImageBytes comment named as
 * real, worthwhile work: the Worker-hosted remote MCP server has no
 * `sharp` (native addon, can't run there), so a URL/base64-sourced photo
 * previously committed to git history with GPS EXIF intact — permanent,
 * unlike the locally-uploaded path (processImageUpload's sharp re-encode
 * already strips this). JPEG segment structure is simple enough to parse
 * by hand: SOI, then a sequence of FFxx markers each carrying a 2-byte
 * big-endian length, until SOS (start of scan/entropy-coded image data,
 * which isn't segmented and runs to EOI) — APP1 (0xFFE1) is where EXIF
 * (and sometimes XMP) lives; every other segment (JFIF, ICC profile,
 * quantization/Huffman tables, the scan itself) is preserved untouched.
 * Malformed input (marker parsing goes out of bounds) bails by copying
 * the remaining bytes verbatim rather than risking a corrupted file —
 * this only ever runs on bytes sniffImageFormat already confirmed look
 * like a real JPEG, so that path is a defensive fallback, not the
 * expected case.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;

  const keep: Uint8Array[] = [bytes.subarray(0, 2)];
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) {
      keep.push(bytes.subarray(i));
      break;
    }
    let markerPos = i + 1;
    while (markerPos < bytes.length && bytes[markerPos] === 0xff) markerPos++;
    if (markerPos >= bytes.length) {
      keep.push(bytes.subarray(i));
      break;
    }
    const marker = bytes[markerPos];

    if (marker === 0xd9) {
      // EOI — nothing follows.
      keep.push(bytes.subarray(i, markerPos + 1));
      break;
    }
    if (marker === 0xda) {
      // Start of scan — everything from here (entropy-coded data + EOI) is
      // opaque image data, not further segments; copy it as-is.
      keep.push(bytes.subarray(i));
      break;
    }
    if (marker >= 0xd0 && marker <= 0xd7) {
      // RST markers carry no length field.
      keep.push(bytes.subarray(i, markerPos + 1));
      i = markerPos + 1;
      continue;
    }

    const lenPos = markerPos + 1;
    if (lenPos + 1 >= bytes.length) {
      keep.push(bytes.subarray(i));
      break;
    }
    const segLen = (bytes[lenPos] << 8) | bytes[lenPos + 1]; // includes the 2 length bytes themselves
    const segEnd = lenPos + segLen;
    if (segEnd > bytes.length) {
      keep.push(bytes.subarray(i));
      break;
    }
    if (marker !== 0xe1) keep.push(bytes.subarray(i, segEnd));
    i = segEnd;
  }
  return concatChunks(keep);
}

/**
 * Strips text/EXIF ancillary chunks from a PNG — same real gap and
 * reasoning as stripJpegMetadata above. PNG's chunk format (8-byte
 * signature, then a sequence of [4-byte length][4-byte type][data][4-byte
 * CRC] chunks) makes this simpler than JPEG's marker parsing: only
 * eXIf/tEXt/zTXt/iTXt (the chunk types that can carry EXIF/GPS or
 * arbitrary free-text, e.g. an author comment) are dropped. Everything
 * that affects how the image actually decodes or displays — IHDR, PLTE,
 * IDAT, gAMA/cHRM/sRGB/iCCP (color), pHYs (pixel density), tIME
 * (last-modified, not personally identifying) — is preserved untouched.
 */
export function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  const SIGNATURE_LENGTH = 8;
  if (bytes.length < SIGNATURE_LENGTH) return bytes;
  const STRIP_CHUNK_TYPES = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt']);

  const keep: Uint8Array[] = [bytes.subarray(0, SIGNATURE_LENGTH)];
  let i = SIGNATURE_LENGTH;
  while (i + 8 <= bytes.length) {
    const length = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    const type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
    const chunkEnd = i + 8 + length + 4; // header(8) + data(length) + CRC(4)
    if (chunkEnd > bytes.length) {
      keep.push(bytes.subarray(i));
      i = bytes.length;
      break;
    }
    if (!STRIP_CHUNK_TYPES.has(type)) keep.push(bytes.subarray(i, chunkEnd));
    i = chunkEnd;
    if (type === 'IEND') break;
  }
  if (i < bytes.length) keep.push(bytes.subarray(i));
  return concatChunks(keep);
}

/**
 * Strips EXIF/XMP RIFF chunks from a WEBP — same real gap and reasoning
 * as stripJpegMetadata above. WEBP's container (RIFF: "RIFF" + 4-byte
 * little-endian size + "WEBP", then a sequence of [4-byte FourCC][4-byte
 * little-endian size][data, padded to an even length] chunks) is simpler
 * still: only the "EXIF" and "XMP " chunks carry metadata; VP8/VP8L/VP8X/
 * ALPH/ANIM/ANMF (actual image/animation data) are untouched. Doesn't
 * rewrite the VP8X flags byte that advertises EXIF/XMP presence when one
 * gets removed — a stale flag bit pointing at an absent chunk is harmless
 * to every real decoder (browsers just find nothing there and move on),
 * and rewriting it correctly needs parsing VP8X's own bitfield layout for
 * no real behavioral gain.
 */
export function stripWebpMetadata(bytes: Uint8Array): Uint8Array {
  const HEADER_LENGTH = 12; // "RIFF" + size(4) + "WEBP"
  if (bytes.length < HEADER_LENGTH) return bytes;
  const STRIP_FOURCCS = new Set(['EXIF', 'XMP ']);

  const keep: Uint8Array[] = [bytes.subarray(0, HEADER_LENGTH)];
  let i = HEADER_LENGTH;
  while (i + 8 <= bytes.length) {
    const fourCC = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
    const size = bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24);
    const padding = size % 2; // RIFF chunks pad odd-length data to an even boundary
    const chunkEnd = i + 8 + size + padding;
    if (size < 0 || chunkEnd > bytes.length) {
      keep.push(bytes.subarray(i));
      i = bytes.length;
      break;
    }
    if (!STRIP_FOURCCS.has(fourCC)) keep.push(bytes.subarray(i, chunkEnd));
    i = chunkEnd;
  }
  if (i < bytes.length) keep.push(bytes.subarray(i));

  const result = concatChunks(keep);
  // The container's own top-level size field (bytes 4-7, little-endian)
  // has to reflect any chunks just dropped — "RIFF"/"WEBP" + this field
  // aren't optional bookkeeping, a mismatched size is a malformed file by
  // the RIFF spec itself, unlike VP8X's advisory flags above.
  const newSize = result.length - 8;
  result[4] = newSize & 0xff;
  result[5] = (newSize >>> 8) & 0xff;
  result[6] = (newSize >>> 16) & 0xff;
  result[7] = (newSize >>> 24) & 0xff;
  return result;
}

/** Dispatches to the right format-specific stripper — the one entry point commitImageBytes actually needs. */
export function stripImageMetadata(bytes: Uint8Array, format: 'png' | 'jpeg' | 'webp'): Uint8Array {
  if (format === 'jpeg') return stripJpegMetadata(bytes);
  if (format === 'png') return stripPngMetadata(bytes);
  return stripWebpMetadata(bytes);
}
