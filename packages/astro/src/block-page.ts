import { defaultEmbeds, isEmbed, sourceKind } from './embeds.js';
import { grouped } from './registry/index.js';
import type { Registry } from './registry/types.js';

/**
 * The page that shows every block, in dev only. `astro build` never gets the
 * route, so it is in no built site, sitemap or address list. Its folder is
 * one a site's own pages can't use.
 */
/** The folder of addresses that are Carapace's own. `carapace check` fails a page of the site in it. */
export const ownFolder = '/_carapace';
export const blockPageAddress = `${ownFolder}/blocks`;
/** A picture for the examples that name one beside the page. Dev only, as the page is. */
export const blockPictureAddress = `${ownFolder}/picture.svg`;
/** Where the page's Markdoc is written, under Astro's own folder of generated files. */
export const blockPageFile = '.astro/carapace/blocks.mdoc';

const localPicture = /((?:src|image)=")\.\/[^"]+\.(?:png|jpe?g|webp|avif|gif|svg)(")/g;
const formName = /(\{% form name=")([^"]+)(")/g;
const listName = /\{% collection from="([^"]+)"[^%]*%\}/;

/**
 * Every block's own example, one after the other, as one Markdoc page. An
 * example that names a picture beside the page gets the sample picture, and
 * one that names a form gets a form the site has. An embed from a host that
 * isn't on the site's list would stop the page, so a line stands in for it.
 */
export function blockPageSource(registry: Registry, forms: readonly string[], lists: readonly string[] = [], embeds: readonly string[] = defaultEmbeds): string {
  const part = (tag: string): string => {
    const { description, example } = registry[tag] ?? { description: '', example: '' };
    const named = [...example.matchAll(formName)].map((match) => match[2] ?? '');
    const framed = /\{% embed\s+src="([^"]+)"/.exec(example)?.[1];
    const drawn =
      named.length > 0 && forms.length === 0
        ? '*This site has no form yet. Add one under `forms` in `carapace.settings.json` and it shows here.*\n'
        : framed !== undefined && sourceKind(framed) === 'page' && !isEmbed(framed, embeds)
          ? '*The host in this example isn’t on this site’s embed list, `embeds` in `carapace.settings.json`, so it isn’t drawn here.*\n'
          : listName.test(example)
          ? // An example names a collection of its own. This site's first one is shown, with no fields picked, or a line that says there is none.
            lists.length === 0
            ? '*This site has no collection yet. Add one under `collections` in `carapace.settings.json` and it shows here.*\n'
            : `{% collection from="${lists[0]}" /%}\n`
          : example
            .replace(localPicture, `$1${blockPictureAddress}$2`)
            .replace(/(\]\()\.\/[^)\s]+\.(?:png|jpe?g|webp|avif|gif|svg)(\))/g, `$1${blockPictureAddress}$2`)
            // The page has its heading, each group its own and each block one under that. So an example's headings start
            // at level 4, and one level 3 under a level 2 stays a level under it: the outline never skips a level.
            .replace(/^#{1,3} /gm, (hashes) => (hashes === '### ' && /^## /m.test(example) ? '##### ' : '#### '))
            .replace(formName, (whole, before: string, name: string, after: string) => (forms.includes(name) ? whole : `${before}${forms[0]}${after}`));
    return `### ${tag}\n\n${description}\n\n${drawn.trim()}\n`;
  };
  // Under the groups the list an agent reads has, in the same order.
  return grouped(registry)
    // A group's heading says "blocks" after its name: a group and a block can share a word, and a
    // heading's id is made from its words, so the block keeps the plain one.
    .map(({ title, names }) => `## ${title} blocks\n\n${names.map(part).join('\n')}`)
    .join('\n');
}

/** The sample picture: three to two, in greys that read in light and in dark. */
export const blockPicture =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" width="1200" height="800">' +
  '<rect width="1200" height="800" fill="#8a8f98"/><path d="M0 800 420 330l260 290 160-170 360 350z" fill="#6b7079"/>' +
  '<circle cx="900" cy="230" r="80" fill="#b9bdc4"/></svg>';
