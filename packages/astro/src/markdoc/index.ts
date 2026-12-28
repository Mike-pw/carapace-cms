import { component, Markdoc, nodes, type ResolvedAstroMarkdocConfig } from '@astrojs/markdoc/config';
import type { Config, Node, Schema } from '@markdoc/markdoc';
import { sharedSettings } from '../settings.js';
import { tagSchemas } from './schema.js';

export { componentFile } from '../blocks.js';

/** The blocks that draw the Markdown images inside them their own way. `MarkdownImage.astro` reads how from `pictures.ts`. */
const pictureBlocks = { gallery: true, carousel: true, logos: true } as const;

/** The name the page's route hands the Markdown image's component over under, as a Markdoc variable. */
export const imageVariable = 'carapaceImage';

/**
 * The Carapace preset for Markdoc: every block in the registry as a tag, each
 * rendered by its Astro component. `table` is the one Markdoc renders itself.
 * The blocks the site's plugins add are in it too: it reads them from
 * `carapace({ plugins })` in the Astro config.
 *
 * ```js
 * // markdoc.config.mjs
 * import carapaceMarkdoc from '@carapace-cms/astro/markdoc';
 * export default { extends: [carapaceMarkdoc()] };
 * ```
 */
export default function carapaceMarkdoc(): ResolvedAstroMarkdocConfig {
  // Markdoc wraps a page in <article>. Leave `render` out, so the page's layout
  // owns the landmarks.
  const { render: _article, ...document } = nodes.document;
  const { registry, components } = sharedSettings();

  return {
    nodes: {
      document: {
        ...document,
        // A Markdown image, ![alt](./file.jpg), is drawn by the component the page's route hands over, which is
        // the one the media block draws with. A preset can't name that component under `nodes.image`: the
        // Markdoc integration puts its own image node over a preset's (measured 2026-12-27). So the page's
        // content is transformed with the image node below in its place.
        transform: (node, config) => {
          // The first picture of a page is the one a visitor sees first, so it alone loads at once. Which one
          // that is, is read here, where the page is walked in the order it is written. A component can't
          // tell: Astro draws the parts of a page side by side (measured 2026-12-27).
          let seen = false;
          const first = (): { first: true } | undefined => (seen ? undefined : ((seen = true), { first: true }));
          // The blocks that draw a picture of the page's own, and when each does.
          const draws: Record<string, (attributes: Record<string, unknown>) => boolean> = {
            media: ({ type }) => type === 'image',
            hero: ({ image }) => image !== undefined,
          };
          const tags = { ...config.tags };
          // A Markdown image inside one of these is drawn the block's way: cropped to its shape, at its size.
          // The page is walked in order, so the block being walked is the one an image is inside.
          let inside: string | undefined;
          for (const name of Object.keys(pictureBlocks)) {
            const schema = config.tags?.[name];
            if (!schema?.render) continue;
            tags[name] = {
              ...schema,
              transform: (each: Node, inner: Config) => {
                const attributes = each.transformAttributes(inner);
                const outer = inside;
                inside = name;
                const children = each.transformChildren(inner);
                inside = outer;
                return new Markdoc.Tag(schema.render, attributes, children);
              },
            } satisfies Schema;
          }
          for (const [name, hasPicture] of Object.entries(draws)) {
            const schema = config.tags?.[name];
            if (!schema?.render) continue;
            tags[name] = {
              ...schema,
              transform: (each: Node, inner: Config) => {
                const attributes = each.transformAttributes(inner);
                return new Markdoc.Tag(schema.render, { ...attributes, ...(hasPicture(attributes) ? first() : undefined) }, each.transformChildren(inner));
              },
            } satisfies Schema;
          }
          const drawn: unknown = config.variables?.[imageVariable];
          // A Markdown image with no component handed over is drawn as the Markdoc integration draws it.
          const image: Schema | undefined = drawn
            ? {
                ...config.nodes?.image,
                transform: (each) => {
                  const { src, alt, title, __optimizedSrc: file } = each.attributes as Record<string, unknown>;
                  // `file` is the picture as Astro read it, when it is beside the page. `src` is the address as written.
                  return new Markdoc.Tag(drawn as string, { src: file ?? src, alt, title, ...first(), ...(inside ? { block: inside } : undefined) });
                },
              }
            : undefined;
          return node.transformChildren({ ...config, tags, nodes: image ? { ...config.nodes, image } : config.nodes });
        },
      },
    },
    tags: Object.fromEntries(
      Object.entries(tagSchemas(registry)).map(([name, schema]) => {
        const file = components[name];
        return [name, file ? { ...schema, render: component(file) } : schema];
      }),
    ),
  };
}
