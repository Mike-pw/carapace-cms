import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { formattedFiles, pageFiles } from './check/index.js';
import { registry } from './registry/index.js';

/**
 * How far an edit reaches, said at once and with no build (step L5, point 11): after an edit to a block, a
 * layout, a behaviour or a stylesheet, the pages in `content/` that use it. It is a search of the pages'
 * source, so it can count a block that a page only shows as example code. It says so, and names the command
 * that builds both sites and knows exactly.
 */

const blocksFile = 'src/blocks.mjs';
/** The most pages named on one line. The rest are a number. */
const named = 8;

const exact = 'This is a search of the pages’ source, so a block shown only as example code counts too. For the exact pages and what changed in each, run: npm run check -- --against main';

/** The site's own blocks, by tag, with the component each names. Read as text: the hook runs no code from the site. */
export function ownBlocks(root: string): Map<string, string> {
  const found = new Map<string, string>();
  const file = path.join(root, blocksFile);
  if (!existsSync(file)) return found;
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(/\bcomponent\s*:\s*['"`]([^'"`]+)['"`]/g)) {
    // The entry's name is the last key at the start of a line before it: `pullquote: {` or `'price-card': {`.
    const keys = [...text.slice(0, match.index).matchAll(/^\s*['"]?([a-z][a-z0-9-]*)['"]?\s*:\s*\{\s*$/gm)];
    const tag = keys.at(-1)?.[1];
    if (tag) found.set(tag, path.posix.normalize((match[1] ?? '').replace(/^\.\//, '')));
  }
  return found;
}

/** The pages whose source uses one of these tags, as files from the site's root. */
function pagesWith(root: string, tags: readonly string[]): string[] {
  if (tags.length === 0) return [];
  const uses = new RegExp(`\\{%\\s*(?:${tags.map((tag) => tag.replace(/[-]/g, '\\-')).join('|')})(?=[\\s/%])`);
  return formattedFiles(root).filter((file) => uses.test(readFileSync(path.join(root, file), 'utf8')));
}

const list = (pages: readonly string[]): string => `${pages.slice(0, named).join(', ')}${pages.length > named ? ` and ${pages.length - named} more` : ''}`;
const count = (n: number): string => `${n} ${n === 1 ? 'page' : 'pages'}`;

/**
 * What an edit to a file outside `content/` reaches, as lines for the agent. Empty when the file is not one
 * of these, or when no page uses it. `written` is the text the edit took out and put in, when the tool gave it.
 */
export function reachLines(root: string, file: string, written = ''): string[] {
  if (!file.startsWith('src/')) return [];
  const own = ownBlocks(root);

  if (file.endsWith('.css')) {
    // A class belongs to the block it starts with: `card-accent` to `card`. The longest name wins.
    const tags = [...new Set([...Object.keys(registry), ...own.keys()])].sort((a, b) => b.length - a.length);
    const classes = [...new Set([...written.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1] ?? ''))];
    const blocks = [...new Set(classes.flatMap((name) => tags.find((tag) => name === tag || name.startsWith(`${tag}-`)) ?? []))].sort();
    const tokens = [...new Set([...written.matchAll(/(?<![\w-])(--[a-z][\w-]*)\s*:/g)].map((match) => match[1] ?? ''))];
    const lines: string[] = [];
    const pages = pagesWith(root, blocks);
    if (pages.length > 0) lines.push(`${file}  For your information, nothing is wrong. This edit styles ${blocks.map((tag) => `'${tag}'`).join(', ')}, which ${count(pages.length)} use: ${list(pages)}.`);
    if (tokens.length > 0) lines.push(`${file}  For your information, nothing is wrong. This edit sets ${tokens.join(', ')}. A value of the theme reaches every rule that uses it, which can be every page.`);
    return lines.length > 0 ? [...lines, `  ${exact}`, ''] : [];
  }

  if (file === blocksFile || [...own.values()].includes(file)) {
    const tags = file === blocksFile ? [...own.keys()] : [...own].filter(([, component]) => component === file).map(([tag]) => tag);
    const pages = pagesWith(root, tags);
    if (pages.length === 0) return [];
    return [`${file}  For your information, nothing is wrong. ${tags.length === 1 ? `The block '${tags[0]}' is` : `The blocks ${tags.map((tag) => `'${tag}'`).join(', ')} are`} used on ${count(pages.length)}: ${list(pages)}.`, `  ${exact}`, ''];
  }

  // A layout, a part of one, or a behaviour: what draws or runs on every page.
  if (/^src\/(layouts|behaviours|components)\//.test(file) && /\.(astro|ts|js|mjs)$/.test(file)) {
    const pages = pageFiles(root).length;
    return [`${file}  For your information, nothing is wrong. A layout or a behaviour can reach every page, and the site has ${pages}. Look at the home page, one long page and one with a form.`, `  ${exact}`, ''];
  }
  return [];
}
