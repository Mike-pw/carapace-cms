import { sanitizeHtml, findImagesWithoutAlt } from './sanitize.ts';
import type { EntryFrontmatter } from './posts.ts';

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
 * *only* the sharp-free checks (assertValidSlug/Html/Frontmatter) — like
 * content-ops-remote.ts, imported by the Worker-hosted remote MCP server,
 * spec §10 item 17 — doesn't drag sharp into its bundle just because it's
 * in the same file. Confirmed necessary, not theoretical: a real
 * `wrangler dev` build failed on exactly this before the split, even
 * though nothing in that Worker's own code path used image upload at
 * all — a single unconditional top-level `import sharp` was enough on
 * its own, regardless of which of this file's other exports were used.
 */

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export class ContentValidationError extends Error {}
export class PostNotFoundError extends Error {}
export class PostExistsError extends Error {}
export class PostLockedError extends Error {}

export function assertValidSlug(slug: string): void {
  if (!SLUG_PATTERN.test(slug)) {
    throw new ContentValidationError(`Invalid slug "${slug}" — must be lowercase kebab-case`);
  }
}

export function assertValidHtml(html: string): void {
  const sanitized = sanitizeHtml(html);
  if (sanitized !== html) {
    throw new ContentValidationError(
      `Content contains disallowed HTML and was rejected.\n--- submitted ---\n${html}\n--- would become ---\n${sanitized}`,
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

export function assertValidFrontmatter(frontmatter: EntryFrontmatter): void {
  if (!frontmatter.title) throw new ContentValidationError('frontmatter.title is required');
  if (!/^\d{4}-\d{2}-\d{2}/.test(frontmatter.date ?? '')) {
    throw new ContentValidationError('frontmatter.date must be ISO 8601 (e.g. 2026-07-15)');
  }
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

