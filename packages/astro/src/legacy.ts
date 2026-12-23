import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { contentFolder } from './folders.js';

// The names Astro looks for, in its order.
const configFiles = ['astro.config.mjs', 'astro.config.js', 'astro.config.ts', 'astro.config.mts'];

/** The site's Astro config file, or undefined when it has none. */
export const configFile = (root: string): string | undefined =>
  configFiles.map((name) => path.join(root, name)).find((each) => existsSync(each));

/**
 * The legacy list, checked: the hand-written pages of an existing site that
 * aren't inside the rules yet. Each entry is a file or a pattern from the
 * site's root. A page in `content/` can never be on it.
 */
export function legacyList(patterns: readonly string[] = []): readonly string[] {
  return patterns.map((given) => {
    const pattern = typeof given === 'string' ? given.trim().replace(/^\.\//, '') : '';
    const outside = pattern.startsWith('/') || pattern.includes('\\') || pattern.split('/').includes('..');
    if (pattern === '' || outside) {
      throw new Error(
        `An entry in the legacy list is a file or a pattern from the site's root, such as 'src/pages/old/**'. ` +
          `Got '${String(given)}' instead.`,
      );
    }
    if (pattern === contentFolder || pattern.startsWith(`${contentFolder}/`) || pattern.endsWith('.mdoc')) {
      throw new Error(
        `A page in ${contentFolder}/ is always checked, so it can't be on the legacy list. Remove '${pattern}'.`,
      );
    }
    return pattern;
  });
}

/** Folders that hold no pages of the site's own. */
const skipped = new Set(['node_modules', '.git', '.astro']);

export interface Legacy {
  /** Every file the list names, from the site's root, with forward slashes, in order. */
  files: string[];
  /** The entries that name no file. */
  unmatched: string[];
}

/** The files in a site that its legacy list names. */
export function legacyFiles(root: string, patterns: readonly string[]): Legacy {
  const files = new Set<string>();
  const unmatched: string[] = [];
  for (const pattern of patterns) {
    const found = globSync(pattern, { cwd: root, withFileTypes: true, exclude: (entry) => skipped.has(entry.name) })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
      // A page in content/ is never legacy, whatever the pattern says.
      .filter((file) => !file.endsWith('.mdoc'));
    if (found.length === 0) unmatched.push(pattern);
    for (const file of found) files.add(file);
  }
  return { files: [...files].sort(), unmatched };
}

/** The line of the site's config that holds an entry of the list, counted from 1. Line 1 when it can't be found. */
export function configLine(root: string, pattern: string): { file: string; line: number } {
  const file = configFile(root);
  if (!file) return { file: configFiles[0] ?? '', line: 1 };
  const index = readFileSync(file, 'utf8')
    .split('\n')
    .findIndex((line) => line.includes(`'${pattern}'`) || line.includes(`"${pattern}"`) || line.includes(`\`${pattern}\``));
  return { file: path.basename(file), line: index === -1 ? 1 : index + 1 };
}
