import { component, nodes, type ResolvedAstroMarkdocConfig } from '@astrojs/markdoc/config';
import { registry } from '../registry/index.js';
import { markdocOwnTags, tagSchemas } from './schema.js';

/** `callout` renders with `components/Callout.astro`. A test checks every tag has its file. */
export const componentFile = (tag: string): string =>
  `${tag.charAt(0).toUpperCase()}${tag.slice(1)}.astro`;

/**
 * The Carapace preset for Markdoc: every block in the registry as a tag, each
 * rendered by its Astro component. `table` is the one Markdoc renders itself.
 *
 * ```js
 * // markdoc.config.mjs
 * import carapaceMarkdoc from '@carapace-cms/astro/markdoc';
 * export default { extends: [carapaceMarkdoc()] };
 * ```
 */
export default function carapaceMarkdoc(): ResolvedAstroMarkdocConfig {
  // Markdoc wraps a page in <article>. Leave `render` out, so the page's layout
  // owns the landmarks.
  const { render: _article, ...document } = nodes.document;

  return {
    nodes: { document },
    tags: Object.fromEntries(
      Object.entries(tagSchemas(registry)).map(([name, schema]) => [
        name,
        name in markdocOwnTags
          ? schema
          : { ...schema, render: component(`@carapace-cms/astro/components/${componentFile(name)}`) },
      ]),
    ),
  };
}
