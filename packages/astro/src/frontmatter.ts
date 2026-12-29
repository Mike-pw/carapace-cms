import { z } from 'astro/zod';
import type { Field } from './plugin.js';
import { isSafeUrl, urlRule } from './url.js';

/**
 * A page's metadata: the fields between the two `---` lines at the top of the
 * file. Markdown tools call it front matter, and the code keeps that name. The
 * docs and the check's messages say "metadata", the plainer word.
 *
 * Every metadata field, with a line that shows how to write it. `check`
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
  shape: { kind: 'one of: landing, article, docs', example: 'shape: article' },
  order: { kind: 'a number', example: 'order: 2' },
  sectionLinks: { kind: 'true or false', example: 'sectionLinks: true' },
} as const;

/** The shapes a page can pick: a landing page with wide blocks, an article with a list of its sections, docs with its folder's menu. */
export const shapes = ['landing', 'article', 'docs'] as const;
export type Shape = (typeof shapes)[number];

export type FrontmatterField = keyof typeof frontmatterFields;

const kinds: Record<Field['type'], string> = {
  string: 'text',
  number: 'a number',
  boolean: 'true or false',
  date: 'a date',
  url: urlRule,
};

/**
 * Every field a site's pages can have: Carapace's own, and the ones its
 * plugins add. `kind` finishes the sentence "must be ...".
 */
export function allFields(added: Readonly<Record<string, Field>> = {}): Record<string, { kind: string; example: string }> {
  return {
    ...frontmatterFields,
    ...Object.fromEntries(
      Object.entries(added).map(([name, { type, values, example }]) => [
        name,
        { kind: values ? `one of: ${values.join(', ')}` : kinds[type], example },
      ]),
    ),
  };
}

/** A plugin's field as the schema's type. A field is optional unless it says `required`. */
function typeOf({ type, values, required }: Field): z.ZodType {
  const types: Record<Field['type'], () => z.ZodType> = {
    string: () => z.string(),
    number: () => z.number(),
    boolean: () => z.boolean(),
    date: () => z.coerce.date(),
    url: () => z.string().refine(isSafeUrl),
  };
  const value = values ? z.literal([...values]) : types[type]();
  return required ? value : value.optional();
}

/**
 * The metadata of a page, from SPEC.md ("Content model"), as the fields of
 * a strict object: a field that isn't here is refused. The build passes
 * Astro's `image()`, which also finds the file. `check` passes plain text.
 * `added` holds the fields the site's plugins add.
 */
export function frontmatterShape<Image extends z.ZodType>(image: () => Image, added: Readonly<Record<string, Field>> = {}) {
  return {
    ...Object.fromEntries(Object.entries(added).map(([name, field]) => [name, typeOf(field)])),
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
    /** How the page is laid out. With none it is a column of text. */
    shape: z.literal([...shapes]).optional(),
    /** Where the page comes in its folder's menu, on a docs page. Low numbers first. */
    order: z.number().optional(),
    /** Whether each section's heading has a link to itself. Left out, an article and a docs page have them and no other page does. */
    sectionLinks: z.boolean().optional(),
  };
}
