import type { DrawnForm } from '../form-fields.js';
import type { DrawnBusiness } from '../site.js';

/**
 * The value types an attribute can hold. `url` is a string checked as an address: a site path, a
 * relative path or http(s). `link` is for an attribute a visitor follows: it also takes `tel:` and `mailto:`.
 */
export type AttributeType = 'string' | 'number' | 'boolean' | 'url' | 'link';

export type AttributeValue = string | number | boolean;

/** The groups the blocks are listed under, by what kind of thing each is. */
export type BlockGroup = 'layout' | 'input' | 'text' | 'media' | 'data' | 'social';

export interface RegistryAttribute {
  type: AttributeType;
  /** What it does, in one line, for the generated docs. */
  description: string;
  required: boolean;
  /** The only values accepted. Leave out when any value of the type is fine. */
  values?: readonly AttributeValue[];
  /** Used when the author leaves the attribute out. */
  default?: AttributeValue;
  /** One of `values` that a bare `true` also means, for an option that was on or off before it had names. `false` is then the same as leaving it out. */
  alsoTrue?: string;
}

/** What a block's Markdown form may read besides its own attributes and content. */
export interface MarkdownSite {
  /** The site's forms as they are drawn, by name. */
  forms: Readonly<Record<string, DrawnForm>>;
  /** The business's details as the `business` block draws them, when `content/site.json` has any. */
  business?: DrawnBusiness;
  /** What a `collection` block with these attributes reads as: the entries of one of the site's collections, in the order asked for. */
  entries?: (attributes: Readonly<Record<string, AttributeValue | undefined>>) => string;
  /** The site's language, for a number an `output` shows. English when left out. */
  lang?: string;
  /**
   * The address on the built site of the picture a page shows for a file its source names, such as `./workshop.jpg`.
   * Nothing when the page shows no such picture, and the copy then writes the picture's words alone. Left out, a
   * picture is written as the source has it.
   */
  picture?: (src: string) => string | undefined;
  /** The site's own words for what Carapace writes by itself, by the names in `words.ts`. English for any left out. */
  words?: Readonly<Record<string, string>>;
}

/**
 * One block. The Markdoc schema, the validator, the agent docs and the preview
 * gallery are all generated from this, so they can't disagree.
 */
export interface RegistryEntry {
  /** What the block is, in one line. */
  description: string;
  /** When to pick this block over the others. Written for an agent choosing. */
  useWhen: string;
  attributes: Readonly<Record<string, RegistryAttribute>>;
  /** `flow`: Markdown and other blocks. `none`: self-closing. */
  children: 'flow' | 'none';
  /** Markdoc in canonical form, using only declared tags and attributes. */
  example: string;
  /**
   * How the block reads as plain Markdown, for the `.md` copy of a page.
   * `attributes` has defaults applied. `children` holds one Markdown string per
   * direct child, so a grid can tell its items apart. A table's children are
   * its rows, with one line per cell.
   */
  markdown: (
    attributes: Readonly<Record<string, AttributeValue | undefined>>,
    children: readonly string[],
    /** What the site's settings hold that a block draws from, so the copy can say what the page shows. */
    site?: MarkdownSite,
  ) => string;
  /**
   * The script every use of the block brings, by the name of its file in the package's `src/`, or null.
   * A block is whole without it: the script adds to HTML that already works. A script that only one option
   * brings (a form's fallback, a gallery's `lightbox`) is not named here, since the block's example has none.
   */
  behaviour: string | null;
  /**
   * Which group the block is listed under. Every block of Carapace's has one. A site's own
   * block may name one, and is listed under the site's own when it doesn't.
   */
  group?: BlockGroup;
  /**
   * Set on an old name only: what to write instead, as the check's fix line. The block still renders as it
   * did, each use is a warning, and no guide, list or preview shows it. The old names go in 1.0.
   */
  replacedBy?: string;
}

export type Registry = Readonly<Record<string, RegistryEntry>>;
