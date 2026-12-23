import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

// Two plugins that register the same tag. The config can't be loaded, so nothing is checked or built.
const badge = (name) => ({
  name,
  components: {
    badge: {
      description: 'A short label.',
      useWhen: 'A word or two should stand out as a label.',
      attributes: { label: { type: 'string', description: 'The words on the badge.', required: true } },
      children: 'none',
      example: '{% badge label="New" /%}',
      markdown: ({ label }) => String(label),
      behaviour: null,
      component: './src/blocks/Badge.astro',
    },
  },
});

export default defineConfig({
  integrations: [markdoc(), carapace({ plugins: [badge('labels'), badge('stickers')] })],
});
