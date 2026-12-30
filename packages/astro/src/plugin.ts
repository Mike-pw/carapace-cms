import type { Problem } from './check/page.js';
import { blockGroups } from './registry/index.js';
import type { Registry, RegistryEntry } from './registry/types.js';
import { bodyTag } from './template.js';

/** The value types a metadata field can hold. `url` is text checked as a link, and `date` is a day such as 2026-07-10. */
export type FieldType = 'string' | 'number' | 'boolean' | 'date' | 'url';

/** One metadata field a plugin adds. The build's schema, the check and its fix line all come from this. */
export interface Field {
  type: FieldType;
  /** What it is for, in one line, for the generated docs. */
  description: string;
  /** True when every page has to set it. Left out, the field is optional. */
  required?: boolean;
  /** The only values accepted. Leave out when any value of the type is fine. */
  values?: readonly (string | number)[];
  /** The line as an author writes it, such as `owner: Dana`. `check` puts it in its fix. */
  example: string;
}

/** One block a plugin adds: its registry entry, and the Astro component that renders it. */
export interface Block extends Omit<RegistryEntry, 'replacedBy'> {
  /**
   * The `.astro` file that renders the block: a path from the site's root
   * (`./src/blocks/Tabs.astro`) or a file in a package (`my-plugin/Tabs.astro`).
   * It gets the block's attributes as props and its content as the slot.
   */
  component: string;
}

/** One page in `content/`, as a check sees it. */
export interface SitePage {
  /** The file, from the site's root, with forward slashes: `content/about.mdoc`. */
  file: string;
  /** The whole file, metadata included. */
  source: string;
  /** The metadata, read as YAML. Empty when the page has none, or it can't be read. */
  data: Readonly<Record<string, unknown>>;
}

/** One built page, as a check sees it. */
export interface BuiltPage {
  /** The file, from the output folder, with forward slashes: `about/index.html`. */
  file: string;
  /** The page's address: `/about/`. */
  address: string;
  /** The page's HTML, read from the file when asked for. */
  readonly html: string;
}

/** What a plugin's `check` gets. */
export interface Site {
  /** The site's folder. */
  root: string;
  /** Every block the site has: Carapace's own, and the ones its plugins add. */
  registry: Registry;
  /** Every page in `content/`. */
  pages: readonly SitePage[];
  /**
   * The built site, after a build. Before the build it is undefined. Pages on
   * the legacy list are left out: they are outside the rules.
   */
  built?: {
    /** The folder the site was built into. */
    dir: string;
    /** The site's base path, such as `/` or `/docs/`. */
    base: string;
    pages: readonly BuiltPage[];
  };
}

/**
 * A Carapace plugin: a plain object, as in SPEC.md ("Plugin interface"). Every
 * hook is optional. v0.1 has `schema`, `components` and `check`.
 */
export interface CarapacePlugin {
  name: string;
  /** Metadata fields this plugin adds. */
  schema?: Readonly<Record<string, Field>>;
  /** Blocks it registers, by tag name. */
  components?: Readonly<Record<string, Block>>;
  /**
   * Returns problems. Any error fails the build. It runs twice: before the
   * build, on the content (`site.built` is undefined), and after it, on the
   * built pages (`site.built` is set). The second time, return only what is
   * wrong with the built pages.
   */
  check?: (site: Site) => Problem[];
}

/** A plugin list. A preset is a plugin list too, so a list can hold lists. */
export type Plugins = readonly (CarapacePlugin | Plugins)[];

/** The names Carapace's own plugins use. A site's plugin can't take one. */
export const ownPrefix = 'carapace:';

/** Tags Markdoc keeps for itself. The check refuses them in content, so no block can have the name. */
const markdocTags = ['if', 'else', 'partial', 'slot'];

const fieldTypes: readonly string[] = ['string', 'number', 'boolean', 'date', 'url'];

/** A built-in plugin's blocks. `table` has no component: Markdoc builds it. */
export type OwnBlocks = Readonly<Record<string, RegistryEntry & { component?: string }>>;

