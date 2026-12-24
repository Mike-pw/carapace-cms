// @ts-check
import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  // Carapace checks every page and draws it. Its options and plugins go in carapace({ ... }).
  integrations: [markdoc(), carapace({ layout: './src/layouts/Site.astro' })],
});
