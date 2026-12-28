import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtPages } from './check/html.js';
import { kindOf, type KindId } from './levels.js';

/**
 * A second opinion on accessibility, from axe-core (SPEC.md, "A second
 * opinion in a site's CI"). `carapace check` has rules of its own, and they
 * are the ones that stop a change. axe-core knows many more, so a change to
 * what draws every page (a layout, a block of the site's own, a script, the
 * styles) also gets its opinion, on the pull request, for the person who
 * decides. A change to content gets none.
 *
 * axe-core and jsdom are never in a site's install. `carapace ci` installs
 * the two, pinned by the lockfile in `axe/`, into a folder of its own.
 */

/**
 * The kinds of file that draw a page, and so can break one for a screen reader or a keyboard.
 * The build's settings and the packages are among them: a new version of Carapace, or of
 * Astro, redraws every page without a layout of the site's own being touched.
 */
const drawing: readonly KindId[] = ['layout', 'blocks', 'pages', 'code', 'styles', 'build', 'packages'];

/** True when a change touches something axe-core should look at. */
export const wantsAxe = (changed: readonly string[]): boolean => changed.some((file) => drawing.includes(kindOf(file)));

/** Where the package keeps what is installed for the second opinion: a `package.json` and its lockfile. */
export const axeSource = fileURLToPath(new URL('../axe/', import.meta.url));

/** Copies the two files into `folder`, ready for `npm ci` there. */
export function prepareAxe(folder: string): void {
  mkdirSync(folder, { recursive: true });
  for (const file of ['package.json', 'package-lock.json']) cpSync(path.join(axeSource, file), path.join(folder, file));
}

/** How many pages are looked at, which took about 5 seconds when measured. A layout is on every page, so the first pages show what the rest would. */
export const axePageLimit = 100;

export interface AxeFinding {
  /** axe-core's name for the rule, such as `image-alt`. */
  rule: string;
  /** What is wrong, in a sentence. */
  says: string;
  /** The built pages it is on, as addresses. */
  pages: string[];
  /** One element it is on, as it is in the page, cut short. */
  example: string;
  /** How many elements, over all the pages looked at. */
  count: number;
}

export interface AxeResult {
  /** How many pages were looked at, and how many the site has. */
  looked: number;
  pages: number;
  /** How many pages axe-core couldn't get through. They are not among the ones looked at. */
  unread: number;
  findings: AxeFinding[];
}

/**
 * The rules a site is most likely to meet, said the way Carapace says things.
 * Any other rule is said in axe-core's own sentence, which is plain enough to read.
 */
const plain: Readonly<Record<string, string>> = {
  'image-alt': 'A picture has no words for someone who can’t see it.',
  'link-name': 'A link has no words, so a screen reader can only say “link”.',
  'button-name': 'A button has no words, so a screen reader can only say “button”.',
  label: 'A field of a form has no label, so nobody using a screen reader knows what to type in it.',
  'select-name': 'A list to pick from has no label.',
  'heading-order': 'The headings skip a level, such as a big heading straight to a small one.',
  'empty-heading': 'A heading is empty.',
  'document-title': 'The page has no title.',
  'html-has-lang': 'The page doesn’t say which language it is in.',
  'duplicate-id': 'Two things on the page have the same id.',
  'duplicate-id-aria': 'Two things on the page have the same id, and something points at it by that id.',
  list: 'A list holds something that is not a list item.',
  listitem: 'A list item is outside a list.',
  'landmark-one-main': 'The page has no main part marked, so a screen reader can’t jump to it.',
  'landmark-unique': 'Two parts of the page, such as two navigations, have the same name, so a screen reader can’t tell them apart.',
  'page-has-heading-one': 'The page has no main heading.',
  'landmark-complementary-is-top-level': 'A sidebar is inside another part of the page.',
  region: 'Some of the page is outside its header, main part and footer.',
  'aria-allowed-attr': 'An element has an ARIA attribute that it can’t have.',
  'aria-required-attr': 'An element with a role lacks an attribute that role needs.',
  'aria-valid-attr-value': 'An ARIA attribute has a value that isn’t one it can have.',
  'aria-hidden-focus': 'Something hidden from screen readers can still be reached with the keyboard.',
  'nested-interactive': 'A button or link is inside another button or link.',
  'meta-viewport': 'The page stops a visitor from zooming in.',
  tabindex: 'Something takes the keyboard out of the page’s own order.',
  'frame-title': 'An embedded frame has no title.',
  'scrollable-region-focusable': 'A part of the page that scrolls can’t be reached with the keyboard.',
};

interface Violation {
  id: string;
  help: string;
  nodes: { html: string }[];
}
interface Axe {
  run(context: unknown, options: object): Promise<{ violations: Violation[] }>;
}
interface Dom {
  window: { eval(source: string): void; document: unknown; close(): void; axe: Axe };
}

/**
 * `index.html` is `/`, and `about/index.html` is `/about/`. A file's name is the change's to
 * pick, and it ends up in a comment on the pull request: so one line, with no control
 * characters, and no longer than an address ever is.
 */
