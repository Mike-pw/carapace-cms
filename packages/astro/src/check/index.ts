import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { contentFolder } from '../folders.js';
import { configLine, legacyFiles } from '../legacy.js';
import { settingsFrom, type Settings } from '../settings.js';
import { checkPage, type FindFile, type Problem } from './page.js';

export type { FindFile, Problem } from './page.js';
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
  /** A file a page names, looked for from the page's own folder. */
  const findFrom =
    (page: string): FindFile =>
    (src) => {
      const file = path.resolve(root, path.dirname(page), src.replace(/[?#].*$/, ''));
      return {
        path: path.relative(root, file).split(path.sep).join('/'),
        exists: statSync(file, { throwIfNoEntry: false })?.isFile() ?? false,
      };
    };

  return {
    pages: files.length,
    problems: [
      ...files.flatMap((file) => checkPage(readFileSync(path.join(root, file), 'utf8'), file, settings, findFrom(file))),
      ...legacyProblems(root, settings.legacy),
    ],
  };
}

/**
 * The legacy list, said out loud on every run: a warning for each page on it,
 * and for each entry that names no file. The list is meant to shrink to nothing.
 */
function legacyProblems(root: string, patterns: readonly string[]): Problem[] {
  const { files, unmatched } = legacyFiles(root, patterns);
  return [
    ...files.map(
      (file): Problem => ({
        level: 'warn',
        file,
        line: 1,
        message: 'This page is on the legacy list, so the allow-list and the Content Security Policy skip it.',
        fix: 'Bring the page inside the rules, then take it off the list: carapace({ legacy: [...] }) in astro.config.mjs.',
      }),
    ),
    ...unmatched.map((pattern): Problem => {
      const { file, line } = configLine(root, pattern);
      return {
        level: 'warn',
        file,
        line,
        message: `The legacy list names '${pattern}', and no file matches it.`,
        fix: `Remove '${pattern}' from carapace({ legacy: [...] }).`,
      };
    }),
  ];
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The result as text: one problem, then its fix on the next line. */
export function report({ pages, problems }: CheckResult): string {
  const errors = problems.filter(({ level }) => level === 'error').length;
  const warnings = problems.length - errors;
  const withProblems = new Set(problems.map(({ file }) => file)).size;
  // A warning about the legacy list is on a file that isn't a page.
  const onlyPages = problems.every(({ file }) => file.endsWith('.mdoc'));
  const lines = problems.flatMap(({ level, file, line, message, fix }) => [
    `${file}:${line}  ${level === 'error' ? 'error' : 'warning'}  ${message}`,
    `  fix: ${fix}`,
    '',
  ]);
  const found = [errors && count(errors, 'error'), warnings && count(warnings, 'warning')].filter(Boolean).join(' and ');
  lines.push(
    found
      ? `${found} in ${count(withProblems, onlyPages ? 'page' : 'file')}. ${count(pages, 'page')} checked.`
      : `No problems in ${count(pages, 'page')}.`,
  );
  return `${lines.join('\n')}\n`;
}
