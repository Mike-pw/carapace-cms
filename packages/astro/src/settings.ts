import { ownBlocks } from './blocks.js';
import { embedList } from './embeds.js';
import type { Forms } from './forms.js';
import { frontmatterFields } from './frontmatter.js';
import { legacyList } from './legacy.js';
import { listsFrom, type Lists } from './lists.js';
import { settingsFile } from './settings-file.js';
import { resolvePlugins, type Plugins, type Resolved } from './plugin.js';
import { isSafeUrl, urlRule } from './url.js';

export interface CarapaceOptions {
  /**
   * The site's forms, by name: `{ contact: { endpoint: 'https://...', fields: [...] } }`.
   * A page picks one with `{% form name="contact" /%}`, so content never holds
   * an address. A form whose name isn't here fails the build. Carapace ships
   * no receiver: a form posts to a form service the owner names. What a form
   * holds is in `forms.ts`.
   */
  forms?: Forms;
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
   * The site's plugins, in the order they run. Each one can add metadata
   * fields (`schema`), blocks (`components`) and a check (`check`). A preset
   * is a plugin list, so a list can sit in the list:
   * `plugins: [recommended, shop()]`. Two plugins that register the same tag
   * are a config error.
   */
  plugins?: Plugins;
  /**
   * Visitor counts, off unless set. `{ cloudflare: '<token>' }` loads
   * Cloudflare Web Analytics on every page in `content/`. The token is the
   * one in the snippet Cloudflare shows under Web Analytics, and it is public:
   * every visitor's browser sees it. Nothing else can put an analytics script
   * on a page, because the page's Content Security Policy refuses a script
   * the build didn't write.
   */
  analytics?: { cloudflare?: string };
  /**
   * The site's collections, by the name of each one's folder in
   * `content/`: `{ recipes: { pages: true, fields: { serves: { type: 'number' } } } }`.
   * Every `.mdoc` file in the folder is one entry, held to the collection's fields
   * by the check. See SPEC.md, "Collections".
   */
  collections?: unknown;
  /** The old name of `collections`. It is still read, with a warning, and it stops working in 1.0. */
  lists?: unknown;
}

/** The options, checked, with the defaults filled in. What `check` and the build both read. */
export interface Settings extends Resolved {
  forms: Forms;
  embeds: readonly string[];
  legacy: readonly string[];
  /** The analytics the site asked for. Empty when it asked for none. */
  analytics: { cloudflare?: string };
  /** The site's collections, by folder name. Empty when it has none. */
  lists: Lists;
  /** True when the site still sets its collections under the old name, `lists`. The check warns. */
  oldListsName: boolean;
}

export function settingsFrom(options: CarapaceOptions = {}): Settings {
  const forms = options.forms ?? {};
  for (const [name, form] of Object.entries(forms)) {
    // A form with no address is the check's to report, with its line. One that isn't an address at all stops here.
    const endpoint: unknown = (form as { endpoint?: unknown } | null)?.endpoint;
    if (endpoint === undefined) continue;
    if (typeof endpoint !== 'string' || !isSafeUrl(endpoint)) {
      throw new Error(`The endpoint of form '${name}' must be ${urlRule}. Got '${String(endpoint)}' instead.`);
    }
  }
  const token = options.analytics?.cloudflare;
  if (token !== undefined && !cloudflareToken.test(token)) {
    throw new Error(
      `analytics.cloudflare must be the token from Cloudflare's Web Analytics snippet: 32 characters, 0 to 9 and a to f. ` +
        `Got '${token}' instead. In Cloudflare, open Web Analytics, pick the site, and copy the token from the snippet.`,
    );
  }
  if (options.collections !== undefined && options.lists !== undefined) {
    throw new Error(`${settingsFile}: "collections" and "lists" are both set, and "lists" is the old name of "collections".\n  fix: Move what is under "lists" into "collections", and take "lists" out.`);
  }
  const resolved = resolvePlugins(options.plugins, ownBlocks);
  return {
    forms,
    analytics: token === undefined ? {} : { cloudflare: token },
    embeds: embedList(options.embeds),
    legacy: legacyList(options.legacy),
    lists: listsFrom(options.collections ?? options.lists, [...Object.keys(frontmatterFields), ...Object.keys(resolved.fields)]),
    oldListsName: options.lists !== undefined,
    ...resolved,
  };
}

/** What a Cloudflare Web Analytics token looks like. */
const cloudflareToken = /^[0-9a-f]{32}$/;

const shared = Symbol.for('@carapace-cms/astro:settings');

/**
 * Keeps the site's settings where the other two config files can read them.
 * A site lists its blocks and plugins once (`src/blocks.mjs`, or `carapace({ plugins })`), and the Markdoc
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
