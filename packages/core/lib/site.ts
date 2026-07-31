import { ContentValidationError } from './content-validation.ts';

/**
 * Global site identity as data — same "content, not code" treatment as
 * design tokens (lib/tokens.ts) and nav (lib/nav.ts), applied to
 * siteName/siteUrl/description/social profiles instead. Built 2026-07-26
 * against a real incident: SITE_NAME/SITE_URL lived only as Cloudflare
 * Pages dashboard env vars, sat silently wrong for a real stretch, and
 * were unfixable without dashboard access with no git history of the
 * change. Every field here is optional and falls back to the existing
 * env-var-sourced AdopterConfig (site/config.ts) at the call site
 * (site/build.ts, workers/preview, workers/isr) — this is additive, not a
 * hard migration: an adopter who never touches read_single (name: "site") / update_single keeps
 * working exactly as before.
 *
 * Pure, transport-agnostic (no git, no filesystem, no HTTP) — same
 * requirement as nav.ts/tokens.ts: importable unmodified by both the
 * local fs-backed MCP server and the Worker-hosted remote one.
 */

export interface SiteConfig {
  siteName?: string;
  siteUrl?: string;
  description?: string;
  /** Social profile URLs — schema.org Organization's `sameAs`. */
  sameAs?: string[];
  /**
   * Absolute URL (not a bare filename) — unlike entry.seoMetadata.ogImage,
   * there's no per-entry directory a single's image could attach to via
   * upload_image/add_image, so this points at an already-hosted
   * image directly. The sitewide fallback for pages with no more specific
   * ogImageUrl of their own.
   */
  ogImage?: string;
  /** User-agent substrings allowed past the AI-crawler block in robots.txt. Overrides the code-level default in site/config.ts when set — see that file for why this stayed code-level until now. */
  aiCrawlerAllowlist?: string[];
  /**
   * contact-form's backend (ROADMAP.md Near-term, scoped 2026-07-29) — a
   * Web3Forms access key, sitewide rather than authored per-post, same
   * treatment siteName/siteUrl already get. Web3Forms access keys are
   * designed to be public/client-side (their anti-abuse runs server-side
   * on their end), so baking this into static output at build time (see
   * site/contact-form.ts) is the intended usage, not a secret-handling
   * problem — no different from siteUrl living in the same file.
   * Designer-tier editable (read_single/update_single's existing tier for name: "site"), not a
   * new permission concern.
   */
  web3formsAccessKey?: string;
  /**
   * Optional, opt-in Cloudflare Turnstile protection for every
   * contact-form on the site, on top of the always-on honeypot — the
   * public site key (safe to embed client-side; the *secret* key that
   * actually verifies a solve is configured directly in the Web3Forms
   * dashboard, never stored here or anywhere in this repo). Deliberately
   * not the default: Turnstile is only a Web3Forms Pro-tier feature
   * (requires a paid Web3Forms plan), so building it in unconditionally
   * would force every adopter onto a paid plan just to get a contact
   * form working — an explicit site-owner opt-in, 2026-07-29, after
   * confirming Web3Forms itself (not Carapace) verifies the token
   * server-side, so this stays fully static — no Worker in the visitor
   * path, no change to the "no per-request compute" rule.
   */
  turnstileSiteKey?: string;
  /**
   * Optional Anthropic API key that turns on auto-generated image
   * descriptions + alt text at upload time (ROADMAP.md Mid-term "Image
   * captions/descriptions", 2026-07-29). When set, upload_image/add_image
   * call the Anthropic Messages API
   * (lib/describe-image.ts, plain fetch — Node and Worker both) once per
   * upload to generate a search-library `description` and accessibility
   * `altText`, stored in the entry's index.json under `images[filename]`.
   * When unset, the feature is silently off — no key, no calls, no cost —
   * exactly the same bring-your-own-key / opt-in-by-configuring posture as
   * web3formsAccessKey/turnstileSiteKey above (adopter supplies and pays
   * for their own key). This is deliberately NOT the "no standing cost, no
   * key" Cloudflare Workers AI binding idea from carapace-spec.md's demo
   * sandbox — it's the opposite: adopter-supplied and adopter-billed.
   * Unlike Web3Forms' public key, this is a real secret; it lives in the
   * git-tracked site single like the others, so treat the content repo's
   * access accordingly (the same posture every other value here already
   * implies).
   */
  imageDescriptionApiKey?: string;
}

