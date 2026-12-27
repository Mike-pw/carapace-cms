import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  integrations: [
    markdoc(),
    carapace({
      forms: {
        contact: {
          endpoint: 'https://forms.example.com/contact',
          fields: [
            { name: 'name', label: 'Name', type: 'text', required: true },
            { name: 'email', label: 'Email', type: 'email', required: true },
            { name: 'message', label: 'Message', type: 'long-text', required: true },
          ],
        },
        newsletter: {
          endpoint: 'https://forms.example.com/newsletter',
          fields: [{ name: 'email', label: 'Email', type: 'email', required: true }],
        },
      },
    }),
  ],
});
