import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

// Two plugins that register the same tag. The config can't be loaded, so nothing is checked or built.
const sticker = (name) => ({
  name,
  components: {
    sticker: {
      description: 'A short label.',
      useWhen: 'A word or two should stand out as a label.',
      attributes: { label: { type: 'string', description: 'The words on the sticker.', required: true } },
      children: 'none',
      example: '{% sticker label="New" /%}',
      markdown: ({ label }) => String(label),
      behaviour: null,
      component: './src/blocks/Badge.astro',
    },
  },
});

export default defineConfig({
  integrations: [markdoc(), carapace({ plugins: [sticker('labels'), sticker('stickers')] })],
});
