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
   * The site's forms, by name: `{ contact: { endpoint: 'https://...' } }`. A
   * page picks one with `{% form name="contact" %}`, so content never holds an
   * address. A form whose name isn't here fails the build. v0.1 ships no
   * backend; a host adapter can supply one later.
   */
  forms?: Readonly<Record<string, { endpoint: string }>>;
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
  const forms = options.forms ?? {};
  for (const [name, { endpoint }] of Object.entries(forms)) {
    if (!isSafeUrl(endpoint)) {
      throw new Error(`The endpoint of form '${name}' must be ${urlRule}. Got '${endpoint}' instead.`);
    }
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
                    ? `export const forms = ${JSON.stringify(forms)};`
                    : undefined,
              },
            ],
          },
        });
      },
    },
  };
}