/** No universal default makes sense for site identity the way DEFAULT_NAV's placeholder links do — every field genuinely has no value until an adopter (or their env vars) provides one. */
export const DEFAULT_SITE_CONFIG: SiteConfig = {};

/** Same shape as SiteConfig — every field is already optional, so a partial update needs no separate type. */
export type PartialSiteConfig = SiteConfig;

const HTTPS_URL_PATTERN = /^https:\/\/[\w\-./~!$&'()*+,;=:@%?#]+$/;

function assertValidHttpsUrl(value: unknown, context: string): asserts value is string {
  if (typeof value !== 'string' || !HTTPS_URL_PATTERN.test(value)) {
    throw new ContentValidationError(`${context} must be an https:// URL`);
  }
}

/**
 * Validates a partial site update — whatever's actually present, checked
 * against the shape above. Throws on any top-level key outside the
 * allowlist, same posture as assertValidNavUpdate/assertValidTokenUpdate.
 */
export function assertValidSiteUpdate(update: unknown): asserts update is PartialSiteConfig {
  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    throw new ContentValidationError('Site update must be an object');
  }
  const {
    siteName,
    siteUrl,
    description,
    sameAs,
    ogImage,
    aiCrawlerAllowlist,
    web3formsAccessKey,
    turnstileSiteKey,
    imageDescriptionApiKey,
    ...rest
  } = update as Record<string, unknown>;
  const unknown = Object.keys(rest);
  if (unknown.length > 0) {
    throw new ContentValidationError(
      `Unknown site field(s): ${unknown.join(', ')} — only siteName/siteUrl/description/sameAs/ogImage/aiCrawlerAllowlist/web3formsAccessKey/turnstileSiteKey/imageDescriptionApiKey exist`,
    );
  }
  if (siteName !== undefined && (typeof siteName !== 'string' || siteName.trim().length === 0)) {
    throw new ContentValidationError('siteName must be a non-empty string');
  }
  if (siteUrl !== undefined) assertValidHttpsUrl(siteUrl, 'siteUrl');
  if (description !== undefined && typeof description !== 'string') {
    throw new ContentValidationError('description must be a string');
  }
  if (sameAs !== undefined) {
    if (!Array.isArray(sameAs)) throw new ContentValidationError('sameAs must be an array of https:// URLs');
    sameAs.forEach((url, i) => assertValidHttpsUrl(url, `sameAs[${i}]`));
  }
  if (ogImage !== undefined) assertValidHttpsUrl(ogImage, 'ogImage');
  if (aiCrawlerAllowlist !== undefined) {
    if (!Array.isArray(aiCrawlerAllowlist) || aiCrawlerAllowlist.some((v) => typeof v !== 'string')) {
      throw new ContentValidationError('aiCrawlerAllowlist must be an array of strings');
    }
  }
  if (web3formsAccessKey !== undefined && (typeof web3formsAccessKey !== 'string' || web3formsAccessKey.trim().length === 0)) {
    throw new ContentValidationError('web3formsAccessKey must be a non-empty string');
  }
  if (turnstileSiteKey !== undefined && (typeof turnstileSiteKey !== 'string' || turnstileSiteKey.trim().length === 0)) {
    throw new ContentValidationError('turnstileSiteKey must be a non-empty string');
  }
  if (
    imageDescriptionApiKey !== undefined &&
    (typeof imageDescriptionApiKey !== 'string' || imageDescriptionApiKey.trim().length === 0)
  ) {
    throw new ContentValidationError('imageDescriptionApiKey must be a non-empty string');
  }
}

/** Resolves a stored partial (whatever's actually in site/site.json, possibly nothing at all) over the code-defined default. Every field stays optional here — the real fallback to env-sourced AdopterConfig values happens at the call site, not in this pure module. */
export function resolveSite(stored: PartialSiteConfig | null): SiteConfig {
  return stored ?? DEFAULT_SITE_CONFIG;
}

/** Same "store only the delta" reasoning as mergeTokenUpdate/mergeNavUpdate — an edit that only touches one field shouldn't rewrite the others back to disk unchanged. */
export function mergeSiteUpdate(stored: PartialSiteConfig | null, update: PartialSiteConfig): PartialSiteConfig {
  const merged: PartialSiteConfig = { ...(stored ?? {}) };
  for (const [key, value] of Object.entries(update)) {
    if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
  }
  return merged;
}
