import packageJson from '../package.json' with { type: 'json' };
// import type erases fully at compile time — zero runtime import, so this
// stays safe even though lib/posts.ts itself has a real fs dependency
// (unlike the earlier draftBranchName bug, which was a *value* import).
import type { EntryMetadata } from './posts.ts';
import {
  COLOR_TOKEN_NAMES,
  LENGTH_TOKEN_NAMES,
  DURATION_TOKEN_NAMES,
  EASING_TOKEN_NAMES,
  OPACITY_TOKEN_NAMES,
  RADIUS_TOKEN_NAMES,
  BORDER_WIDTH_TOKEN_NAMES,
  SHADOW_TOKEN_NAMES,
  FONT_SIZE_TOKEN_NAMES,
  LINE_HEIGHT_TOKEN_NAMES,
  FONT_WEIGHT_TOKEN_NAMES,
  LETTER_SPACING_TOKEN_NAMES,
} from './tokens.ts';
import { DEFAULT_NAV, type NavSet } from './nav.ts';
import { DEFAULT_COLLECTIONS, type DynamicCollection } from './collections.ts';
import { DEFAULT_SITE_CONFIG } from './site.ts';
import { DEFAULT_TAXONOMIES } from './taxonomies.ts';

/**
 * Per-collection metadata schema — extra allowed fields beyond the base
 * BaseEntryMetadata (title, date), each with an optional server-side
 * default applied at create time (spec §10 item 11). Deliberately the seed
 * of item 13's generic-tools introspection (`describe_collections`): this
 * is already the one place that knows what fields a collection has, so
 * that tool reads straight from here rather than a second, parallel list.
 *
 * A plain data import (`package.json` with a JSON import assertion), not
 * `fs.readFileSync` — resolved and inlined at build time by both Node and
 * a Workers bundler, so this file stays portable to a future Worker
 * context without needing to think about it again (the same "which files
 * secretly need a filesystem" question that cost real time earlier this
 * project's history, answered here by construction instead of by habit).
 */

export interface FieldSchema {
  name: string;
  /** Server-side default, applied only when the field isn't already present at create time — never overwrites an author-supplied value. */
  default?: () => string;
}

export interface CollectionSchema {
  fields: FieldSchema[];
  /**
   * "post" (blog-shaped: flat list, own index page, optional category
   * clustering, no sidebar/TOC) or "docs" (sidebar nav, right-hand TOC,
   * versioning, prev/next). Real, deliberate two-shape split rather than
   * a full per-collection layout-toggle system: everything actually
   * asked for so far (a `comparisons` collection at 2026-07-26) is
   * "prose in the existing component vocabulary, just a different URL
   * prefix" — genuinely post-shaped, not something needing its own
   * sidebar/TOC combination. Toggling those independently per collection
   * is real future work (ROADMAP.md), not attempted here until a real
   * collection actually needs a shape neither of these two covers.
   *
   * "page" (ROADMAP.md Long-term item 3, 2026-07-29): flat, standalone
   * entries with no index page and no category clustering — the cheapest
   * possible v1 for marketing/about-style pages. Rides the exact same
   * entries infrastructure as post/docs (lib/posts.ts, create/edit/delete
   * tools); the only thing that changes per-shape is which of build.ts's
   * rendering passes a collection participates in.
   */
  shape: 'post' | 'docs' | 'page';
  /** Plural, capitalized — index page heading/title and category-cluster page headings. */
  displayName: string;
}

export const COLLECTION_SCHEMAS: Record<string, CollectionSchema> = {
  blog: {
    shape: 'post',
    displayName: 'Blog',
    fields: [
      // No default — category is an editorial decision (which cluster this
      // post belongs to), not something to guess at. Renamed from "pillar"
      // 2026-07-26; lib/posts.ts::readPost still reads the legacy key off
      // disk as a fallback for posts published before the rename.
      { name: 'category' },
      { name: 'source', default: () => 'ai-drafted' },
    ],
  },
  docs: {
    shape: 'docs',
    displayName: 'Docs',
    fields: [
      { name: 'docs_version', default: () => packageJson.version },
      // order/section drive sidebar nav and next/previous — no default,
      // since "which section" and "what position" are real authoring
      // decisions the schema can't infer.
      { name: 'order' },
      { name: 'section' },
    ],
  },
  comparisons: {
    shape: 'post',
    displayName: 'Comparisons',
    fields: [{ name: 'category' }, { name: 'source', default: () => 'ai-drafted' }],
  },
  pages: {
    shape: 'page',
    displayName: 'Pages',
    fields: [],
  },
};

