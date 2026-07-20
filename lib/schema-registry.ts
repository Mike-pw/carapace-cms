import packageJson from '../package.json' with { type: 'json' };
// import type erases fully at compile time — zero runtime import, so this
// stays safe even though lib/posts.ts itself has a real fs dependency
// (unlike the earlier draftBranchName bug, which was a *value* import).
import type { PostFrontmatter } from './posts.ts';

/**
 * Per-collection frontmatter schema — extra allowed fields beyond the base
 * EntryFrontmatter (title, date), each with an optional server-side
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
}

export const COLLECTION_SCHEMAS: Record<string, CollectionSchema> = {
  blog: {
    fields: [
      // No default — pillar is an editorial decision (which cluster this
      // post belongs to), not something to guess at.
      { name: 'pillar' },
      { name: 'source', default: () => 'ai-drafted' },
    ],
  },
  docs: {
    fields: [
      { name: 'docs_version', default: () => packageJson.version },
      // order/section drive sidebar nav and next/previous — no default,
      // since "which section" and "what position" are real authoring
      // decisions the schema can't infer.
      { name: 'order' },
      { name: 'section' },
    ],
  },
};

/**
 * Fills in server-side defaults for any schema field not already present
 * in the supplied frontmatter — called once, at create time
 * (content-ops.ts/content-ops-remote.ts::createPost), never at edit time
 * (an edit shouldn't silently reintroduce a default over a field the
 * author deliberately cleared).
 */
export function applySchemaDefaults(collection: string, frontmatter: PostFrontmatter): PostFrontmatter {
  const schema = COLLECTION_SCHEMAS[collection];
  if (!schema) return frontmatter;

  const result: Record<string, unknown> = { ...frontmatter };
  for (const field of schema.fields) {
    if (result[field.name] === undefined && field.default) {
      result[field.name] = field.default();
    }
  }
  return result as unknown as PostFrontmatter;
}
