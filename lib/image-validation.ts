import sharp from 'sharp';
import { ContentValidationError } from './content-validation.ts';

/**
 * Separate from content-validation.ts on purpose: this file needs `sharp`,
 * a native binary addon that can't run in a Cloudflare Worker under any
 * configuration — not heavy, categorically incompatible. Keeping every
 * sharp-touching export in its own file means content-validation.ts (and
 * anything that only needs *that* file's sharp-free checks) never drags
 * sharp into a bundle just by being in the same module. See
 * content-validation.ts's own module docstring for the real build failure
 * that made this split necessary, not just tidy.
 */

// Lowercase-only (matches SLUG_PATTERN's convention, avoids case-sensitivity
// drift between a case-insensitive local FS and case-sensitive CI/deploy).
// No .gif (sharp silently flattens animated GIFs to one frame — a surprising
// bug, not a feature worth building around yet) and no .svg (vector, a
// different problem, separate future scope).
export const IMAGE_FILENAME_PATTERN = /^[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp)$/;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // matches mcp-server/index.ts's json body limit sizing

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