/** Every registered collection name of a given shape — what build.ts's generalized rendering loops iterate over. */
export function collectionNamesOfShape(shape: CollectionSchema['shape']): string[] {
  return Object.entries(COLLECTION_SCHEMAS)
    .filter(([, schema]) => schema.shape === shape)
    .map(([name]) => name);
}

/** Every registered "post"-shaped collection's name — what build.ts's generalized rendering loop iterates over. */
export function postShapedCollectionNames(): string[] {
  return collectionNamesOfShape('post');
}

/**
 * Fills in server-side defaults for any schema field not already present
 * in the supplied metadata — called once, at create time
 * (content-ops.ts/content-ops-remote.ts::createPost), never at edit time
 * (an edit shouldn't silently reintroduce a default over a field the
 * author deliberately cleared).
 */
export function applySchemaDefaults(collection: string, metadata: EntryMetadata): EntryMetadata {
  const schema = COLLECTION_SCHEMAS[collection];
  if (!schema) return metadata;

  const result: Record<string, unknown> = { ...metadata };
  for (const field of schema.fields) {
    if (result[field.name] === undefined && field.default) {
      result[field.name] = field.default();
    }
  }
  return result as unknown as EntryMetadata;
}

export interface CollectionDescription {
  /** "entries" = a list of many independent posts (blog/docs); "single" = exactly one fixed record (tokens, nav — see each one's own module docstring for why it's modeled this way). */
  kind: 'entries' | 'single';
  baseFields?: string[];
  extraFields?: { name: string; default?: string }[];
  /** Entries-kind only, optional — a short, collection-specific caveat worth surfacing before create_entry/update_single, e.g. a URL-structure gotcha. Omitted when there's nothing worth flagging. */
  note?: string;
  colorTokens?: string[];
  lengthTokens?: string[];
  durationTokens?: string[];
  easingTokens?: string[];
  opacityTokens?: string[];
  radiusTokens?: string[];
  borderWidthTokens?: string[];
  shadowTokens?: string[];
  fontSizeTokens?: string[];
  lineHeightTokens?: string[];
  fontWeightTokens?: string[];
  letterSpacingTokens?: string[];
  /** nav single only — the default shape (items/cta), a worked example before calling update_single (name: "nav"). read_single (name: "nav") is what returns the live, currently-stored value. */
  navShape?: NavSet;
  /** collections single only — a worked example before calling update_single (name: "collections"). read_single (name: "collections") returns the live, currently-registered list. */
  collectionsShape?: { collections: { name: string; displayName: string }[] };
  /** site single only — every field optional and empty by default (no universal default makes sense for site identity); read_single (name: "site") returns the live, currently-stored value, still falling back to env-sourced config for anything never overridden. */
  /** ogImage here is an absolute URL, unlike entry-level seoMetadata.ogImage's bare filename — no per-entry directory exists for this single's own upload. */
  siteShape?: {
    siteName?: string;
    siteUrl?: string;
    description?: string;
    sameAs?: string[];
    ogImage?: string;
    aiCrawlerAllowlist?: string[];
    web3formsAccessKey?: string;
    turnstileSiteKey?: string;
  };
  /** permissions single only (remote MCP server) — the built-in role names (writer/editor/designer/dev); their real tool lists are computed from the live tool registry (workers/mcp-remote/tools.ts::builtinPermissionSets), not knowable from this pure module, so read_permissions is the source of truth for what each currently grants. */
  permissionsShape?: { builtinRoles: string[] };
  /** taxonomies single only — empty by default (no built-in taxonomies; category/tags stay their own hardcoded mechanisms). describe_taxonomies (a separate tool, not this one) is the real discoverability surface — it also shows live values-in-use per registered taxonomy, which this static shape can't. */
  taxonomiesShape?: { taxonomies: unknown[] };
}

