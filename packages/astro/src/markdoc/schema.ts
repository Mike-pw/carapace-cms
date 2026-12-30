import type {
  Config,
  CustomAttributeTypeInterface,
  Node,
  Scalar,
  Schema,
  SchemaAttribute,
  ValidationError,
} from '@markdoc/markdoc';
import type { Registry, RegistryAttribute, RegistryEntry } from '../registry/index.js';
import { closestIcon, iconSetName, isIcon } from '../icons.js';
import { isSafeLink, isSafeUrl, linkRule, urlRule } from '../url.js';

/**
 * The registry's `url` type, as a Markdoc attribute type. Markdoc calls
 * `validate` when it checks a page and `transform` when it renders one.
 */
export class Url implements CustomAttributeTypeInterface {
  validate(value: unknown, _config: Config, name: string): ValidationError[] {
    if (typeof value === 'string' && isSafeUrl(value)) return [];
    return [
      {
        id: 'attribute-value-invalid',
        level: 'error',
        message: `Attribute '${name}' must be ${urlRule}. Got '${String(value)}' instead.`,
      },
    ];
  }

  /**
   * Markdoc doesn't validate a value that comes from a variable or a function,
   * such as `href=$link`. By now it has been filled in, so check it again.
   */
  transform(value: unknown): Scalar {
    // A tag without the attribute comes through as undefined, and stays that way.
    if (value === undefined || (typeof value === 'string' && isSafeUrl(value))) return value as string;
    throw new Error(`A link or source must be ${urlRule}. Got '${String(value)}' instead.`);
  }
}

/** The registry's `link` type: what `url` takes, and a phone number or an email address. */
export class Link implements CustomAttributeTypeInterface {
  validate(value: unknown, _config: Config, name: string): ValidationError[] {
    if (typeof value === 'string' && isSafeLink(value)) return [];
    return [
      {
        id: 'attribute-value-invalid',
        level: 'error',
        message: `Attribute '${name}' must be ${linkRule}. Got '${String(value)}' instead.`,
      },
    ];
  }

  /** As for `Url`: a value from a variable is checked here, once it is filled in. */
  transform(value: unknown): Scalar {
    if (value === undefined || (typeof value === 'string' && isSafeLink(value))) return value as string;
    throw new Error(`A link must be ${linkRule}. Got '${String(value)}' instead.`);
  }
}

const types = { string: String, number: Number, boolean: Boolean, url: Url, link: Link } as const;

function attribute(from: RegistryAttribute): SchemaAttribute {
  const schema: SchemaAttribute = {
    type: types[from.type],
    required: from.required,
    description: from.description,
  };
  // Markdoc types `matches` as strings but compares with `includes`, so numbers work.
  if (from.values) schema.matches = [...from.values] as string[];
  // A name, or the bare `true` that meant it before there were names. `false` is the same as leaving it out.
  if (from.alsoTrue !== undefined) {
    schema.type = [types[from.type], Boolean];
    schema.matches = [...(from.values ?? []), true, false] as unknown as string[];
  }
  if (from.default !== undefined) schema.default = from.default;
  return schema;
}

/** Markdoc accepts `class` and `id` on every tag. A block takes only what its entry declares. */
const everyTagTakes = ['class', 'id'];

/** Rules one attribute can't express, by tag. */
const rules: Record<string, (node: Node) => ValidationError[]> = {
  // Lucide has about 2,500 names, too many to list in an error, so say the nearest one.
  icon: ({ attributes: { name } }) =>
    typeof name === 'string' && !isIcon(name)
      ? [
          {
            id: 'attribute-value-invalid',
            level: 'error',
            message:
              `Attribute 'name' of icon must be a ${iconSetName} icon. Got '${name}' instead. ` +
              `Did you mean '${closestIcon(name)}'?`,
          },
        ]
      : [],
};

/**
 * Tags Markdoc builds itself, so they have no component. Markdoc turns the
 * lists inside `{% table %}` into rows and cells when it reads the page.
 */
export const markdocOwnTags: Readonly<Record<string, Schema>> = {
  table: { children: ['table'] },
};

/** The tags that sit inside a line of text. Every other tag goes on its own lines. */
export const inlineTags: readonly string[] = ['icon', 'badge', 'output'];

function tag(name: string, entry: RegistryEntry): Schema {
  return {
    ...markdocOwnTags[name],
    // `{% card %}text{% /card %}` on one line would put a block element inside a <p>.
    ...(inlineTags.includes(name) ? {} : { inline: false }),
    description: entry.description,
    attributes: Object.fromEntries(
      Object.entries(entry.attributes).map(([name, from]) => [name, attribute(from)]),
    ),
    selfClosing: entry.children === 'none',
    validate: (node: Node): ValidationError[] => [
      ...everyTagTakes
        .filter((attribute) => attribute in node.attributes && !Object.hasOwn(entry.attributes, attribute))
        .map((attribute): ValidationError => ({
          id: 'attribute-undefined',
          level: 'error',
          message: `Invalid attribute: '${attribute}'`,
        })),
      ...(rules[name]?.(node) ?? []),
    ],
  };
}

/**
 * One Markdoc tag schema per registry entry: what the tag may hold, and nothing
 * about how it renders. An unknown attribute, a value outside `values`, a
 * missing required attribute or an unsafe address is a validation error.
 */
export function tagSchemas(registry: Registry): Record<string, Schema> {
  return Object.fromEntries(Object.entries(registry).map(([name, entry]) => [name, tag(name, entry)]));
}
