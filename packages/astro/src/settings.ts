import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ownBlocks } from './blocks.js';
import { embedList } from './embeds.js';
import { configFile, legacyList } from './legacy.js';
import { resolvePlugins, type Plugins, type Resolved } from './plugin.js';
import { isSafeUrl, urlRule } from './url.js';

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
  /**
   * The embed list: the hosts an iframe may come from, such as
   * `['player.vimeo.com', 'www.loom.com']`. Each entry is one exact host and
   * never covers its subdomains. Setting it replaces the default,
   * `www.youtube-nocookie.com` and `player.vimeo.com`. The CSP `frame-src`
   * is written from the same list.
   */
  embeds?: readonly string[];
  /**
   * The legacy list, for a site that had pages before Carapace: the
   * hand-written pages that aren't inside the rules yet, as files or patterns
   * from the site's root, such as `['src/pages/old/**']`. A listed page skips
   * the check on the built HTML and gets no Content Security Policy.
   * `carapace check` and the build name every listed page on every run. The
   * aim is a list that shrinks to nothing. A page in `content/` can't be on it.
   */
  legacy?: readonly string[];
  /**
   * The site's plugins, in the order they run. Each one can add front matter
   * fields (`schema`), blocks (`components`) and a check (`check`). A preset
   * is a plugin list, so a list can sit in the list:
   * `plugins: [recommended, tabs()]`. Two plugins that register the same tag
   * are a config error.
   */
  plugins?: Plugins;
}

/** The options, checked, with the defaults filled in. What `check` and the build both read. */
export interface Settings extends Resolved {
  forms: Readonly<Record<string, { endpoint: string }>>;
  embeds: readonly string[];
  legacy: readonly string[];
}

export function settingsFrom(options: CarapaceOptions = {}): Settings {
  const forms = options.forms ?? {};
  for (const [name, { endpoint }] of Object.entries(forms)) {
    if (!isSafeUrl(endpoint)) {
      throw new Error(`The endpoint of form '${name}' must be ${urlRule}. Got '${endpoint}' instead.`);
    }
  }
  return {
    forms,
    embeds: embedList(options.embeds),
    legacy: legacyList(options.legacy),
    ...resolvePlugins(options.plugins, ownBlocks),
  };
}

const shared = Symbol.for('@carapace-cms/astro:settings');

/**
 * Keeps the site's settings where the other two config files can read them.
 * A site lists its plugins once, in `carapace({ plugins })`, and the Markdoc
 * preset (`markdoc.config.mjs`) and the pages collection
 * (`src/content.config.ts`) need the same list. Astro loads all three in one
 * process, but as separate copies of this package, so the settings sit on
 * `globalThis` under a symbol every copy can find.
 */
export function shareSettings(settings: Settings): void {
  (globalThis as { [shared]?: Settings })[shared] = settings;
}

/** The settings of the site being built, or the defaults when `carapace()` hasn't run. */
export function sharedSettings(): Settings {
  return (globalThis as { [shared]?: Settings })[shared] ?? settingsFrom();
}

/**
 * Set by `carapace check` when it runs the build: the file the build writes
 * the result of the check on the built HTML to, in place of stopping.
 */
export const checkResultVariable = 'CARAPACE_CHECK_RESULT';

/** The integration's name, and how `carapace check` finds it in a site's config. */
export const integrationName = '@carapace-cms/astro';

/**
 * The settings in a site's Astro config, for `carapace check`, which runs
 * without Astro. It imports the config file the way Node does, so a config
 * that needs Vite to load (an import alias, say) can't be read this way.
 * A site with no config file, or without Carapace in it, gets the defaults.
 */
export async function loadSettings(root: string): Promise<Settings> {
  const file = configFile(root);
  if (!file) return settingsFrom();

  let config: unknown;
  try {
    config = ((await import(pathToFileURL(file).href)) as { default?: unknown }).default;
  } catch (error) {
    throw new Error(
      `carapace check couldn't read ${path.basename(file)}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const integrations: unknown = (config as { integrations?: unknown } | undefined)?.integrations;
  const found = (Array.isArray(integrations) ? integrations.flat(Infinity) : []).find(
    (each): each is { settings: Settings } =>
      typeof each === 'object' && each !== null && (each as { name?: unknown }).name === integrationName && 'settings' in each,
  );
  return found?.settings ?? settingsFrom();
}
