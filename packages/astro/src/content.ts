import { looseShape } from './lists.js';
import { defineCollection } from 'astro/content/config';
import { glob, type Loader } from 'astro/loaders';
import { z } from 'astro/zod';
import { contentFolder } from './folders.js';
import { frontmatterShape } from './frontmatter.js';
import { sharedSettings } from './settings.js';
import { isUnderscore } from './template.js';

export { contentFolder } from './folders.js';

/** The collection the injected route reads. A site must name it `pages`. */
export const collectionName = 'pages';

/**
 * The pages collection: every `.mdoc` file in `content/`, with the front
 * matter from SPEC.md ("Content model"), and the fields the site's plugins
 * add. A field that isn't here fails the build.
 *
 * ```ts
 * // src/content.config.ts
 * import { pages } from '@carapace-cms/astro/content';
 * export const collections = { pages: pages() };
 * ```
 */
/**
 * A collection's template is loaded with the pages, so the route can draw an
 * entry through it. Its metadata is its own (a shape, and nothing a page
 * needs), so it is not held to the pages' fields here. `carapace check` reads
 * it, and nothing lists it as a page.
 */
function withTemplates(inner: Loader): Loader {
  return {
    ...inner,
    load: (context) =>
      inner.load({
        ...context,
        parseData: (props) => (isUnderscore(props.id) ? Promise.resolve(props.data as never) : context.parseData(props)),
      }),
  };
}

export function pages() {
  const { fields, lists } = sharedSettings();
  return defineCollection({
    loader: withTemplates(glob({ pattern: '**/*.mdoc', base: `./${contentFolder}` })),
    schema: ({ image }) => z.strictObject({ ...looseShape(lists), ...frontmatterShape(image, fields) }),
  });
}
