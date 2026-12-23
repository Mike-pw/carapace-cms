import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  integrations: [markdoc(), carapace({ formEndpoint: 'https://forms.example.com/contact' })],
});
