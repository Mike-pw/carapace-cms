import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

// No layout and no stylesheet of its own: the package draws the page.
export default defineConfig({
  integrations: [markdoc(), carapace()],
});
