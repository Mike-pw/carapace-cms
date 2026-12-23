import { component, nodes, type ResolvedAstroMarkdocConfig } from '@astrojs/markdoc/config';
import { sharedSettings } from '../settings.js';
import { tagSchemas } from './schema.js';

export { componentFile } from '../blocks.js';

/**
 * The Carapace preset for Markdoc: every block in the registry as a tag, each
 * rendered by its Astro component. `table` is the one Markdoc renders itself.
 * The blocks the site's plugins add are in it too: it reads them from
 * `carapace({ plugins })` in the Astro config.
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
  const { registry, components } = sharedSettings();

  return {
    nodes: { document },
    tags: Object.fromEntries(
      Object.entries(tagSchemas(registry)).map(([name, schema]) => {
        const file = components[name];
        return [name, file ? { ...schema, render: component(file) } : schema];
      }),
    ),
  };
}
