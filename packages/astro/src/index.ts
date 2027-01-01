import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { builtPages, legacyNote, reportBuilt, withoutPolicy } from './check/html.js';
import { exampleProblems } from './check/examples.js';
import { check, checkBuilt, pageFiles, report, withoutRepeats, type Problem } from './check/index.js';
import { writeRedirects } from './addresses.js';
import { blockPageAddress, blockPageFile, blockPictureAddress, blockPageSource } from './block-page.js';
import { frameSrc, withOwnFrames } from './embeds.js';
import { connectSrc, drawnForms, formAction } from './forms.js';
import { drawnLists, siteActionAt, siteBusinessAt, siteLangAt, siteName, siteUrl, siteWordsAt, writeCopies, writeFound } from './found.js';
import { writeHeaders } from './headers.js';
import { siteStylesFile, siteThemeFile } from './folders.js';
import { legacyFiles } from './legacy.js';
import { entriesMarkdown } from './lists.js';
import { drawnSource } from './template.js';
import { removeUnlinkedOriginals } from './originals.js';
import { writeShareImages } from './share.js';
import { settingsFile, withSettingsFile } from './settings-file.js';
import { blocksFile, readBlocksFile } from './site-blocks.js';
import { siteFile } from './site.js';
import {
  checkResultVariable,
  integrationName,
  settingsFrom,
  shareSettings,
  type CarapaceOptions,
  type Settings,
} from './settings.js';

export { blockGroups, currentBlocks, grouped, registry } from './registry/index.js';
export type {
  AttributeType,
  BlockGroup,
  AttributeValue,
  Registry,
  RegistryAttribute,
  RegistryEntry,
} from './registry/index.js';

export type { CarapaceOptions, Settings } from './settings.js';
export type { SiteDetails } from './site.js';
export type { Problem } from './check/index.js';
export type { Block, BuiltPage, CarapacePlugin, Field, FieldType, Plugins, Site, SitePage } from './plugin.js';

/** What the block components read from the site's settings. They import it by this name. */
const settingsModule = 'virtual:carapace/settings';
/** The layout the page route renders in. */
const layoutModule = 'virtual:carapace/layout';
const defaultLayout = '@carapace-cms/astro/layouts/Default.astro';
/** What the default layout reads: the site's `content/site.json`, or nothing when there is none. */
const siteModule = 'virtual:carapace/site';
/** The stylesheets of a page in `content/`: Carapace's, then the site's own. */
const stylesModule = 'virtual:carapace/styles';
/** What the analytics loader reads: the site's token, or nothing. Its own module, so no other setting reaches a browser. */
const analyticsModule = 'virtual:carapace/analytics';
/** The page that shows every block. In dev only. */
const blocksModule = 'virtual:carapace/blocks';
/**
 * Carapace's stylesheet: the page frame and the blocks, in a CSS layer named `carapace`. The file loaded is a
 * one-line one that imports `carapace.css` into that layer, so every check that reads `carapace.css` reads it
 * as it is written. This file is `dist/index.js`, next to `styles/`.
 */
const ownStyles = fileURLToPath(new URL('../styles/layered.css', import.meta.url));
/** The site's own stylesheet, from its root. It loads after Carapace's when the file is there. */
export const siteStyles = siteStylesFile;

/** The directives Carapace writes itself. A site that sets one too would end up with two. */
const ownDirectives = ['frame-src', 'object-src', 'base-uri', 'form-action', 'connect-src'];
/** Where Cloudflare's beacon sends its count, when the site turned analytics on. */
const beaconHost = 'https://cloudflareinsights.com';

/**
 * The Carapace integration. It routes every page in `content/` (the site has
 * no page files), hands the site's settings to the block components, and
 * guards the build at both ends: the content check runs before anything is
 * read or built, and the built HTML is checked against the allow-list after. It also
 * turns on Astro's Content Security Policy, with `frame-src` written from the
 * embed list and `form-action` from the forms. The blocks themselves come from the Markdoc preset
 * (`@carapace-cms/astro/markdoc`).
 *
 * `plugins` is the one place a site lists its plugins. The Markdoc preset and
 * the pages collection read the list from here.
 */
