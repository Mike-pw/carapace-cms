import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { configFile } from './legacy.js';
import { integrationName, settingsFrom, type Settings } from './settings.js';

// In its own file, away from what a site's pages import: Vite warns about an
// import it can't follow, and only the command needs this one.

/**
 * The settings in a site's Astro config, for `carapace check`, which runs
 * without Astro. It imports the config file the way Node does, so a config
 * that needs Vite to load (an import alias, say) can't be read this way.
 * A site with no config file, or without Carapace in it, gets the defaults.
 */
export async function loadSettings(root: string): Promise<Settings> {
  const file = configFile(root);
  if (!file) return settingsFrom();

  let config: unknown;
  try {
    config = ((await import(pathToFileURL(file).href)) as { default?: unknown }).default;
  } catch (error) {
    throw new Error(
      `carapace check couldn't read ${path.basename(file)}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const integrations: unknown = (config as { integrations?: unknown } | undefined)?.integrations;
  const found = (Array.isArray(integrations) ? integrations.flat(Infinity) : []).find(
    (each): each is { settings: Settings } =>
      typeof each === 'object' && each !== null && (each as { name?: unknown }).name === integrationName && 'settings' in each,
  );
  return found?.settings ?? settingsFrom();
}
