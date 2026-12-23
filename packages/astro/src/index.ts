import type { AstroIntegration } from 'astro';
import { isSafeUrl, urlRule } from './url.js';

export { registry } from './registry/index.js';
export type {
  AttributeType,
  AttributeValue,
  Registry,
  RegistryAttribute,
  RegistryEntry,
} from './registry/index.js';

export interface CarapaceOptions {
  /**
   * Where the `form` block posts to. A page that uses `form` fails to build
   * without it. A stand-in until the site config holds it.
   */
  formEndpoint?: string;
}

/** What the block components read from the site's settings. They import it by this name. */
const settingsModule = 'virtual:carapace/settings';

/**
 * The Carapace integration. So far it hands the site's settings to the block
 * components. The blocks themselves come from the Markdoc preset
 * (`@carapace-cms/astro/markdoc`). Routing, the allow-list and `check` land
 * here next (see SPEC.md, Roadmap v0.1).
 */
export default function carapace(options: CarapaceOptions = {}): AstroIntegration {
  const { formEndpoint } = options;
  if (formEndpoint !== undefined && !isSafeUrl(formEndpoint)) {
    throw new Error(`carapace({ formEndpoint }) must be ${urlRule}. Got '${formEndpoint}' instead.`);
  }

  return {
    name: '@carapace-cms/astro',
    hooks: {
      'astro:config:setup': ({ updateConfig }) => {
        updateConfig({
          vite: {
            plugins: [
              {
                name: '@carapace-cms/astro:settings',
                resolveId: (id: string) => (id === settingsModule ? `\0${settingsModule}` : undefined),
                load: (id: string) =>
                  id === `\0${settingsModule}`
                    ? `export const formEndpoint = ${JSON.stringify(formEndpoint ?? null)};`
                    : undefined,
              },
            ],
          },
        });
      },
    },
  };
}
