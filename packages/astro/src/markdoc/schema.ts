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
import { isSafeUrl, urlRule } from '../url.js';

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

const types = { string: String, number: Number, boolean: Boolean, url: Url } as const;

function attribute(from: RegistryAttribute): SchemaAttribute {
  const schema: SchemaAttribute = {
    type: types[from.type],
    required: from.required,
    description: from.description,
  };
  // Markdoc types `matches` as strings but compares with `includes`, so numbers work.
  if (from.values) schema.matches = [...from.values] as string[];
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
 * Until step 4 of the v0.1 plan (HANDOFF.md): `media` can't load a file next
 * to the page. It would build a broken image, so refuse it and say what works.
 * Step 4 resolves the file through Astro's image pipeline and removes this.
 */
const untilStep4: Record<string, (node: Node) => ValidationError[]> = {
  media: ({ attributes: { src } }) =>
    // An unsafe address already has its own error from the `url` type.
    typeof src === 'string' && isSafeUrl(src) && !src.startsWith('/') && !/^https?:/i.test(src)
      ? [
          {
            id: 'attribute-value-invalid',
            level: 'error',
            message:
              `Attribute 'src' of media can't be a file next to the page yet. Got '${src}'. ` +
              'Use ![alt](./file.png), or {% figure %} around it.',
          },
        ]
      : [],
};

function tag(name: string, entry: RegistryEntry): Schema {
  return {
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
      ...(untilStep4[name]?.(node) ?? []),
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