export default function carapace(options: CarapaceOptions = {}): AstroIntegration & { settings: Settings; options: CarapaceOptions } {
  const settings = settingsFrom(options);
  // A plugin's examples are what the docs teach, so one that doesn't work is a config error.
  const wrong = exampleProblems(settings);
  if (wrong.length > 0) {
    throw new Error(`${wrong.join('\n')}\nFix the example in the plugin, or take the plugin out of carapace({ plugins: [...] }).`);
  }
  shareSettings(settings);
  let root = process.cwd();
  let base = '/';
  let assetsFolder = '_astro';
  /** The site's address: `site` in the Astro config, or `url` in content/site.json. */
  let site: string | undefined;
  /** The sitemap another integration writes, when the site has one: @astrojs/sitemap's file. */
  let theirSitemap: string | undefined;
  let building = false;
  /** The routes whose page file is on the legacy list, by their pattern. */
  let legacyRoutes: string[] = [];
  /** What the check on the content found, so the check on the built pages doesn't say it again. */
  let said: readonly Problem[] = [];
  /** Where `carapace check` wants the result of the check on the built HTML, when it is the one building. */
  const resultFile = process.env[checkResultVariable];

  return {
    name: integrationName,
    // `carapace check` reads the settings from here, without running Astro.
    settings,
    // And these, to add what carapace.settings.json says, as the build does.
    options,
    hooks: {
      'astro:config:setup': async ({ command, config, injectRoute, updateConfig, addWatchFile }) => {
        root = fileURLToPath(config.root);
        // The site's root is known from here on, and with it the settings file. The object stays the
        // same one, because the Markdoc preset and the pages collection already hold it.
        const all = withSettingsFile(root, options);
        const own = await readBlocksFile(root);
        if (own.length > 0) {
          // The Markdoc integration reads the blocks when it is set up, so Carapace has to be set up first.
          const names = config.integrations.map(({ name }) => name);
          if (names.includes('@astrojs/markdoc') && names.indexOf('@astrojs/markdoc') < names.indexOf(integrationName)) {
            throw new Error(
              `${blocksFile} adds blocks, and the site's Astro config lists markdoc() before carapace(), so the pages would never get them.\n` +
                `  fix: Make astro.config.mjs the two lines every new site has: import site from '@carapace-cms/astro/config'; export default site(); ` +
                `Or list carapace() before markdoc().`,
            );
          }
        }
        Object.assign(settings, settingsFrom({ ...all, plugins: [...(all.plugins ?? []), ...own] }));
        if (own.length > 0) {
          const bad = exampleProblems(settings);
          if (bad.length > 0) throw new Error(`${bad.join('\n')}\nFix the example in ${blocksFile}.`);
        }
        addWatchFile(path.join(root, blocksFile));
        // A change to the file restarts dev, as a change to the config does.
        addWatchFile(path.join(root, settingsFile));
        building = command === 'build';
        const layout = all.layout ? path.resolve(root, all.layout) : defaultLayout;
        // A block whose component is a file of the site: say so now, in plain words, if it isn't there.
        for (const [tag, component] of Object.entries(settings.components)) {
          if (component.startsWith('.') && !existsSync(path.resolve(root, component))) {
            throw new Error(
              `The tag '${tag}' names the component '${component}', and there is no file at ${path.relative(root, path.resolve(root, component)).split(path.sep).join('/')}. ` +
                `A component's path starts at the site's root.`,
            );
          }
        }
        // The address a site sets in content/site.json, when the config has none. Astro then knows it too.
        site = config.site ?? siteUrl(root);
        const modules: Record<string, string> = {
          [settingsModule]: [
            // The forms as the component draws them, and never the settings as written.
            `export const forms = ${JSON.stringify(drawnForms(settings.forms, site, config.base))};`,
            `export const embeds = ${JSON.stringify(settings.embeds)};`,
            // The site's collections, for the page route and for the block that shows one.
            `export const lists = ${JSON.stringify(settings.lists)};`,
            // Drafts render in dev and never in build.
            `export const showDrafts = ${JSON.stringify(command === 'dev')};`,
            // Counted on the built site only, so a visit in dev is never one.
            `export const analytics = ${JSON.stringify(command === 'build' && settings.analytics.cloudflare !== undefined)};`,
          ].join('\n'),
          [analyticsModule]: `export const cloudflare = ${JSON.stringify(settings.analytics.cloudflare ?? '')};`,
          [layoutModule]: `export { default } from ${JSON.stringify(layout)};`,
          // Through Vite, so a change to the file shows in dev without a restart.
          [siteModule]: existsSync(path.resolve(root, siteFile))
            ? `export { default } from ${JSON.stringify(path.resolve(root, siteFile))};`
            : 'export default undefined;',
          // The order is the cascade: what the site sets wins over Carapace's defaults. Carapace's are in a layer
          // too, so a site's rule wins however short it is written.
          [stylesModule]: [ownStyles, ...[siteThemeFile, siteStyles].map((file) => path.resolve(root, file)).filter((file) => existsSync(file))]
            .map((file) => `import ${JSON.stringify(file)};`)
            .join('\n'),
        };

        const csp = config.security.csp;
        const theirs = (typeof csp === 'object' && csp.directives) || [];
        const twice = theirs.find((directive) => ownDirectives.some((own) => directive.trim().startsWith(own)));
        if (twice) {
          throw new Error(
            `Carapace writes ${ownDirectives.join(', ')} itself. Remove "${twice}" from security.csp.directives ` +
              `in astro.config.mjs. To allow an embed host, add it to "embeds" in ${settingsFile}. A form's host comes from "forms" there. ` +
              `A script on the site can call the site itself and no other host.`,
          );
        }

        if (command === 'dev') {
          // The page that shows every block. Its Markdoc is a file, so Astro renders it the way it renders a page.
          const file = path.join(root, blockPageFile);
          mkdirSync(path.dirname(file), { recursive: true });
          writeFileSync(file, blockPageSource(settings.registry, Object.keys(settings.forms), Object.keys(settings.lists), settings.embeds));
          modules[blocksModule] = `export { Content, getHeadings } from ${JSON.stringify(file)};\nexport const file = ${JSON.stringify(file)};`;
          // The page, and the same page in each shape a page can pick: /_carapace/blocks/article/.
          injectRoute({ pattern: `${blockPageAddress}/[...shape]`, entrypoint: '@carapace-cms/astro/routes/Blocks.astro', prerender: true });
          injectRoute({ pattern: blockPictureAddress, entrypoint: '@carapace-cms/astro/routes/picture.svg.js', prerender: true });
        }
        injectRoute({
          pattern: '/[...slug]',
          entrypoint: '@carapace-cms/astro/routes/Page.astro',
          prerender: true,
        });
        updateConfig({
          ...(config.site ? {} : site ? { site } : {}),
          // No <style> elements in a page, so the policy needs no style hashes.
          build: { inlineStylesheets: 'never' },
          security: {
            csp: {
              // Google's "strict CSP": hashes, strict-dynamic, and the first two directives.
              algorithm: typeof csp === 'object' ? csp.algorithm : 'SHA-256',
              scriptDirective: { strictDynamic: true },
              directives: ["object-src 'none'", "base-uri 'none'", frameSrc(settings.embeds), formAction(settings.forms, site), connectSrc(settings.forms, settings.analytics.cloudflare ? [beaconHost] : [])],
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
      // whose metadata is wrong.
      'astro:config:done': ({ config, logger }) => {
        base = config.base;
        assetsFolder = config.build.assets;
        site = config.site ?? site;
        theirSitemap = config.integrations.some(({ name }) => name === '@astrojs/sitemap') ? 'sitemap-index.xml' : undefined;
        // `carapace check` has just run the content check itself.
        if (!building || resultFile) return;
        const result = check(root, settings);
        said = result.problems;
        if (result.problems.some(({ level }) => level === 'error')) {
          throw new Error(`The content has problems, so nothing was built.\n\n${report(result)}`);
        }
        if (result.problems.length > 0) logger.warn(report(result));
      },

      // Which routes come from a page file on the legacy list. A page in content/ comes from
      // Carapace's own route, which is in the package and not in the site, so it can't be one.
      'astro:routes:resolved': ({ routes }) => {
        const files = new Set(legacyFiles(root, settings.legacy).files.map((file) => path.resolve(root, file)));
        legacyRoutes = routes
          .filter(({ origin, entrypoint }) => origin === 'project' && files.has(path.resolve(root, entrypoint)))
          .map(({ pattern }) => pattern);
      },

      // The second look, at the pages a browser will get.
      'astro:build:done': async ({ dir, assets, logger }) => {
        const out = fileURLToPath(dir);
        const legacy = new Set(
          legacyRoutes
            .flatMap((pattern) => assets.get(pattern) ?? [])
            .map((file) => path.relative(out, fileURLToPath(file)).split(path.sep).join('/'))
            .filter((file) => file.endsWith('.html')),
        );
        // A page on the legacy list is outside the rules, so it can't keep a policy it would break.
        const ours = (policy: string): boolean => policy.includes("base-uri 'none'") && policy.includes(frameSrc(settings.embeds));
        for (const file of legacy) {
          const page = path.join(out, file);
          writeFileSync(page, withoutPolicy(readFileSync(page, 'utf8'), ours));
        }

        // Each page may frame only the hosts its own frames come from, and a page with no frame, none.
        for (const file of builtPages(out)) {
          if (legacy.has(file)) continue;
          const page = path.join(out, file);
          const html = readFileSync(page, 'utf8');
          const narrowed = withOwnFrames(html, settings.embeds);
          if (narrowed !== html) writeFileSync(page, narrowed);
        }

        // A picture's original that no page links to still says where a photo was taken. It goes before the check reads the built site.
        const originals = removeUnlinkedOriginals(out, assetsFolder);

        const result = withoutRepeats(checkBuilt(root, out, settings, { base, legacy }), said);
        if (resultFile) {
          writeFileSync(resultFile, JSON.stringify(result));
          return;
        }
        if (result.problems.some(({ level }) => level === 'error')) {
          throw new Error(`The built pages have problems, so the build failed.\n\n${reportBuilt(result)}`);
        }
        if (result.problems.length > 0) logger.warn(reportBuilt(result));
        else if (result.legacy.length > 0) logger.warn(legacyNote(result.legacy));
        logger.info(`The built HTML of ${result.pages} ${result.pages === 1 ? 'page' : 'pages'} is inside the allow-list.`);

        if (originals.length > 0) {
          logger.info(`Took ${originals.length} ${originals.length === 1 ? 'original picture' : 'original pictures'} out of the built site. No page links to ${originals.length === 1 ? 'it' : 'them'}, and the pages use the smaller copies.`);
        }

        // The headers the host sends. A site that still has a file of its own keeps it, and is told.
        if (!writeHeaders(out, base)) {
          logger.info('public/_headers is the site\u2019s own copy, so it was kept. Delete it and the build writes the headers itself.');
        }

        // Old addresses, sent on by the host itself: a real 301, not a page that forwards the browser.
        const moved = writeRedirects(out, root);
        if (moved > 0) logger.info(`_redirects sends ${moved} old ${moved === 1 ? 'address' : 'addresses'} on.`);

        // The picture a shared link shows, for every page that names none.
        const shared = await writeShareImages(out, root, site, base, siteName(root), { article: siteWordsAt(root).readMore, site: siteActionAt(root) });
        if (shared.drawn > 0) logger.info(`Drew ${shared.drawn} share ${shared.drawn === 1 ? 'image' : 'images'}.`);
        else if (shared.why) logger.info(shared.why);

        // For search engines and AI tools, once the pages are known to be good.
        const drawn = { forms: drawnForms(settings.forms, site, base), words: siteWordsAt(root), business: siteBusinessAt(root) };
        const lists = drawnLists(root, settings.lists, settings.registry, base, drawn);
        const lang = siteLangAt(root);
        writeCopies(out, root, pageFiles(root), settings.registry, { ...drawn, lang, entries: (attributes) => entriesMarkdown(lists, lang, attributes) }, (page) => drawnSource(root, page, settings.lists, lang));
        const found = writeFound(out, site, base, theirSitemap, siteName(root));
        if (found.listed > 0) logger.info(`sitemap.xml lists ${found.listed} ${found.listed === 1 ? 'page' : 'pages'}, and robots.txt points to it.`);
        else if (!found.sitemap) logger.info(`No sitemap: the site's address isn't set. Add "url": "https://..." to ${siteFile}.`);
      },
    },
  };
}
