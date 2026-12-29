import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CarapacePlugin, Plugins } from './plugin.js';

/**
 * Where a site switches on blocks of its own: ones it wrote, ones built on Carapace's,
 * and ones from a package. It is the site's own code, so the Astro config has no reason
 * to change when a block is added.
 *
 * ```js
 * // src/blocks.mjs
 * export const blocks = { quiz: { ..., component: './src/blocks/Quiz.astro' } };
 * export const plugins = [shop()]; // from a package, when there is one
 * ```
 */
export const blocksFile = 'src/blocks.mjs';

const wrong = (what: string, fix: string): Error => new Error(`${blocksFile}: ${what}\n  fix: ${fix}`);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What `src/blocks.mjs` adds, as plugins. Nothing when the site has no such file. */
export async function readBlocksFile(root: string): Promise<Plugins> {
  const file = path.join(root, blocksFile);
  if (!existsSync(file)) return [];
  let module: Record<string, unknown>;
  try {
    // Node keeps a module it has loaded. The file's time in the address makes dev read an edit.
    module = (await import(`${pathToFileURL(file).href}?t=${statSync(file).mtimeMs}`)) as Record<string, unknown>;
  } catch (error) {
    throw wrong(`it couldn't be loaded. ${error instanceof Error ? error.message : String(error)}`, 'It is plain JavaScript that Node runs as it is: no TypeScript, and every import is a package or a file with its ending.');
  }
  const odd = Object.keys(module).find((name) => name !== 'blocks' && name !== 'plugins');
  if (odd !== undefined) {
    throw wrong(
      `it exports '${odd}'.`,
      'It has two exports and no other: export const blocks = { ... } for the site’s own blocks, and export const plugins = [ ... ] for ones from a package.',
    );
  }
  const { blocks, plugins } = module;
  if (blocks !== undefined && !isObject(blocks)) throw wrong('blocks must hold each block by its tag.', "Write it like export const blocks = { quiz: { ..., component: './src/blocks/Quiz.astro' } }.");
  if (plugins !== undefined && !Array.isArray(plugins)) throw wrong('plugins must be a list.', 'Write it like export const plugins = [shop()].');
  const own: CarapacePlugin[] = blocks && Object.keys(blocks).length > 0 ? [{ name: blocksFile, components: blocks as CarapacePlugin['components'] }] : [];
  return [...((plugins as Plugins | undefined) ?? []), ...own];
}
