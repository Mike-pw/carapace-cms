import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import Markdoc from '@markdoc/markdoc';
import { builtAddresses } from '../addresses.js';
import { contentFolder } from '../folders.js';
import { ownPrefix, type CarapacePlugin, type Site, type SitePage } from '../plugin.js';
import { settingsFrom, type Settings } from '../settings.js';
import { isTemplate, isUnderscore } from '../template.js';
import { ownChecks } from './builtin.js';
import { address, builtPages, type BuiltResult } from './html.js';
import type { Problem } from './page.js';

export type { FindFile, Problem } from './page.js';
export { checkPage } from './page.js';

export interface CheckResult {
  /** How many pages were read. */
  pages: number;
  /** Every problem in every page, by file and then by line. Problems in other files come after. */
  problems: Problem[];
}

/** The metadata of a page as data, for a plugin's check. Empty when there is none, or it isn't a list of fields. */
function dataOf(source: string): Record<string, unknown> {
  try {
    const raw = Markdoc.parse(source).attributes.frontmatter as string | undefined;
    const data: unknown = raw === undefined ? undefined : parseYaml(raw);
    return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Every `.mdoc` file in `content/`, from the site's root, with forward slashes, in order. */
function mdocFiles(root: string, command: string): string[] {
  const folder = path.join(root, contentFolder);
  if (!existsSync(folder)) {
    throw new Error(`There is no ${contentFolder}/ folder in ${root}. Run ${command} from the site's root, or pass --root.`);
  }
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.mdoc'))
    .map((file) => `${contentFolder}/${file.split(path.sep).join('/')}`)
    .sort();
}

/** Every page in `content/`, from the site's root, with forward slashes, in order. A file whose name starts with `_` is not one. */
export const pageFiles = (root: string, command = 'carapace check'): string[] => mdocFiles(root, command).filter((file) => !isUnderscore(file));

/** The files in `content/` whose name starts with `_`: a collection's template, and anything else that is no page. */
export const underscoreFiles = (root: string, command = 'carapace check'): string[] => mdocFiles(root, command).filter(isUnderscore);

/** Every file `carapace format` writes: the pages, and each collection's template. */
export const formattedFiles = (root: string, command = 'carapace check'): string[] => mdocFiles(root, command).filter((file) => !isUnderscore(file) || isTemplate(file));

/** The site as a check sees it: every page in `content/`, read from disk. */
function siteOf(root: string, settings: Settings): Site {
  const pages = pageFiles(root)
    .map((file): SitePage => {
      const source = readFileSync(path.join(root, file), 'utf8');
      return { file, source, data: dataOf(source) };
    });
  return { root, registry: settings.registry, pages };
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** Runs every plugin's check, Carapace's own first and then the site's, in config order. */
function run(settings: Settings, site: Site): Problem[] {
  const plugins: CarapacePlugin[] = [...ownChecks(settings), ...settings.plugins];
  return plugins.flatMap(({ name, check }) => {
    if (!check) return [];
    let found: unknown;
    try {
      found = check(site);
    } catch (error) {
      throw new Error(`The check of plugin '${name}' failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!Array.isArray(found)) {
      throw new Error(`The check of plugin '${name}' must return a list of problems. Return an empty list when nothing is wrong.`);
    }
    return (found as Partial<Problem>[]).map(({ level, file, line, message, fix, about } = {}): Problem => {
      const whole =
        (level === 'error' || level === 'warn') && isText(file) && Number.isInteger(line) && (line ?? 0) >= 1 && isText(message) && isText(fix);
      if (!whole) {
        throw new Error(
          `The check of plugin '${name}' returned a problem that isn't whole. Every problem has a level ('error' or 'warn'), ` +
            `a file, a line (counted from 1), a message and a fix. Got ${JSON.stringify({ level, file, line, message, fix })}.`,
        );
      }
      // A row is Carapace's own to give: a site's plugin can't put its finding under one.
      return { level, file, line: line as number, message, fix, ...(about && name.startsWith(ownPrefix) ? { about } : {}) };
    });
  });
}

const isPage = (file: string): boolean => file.startsWith(`${contentFolder}/`) && file.endsWith('.mdoc');

/**
 * Checks a site's content, before anything is built: every page in `content/`
 * against the schema, the registry and the site's settings, and then whatever
 * the site's plugins check. It reads files and nothing else, so the result is
 * the same on a laptop and in CI.
 */
export function check(root: string, settings: Settings = settingsFrom()): CheckResult {
  const site = siteOf(root, settings);
  return {
    pages: site.pages.length,
    // Pages first, by file and then by line, whichever plugin found the problem. The rest keep their order.
    problems: run(settings, site).sort((a, b) => {
      const [pageA, pageB] = [isPage(a.file), isPage(b.file)];
      if (!pageA || !pageB) return Number(pageB) - Number(pageA);
      return a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1;
    }),
  };
}

export interface BuiltOptions {
  /** The site's base path, so a script at `/docs/_astro/x.js` is found in the output folder. */
  base?: string;
  /** The built files of the pages on the legacy list, from the output folder, with forward slashes. */
  legacy?: ReadonlySet<string>;
}

/**
 * Checks a built site, in `dir`: every HTML file except the pages on the
 * legacy list, against the allow-list, and then whatever the site's plugins
 * check in a built page.
 */
export function checkBuilt(root: string, dir: string, settings: Settings, options: BuiltOptions = {}): BuiltResult {
  const all = builtPages(dir);
  const files = all.filter((file) => !options.legacy?.has(file));
  const built = {
    dir,
    base: (options.base ?? '/').replace(/\/?$/, '/'),
    pages: files.map((file) => ({
      file,
      address: address(file),
      // Read when a check asks, so a large site isn't held in memory.
      get html(): string {
        return readFileSync(path.join(dir, file), 'utf8');
      },
    })),
  };
  return {
    pages: files.length,
    problems: run(settings, { ...siteOf(root, settings), built }),
    legacy: all.filter((file) => options.legacy?.has(file)).map(address),
    addresses: builtAddresses(dir, built.base),
  };
}

/** The problems of the second run that the first one didn't already report. A check that ignores `site.built` says everything twice. */
export function withoutRepeats(built: BuiltResult, before: readonly Problem[]): BuiltResult {
  const said = new Set(before.map(({ file, line, message }) => `${file}:${line} ${message}`));
  return { ...built, problems: built.problems.filter(({ file, line, message }) => !said.has(`${file}:${line} ${message}`)) };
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
