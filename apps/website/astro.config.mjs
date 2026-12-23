// @ts-check
import markdoc from '@astrojs/markdoc';
import sitemap from '@astrojs/sitemap';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://carapace-cms.com',
  // One CSS file for the whole site, never inlined into a page.
  build: { inlineStylesheets: 'never' },
  integrations: [markdoc(), carapace({ layout: './src/layouts/Page.astro' }), sitemap()],
});
