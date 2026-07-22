import fs from 'node:fs';
import path from 'node:path';
import { readTokens } from '../lib/content-ops.ts';
import { tokensToCss } from '../lib/tokens.ts';

/**
 * Pure string-splicing, factored out from writeTokensCss below purely so
 * it's testable without a real dist/ directory on disk.
 */
export function injectTokensCss(globalsCssSource: string, tokensCss: string): string {
  return `${tokensCss}\n${globalsCssSource}`;
}

/**
 * Spec §10 item 12 — design tokens as data. Runs right after
 * site/build.ts's copyDir(STYLES_DIR, DIST), which has already copied
 * globals.css verbatim; this overwrites just that one file with the
 * generated `:root`/dark-scheme token block prepended ahead of its
 * static structural rules. readTokens() (lib/content-ops.ts) already
 * falls back to lib/tokens.ts's DEFAULT_TOKENS when the content repo has
 * no tokens/tokens.json yet, so a fresh install with no tokens edits
 * ever made produces byte-for-byte the same values globals.css used to
 * hardcode directly.
 */
export function writeTokensCss(distDir: string): void {
  const globalsPath = path.join(distDir, 'globals.css');
  const source = fs.readFileSync(globalsPath, 'utf8');
  const css = tokensToCss(readTokens());
  fs.writeFileSync(globalsPath, injectTokensCss(source, css));
}
