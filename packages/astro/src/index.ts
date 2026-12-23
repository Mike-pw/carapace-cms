import type { AstroIntegration } from 'astro';

export { registry } from './registry/index.js';
export type {
  AttributeType,
  AttributeValue,
  Registry,
  RegistryAttribute,
  RegistryEntry,
} from './registry/index.js';

/** Options for `carapace()`. Empty until v0.1 adds the preset switches. */
export interface CarapaceOptions {}

/**
 * The Carapace integration. v0.1 skeleton: it registers with Astro and
 * nothing else yet. The block registry is data only so far. The allow-list,
 * routing and `check` land here next (see SPEC.md, Roadmap v0.1).
 */
export default function carapace(_options: CarapaceOptions = {}): AstroIntegration {
  return {
    name: '@carapace-cms/astro',
    hooks: {
      'astro:config:setup': ({ logger }) => {
        logger.info('Carapace skeleton loaded (no blocks or checks yet).');
      },
    },
  };
}
