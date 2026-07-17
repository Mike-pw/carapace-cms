import { sanitizeHtml, findImagesWithoutAlt } from './sanitize.ts';
import type { EntryFrontmatter } from './posts.ts';
import sharp from 'sharp';

/**
 * Pure, transport-agnostic validation and image processing — no git, no
 * filesystem, no HTTP. Shared between lib/content-ops.ts (local git CLI)
 * and lib/content-ops-remote.ts (GitHub API) so there is exactly one copy
 * of every content-safety rule, never two that can silently drift apart.
 */

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Lowercase-only (matches SLUG_PATTERN's convention, avoids case-sensitivity
// drift between a case-insensitive local FS and case-sensitive CI/deploy).
// No .gif (sharp silently flattens animated GIFs to one frame — a surprising
// bug, not a feature worth building around yet) and no .svg (vector, a
// different problem, separate future scope).
export const IMAGE_FILENAME_PATTERN = /^[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp)$/;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // matches mcp-server/index.ts's json body limit sizing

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
 * Decodes, validates, and re-encodes an uploaded image — extracted from
 * content-ops.ts::addImage so both the local and remote implementations
 * share one copy: rejects non-image or extension-mismatched bytes,
 * strips EXIF/GPS metadata (a real privacy leak otherwise, permanently
 * in git history), and normalizes orientation. Pure transform, no I/O.
 */
export async function processImageUpload(
  filename: string,
  data: Buffer,
): Promise<{ normalized: Buffer; width: number; height: number }> {
  assertValidImageFilename(filename);
  if (data.byteLength > MAX_IMAGE_BYTES) {
    throw new ContentValidationError(`Image is ${data.byteLength} bytes, over the ${MAX_IMAGE_BYTES}-byte limit`);
  }

  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  const expectedFormat = ext === 'png' ? 'png' : ext === 'webp' ? 'webp' : 'jpeg';

  let decodedFormat: string | undefined;
  let normalized: Buffer;
  try {
    decodedFormat = (await sharp(data, { limitInputPixels: 268402689 }).metadata()).format;
    // .rotate() with no args auto-orients from EXIF before re-encoding —
    // dimensions can change for a 90/270-degree-rotated source, so intrinsic
    // width/height are read back from the normalized buffer below, not here.
    normalized = await sharp(data, { limitInputPixels: 268402689 }).rotate().toBuffer();
  } catch (e) {
    throw new ContentValidationError(`"${filename}" is not a valid image: ${e instanceof Error ? e.message : e}`);
  }
  if (decodedFormat !== expectedFormat) {
    throw new ContentValidationError(
      `"${filename}" claims to be ${expectedFormat} but the bytes decode as ${decodedFormat}`,
    );
  }
  const { width, height } = await sharp(normalized).metadata();
  return { normalized, width: width!, height: height! };
}
