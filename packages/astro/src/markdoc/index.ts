import { component, Markdoc, nodes, type ResolvedAstroMarkdocConfig } from '@astrojs/markdoc/config';
import type { Config, Node, Schema, Tag } from '@markdoc/markdoc';
import { highlight } from '../highlight.js';
import { sharedSettings } from '../settings.js';
import { say } from '../sums-run.js';
import { pageSums, setAt, visibleAt, visibleBlocks } from '../sums.js';
import { holdTabs, tabSet } from '../tab-sets.js';
import { bodyPropsVariable, bodyTag, bodyVariable } from '../template.js';
import { tagSchemas } from './schema.js';

export { componentFile } from '../blocks.js';

/** The blocks that draw the Markdown images inside them their own way. `MarkdownImage.astro` reads how from `pictures.ts`. */
const pictureBlocks = { gallery: true, carousel: true, logos: true } as const;

/** What a Markdown image is told it is inside, in a gallery with `crop=false`: each picture keeps its own shape. */
export const wholeGallery = 'gallery-whole';
/** What follows that name in a gallery with `lightbox=true`: each picture opens large. */
export const opensLarge = '+lightbox';

/** The name the page's route hands the Markdown image's component over under, as a Markdoc variable. */
export const imageVariable = 'carapaceImage';

/** The name the page's route hands the page's language over under, for a number an `output` shows. With none, English. */
export const langVariable = 'carapaceLang';

/** The name the page's route hands over the words of a section's link under: "Link to this section". With none, no link is drawn. */
export const sectionLinkVariable = 'carapaceSectionLink';

/** The name the page's route hands over the word on a code block's copy button under: "Copy". With none, no button is drawn. */
export const codeCopyVariable = 'carapaceCodeCopy';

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
/**
 * The two pictures in a code block's copy button: two pages, and the tick that takes their place for a
 * moment once the code is copied (Mike, 2026-12-30: the two pages are what people know). Both are in the
 * page from the build, and the stylesheet shows one at a time. The button's name is its `aria-label`.
 */
