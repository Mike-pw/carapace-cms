import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  integrations: [
    markdoc(),
    carapace({
      forms: {
        contact: { endpoint: 'https://forms.example.com/contact' },
        newsletter: { endpoint: 'https://forms.example.com/newsletter' },
      },
    }),
  ],
});
