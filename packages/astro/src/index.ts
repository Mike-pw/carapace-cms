import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { checkBuilt, reportBuilt } from './check/html.js';
import { check, report } from './check/index.js';
import { frameSrc } from './embeds.js';
import { integrationName, settingsFrom, type CarapaceOptions, type Settings } from './settings.js';

export { registry } from './registry/index.js';
export type {
  AttributeType,
  AttributeValue,
  Registry,
  RegistryAttribute,
  RegistryEntry,
} from './registry/index.js';

export type { CarapaceOptions, Settings } from './settings.js';

/** What the block components read from the site's settings. They import it by this name. */
const settingsModule = 'virtual:carapace/settings';
/** The layout the page route renders in. */
const layoutModule = 'virtual:carapace/layout';
const defaultLayout = '@carapace-cms/astro/layouts/Default.astro';

/** The directives Carapace writes itself. A site that sets one too would end up with two. */
const ownDirectives = ['frame-src', 'object-src', 'base-uri'];

/**
 * The Carapace integration. It routes every page in `content/` (the site has
 * no page files), hands the site's settings to the block components, and
 * guards the build at both ends: the content check runs before anything is
 * read or built, and the built HTML is checked against the allow-list after. It also
 * turns on Astro's Content Security Policy, with `frame-src` written from the
 * embed list. The blocks themselves come from the Markdoc preset
 * (`@carapace-cms/astro/markdoc`).
 */
export default function carapace(options: CarapaceOptions = {}): AstroIntegration & { settings: Settings } {
  const settings = settingsFrom(options);
  let root = process.cwd();
  let base = '/';
  let building = false;

  return {
    name: integrationName,
    // `carapace check` reads the settings from here, without running Astro.
    settings,
    hooks: {
      'astro:config:setup': ({ command, config, injectRoute, updateConfig }) => {
        root = fileURLToPath(config.root);
        building = command === 'build';
        const layout = options.layout ? path.resolve(root, options.layout) : defaultLayout;
        const modules: Record<string, string> = {
          [settingsModule]: [
            `export const forms = ${JSON.stringify(settings.forms)};`,
            `export const embeds = ${JSON.stringify(settings.embeds)};`,
            // Drafts render in dev and never in build.
            `export const showDrafts = ${JSON.stringify(command === 'dev')};`,
          ].join('\n'),
          [layoutModule]: `export { default } from ${JSON.stringify(layout)};`,
        };

        const csp = config.security.csp;
        const theirs = (typeof csp === 'object' && csp.directives) || [];
        const twice = theirs.find((directive) => ownDirectives.some((own) => directive.trim().startsWith(own)));
        if (twice) {
          throw new Error(
            `Carapace writes ${ownDirectives.join(', ')} itself. Remove "${twice}" from security.csp.directives ` +
              'in astro.config.mjs. To allow an embed host, set carapace({ embeds: [...] }).',
          );
        }

        injectRoute({
          pattern: '/[...slug]',
          entrypoint: '@carapace-cms/astro/routes/Page.astro',
          prerender: true,
        });
        updateConfig({
          // No <style> elements in a page, so the policy needs no style hashes.
          build: { inlineStylesheets: 'never' },
          security: {
            csp: {
              // Google's "strict CSP": hashes, strict-dynamic, and the first two directives.
              algorithm: typeof csp === 'object' ? csp.algorithm : 'SHA-256',
              scriptDirective: { strictDynamic: true },
              directives: ["object-src 'none'", "base-uri 'none'", frameSrc(settings.embeds)],
            },
          },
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

      // The build refuses what `carapace check` refuses, and says the same. It runs here and not in
      // `astro:build:start`, because Astro reads the content first, and stops at the first page
      // whose front matter is wrong.
      'astro:config:done': ({ config }) => {
        base = config.base;
        if (!building) return;
        const result = check(root, settings);
        if (result.problems.some(({ level }) => level === 'error')) {
          throw new Error(`The content has problems, so nothing was built.\n\n${report(result)}`);
        }
      },

      // The second look, at the pages a browser will get.
      'astro:build:done': ({ dir, logger }) => {
        const result = checkBuilt(fileURLToPath(dir), { embeds: settings.embeds, base });
        if (result.problems.length > 0) {
          throw new Error(`The built pages hold what the allow-list refuses.\n\n${reportBuilt(result)}`);
        }
        logger.info(`The built HTML of ${result.pages} ${result.pages === 1 ? 'page' : 'pages'} is inside the allow-list.`);
      },
    },
  };
}
