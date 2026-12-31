import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Problem } from './check/page.js';
import { address as addressOf, builtPages, links, type BuiltResult } from './check/html.js';
import { closest, distance, isNear } from './closest.js';
import { contentFolder } from './folders.js';
import type { Site } from './plugin.js';

/**
 * The addresses a site has, and what happens to one when its page moves.
 *
 * Two files, both in `content/` so an agent can change them:
 *
 * - `content/redirects.json`, the list of addresses that moved or were
 *   removed on purpose. The build writes it into the host's own file.
 * - `content/addresses.txt`, every address the site has ever had, one a
 *   line. `carapace check` adds to it and nothing ever takes a line away, so
 *   an address that stops answering is seen by the check.
 */
export const redirectsFile = `${contentFolder}/redirects.json`;
export const addressesFile = `${contentFolder}/addresses.txt`;

/** The file Cloudflare and Netlify read redirects from, at the root of the built site. */
export const hostFile = '_redirects';
/** Cloudflare reads this many rules with no wildcard, and no more. */
export const hostLimit = 2000;

export interface Redirect {
  /** The old address, as written. */
  from: string;
  /** Where it leads now. Absent when the page was removed on purpose. */
  to?: string;
  /** The line of the entry in the file. */
  line: number;
}

/**
 * One address in every way it is written: `/about` and `/about/` are the
 * same page, and so are `/café/` and `/caf%C3%A9/`, which is how a browser
 * sends it.
 */
