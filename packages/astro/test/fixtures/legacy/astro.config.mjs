import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

// A site that had pages before Carapace. Two of them aren't inside the rules yet.
export default defineConfig({
  integrations: [
    markdoc(),
    carapace({
      legacy: [
        'src/pages/old/**',
        'src/pages/gone.astro',
      ],
    }),
  ],
});
