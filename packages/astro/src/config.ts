import markdoc from '@astrojs/markdoc';
import type { AstroUserConfig } from 'astro';
import carapace, { type CarapaceOptions } from './index.js';

/**
 * A whole Astro config for a Carapace site, so the site's own file is two lines
 * and has no reason to change:
 *
 * ```js
 * // astro.config.mjs
 * import site from '@carapace-cms/astro/config';
 * export default site();
 * ```
 *
 * What a site sets is in `carapace.settings.json`, and its own blocks are in
 * `src/blocks.mjs`. `legacy`, a list of files outside the rules, goes in the call:
 * `site({ legacy: [...] })`.
 */
export default function site(options: CarapaceOptions = {}): AstroUserConfig {
  // Carapace first: it reads the site's own blocks, and the Markdoc integration needs them when it is set up.
  return { integrations: [carapace(options), markdoc()] };
}
