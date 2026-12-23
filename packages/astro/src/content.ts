import { defineCollection } from 'astro/content/config';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/** Where pages live, from the site's root. Routing follows this folder. */
export const contentFolder = 'content';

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
    schema: ({ image }) =>
      z.strictObject({
        title: z.string(),
        description: z.string(),
        /** The title in search results and the browser tab, when it should differ from `title`. */
        seoTitle: z.string().optional(),
        /** The share image, a file next to the page. */
        image: image().optional(),
        date: z.coerce.date().optional(),
        updated: z.coerce.date().optional(),
        /** Shown in `dev`, left out of `build`. */
        draft: z.boolean().default(false),
        noindex: z.boolean().default(false),
      }),
  });
}