const addressOf = (file: string): string => `/${file.replace(/(^|\/)index\.html$/, '$1')}`.replace(/[\s\p{C}]+/gu, ' ').slice(0, 120);

/** The home page, then the shortest addresses: the top of each part of the site. `builtPages` gives forward slashes on every system. */
const depth = (file: string): number => (file === 'index.html' ? 0 : file.split('/').length);

/** How long the pages are looked at, in milliseconds. Past it no new page is started, and the result says how many were looked at. */
export const axeTime = 60_000;

/**
 * Runs axe-core on the built pages in `dist`, with the axe-core and jsdom
 * installed in `installed`. No script of a page is run, and nothing a page
 * names is fetched: the page is read as it was built. Only what axe-core is
 * sure of is a finding. jsdom draws nothing, so colour contrast is left to
 * the theme check.
 */
export async function axePages(dist: string, installed: string, limit = axePageLimit, time = axeTime): Promise<AxeResult> {
  const require = createRequire(path.join(installed, 'package.json'));
  const source = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  const { JSDOM, VirtualConsole } = require('jsdom') as { JSDOM: new (html: string, options: object) => Dom; VirtualConsole: new () => unknown };
  const all = builtPages(dist).filter((file) => file !== '404.html');
  const files = [...all].sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1)).slice(0, limit);
  const found = new Map<string, AxeFinding>();
  const started = Date.now();
  let looked = 0;
  let unread = 0;
  for (const file of files) {
    if (Date.now() - started > time) break;
    let dom: Dom | undefined;
    try {
      dom = new JSDOM(readFileSync(path.join(dist, file), 'utf8'), { runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
      dom.window.eval(source);
      const { violations } = await dom.window.axe.run(dom.window.document, {
        // Without this a page with a video waits for a file that is never loaded.
        preload: false,
        // A frame holds another site's page, which is never loaded here. Without this each one is waited on for half a second.
        iframes: false,
        rules: { 'color-contrast': { enabled: false } },
        resultTypes: ['violations'],
      });
      for (const { id, help, nodes } of violations) {
        const finding = found.get(id) ?? { rule: id, says: plain[id] ?? `${help.replace(/\.$/, '')}.`, pages: [], example: (nodes[0]?.html ?? '').replace(/\s+/g, ' ').slice(0, 140), count: 0 };
        finding.pages.push(addressOf(file));
        finding.count += nodes.length;
        found.set(id, finding);
      }
      looked++;
    } catch {
      // A page axe-core or jsdom can't get through, such as one nested thousands deep. The others still count.
      unread++;
    } finally {
      dom?.window.close();
    }
  }
  return { looked, pages: all.length, unread, findings: [...found.values()].sort((a, b) => b.pages.length - a.pages.length || (a.rule < b.rule ? -1 : 1)) };
}

/** As code in a line of Markdown. Whatever it holds, it stays one line inside one pair of backticks. */
const code = (text: string): string => `\`${text.replace(/[\s\p{C}]+/gu, ' ').replaceAll('`', "'")}\``;

/**
 * The second opinion as lines for the statement on a pull request. It never
 * stops a change: the person reads it and decides.
 */
export function axeLines(result: AxeResult | { failure: string }): string[] {
  const heading = ['### Accessibility, a second opinion', ''];
  if ('failure' in result) return [...heading, `axe-core couldn’t be run on this change, so it has no second opinion. ${result.failure}`];
  // A site with no page to look at gets no section: there is nothing to say of it.
  if (result.pages === 0) return [];
  const pages = result.looked === result.pages ? `${result.looked === 1 ? 'the 1 built page' : `all ${result.looked} built pages`}` : `${result.looked} of the ${result.pages} built pages`;
  const skipped = result.unread === 0 ? '' : ` It couldn’t get through ${result.unread === 1 ? '1 page' : `${result.unread} pages`}, so ${result.unread === 1 ? 'that one is' : 'those are'} not looked at.`;
  const why = `This change touches what draws every page, so axe-core, a widely used accessibility checker, looked at ${pages}.${skipped}`;
  if (result.findings.length === 0) return [...heading, `${why} **It found nothing wrong.**`];
  return [
    ...heading,
    `${why} **It found ${result.findings.length === 1 ? '1 thing' : `${result.findings.length} things`}.** This doesn’t stop the change. Read ${result.findings.length === 1 ? 'it' : 'them'} before you merge.`,
    '',
    ...result.findings.map(({ rule, says, pages: on, example, count }) => {
      const where = on.length <= 3 ? on.map(code).join(', ') : `${on.slice(0, 3).map(code).join(', ')} and ${on.length - 3} more`;
      return `- **${says}** On ${where}${count > on.length ? `, ${count} times` : ''}. For example ${code(example)}. (axe-core calls this ${code(rule)}.)`;
    }),
  ];
}

/** True when a folder holds an install the second opinion can run from. */
export const axeInstalled = (folder: string): boolean => existsSync(path.join(folder, 'node_modules/axe-core/axe.min.js')) && existsSync(path.join(folder, 'node_modules/jsdom'));
