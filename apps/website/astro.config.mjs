// @ts-check
import { defineConfig } from 'astro/config';
import carapace from '@carapace-cms/astro';

export default defineConfig({
  site: 'https://carapace-cms.com',
  integrations: [carapace()],
});
