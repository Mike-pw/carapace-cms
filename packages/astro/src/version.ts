import { readFileSync } from 'node:fs';

/** The file at a site's root that says which Carapace version its content was last migrated to. */
export const versionFile = '.carapace-version';

/**
 * The installed version of this package. `../package.json` is the package's own
 * file from `src/` and from `dist/` alike.
 */
export const packageVersion: string = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
).version;

/** A version as npm writes one: 1.2.3, or 1.2.3-beta.1. */
export const isVersion = (text: string): boolean => /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(text);
