import { defineCollection } from 'astro/content/config';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { contentFolder } from './folders.js';
import { frontmatterShape } from './frontmatter.js';

export { contentFolder } from './folders.js';

/** The collection the injected route reads. A site must name it `pages`. */
export const collectionName = 'pages';

/**
 * The pages collection: every `.mdoc` file in `content/`, with the front
 * matter from SPEC.md ("Content model"). A field that isn't here fails the
 * build.
 *
 * ```ts
 * // src/content.config.ts
 * import { pages } from '@carapace-cms/astro/content';
 * export const collections = { pages: pages() };
 * ```
 */
export function pages() {
  return defineCollection({
    loader: glob({ pattern: '**/*.mdoc', base: `./${contentFolder}` }),
    schema: ({ image }) => z.strictObject(frontmatterShape(image)),
  });
}
