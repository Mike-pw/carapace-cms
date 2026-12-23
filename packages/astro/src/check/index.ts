import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { contentFolder } from '../folders.js';
import { settingsFrom, type Settings } from '../settings.js';
import { checkPage, type Problem } from './page.js';

export type { Problem } from './page.js';
export { checkPage } from './page.js';

export interface CheckResult {
  /** How many pages were read. */
  pages: number;
  /** Every problem in every page, by file and then by line. */
  problems: Problem[];
}

/**
 * Checks every page in a site's `content/` folder: the front matter against
 * the schema, and the body against the registry and the site's settings. It
 * reads files and nothing else, so the result is the same on a laptop and in CI.
 */
export function check(root: string, settings: Settings = settingsFrom()): CheckResult {
  const folder = path.join(root, contentFolder);
  if (!existsSync(folder)) {
    throw new Error(`There is no ${contentFolder}/ folder in ${root}. Run carapace check from the site's root, or pass --root.`);
  }
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.mdoc'))
    .map((file) => `${contentFolder}/${file.split(path.sep).join('/')}`)
    .sort();
  return {
    pages: files.length,
    problems: files.flatMap((file) => checkPage(readFileSync(path.join(root, file), 'utf8'), file, settings)),
  };
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The result as text: one problem, then its fix on the next line. */
export function report({ pages, problems }: CheckResult): string {
  const errors = problems.filter(({ level }) => level === 'error').length;
  const warnings = problems.length - errors;
  const withProblems = new Set(problems.map(({ file }) => file)).size;
  const lines = problems.flatMap(({ level, file, line, message, fix }) => [
    `${file}:${line}  ${level === 'error' ? 'error' : 'warning'}  ${message}`,
    `  fix: ${fix}`,
    '',
  ]);
  const found = [errors && count(errors, 'error'), warnings && count(warnings, 'warning')].filter(Boolean).join(' and ');
  lines.push(
    found
      ? `${found} in ${count(withProblems, 'page')}. ${count(pages, 'page')} checked.`
      : `No problems in ${count(pages, 'page')}.`,
  );
  return `${lines.join('\n')}\n`;
}
