import { frontmatterFields } from './frontmatter.js';
import { markdocOwnTags } from './markdoc/schema.js';
import { ownPrefix, type OwnBlocks } from './plugin.js';
import { registry, renamedTags } from './registry/index.js';

/** `callout` renders with `components/Callout.astro`. An old name for the same block renders with the new one's. A test checks every tag has its file. */
export const componentFile = (tag: string): string => {
  const name = renamedTags[tag] ?? tag;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}.astro`;
};

/**
 * Carapace's own blocks, registered the way a plugin registers its blocks:
 * each registry entry with the component that renders it. `table` is the one
 * Markdoc renders itself. A plugin that registers one of these tags, or adds
 * one of these metadata fields, is a config error.
 */
export const ownBlocks: { name: string; blocks: OwnBlocks; fields: readonly string[] } = {
  name: `${ownPrefix}blocks`,
  blocks: Object.fromEntries(
    Object.entries(registry).map(([tag, entry]) => [
      tag,
      tag in markdocOwnTags ? entry : { ...entry, component: `@carapace-cms/astro/components/${componentFile(tag)}` },
    ]),
  ),
  fields: Object.keys(frontmatterFields),
};
