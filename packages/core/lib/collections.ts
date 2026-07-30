import { ContentValidationError } from './content-validation.ts';

/**
 * User-registrable collections as data — the answer to "can an adopter add
 * a new page type at a new path without a developer" (2026-07-27). Same
 * "content, not code" treatment as tokens/nav, applied to the site's own
 * structure instead of its palette or top nav. Pure, transport-agnostic
 * (no git, no filesystem, no HTTP), same reasoning as tokens.ts/nav.ts:
 * importable unmodified by both the local fs-backed MCP server and the
 * Worker-hosted remote one.
 *
 * Deliberately narrower than the static schema-registry.ts collections
 * (blog, docs): every dynamic collection registered here is either
 * "post"-shaped (prose + the existing component vocabulary, its own flat
 * index page, category clustering, RSS inclusion — the default, and the
 * exact shape confirmed as the real need for comparisons) or "page"-shaped
 * (same prose/component vocabulary, but no index page, no category
 * clustering, excluded from RSS — the same `flat` treatment
 * schema-registry.ts's static `pages` collection gets, exposed here as a
 * per-collection choice instead of a hardcoded one, 2026-07-30). A dynamic
 * collection that turns out to need docs-style sidebar/TOC or its own
 * extra metadata fields is real, future, Engineer-reviewed work (adding it
 * to COLLECTION_SCHEMAS directly), not something this single tries to
 * anticipate.
 */

export interface DynamicCollection {
  name: string;
  displayName: string;
  /** Defaults to 'post' when omitted — every collection registered before this field existed keeps its exact current behavior. */
  shape?: 'post' | 'page';
}

export interface CollectionsSet {
  collections: DynamicCollection[];
}

export const DEFAULT_COLLECTIONS: CollectionsSet = { collections: [] };

/** Wholesale-replace shape, same posture as nav's PartialNavSet — an ordered list has no natural per-element merge key. */
export type PartialCollectionsSet = { collections?: DynamicCollection[] };

// Same lowercase-kebab convention as SLUG_PATTERN/schema-registry collection
// keys — this becomes a real URL segment (/<name>/), so it's held to the
// same rigor.
const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

function assertValidDynamicCollection(item: unknown, context: string, reservedNames: readonly string[]): asserts item is DynamicCollection {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    throw new ContentValidationError(`${context} must be an object with "name" and "displayName"`);
  }
  const { name, displayName, shape, ...rest } = item as Record<string, unknown>;
  const unknown = Object.keys(rest);
  if (unknown.length > 0) {
    throw new ContentValidationError(`${context} has unknown field(s): ${unknown.join(', ')} — only "name", "displayName", and "shape" exist`);
  }
  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) {
    throw new ContentValidationError(`${context}.name must be lowercase kebab-case (e.g. "resources") — this becomes a real URL segment`);
  }
  if (reservedNames.includes(name)) {
    throw new ContentValidationError(`${context}.name "${name}" is already a reserved or existing collection name — pick a different one`);
  }
  if (typeof displayName !== 'string' || displayName.trim().length === 0) {
    throw new ContentValidationError(`${context}.displayName must be a non-empty string`);
  }
  if (shape !== undefined && shape !== 'post' && shape !== 'page') {
    throw new ContentValidationError(`${context}.shape must be "post" or "page" (omit for the default, "post")`);
  }
}

/**
 * `reservedNames` is passed in, not hardcoded here — content-ops.ts/
 * content-ops-remote.ts supply the real, live set (every static
 * schema-registry.ts collection name, plus "tokens"/"nav"/"collections"
 * themselves), so this file never needs to know about those other
 * modules and can't drift from what's actually already taken.
 */
export function assertValidCollectionsUpdate(update: unknown, reservedNames: readonly string[]): asserts update is PartialCollectionsSet {
  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    throw new ContentValidationError('Collections update must be an object');
  }
  const { collections, ...rest } = update as Record<string, unknown>;
  const unknownTop = Object.keys(rest);
  if (unknownTop.length > 0) {
    throw new ContentValidationError(`Unknown field(s): ${unknownTop.join(', ')} — only "collections" exists`);
  }
  if (collections !== undefined) {
    if (!Array.isArray(collections)) throw new ContentValidationError('"collections" must be an array');
    const seen = new Set<string>();
    collections.forEach((item, i) => {
      assertValidDynamicCollection(item, `collections[${i}]`, reservedNames);
      if (seen.has(item.name)) throw new ContentValidationError(`Duplicate collection name "${item.name}"`);
      seen.add(item.name);
    });
  }
}

export function resolveCollections(stored: PartialCollectionsSet | null): CollectionsSet {
  if (!stored) return DEFAULT_COLLECTIONS;
  return { collections: stored.collections ?? DEFAULT_COLLECTIONS.collections };
}

/** Same "store only the delta" reasoning as mergeNavUpdate/mergeTokenUpdate. */
export function mergeCollectionsUpdate(stored: PartialCollectionsSet | null, update: PartialCollectionsSet): PartialCollectionsSet {
  return {
    ...(update.collections !== undefined
      ? { collections: update.collections }
      : stored?.collections !== undefined
        ? { collections: stored.collections }
        : {}),
  };
}