/**
 * The MCP introspection surface for spec §10 item 13 (`describe_collections`)
 * — every collection this server actually has, described from the same
 * single source of truth that already governs its behavior
 * (COLLECTION_SCHEMAS for post-shaped collections, lib/tokens.ts's own
 * registry for the tokens single), never a second, separately
 * maintained list that could drift from what create_entry/update_single
 * actually accept. Field defaults are called here (not just noted as
 * "has one") so a caller sees the real value a create-time default would
 * produce, e.g. docs_version's real current package version.
 *
 * `dynamicCollections` (lib/collections.ts, 2026-07-27) is passed in, not
 * read here — this file stays pure/sync (no git, no filesystem, no HTTP),
 * so each caller (mcp-server/tools.ts, workers/mcp-remote/tools.ts) reads
 * its own live collections.json first and supplies the result, same
 * reasoning DEFAULT_NAV above is a code default rather than the live
 * stored value (read_single with name: "nav"/"collections" is what
 * returns that).
 */
export function describeCollections(dynamicCollections: DynamicCollection[] = []): Record<string, CollectionDescription> {
  const entries: Record<string, CollectionDescription> = {};
  // draft/archived (2026-07-30 field feedback): real, universal
  // EntryMetadata fields on every collection — draft excludes an entry
  // from production builds until ready; archived is the "soft delete"
  // (excluded from production builds too, but the file/git history stays
  // fully intact and recoverable — see restore_entry). Neither was
  // showing up here before, so an agent had no way to discover either
  // existed short of stumbling on them elsewhere.
  const BASE_FIELDS = ['title', 'date', 'excerpt', 'featuredImage', 'seoMetadata', 'taxonomyValues', 'draft', 'archived'];
  for (const [name, schema] of Object.entries(COLLECTION_SCHEMAS)) {
    entries[name] = {
      kind: 'entries',
      baseFields: BASE_FIELDS,
      extraFields: schema.fields.map((field) => ({
        name: field.name,
        ...(field.default ? { default: field.default() } : {}),
      })),
      ...(schema.shape === 'page'
        ? {
            note:
              'Every entry here is grouped under this collection\'s own URL prefix (e.g. "/pages/<slug>/"), not the site root. For a single standalone root-level page (e.g. "/pricing/"), register your own page-shaped collection via update_single (name: "collections") instead — e.g. { name: "pricing", shape: "page" } — its own name becomes the URL prefix directly.',
          }
        : {}),
    };
  }
  for (const dc of dynamicCollections) {
    entries[dc.name] = { kind: 'entries', baseFields: BASE_FIELDS, extraFields: [] };
  }
  entries.tokens = {
    kind: 'single',
    colorTokens: COLOR_TOKEN_NAMES,
    lengthTokens: LENGTH_TOKEN_NAMES,
    durationTokens: DURATION_TOKEN_NAMES,
    easingTokens: EASING_TOKEN_NAMES,
    opacityTokens: OPACITY_TOKEN_NAMES,
    radiusTokens: RADIUS_TOKEN_NAMES,
    borderWidthTokens: BORDER_WIDTH_TOKEN_NAMES,
    shadowTokens: SHADOW_TOKEN_NAMES,
    fontSizeTokens: FONT_SIZE_TOKEN_NAMES,
    lineHeightTokens: LINE_HEIGHT_TOKEN_NAMES,
    fontWeightTokens: FONT_WEIGHT_TOKEN_NAMES,
    letterSpacingTokens: LETTER_SPACING_TOKEN_NAMES,
  };
  entries.nav = { kind: 'single', navShape: DEFAULT_NAV };
  entries.collections = { kind: 'single', collectionsShape: DEFAULT_COLLECTIONS };
  entries.site = { kind: 'single', siteShape: DEFAULT_SITE_CONFIG };
  entries.permissions = { kind: 'single', permissionsShape: { builtinRoles: ['writer', 'editor', 'designer', 'dev'] } };
  entries.taxonomies = { kind: 'single', taxonomiesShape: DEFAULT_TAXONOMIES };
  return entries;
}
