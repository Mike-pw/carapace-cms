// @ts-check
import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://carapace-cms.com',
  integrations: [markdoc(), carapace()],
});
