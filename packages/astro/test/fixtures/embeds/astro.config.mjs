import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  // The site's own embed list. It replaces the default, so YouTube is no longer on it.
  integrations: [markdoc(), carapace({ embeds: ['player.vimeo.com', 'www.loom.com'] })],
});