export const key = (address: string): string => {
  let bare = address.replace(/[?#].*$/, '');
  try {
    bare = decodeURI(bare);
  } catch {
    // Not a well-formed address. It is compared as written.
  }
  return bare === '/' ? bare : bare.replace(/\/$/, '');
};

const example = '{ "from": "/old-page/", "to": "/new-page/" }';
const goneExample = '{ "from": "/old-page/", "gone": true }';

/** What is wrong with an address written in the list, or undefined. `to` may carry a `#part`. */
function wrongAddress(value: unknown, end: 'from' | 'to'): string | undefined {
  if (typeof value !== 'string' || value === '') return `needs "${end}" as text, such as "${end}": "/${end === 'from' ? 'old' : 'new'}-page/"`;
  if (!value.startsWith('/') || value.startsWith('//')) {
    return /^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')
      ? `has "${end}": "${value}", which is on another site. A redirect here stays inside this site`
      : `has "${end}": "${value}", which must start with a slash, such as "/${value.replace(/^\.?\/?/, '')}"`;
  }
  if (/[\s\u0000-\u001f\u007f\\]/.test(value)) return `has "${end}": "${value}", which holds a space or a backslash. Write a space as %20`;
  if (end === 'from') {
    if (/[?#]/.test(value)) return `has "from": "${value}". An old address is written without what follows a ? or a #`;
    if (/\*|\/:/.test(value)) return `has "from": "${value}". Each old address is written out in full, with no * and no :name`;
    if (value === '/') return 'has "from": "/". The home page can’t be redirected';
  }
  if (value.length > 400) return `has a "${end}" longer than 400 letters`;
  return undefined;
}

/** The line each entry of the list starts on: the nth `{` at the list's own depth. */
function entryLines(text: string): number[] {
  const lines: number[] = [];
  let depth = 0;
  let line = 1;
  let inText = false;
  for (let index = 0; index < text.length; index++) {
    const letter = text[index];
    if (letter === '\n') line++;
    if (inText) {
      if (letter === '\\') index++;
      else if (letter === '"') inText = false;
      continue;
    }
    if (letter === '"') inText = true;
    else if (letter === '{' || letter === '[') {
      if (letter === '{' && depth === 1) lines.push(line);
      depth++;
    } else if (letter === '}' || letter === ']') depth--;
  }
  return lines;
}

/**
 * The list in `content/redirects.json`, and what is wrong with it as written.
 * A site with no file has no redirects. Entries with a problem are left out
 * of the list, so nothing half-read is written into the host's file.
 */
export function readRedirects(root: string): { redirects: Redirect[]; problems: Problem[] } {
  const file = path.join(root, redirectsFile);
  if (!existsSync(file)) return { redirects: [], problems: [] };
  const text = readFileSync(file, 'utf8');
  const error = (line: number, message: string, fix: string): Problem => ({ level: 'error', file: redirectsFile, line, message, fix });

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (cause) {
    return {
      redirects: [],
      problems: [error(1, `The file isn’t valid JSON: ${cause instanceof Error ? cause.message : String(cause)}.`, `Make it a list of entries, such as [${example}].`)],
    };
  }
  if (!Array.isArray(raw)) {
    return { redirects: [], problems: [error(1, 'The file must hold a list.', `Make it a list of entries, such as [${example}].`)] };
  }

  const lines = entryLines(text);
  const redirects: Redirect[] = [];
  const problems: Problem[] = [];
  const seen = new Map<string, number>();
  raw.forEach((item: unknown, index) => {
    const line = lines[index] ?? 1;
    const say = (what: string, fix: string): void => void problems.push(error(line, `Entry ${index + 1} ${what}.`, fix));
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return say('isn’t an entry', `Write it as ${example}, or ${goneExample} for a page removed on purpose.`);
    }
    const { from, to, gone, ...rest } = item as Record<string, unknown>;
    const extra = Object.keys(rest)[0];
    if (extra !== undefined) return say(`has "${extra}", which a redirect doesn’t take`, 'An entry has "from" and "to", or "from" and "gone": true. Remove the rest.');
    const wrongFrom = wrongAddress(from, 'from');
    if (wrongFrom) return say(wrongFrom, `Write it as ${example}.`);
    if (gone !== undefined && gone !== true) return say('has "gone" set to something other than true', `Write ${goneExample}, or take "gone" out and say where the address leads with "to".`);
    if (gone === true && to !== undefined) return say('has both "to" and "gone"', 'Keep "to" when the address leads somewhere now. Keep "gone": true when the page was removed on purpose.');
    if (gone !== true) {
      const wrongTo = wrongAddress(to, 'to');
      if (wrongTo) return say(wrongTo, `Write it as ${example}, or ${goneExample} for a page removed on purpose.`);
    }
    const old = from as string;
    const first = seen.get(key(old));
    if (first !== undefined) return say(`is the second one for ${old}. The first is on line ${first}`, 'Keep one entry for each old address.');
    seen.set(key(old), line);
    redirects.push({ from: old, line, ...(gone === true ? {} : { to: to as string }) });
  });

  // A redirect that leads to another redirect: a visitor is sent twice, and a search engine may stop following.
  const byFrom = new Map(redirects.map((entry) => [key(entry.from), entry]));
  // A loop is one mistake, said once, on its first entry.
  const inLoop = new Set<string>();
  for (const entry of redirects) {
    if (entry.to === undefined || inLoop.has(key(entry.from))) continue;
    if (key(entry.to) === key(entry.from)) {
      problems.push(error(entry.line, `The redirect from ${entry.from} leads back to itself.`, 'Point "to" at the page the address should lead to, or remove the entry.'));
      continue;
    }
    const next = byFrom.get(key(entry.to));
    if (!next) continue;
    // Follow it to the end, or back to where it started.
    const walked = new Set([key(entry.from)]);
    let end: Redirect | undefined = next;
    while (end?.to !== undefined && !walked.has(key(end.from)) && byFrom.has(key(end.to))) {
      walked.add(key(end.from));
      end = byFrom.get(key(end.to));
    }
    const loop = end?.to !== undefined && walked.has(key(end.to));
    if (loop) {
      for (const each of walked) inLoop.add(each);
      const round = [...walked].map((each) => byFrom.get(each)?.from ?? each);
      problems.push(error(entry.line, `The redirects go round in a loop: ${[...round, entry.from].join(' to ')}.`, 'Point one of them at a page the site has, and remove the entries that only lead to another redirect.'));
    } else if (end?.to === undefined) {
      problems.push(error(entry.line, `The redirect from ${entry.from} leads to ${entry.to}, which the list says was removed on purpose.`, `Point it at a page the site has, or mark ${entry.from} as removed too: { "from": "${entry.from}", "gone": true }.`));
    } else {
      problems.push(error(entry.line, `The redirect from ${entry.from} leads to ${entry.to}, which is a redirect too. A visitor would be sent twice.`, `Point it straight at the end: { "from": "${entry.from}", "to": "${end.to}" }.`));
    }
  }

  const rules = hostRules(redirects).length;
  if (rules > hostLimit) {
    problems.push(error(1, `The list makes ${rules} rules, and the host reads ${hostLimit}.`, 'Remove redirects nobody follows any more. An address with a file type, such as /old.html, takes one rule. Any other takes two.'));
  }
  problems.sort((a, b) => a.line - b.line);
  return { redirects: problems.length > 0 ? redirects.filter((entry) => !problems.some(({ line }) => line === entry.line)) : redirects, problems };
}

/** True for an address that names a file, such as `/feed.xml`: it has one form, and a page has two. */
const namesFile = (address: string): boolean => /\.[a-z0-9]+$/i.test(address);

/** The host's rules for the list: each old address in both forms, because the host matches the exact one. */
export function hostRules(redirects: readonly Redirect[]): string[] {
  return redirects.flatMap(({ from, to }) => {
    if (to === undefined) return [];
    const bare = key(from);
    return (namesFile(bare) ? [bare] : [bare, `${bare}/`]).map((form) => `${form} ${to} 301`);
  });
}

/**
 * Writes the redirects into the built site, in the `_redirects` format. A
 * file the site has there already (from its own `public/`) is kept, under
 * the list's rules. Returns how many old addresses were written.
 */
export function writeRedirects(dir: string, root: string): number {
  const { redirects } = readRedirects(root);
  const rules = hostRules(redirects);
  if (rules.length === 0) return 0;
  const file = path.join(dir, hostFile);
  const own = existsSync(file) ? readFileSync(file, 'utf8') : '';
  writeFileSync(
    file,
    [
      `# Written by Carapace on every build, from ${redirectsFile}.`,
      '# Each address is here twice, with and without its last slash, because the host matches the exact address.',
      ...rules,
      ...(own ? ['', "# The site's own public/_redirects, as it is.", own.trimEnd()] : []),
      '',
    ].join('\n'),
  );
  return redirects.filter(({ to }) => to !== undefined).length;
}

/** The lines of `content/addresses.txt`, or undefined when the site has no list yet. */
export function readAddresses(root: string): string[] | undefined {
  const file = path.join(root, addressesFile);
  if (!existsSync(file)) return undefined;
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

const listHead = [
  '# Every address this site has had, one a line. carapace check adds to it.',
  '# A line is never taken out. When a page moves or goes, say so in content/redirects.json.',
];

/** The list as a file: sorted, each address once. */
export const addressList = (addresses: readonly string[]): string =>
  [...listHead, ...[...new Set(addresses)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), ''].join('\n');

/** Adds the addresses the list doesn't have yet, and returns them. Writes nothing when there are none. */
export function addToList(root: string, built: readonly string[]): string[] {
  const have = readAddresses(root) ?? [];
  const known = new Set(have.map(key));
  const added = built.filter((address) => !known.has(key(address)));
  if (added.length > 0 || !existsSync(path.join(root, addressesFile))) writeFileSync(path.join(root, addressesFile), addressList([...have, ...added]));
  return added;
}

/** The addresses the list lacks, without writing anything. */
export function notInList(root: string, built: readonly string[]): string[] {
  const known = new Set((readAddresses(root) ?? []).map(key));
  return built.filter((address) => !known.has(key(address)));
}

/** The lines `main`'s list has that this one lost. A line never leaves the list. */
export function lostLines(root: string, main: string): string[] {
  const known = new Set((readAddresses(root) ?? []).map(key));
  return (readAddresses(main) ?? []).filter((address) => !known.has(key(address)));
}

/**
 * The nearest of the candidates to an address, by letters changed. With
 * `close`, only one that reads as the same name with a slip in it: a guess
 * further off than that sends an agent to the wrong page.
 */
export function nearest(address: string, candidates: readonly string[], close = false): string | undefined {
  let best: string | undefined;
  let least = Infinity;
  for (const candidate of candidates) {
    const d = distance(key(address), key(candidate));
    if (d < least) [best, least] = [candidate, d];
  }
  if (best === undefined || !close) return best;
  return least / Math.max(key(address).length, key(best).length, 1) <= 1 / 3 ? best : undefined;
}

/** The address of every built page, as a visitor types it: under the site's base path, without the 404 page. */
export function builtAddresses(dir: string, base = '/'): string[] {
  const under = base.replace(/\/$/, '');
  return builtPages(dir)
    .filter((file) => file !== '404.html')
    .map((file) => `${under}${addressOf(file)}`);
}

/** The line of an address in the list file. */
function lineInList(root: string, address: string): number {
  const lines = readFileSync(path.join(root, addressesFile), 'utf8').split(/\r?\n/);
  const at = lines.findIndex((line) => key(line.trim()) === key(address));
  return at < 0 ? 1 : at + 1;
}

/** What the site's own `_redirects` file answers: exact addresses, and the start of each rule that ends in `*`. */
function ownRules(dir: string): { exact: Set<string>; starts: string[] } {
  const exact = new Set<string>();
  const starts: string[] = [];
  const file = path.join(dir, hostFile);
  if (!existsSync(file)) return { exact, starts };
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const [source] = line.trim().split(/\s+/);
    if (!source || source.startsWith('#') || !source.startsWith('/')) continue;
    const star = source.search(/\*|\/:/);
    if (star < 0) exact.add(key(source));
    else starts.push(source.slice(0, star));
  }
  return { exact, starts };
}

/**
 * The second look, once the site is built and its addresses are known:
 * every redirect leads to something the site has and hides no page, every
 * address in the list still answers, and every link inside the site leads
 * somewhere.
 */
export function addressProblems(site: Site): Problem[] {
  const built = site.built;
  if (!built) return [];
  const under = built.base.replace(/\/$/, '');
  const pages = builtAddresses(built.dir, built.base);
  const isPage = new Set(pages.map(key));
  const { redirects } = readRedirects(site.root);
  const moved = new Map(redirects.map((entry) => [key(entry.from), entry]));
  const own = ownRules(built.dir);

  /** True when the built site has a file at this address, such as `/files/menu.pdf`. */
  const isFile = (address: string): boolean => {
    const bare = address.replace(/[?#].*$/, '');
    if (!bare.startsWith(`${under}/`)) return false;
    let name: string;
    try {
      name = decodeURIComponent(bare.slice(under.length + 1));
    } catch {
      return false;
    }
    const file = path.join(built.dir, name);
    return !path.relative(built.dir, file).startsWith('..') && (statSync(file, { throwIfNoEntry: false })?.isFile() ?? false);
  };
  /** Files the build writes once the pages have passed: they aren't in the folder yet, and they will be. */
  const written = (address: string): boolean => {
    const bare = address.replace(/[?#].*$/, '').slice(under.length);
    // The second pair is what @astrojs/sitemap writes, in a hook that can run after this one.
    if (/^\/(sitemap\.xml|robots\.txt|llms\.txt|llms-full\.txt|sitemap-index\.xml|sitemap-\d+\.xml)$/.test(bare)) return true;
    return bare.endsWith('/index.md') && isPage.has(key(`${under}${bare.slice(0, -'index.md'.length)}`));
  };
  const answers = (address: string): boolean => isPage.has(key(address)) || isFile(address) || written(address);
  const problems: Problem[] = [];

  for (const { from, to, line } of redirects) {
    if (isPage.has(key(from))) {
      problems.push({
        level: 'error',
        file: redirectsFile,
        line,
        message: `The redirect from ${from} would hide a page: the site has one at that address, and the host sends the visitor on before it is shown.`,
        fix: `Remove the entry to keep the page. To move the page, rename its file in ${contentFolder}/ first.`,
      });
    }
    if (to !== undefined && !answers(to)) {
      const near = nearest(to, pages, true);
      problems.push({
        level: 'error',
        file: redirectsFile,
        line,
        message: `The redirect from ${from} leads to ${to}, and the site has no page there.`,
        fix: near ? `Point it at a page the site has. The nearest is ${near}: { "from": "${from}", "to": "${near}" }.` : 'Point it at a page the site has, or add the page.',
      });
    }
  }

  // Every address the site has had still answers: a page, a redirect, or a line that says it was removed on purpose.
  const listed = readAddresses(site.root);
  if (listed) {
    const known = new Set(listed.map(key));
    const fresh = pages.filter((page) => !known.has(key(page)));
    const gone = listed.filter((old) => !(isPage.has(key(old)) || moved.has(key(old)) || own.exact.has(key(old)) || isFile(old)));
    for (const old of gone) {
      // One address gone and one new is a page that moved. With more of either, only a name that
      // reads the same is a guess worth making: a wrong line here gets pasted.
      const near = gone.length === 1 && fresh.length === 1 ? fresh[0] : (nearest(old, fresh, true) ?? nearest(old, pages, true));
      const move = `{ "from": "${old}", "to": "${near ?? '/the-new-page/'}" }`;
      const remove = `{ "from": "${old}", "gone": true }`;
      // A page made and removed inside one pull request was never live, and needs no redirect.
      const never = ` If it was never on the live site, because this same pull request made it, take its line out of ${addressesFile} instead.`;
      problems.push({
        level: 'error',
        file: addressesFile,
        line: lineInList(site.root, old),
        message: `The site had a page at ${old}, and this build has none. Anyone who follows an old link there gets "not found".`,
        fix: near
          ? `Add a redirect from ${old} to ${near}: put ${move} in ${redirectsFile}. If the page was removed on purpose, put ${remove} there.${never}`
          : `Say in ${redirectsFile} what became of it. If it moved, put ${move} there, with the page that took its place${fresh.length > 0 ? ` (new in this change: ${fresh.slice(0, 5).join(', ')})` : ''}. If it was removed on purpose, put ${remove} there.${never}`,
      });
    }
  }

  // Links inside the site. Each is named where it was written, when that can be found: the page's
  // own file, or the menu. A link the layout writes is named by the built page.
  const sources = new Map(
    site.pages.map(({ file, source }) => {
      const slug = file.slice(contentFolder.length + 1).replace(/\.mdoc$/, '').replace(/(^|\/)index$/, '');
      return [key(`${under}/${slug}`), { file, lines: source.split('\n') }] as const;
    }),
  );
  const menuFile = `${contentFolder}/site.json`;
  let menu: string[] = [];
  try {
    menu = readFileSync(path.join(site.root, menuFile), 'utf8').split('\n');
  } catch {
    // No menu file.
  }
  /** The first line that holds the address as a link writes it: between brackets or quotes. */
  const lineOf = (lines: readonly string[], href: string): number =>
    lines.findIndex((line) => line.includes(`(${href})`) || line.includes(`"${href}"`) || line.includes(`'${href}'`) || line.includes(`(${href} `)) + 1;
  const told = new Set<string>();
  // What each built page holds that a link can point into: the id of a heading, or of anything else.
  const idsOf = new Map<string, Set<string>>();
  const byAddress = new Map(built.pages.map((each) => [key(`${under}${each.address}`), each] as const));
  const idsAt = (address: string): Set<string> | undefined => {
    const at = byAddress.get(key(address));
    if (!at) return undefined;
    if (!idsOf.has(key(address))) idsOf.set(key(address), new Set([...at.html.matchAll(/\sid=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map((found) => found[1] ?? found[2] ?? found[3] ?? '')));
    return idsOf.get(key(address));
  };
  for (const page of built.pages) {
    const here = `https://site.invalid${under}${page.address}`;
    const said = new Set<string>();
    const source = sources.get(key(`${under}${page.address}`));
    // Words that name one site on a link to another: how a visitor is sent somewhere they didn't choose.
    if (source) {
      const host = (text: string): string | undefined => /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#]|$)/i.exec(text.trim())?.[1]?.toLowerCase().replace(/^www\./, '');
      for (const [, href = '', inside = ''] of page.html.matchAll(/<a\b[^>]*?\shref\s*=\s*"(https?:\/\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const [named, goes] = [host(inside.replace(/<[^>]*>/g, '')), host(href)];
        if (!named || !goes || named === goes || goes.endsWith(`.${named}`) || named.endsWith(`.${goes}`)) continue;
        const line = lineOf(source.lines, href);
        if (line === 0 || told.has(`${source.file}:${line}:names`)) continue;
        told.add(`${source.file}:${line}:names`);
        problems.push({ level: 'warn', file: source.file, line, message: `A link’s words name ${named}, and it goes to ${goes}.`, fix: 'Make the words say where the link goes, or link to the site the words name.' });
      }
    }
    for (const href of links(page.html)) {
      const written = href.trim();
      if (written === '#') {
        // A link that leads nowhere, where the page or the menu wrote it. One a layout or a script uses as a button is not this check's.
        const inPage = source ? lineOf(source.lines, written) : 0;
        const inMenu = inPage > 0 ? 0 : lineOf(menu, written);
        const [file, line] = inPage > 0 && source ? [source.file, inPage] : inMenu > 0 ? [menuFile, inMenu] : ['', 0];
        if (file && !told.has(`${file}:${line}:#`)) {
          told.add(`${file}:${line}:#`);
          problems.push({ level: 'error', file, line, message: 'A link leads nowhere: its address is only #.', fix: 'Link to the page it is meant for. If there is no page yet, take the link out and leave the words.' });
        }
        continue;
      }
      if (written === '' || written.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(written)) continue;
      let target: URL;
      try {
        target = new URL(written, here);
      } catch {
        continue;
      }
      const to = target.pathname;
      // Under another base path is another site on the same domain.
      if (under !== '' && !to.startsWith(`${under}/`) && to !== under) continue;

      // A link to a part of a page, on this page or another: the page has to hold that part.
      // `#top` is the browser's own, and `#:~:` is a search for words in the page.
      let part = target.hash.slice(1);
      try {
        part = decodeURIComponent(part);
      } catch {
        // Kept as written.
      }
      const parts = part === '' || part === 'top' || part.startsWith(':~:') ? undefined : idsAt(to);
      if (parts && !parts.has(part)) {
        const inPage = source ? lineOf(source.lines, written) : 0;
        const inMenu = inPage > 0 ? 0 : lineOf(menu, written);
        const [file, line] = inPage > 0 && source ? [source.file, inPage] : inMenu > 0 ? [menuFile, inMenu] : [page.file, 1];
        if (!told.has(`${file}:${line}:${key(to)}#${part}`)) {
          told.add(`${file}:${line}:${key(to)}#${part}`);
          const near = closest(part, [...parts].filter((id) => id !== ''));
          const where = written.startsWith('#') ? 'this page' : to;
          problems.push({
            level: 'warn',
            file,
            line,
            message: `A link leads to #${part}, and ${where} has no part with that name. The link opens the page at its top.`,
            fix: near && (isNear(part, near) || distance(part, near) <= 2) ? `Link to #${near}, the nearest part the page has.` : 'A heading’s name is its words in small letters with hyphens: "## Opening hours" is #opening-hours. Link to one the page has, or take the # and what follows it out.',
          });
        }
      }
      if (written.startsWith('#')) continue;
      if (said.has(key(to)) || answers(to) || own.exact.has(key(to)) || own.starts.some((start) => to.startsWith(start))) continue;
      said.add(key(to));

      const inPage = source ? lineOf(source.lines, written) : 0;
      const inMenu = inPage > 0 ? 0 : lineOf(menu, written);
      const [file, line] = inPage > 0 && source ? [source.file, inPage] : inMenu > 0 ? [menuFile, inMenu] : [page.file, 1];
      // The menu is on every page, and its link is one mistake.
      if (told.has(`${file}:${line}:${key(to)}`)) continue;
      told.add(`${file}:${line}:${key(to)}`);

      const entry = moved.get(key(to));
      if (entry?.to !== undefined) {
        problems.push({ level: 'warn', file, line, message: `A link leads to ${to}, which has moved to ${entry.to}. It still works, through a redirect.`, fix: `Link straight to ${entry.to}.` });
        continue;
      }
      const near = nearest(to, pages, true);
      problems.push({
        level: 'error',
        file,
        line,
        message: `A link leads to ${to}, and the site has no page there${entry ? ': the list says it was removed on purpose' : ''}.`,
        fix: near ? `Link to ${near}, the nearest page the site has.` : 'Link to a page the site has, or take the link out, with any sentence that was only there to carry it.',
      });
    }
  }
  return problems;
}

const some = (addresses: readonly string[]): string =>
  `${addresses.slice(0, 5).join(', ')}${addresses.length > 5 ? ` and ${addresses.length - 5} more` : ''}`;

/**
 * Keeps `content/addresses.txt` in step with the pages that were built. Run
 * by hand, it adds the new addresses and says so. Under `carapace ci`
 * (`main` is given) it writes nothing: a list the change left behind is an
 * error, and so is a line `main` has that the change took out.
 */
export function keepList(root: string, built: BuiltResult, main: string | undefined): { problems: Problem[]; said?: string } {
  const problem = (level: Problem['level'], message: string, fix: string): Problem => ({ level, file: addressesFile, line: 1, message, fix });
  const run = 'Run npm run check on your own computer, and commit content/addresses.txt with the change.';
  if (main === undefined) {
    // Nothing is written while something is wrong: the list would then hold an address the site may not keep.
    if (built.problems.some(({ level }) => level === 'error')) return { problems: [] };
    const fresh = readAddresses(root) === undefined;
    const added = addToList(root, built.addresses);
    if (fresh) return { problems: [], said: `Started ${addressesFile} with the site's ${added.length} ${added.length === 1 ? 'address' : 'addresses'}. Commit it: from now on the check fails when one of them stops answering.` };
    return added.length > 0 ? { problems: [], said: `Added ${added.length === 1 ? 'one address' : `${added.length} addresses`} to ${addressesFile}: ${some(added)}. Commit it with the change.` } : { problems: [] };
  }
  const problems: Problem[] = [];
  const lost = lostLines(root, main);
  if (lost.length > 0) {
    problems.push(
      problem(
        'error',
        `${addressesFile} lost ${lost.length === 1 ? 'a line' : `${lost.length} lines`} that main has: ${some(lost)}. A line never leaves the list.`,
        `Put ${lost.length === 1 ? 'it' : 'them'} back. If the page is gone, say so in ${redirectsFile} with a redirect, or with { "from": "${lost[0]}", "gone": true }.`,
      ),
    );
  }
  if (readAddresses(root) === undefined) {
    problems.push(problem('warn', `The site has no ${addressesFile} yet, so nothing notices when a page's address stops answering.`, run));
  } else {
    const missing = notInList(root, built.addresses);
    if (missing.length > 0) {
      problems.push(problem('error', `${addressesFile} doesn't have ${missing.length === 1 ? 'an address' : `${missing.length} addresses`} this change adds: ${some(missing)}.`, run));
    }
  }
  return { problems };
}