const copyIcons = (): Tag[] => {
  const drawn = (name: string, shapes: Tag[]): Tag =>
    new Markdoc.Tag(
      'svg',
      { class: `code-copy-${name}`, viewBox: '0 0 24 24', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      shapes,
    );
  return [
    drawn('pages', [
      new Markdoc.Tag('rect', { width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2' }, []),
      new Markdoc.Tag('path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }, []),
    ]),
    drawn('tick', [new Markdoc.Tag('path', { d: 'M20 6 9 17l-5-5' }, [])]),
  ];
};

export default function carapaceMarkdoc(): ResolvedAstroMarkdocConfig {
  // Markdoc wraps a page in <article>. Leave `render` out, so the page's layout
  // owns the landmarks.
  const { render: _article, ...document } = nodes.document;
  const { registry, components } = sharedSettings();

  return {
    nodes: {
      // A code block's colours are worked out here, at build, as a class on each piece. The stylesheet
      // gives each class one of the theme's colours, so the page holds no style and needs no script.
      fence: {
        // `title` is a line above the code that isn't part of it: the file it goes in, or the folder a command is run from.
        attributes: { ...Markdoc.nodes.fence.attributes, title: { type: String } },
        transform: (node, config) => {
          // The attributes as Markdoc draws them: the language, and an id or a class the fence was given.
          const { title, ...attributes } = node.transformAttributes(config);
          const copy: unknown = config.variables?.[codeCopyVariable];
          // A code block with a title or a copy button sits in a box with a bar above the code. The button is drawn
          // hidden, and so is a bar that holds nothing else: the script that makes the button work shows them.
          const boxed = (block: Tag): Tag => {
            const named = typeof title === 'string' && title.trim() !== '';
            const button = typeof copy === 'string' && copy !== '';
            if (!named && !button) return block;
            const bar = new Markdoc.Tag('div', { class: 'code-head', ...(named ? {} : { hidden: true }) }, [
              ...(named ? [new Markdoc.Tag('span', { class: 'code-title' }, [title.trim()])] : []),
              ...(button ? [new Markdoc.Tag('button', { class: 'code-copy', type: 'button', hidden: true, 'aria-label': copy, title: copy }, copyIcons())] : []),
            ]);
            return new Markdoc.Tag('div', { class: 'code-block' }, [bar, block]);
          };
          // What the fence holds once Markdoc has run it: a variable in a fence without `process=false` is its value by now.
          // With `process=false` it holds nothing to run, and its words are the fence as written.
          const { content, language } = node.attributes as { content?: unknown; language?: unknown };
          const held = node.children.length > 0 ? node.transformChildren(config) : [typeof content === 'string' ? content : ''];
          // Anything but text in there was put there on purpose, so it is drawn as it is, without colour.
          if (!held.every((child) => typeof child === 'string')) return boxed(new Markdoc.Tag('pre', attributes, [new Markdoc.Tag('code', {}, held)]));
          const lines = highlight(held.join('').replace(/\n$/, ''), typeof language === 'string' ? language : undefined);
          const drawn = lines.flatMap((line, at) => [
            ...line.map(({ text, kind }) => (kind === 'plain' ? text : new Markdoc.Tag('span', { class: `code-${kind}` }, [text]))),
            ...(at < lines.length - 1 ? ['\n'] : []),
          ]);
          return boxed(new Markdoc.Tag('pre', attributes, [new Markdoc.Tag('code', {}, drawn)]));
        },
      },
      // A line that holds a picture and nothing else can end {% decorative=true %}: the picture adds nothing to the
      // meaning, and its empty alt is drawn as alt="". The check holds the rules, and nothing is drawn for the word.
      paragraph: { ...Markdoc.nodes.paragraph, attributes: { ...Markdoc.nodes.paragraph.attributes, decorative: { type: Boolean, render: false } } },
      document: {
        ...document,
        // A Markdown image, ![alt](./file.jpg), is drawn by the component the page's route hands over, which is
        // the one every block's pictures are drawn like. A preset can't name that component under `nodes.image`: the
        // Markdoc integration puts its own image node over a preset's (measured 2026-12-27). So the page's
        // content is transformed with the image node below in its place.
        transform: (node, config) => {
          // The first picture of a page is the one a visitor sees first, so it alone loads at once. Which one
          // that is, is read here, where the page is walked in the order it is written. A component can't
          // tell: Astro draws the parts of a page side by side (measured 2026-12-27).
          let seen = false;
          // A picture inside a block that `visible` keeps out at the start is not one a visitor sees first.
          let out = 0;
          const first = (): { first: true } | undefined => (seen || out > 0 ? undefined : ((seen = true), { first: true }));
          // A picture that opens large is numbered in the page's order, so each has a name of its own on the page.
          let opened = 0;
          // The blocks that draw a picture of the page's own, and when each does.
          const draws: Record<string, (attributes: Record<string, unknown>) => boolean> = {
            // The old name for a picture. `embed` never draws one, so it isn't here.
            media: ({ type }) => type === 'image',
            hero: ({ image }) => image !== undefined,
            section: ({ image }) => image !== undefined,
          };
          const tags = { ...config.tags };
          // A Markdown image inside one of these is drawn the block's way: cropped to its shape, at its size.
          // The page is walked in order, so the block being walked is the one an image is inside.
          let inside: string | undefined;
          // The part of each picture the block's crop keeps, when the block says one.
          let kept: unknown;
          for (const name of Object.keys(pictureBlocks)) {
            const schema = config.tags?.[name];
            if (!schema?.render) continue;
            tags[name] = {
              ...schema,
              transform: (each: Node, inner: Config) => {
                const attributes = each.transformAttributes(inner);
                const outer = inside;
                const outerKept = kept;
                kept = attributes.focus;
                // A gallery that doesn't crop draws its pictures another way, so it goes by another name.
                inside = name === 'gallery' && attributes.crop === false ? wholeGallery : name;
                if (name === 'gallery' && attributes.lightbox === true) inside += opensLarge;
                const children = each.transformChildren(inner);
                inside = outer;
                kept = outerKept;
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
                  return new Markdoc.Tag(drawn as string, { src: file ?? src, alt, title, ...first(), ...(inside ? { block: inside } : undefined), ...(inside && typeof kept === 'string' && kept !== 'center' ? { focus: kept } : undefined), ...(inside?.endsWith(opensLarge) ? { number: (opened += 1) } : undefined) });
                },
              }
            : undefined;
          // A section's heading gets a small link to itself, to copy and share: a `##` or a `###` of the page's own,
          // or one straight inside a `section`. A heading inside a card or any other block gets none.
          const label: unknown = config.variables?.[sectionLinkVariable];
          const sectionHeadings = new Set<Node>(
            [...node.children, ...node.children.filter((child) => child.type === 'tag' && child.tag === 'section').flatMap((child) => child.children)].filter(
              (child) => child.type === 'heading' && (child.attributes.level === 2 || child.attributes.level === 3),
            ),
          );
          const drawnHeading = config.nodes?.heading;
          const heading: Schema | undefined =
            typeof label === 'string' && label !== '' && drawnHeading?.transform
              ? {
                  ...drawnHeading,
                  transform: (each, inner) => {
                    const made = drawnHeading.transform?.(each, inner);
                    if (!sectionHeadings.has(each) || !Markdoc.Tag.isTag(made) || typeof made.attributes.id !== 'string') return made ?? null;
                    // The link holds no words, so the list of the page's headings reads the heading as it was written.
                    // The stylesheet draws its mark.
                    made.children.push(new Markdoc.Tag('a', { class: 'heading-link', href: `#${made.attributes.id}`, 'aria-label': label }, []));
                    return made;
                  },
                }
              : undefined;
          // The page's sums are read once, here, where the whole page is in hand. Each block that draws one is handed
          // its part: a calc its steps and its place, an output its answer, and a block with `visible` whether it shows.
          // Tabs written one after another are one set, so each run is put in its holder before anything is drawn.
          holdTabs(node);
          const drawnTab = tags.tab;
          if (drawnTab?.render) {
            tags.tab = {
              ...drawnTab,
              // The holder of a run is drawn by the tab's own component, which is told so and handed nothing else.
              transform: (each: Node, inner: Config) =>
                each.attributes[tabSet] === true
                  ? new Markdoc.Tag(drawnTab.render, { [tabSet]: true }, each.transformChildren(inner))
                  : new Markdoc.Tag(drawnTab.render, each.transformAttributes(inner), each.transformChildren(inner)),
            } satisfies Schema;
          }
          const sums = pageSums(node);
          if (sums.any) {
            const lang = typeof config.variables?.[langVariable] === 'string' ? (config.variables[langVariable] as string) : 'en';
            const hand = (name: string, more: (attributes: Record<string, unknown>) => Record<string, unknown> | undefined): void => {
              const schema = tags[name];
              if (!schema?.render) return;
              const before = schema.transform;
              tags[name] = {
                ...schema,
                transform: (each: Node, inner: Config) => {
                  const made = before ? before(each, inner) : new Markdoc.Tag(schema.render, each.transformAttributes(inner), each.transformChildren(inner));
                  if (Markdoc.Tag.isTag(made)) Object.assign(made.attributes, more(made.attributes));
                  return made;
                },
              } satisfies Schema;
            };
            // A formula with no place in the order, one of a circle, is not handed to the browser.
            hand('calc', ({ name }) => (typeof name === 'string' && Object.hasOwn(sums.steps, name) && Object.hasOwn(sums.order, name) ? { steps: sums.steps[name], order: sums.order[name] } : undefined));
            hand('output', ({ value, format }) => ({ answer: say(typeof value === 'string' ? (sums.answers[value] ?? Number.NaN) : Number.NaN, String(format), lang) }));
            // A button that sets a value gets its formula as steps. One that can't be read stays off.
            hand('button', ({ set, to }) => (set === undefined ? undefined : { setSteps: setAt(set, to, sums) }));
            for (const name of visibleBlocks) {
              const schema = tags[name];
              if (!schema?.render) continue;
              const before = schema.transform;
              tags[name] = {
                ...schema,
                transform: (each: Node, inner: Config) => {
                  // Read before what is inside is drawn, so a picture inside knows whether the block shows.
                  const at = visibleAt(each.attributes.visible, sums);
                  const hides = at !== undefined && !at.shown;
                  if (hides) out += 1;
                  const made = before ? before(each, inner) : new Markdoc.Tag(schema.render, each.transformAttributes(inner), each.transformChildren(inner));
                  if (hides) out -= 1;
                  if (at && Markdoc.Tag.isTag(made)) Object.assign(made.attributes, { visibleSteps: at.steps, visibleHidden: hides });
                  return made;
                },
              } satisfies Schema;
            }
          }
          const drawnNodes = { ...config.nodes, ...(image ? { image } : undefined), ...(heading ? { heading } : undefined) };
          return node.transformChildren({ ...config, tags, nodes: drawnNodes });
        },
      },
    },
    tags: {
      ...Object.fromEntries(
        Object.entries(tagSchemas(registry)).map(([name, schema]) => {
          const file = components[name];
          return [name, file ? { ...schema, render: component(file) } : schema];
        }),
      ),
      // Where an entry's own words go, in a collection's template. The page route hands over the entry's
      // Content, and this draws it in place. Anywhere else nothing is handed over and it draws nothing:
      // `carapace check` refuses it outside a template before a build gets this far.
      [bodyTag]: {
        selfClosing: true,
        inline: false,
        transform: (_each: Node, config: Config) => {
          const words: unknown = config.variables?.[bodyVariable];
          return words ? new Markdoc.Tag(words as string, (config.variables?.[bodyPropsVariable] ?? {}) as Record<string, unknown>) : null;
        },
      } satisfies Schema,
    },
  };
}
