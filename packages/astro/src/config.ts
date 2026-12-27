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
 * What a site sets is in `carapace.settings.json`. The two options that are code
 * or a list of files, `plugins` and `legacy`, go in the call: `site({ plugins: [...] })`.
 */
export default function site(options: CarapaceOptions = {}): AstroUserConfig {
  return { integrations: [markdoc(), carapace(options)] };
}
