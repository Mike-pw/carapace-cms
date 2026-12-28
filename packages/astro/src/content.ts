import { looseShape } from './lists.js';
import { defineCollection } from 'astro/content/config';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { contentFolder } from './folders.js';
import { frontmatterShape } from './frontmatter.js';
import { sharedSettings } from './settings.js';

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
export function pages() {
  const { fields, lists } = sharedSettings();
  return defineCollection({
    loader: glob({ pattern: '**/*.mdoc', base: `./${contentFolder}` }),
    schema: ({ image }) => z.strictObject({ ...looseShape(lists), ...frontmatterShape(image, fields) }),
  });
}
