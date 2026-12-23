import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';
import reviews from './plugin.mjs';

// The plugins are listed here and nowhere else. markdoc.config.mjs and
// src/content.config.ts are the same two lines every site has.
export default defineConfig({
  integrations: [markdoc(), carapace({ layout: './src/layouts/Page.astro', plugins: [reviews()] })],
});
