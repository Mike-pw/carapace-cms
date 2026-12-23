# @carapace-cms/astro

The Carapace integration for Astro. Not ready to use yet: this is the v0.1 skeleton.

```js
// astro.config.mjs
import { defineConfig } from 'astro/config';
import carapace from '@carapace-cms/astro';

export default defineConfig({
  integrations: [carapace()],
});
```

See [SPEC.md](../../SPEC.md) for the design.
