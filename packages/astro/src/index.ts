import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { isSafeUrl, urlRule } from './url.js';

export { registry } from './registry/index.js';
export type {
  AttributeType,
  AttributeValue,
  Registry,
  RegistryAttribute,
  RegistryEntry,
} from './registry/index.js';

export interface CarapaceOptions {
  /**
   * The site's forms, by name: `{ contact: { endpoint: 'https://...' } }`. A
   * page picks one with `{% form name="contact" %}`, so content never holds an
   * address. A form whose name isn't here fails the build. v0.1 ships no
   * backend; a host adapter can supply one later.
   */
  forms?: Readonly<Record<string, { endpoint: string }>>;
  /**
   * The layout every page renders in, from the site's root, such as
   * `./src/layouts/Page.astro`. It gets `page` (the content entry) and
   * `headings` as props, and the page's content as its slot. Leave it out for
   * Carapace's plain layout.
   */
  layout?: string;
}

/** What the block components read from the site's settings. They import it by this name. */
const settingsModule = 'virtual:carapace/settings';
/** The layout the page route renders in. */
const layoutModule = 'virtual:carapace/layout';
const defaultLayout = '@carapace-cms/astro/layouts/Default.astro';

/**
 * The Carapace integration. It routes every page in `content/` (the site has
 * no page files) and hands the site's settings to the block components. The
 * blocks themselves come from the Markdoc preset (`@carapace-cms/astro/markdoc`).
 * The allow-list and `check` land here next (see SPEC.md, Roadmap v0.1).
 */
export default function carapace(options: CarapaceOptions = {}): AstroIntegration {
  const forms = options.forms ?? {};
  for (const [name, { endpoint }] of Object.entries(forms)) {
    if (!isSafeUrl(endpoint)) {
      throw new Error(`The endpoint of form '${name}' must be ${urlRule}. Got '${endpoint}' instead.`);
    }
  }

  return {
    name: '@carapace-cms/astro',
    hooks: {
      'astro:config:setup': ({ command, config, injectRoute, updateConfig }) => {
        const layout = options.layout
          ? path.resolve(fileURLToPath(config.root), options.layout)
          : defaultLayout;
        const modules: Record<string, string> = {
          [settingsModule]: [
            `export const forms = ${JSON.stringify(forms)};`,
            // Drafts render in dev and never in build.
            `export const showDrafts = ${JSON.stringify(command === 'dev')};`,
          ].join('\n'),
          [layoutModule]: `export { default } from ${JSON.stringify(layout)};`,
        };

        injectRoute({
          pattern: '/[...slug]',
          entrypoint: '@carapace-cms/astro/routes/Page.astro',
          prerender: true,
        });
        updateConfig({
          vite: {
            plugins: [
              {
                name: '@carapace-cms/astro:modules',
                resolveId: (id: string) => (Object.hasOwn(modules, id) ? `\0${id}` : undefined),
                load: (id: string) =>
                  id.startsWith('\0') && Object.hasOwn(modules, id.slice(1)) ? modules[id.slice(1)] : undefined,
              },
            ],
          },
        });
      },
    },
  };
}
