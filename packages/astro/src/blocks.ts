import { frontmatterFields } from './frontmatter.js';
import { markdocOwnTags } from './markdoc/schema.js';
import { ownPrefix, type OwnBlocks } from './plugin.js';
import { registry } from './registry/index.js';

/** `callout` renders with `components/Callout.astro`. A test checks every tag has its file. */
export const componentFile = (tag: string): string => `${tag.charAt(0).toUpperCase()}${tag.slice(1)}.astro`;

/**
 * Carapace's own blocks, registered the way a plugin registers its blocks:
 * each registry entry with the component that renders it. `table` is the one
 * Markdoc renders itself. A plugin that registers one of these tags, or adds
 * one of these front matter fields, is a config error.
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
