import { z } from 'astro/zod';

/**
 * Every front matter field, with a line that shows how to write it. `check`
 * puts the line in its fix, so an agent can paste it.
 */
export const frontmatterFields = {
  title: { kind: 'text', example: 'title: Opening hours' },
  description: { kind: 'text', example: 'description: When the shop is open, and when it is closed.' },
  seoTitle: { kind: 'text', example: 'seoTitle: Opening hours for the Mill Road shop' },
  image: { kind: 'a file next to the page', example: 'image: ./share.png' },
  date: { kind: 'a date', example: 'date: 2026-07-10' },
  updated: { kind: 'a date', example: 'updated: 2026-07-10' },
  draft: { kind: 'true or false', example: 'draft: true' },
  noindex: { kind: 'true or false', example: 'noindex: true' },
} as const;

export type FrontmatterField = keyof typeof frontmatterFields;

/**
 * The front matter of a page, from SPEC.md ("Content model"), as the fields of
 * a strict object: a field that isn't here is refused. The build passes
 * Astro's `image()`, which also finds the file. `check` passes plain text.
 */
export function frontmatterShape<Image extends z.ZodType>(image: () => Image) {
  return {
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
  };
}
