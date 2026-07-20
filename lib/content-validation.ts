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

