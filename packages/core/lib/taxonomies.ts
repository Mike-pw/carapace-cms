import { ContentValidationError } from './content-validation.ts';

/**
 * User-registrable taxonomies as data (ROADMAP.md mid-term item,
 * generalized 2026-07-27) — the answer to "can an adopter define their own
 * relation mechanism (like category) without a developer." Same
 * "content, not code" treatment as collections.ts, one level up: where
 * collections.ts lets an adopter register a whole new page type,
 * taxonomies.ts lets them register a whole new *classification* — a name,
 * which collection(s) it applies to, whether an entry can carry one value
 * or several, and whether values are a fixed enum or free-form.
 *
 * `category` (lib/schema-registry.ts, lib/posts.ts) and `tags` (lib/
 * posts.ts's own EntryMetadata field) are NOT migrated into this registry
 * — they stay exactly as they are today, their own hardcoded mechanisms.
 * Folding them in would be a real, silent data-shape migration for every
 * existing entry; this registry is additive, for taxonomies an adopter
 * defines from here on. A future pass could formalize category/tags as
 * built-in taxonomy entries once the registry itself has proven out.
 *
 * Values live on the entry itself as `EntryMetadata.taxonomyValues`
 * (lib/posts.ts) — a flat `Record<taxonomy name, string | string[]>`,
 * unvalidated pass-through against the real registry at write time (same
 * "trust the caller" precedent as tags/featuredImage/seoMetadata.ogImage)
 * — full registry-driven write-time enforcement (right collection, right
 * cardinality, right vocabulary) is real future work, not attempted here;
 * describe_taxonomies is what makes the registry's rules visible to a
 * calling model so it can self-enforce them instead.
 *
 * Pure, transport-agnostic (no git, no filesystem, no HTTP) — same
 * requirement as collections.ts/nav.ts/tokens.ts: importable unmodified
 * by both the local fs-backed MCP server and the Worker-hosted remote one.
 */

export interface Taxonomy {
  /** kebab-case identifier — also the key used in an entry's `taxonomyValues`. */
  name: string;
  displayName: string;
  /** Which collection(s) this applies to, e.g. ["blog", "comparisons"]. */
  collections: string[];
  /** "single" — an entry carries at most one value (like category today). "multi" — an entry can carry several (like tags today). */
  cardinality: 'single' | 'multi';
  /** A fixed, closed list of allowed values. Omitted means free-form (like tags today) — any string an author supplies is valid. */
  vocabulary?: string[];
}

export interface TaxonomiesSet {
  taxonomies: Taxonomy[];
}

export const DEFAULT_TAXONOMIES: TaxonomiesSet = { taxonomies: [] };

/** Wholesale-replace shape, same posture as collections'/nav's own partials — an ordered list has no natural per-element merge key. */
export type PartialTaxonomiesSet = { taxonomies?: Taxonomy[] };

// Same lowercase-kebab convention as collections.ts's NAME_PATTERN — this
// becomes a real metadata key (taxonomyValues[name]), held to the same rigor.
const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

function assertValidTaxonomy(item: unknown, context: string, reservedNames: readonly string[]): asserts item is Taxonomy {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    throw new ContentValidationError(`${context} must be an object`);
  }
  const { name, displayName, collections, cardinality, vocabulary, ...rest } = item as Record<string, unknown>;
  const unknown = Object.keys(rest);
  if (unknown.length > 0) {
    throw new ContentValidationError(`${context} has unknown field(s): ${unknown.join(', ')} — only name/displayName/collections/cardinality/vocabulary exist`);
  }
  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) {
    throw new ContentValidationError(`${context}.name must be lowercase kebab-case (e.g. "content-type")`);
  }
  if (reservedNames.includes(name)) {
    throw new ContentValidationError(`${context}.name "${name}" collides with an existing base field (e.g. "tags", "category") — pick a different name`);
  }
  if (typeof displayName !== 'string' || displayName.trim().length === 0) {
    throw new ContentValidationError(`${context}.displayName must be a non-empty string`);
  }
  if (!Array.isArray(collections) || collections.length === 0 || collections.some((c) => typeof c !== 'string')) {
    throw new ContentValidationError(`${context}.collections must be a non-empty array of collection name strings`);
  }
  if (cardinality !== 'single' && cardinality !== 'multi') {
    throw new ContentValidationError(`${context}.cardinality must be "single" or "multi"`);
  }
  if (vocabulary !== undefined) {
    if (!Array.isArray(vocabulary) || vocabulary.length === 0 || vocabulary.some((v) => typeof v !== 'string')) {
      throw new ContentValidationError(`${context}.vocabulary must be a non-empty array of strings, or omitted entirely for free-form values`);
    }
  }
}

/**
 * `reservedNames` is passed in, not hardcoded here — content-ops.ts/
 * content-ops-remote.ts supply the real, live set (today just "tags" and
 * "category", the two existing hardcoded relation mechanisms a taxonomy
 * name would otherwise silently shadow), same reasoning as
 * assertValidCollectionsUpdate's own reservedNames parameter.
 */
export function assertValidTaxonomiesUpdate(update: unknown, reservedNames: readonly string[]): asserts update is PartialTaxonomiesSet {
  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    throw new ContentValidationError('Taxonomies update must be an object');
  }
  const { taxonomies, ...rest } = update as Record<string, unknown>;
  const unknownTop = Object.keys(rest);
  if (unknownTop.length > 0) {
    throw new ContentValidationError(`Unknown field(s): ${unknownTop.join(', ')} — only "taxonomies" exists`);
  }
  if (taxonomies !== undefined) {
    if (!Array.isArray(taxonomies)) throw new ContentValidationError('"taxonomies" must be an array');
    const seen = new Set<string>();
    taxonomies.forEach((item, i) => {
      assertValidTaxonomy(item, `taxonomies[${i}]`, reservedNames);
      if (seen.has(item.name)) throw new ContentValidationError(`Duplicate taxonomy name "${item.name}"`);
      seen.add(item.name);
    });
  }
}

export function resolveTaxonomies(stored: PartialTaxonomiesSet | null): TaxonomiesSet {
  if (!stored) return DEFAULT_TAXONOMIES;
  return { taxonomies: stored.taxonomies ?? DEFAULT_TAXONOMIES.taxonomies };
}

/** Same "store only the delta" reasoning as mergeCollectionsUpdate. */
export function mergeTaxonomiesUpdate(stored: PartialTaxonomiesSet | null, update: PartialTaxonomiesSet): PartialTaxonomiesSet {
  return {
    ...(update.taxonomies !== undefined
      ? { taxonomies: update.taxonomies }
      : stored?.taxonomies !== undefined
        ? { taxonomies: stored.taxonomies }
        : {}),
  };
}
