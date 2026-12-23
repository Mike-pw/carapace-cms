import markdoc from '@astrojs/markdoc';
import carapace from '@carapace-cms/astro';
import { defineConfig } from 'astro/config';

// A plugin whose check finds an error, which stops the build before anything is built.
const short = {
  name: 'short-titles',
  check: (site) =>
    site.pages
      .filter(({ data }) => String(data.title).length > 20)
      .map(({ file, data }) => ({
        level: 'error',
        file,
        line: 2,
        message: `The title is ${String(data.title).length} characters, and the most is 20.`,
        fix: 'Shorten the title to 20 characters or fewer.',
      })),
};

export default defineConfig({
  integrations: [markdoc(), carapace({ plugins: [short] })],
});
