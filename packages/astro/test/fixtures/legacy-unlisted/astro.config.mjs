import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

// The legacy fixture without its list: every page is held to the rules.
export default defineConfig({
  integrations: [markdoc(), carapace()],
});