export interface Resolved {
  /** The site's plugins, as one flat list, in config order. */
  plugins: readonly CarapacePlugin[];
  /** Every block: Carapace's own, then each plugin's, in config order. */
  registry: Registry;
  /** The component that renders each block, by tag. A tag Markdoc builds itself isn't here. */
  components: Readonly<Record<string, string>>;
  /** The metadata fields the plugins add. */
  fields: Readonly<Record<string, Field>>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Puts the plugins together: one registry, one list of metadata fields.
 * Anything that would make two plugins disagree is a config error, thrown
 * here, before a page is read.
 */
export function resolvePlugins(
  list: Plugins = [],
  own: { name: string; blocks: OwnBlocks; fields: readonly string[] },
): Resolved {
  const plugins = (list as unknown[]).flat(Infinity) as unknown[];
  const names = new Set<string>();
  /** Which plugin each tag and each field came from. */
  const tagFrom = new Map<string, string>(Object.keys(own.blocks).map((tag) => [tag, own.name]));
  const fieldFrom = new Map<string, string>(own.fields.map((field) => [field, own.name]));

  const registry: Record<string, RegistryEntry> = {};
  const components: Record<string, string> = {};
  const fields: Record<string, Field> = {};
  for (const [tag, { component, ...entry }] of Object.entries(own.blocks)) {
    registry[tag] = entry;
    if (component) components[tag] = component;
  }

  for (const plugin of plugins) {
    if (!isObject(plugin) || typeof plugin.name !== 'string' || plugin.name.trim() === '') {
      throw new Error(
        `Every plugin in carapace({ plugins: [...] }) is an object with a name. Got ${isObject(plugin) ? 'one without a name' : String(plugin)}. ` +
          'A plugin that takes options is a function: call it, as in plugins: [shop()].',
      );
    }
    const { name } = plugin;
    if (name.startsWith(ownPrefix)) {
      throw new Error(`A plugin can't be named '${name}'. Names that start with '${ownPrefix}' are Carapace's own.`);
    }
    if (names.has(name)) throw new Error(`Two plugins are named '${name}'. Give each plugin its own name.`);
    names.add(name);

    if (plugin.check !== undefined && typeof plugin.check !== 'function') {
      throw new Error(`The check of plugin '${name}' must be a function that returns a list of problems.`);
    }
    for (const hook of ['schema', 'components'] as const) {
      if (plugin[hook] !== undefined && !isObject(plugin[hook])) {
        throw new Error(`The ${hook} of plugin '${name}' must be an object.`);
      }
    }

    for (const [tag, block] of Object.entries((plugin.components ?? {}) as Record<string, unknown>)) {
      if (!/^[a-z][a-z0-9-]*$/.test(tag)) {
        throw new Error(
          `Plugin '${name}' registers the tag '${tag}'. A tag's name is lower case letters, digits and hyphens, and starts with a letter.`,
        );
      }
      if (markdocTags.includes(tag)) {
        throw new Error(`Plugin '${name}' registers the tag '${tag}', which Markdoc keeps for itself. Give it another name.`);
      }
      const other = tagFrom.get(tag);
      // `body` is the one tag that is not a block: where an entry's words go in a collection's template.
      if (other === own.name || tag === bodyTag) {
        throw new Error(`Plugin '${name}' registers the tag '${tag}', which Carapace already has. Give it another name.`);
      }
      if (other) {
        throw new Error(`Plugins '${other}' and '${name}' both register the tag '${tag}'. A tag comes from one plugin: remove one of them, or rename its tag.`);
      }
      if (!isObject(block) || typeof block.component !== 'string' || !block.component.endsWith('.astro')) {
        throw new Error(
          `The tag '${tag}' of plugin '${name}' needs a component: an .astro file, as a path from the site's root ` +
            `(./src/blocks/Tabs.astro) or a file in a package (my-plugin/Tabs.astro).`,
        );
      }
      if (!isObject(block.attributes) || (block.children !== 'flow' && block.children !== 'none')) {
        throw new Error(
          `The tag '${tag}' of plugin '${name}' is not a whole registry entry. It needs attributes (an object, empty for none) ` +
            `and children ('flow' or 'none'), with a description, useWhen, example and markdown.`,
        );
      }
      if (block.group !== undefined && !blockGroups.some(({ id }) => id === block.group)) {
        throw new Error(
          `The tag '${tag}' of plugin '${name}' names the group '${String(block.group)}', which is not one. ` +
            `Leave group out, or make it one of: ${blockGroups.map(({ id }) => id).join(', ')}.`,
        );
      }
      const { component, ...entry } = block as unknown as Block;
      tagFrom.set(tag, name);
      registry[tag] = entry;
      components[tag] = component;
    }

    for (const [field, value] of Object.entries((plugin.schema ?? {}) as Record<string, unknown>)) {
      if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(field)) {
        throw new Error(`Plugin '${name}' adds the metadata field '${field}'. A field's name is letters and digits, and starts with a letter.`);
      }
      const other = fieldFrom.get(field);
      if (other === own.name) {
        throw new Error(`Plugin '${name}' adds the metadata field '${field}', which Carapace already has. Give it another name.`);
      }
      if (other) {
        throw new Error(`Plugins '${other}' and '${name}' both add the metadata field '${field}'. A field comes from one plugin: remove one of them, or rename its field.`);
      }
      if (!isObject(value) || typeof value.type !== 'string' || !fieldTypes.includes(value.type)) {
        throw new Error(`The metadata field '${field}' of plugin '${name}' needs a type: ${fieldTypes.join(', ')}.`);
      }
      if (typeof value.example !== 'string' || !value.example.startsWith(`${field}:`)) {
        throw new Error(
          `The metadata field '${field}' of plugin '${name}' needs an example: the line as an author writes it, starting with '${field}:'.`,
        );
      }
      if (value.values !== undefined && (!Array.isArray(value.values) || value.values.length === 0)) {
        throw new Error(`The values of metadata field '${field}' of plugin '${name}' must be a list with at least one value.`);
      }
      fieldFrom.set(field, name);
      fields[field] = value as unknown as Field;
    }
  }

  return { plugins: plugins as CarapacePlugin[], registry, components, fields };
}
