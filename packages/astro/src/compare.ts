import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Two built sites, compared (step L5, point 11): the main branch's and a change's. It answers what a
 * person approving a change asks: which pages came out differently, and what search engines and
 * visitors will find differently. It reads built files and nothing else.
 *
 * Help, never a verdict: nothing found here fails a check.
 */

export interface ChangedPage {
  /** The page's address on the site, such as `/about/`. */
  address: string;
  /** How many pieces of the page differ: elements and runs of words, in the body and the head. */
  pieces: number;
  /** The classes on the elements that differ, most frequent first. */
  classes: string[];
  /** The tags in the head that differ, such as `title` or `meta description`. */
  head: string[];
  /** The style rules that changed and that this page uses, as their selectors. */
  rules: string[];
  /** How long the built page is, in characters, and whether it holds a form. For picking pages that differ from each other. */
  length: number;
  form: boolean;
}

export interface Comparison {
  /** How many pages the change's site has. */
  pages: number;
  /** Pages that are in both and differ, most changed first. */
  changed: ChangedPage[];
  /** Addresses only the change has. */
  added: string[];
  /** Addresses only main has, each with where a redirect sends it, when one does. */
  gone: { address: string; redirect?: string }[];
  /** Style rules that changed, by selector, each with how many pages use it. `every` is set when it has no class, so it can reach any page. */
  rules: { selector: string; pages: number; every: boolean }[];
  /** The theme's values that changed, by name, such as `--accent`. A rule that uses one counts as changed. */
  tokens: string[];
  /** Pages whose title changed. */
  titles: { address: string; before: string; after: string }[];
  /** Pages whose description changed. */
  descriptions: string[];
  /** Pages newly hidden from search engines, and pages no longer hidden. */
  noindex: { hidden: string[]; shown: string[] };
  /** Addresses the sitemap gained and lost. */
  sitemap: { added: string[]; dropped: string[] };
  /** Redirects the change adds, as `from → to`. */
  redirects: string[];
  /** Pages `robots.txt` newly tells every search engine to stay out of, and pages it no longer does. */
  robots: { blocked: string[]; opened: string[] };
  /** Pages whose structured data (JSON-LD) names other kinds of thing than before, such as `FAQPage`. */
  data: { address: string; lost: string[]; gained: string[] }[];
  /** Pages whose canonical address changed. */
  canonical: string[];
  /** Pages that had a Markdown copy beside them and no longer do. */
  copies: string[];
  /** Files for search engines and AI tools that main's site has and the change's doesn't, such as `llms.txt`. */
  lost: string[];
  /** Pages that hold far fewer words than before, with the count on each side. */
  thinner: { address: string; before: number; after: number }[];
  /** Other sites the change links to that main's site links to nowhere. */
  outside: string[];
  /** Pages whose form is gone, or sends what a visitor writes to another address. */
  forms: { address: string; what: 'gone' | 'sends' }[];
  /** Phone numbers and email addresses in links, across the site: the ones that went and the ones that came. */
  contacts: { gone: string[]; added: string[] };
  /** Pages that had a picture for when they are shared and no longer do. */
  share: string[];
  /** The address the pages say the site lives at (their canonical links), when the change moves it. */
  address?: { before: string; after: string };
  /** Set when `robots.txt` newly keeps crawlers from the site's own styles and scripts, which they need to see a page as a visitor does. */
  assets: boolean;
  /** Figures (a price, a percentage, a large count) and quotes the change's pages hold that no page of main holds. The check can't know they are true, so the owner is asked. */
  claims: { figures: string[]; quotes: string[]; sums: string[] };
  /** Set when the main branch is still the starter's placeholder, with no address of its own: nothing there is known to a search engine. */
  starter?: true;
}

/** What a visitor reads on a page: its body, without scripts, styles and tags. */
const readable = (html: string): string =>
  html
    .replace(headOf(html), '')
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
/** A price, a percentage, a count with thousands in it, or a count that says "and more": `$49`, `98%`, `10,000`, `500+`. A year and a phone number are not these. */
const figuresIn = (html: string): string[] => [...readable(html).matchAll(/[$£€]\s?\d[\d,.]*\d\+?[kKmM]?|[$£€]\s?\d\+?[kKmM]?|\b\d[\d,.]*\s?%|\b\d{1,3}(?:,\d{3})+\+?|\b\d+[kKmM]?\+(?!\d)/g)].map(([found]) => found.replace(/\s/g, ''));
/**
 * The sums a page works out, each as its name and the numbers written into it: `total (8, 95)`.
 * A price inside a formula is on no page until a visitor types, so the figures above never see it change.
 */
const sumsIn = (html: string): string[] =>
  [...html.matchAll(/<template\b[^>]*\bdata-calc\b[^>]*>/gi)].flatMap(([tag]) => {
    const name = attribute(tag, 'data-calc');
    if (name === undefined) return [];
    const numbers = (attribute(tag, 'data-steps') ?? '').split(/\s+/).filter((step) => /^\d[\d.]*$/.test(step));
    return [numbers.length > 0 ? `${name} (${numbers.join(', ')})` : name];
  }).concat(
    // A choice the visitor picks from: each option's value is a number the sums use.
    [...html.matchAll(/<select\b[^>]*\bdata-sum="([^"]*)"[^>]*>([\s\S]*?)<\/select>/gi)].flatMap(([, name = '', inside = '']) => {
      const values = [...inside.matchAll(/<option\b[^>]*\bvalue="([^"]*)"/gi)].map(([, value = '']) => value);
      return values.length > 0 ? [`${name} (${values.join(', ')})`] : [];
    }),
  );
/** What a page quotes someone as saying, each cut short. */
const quotesIn = (html: string): string[] =>
  [...html.matchAll(/<(blockquote|q)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(([, , inside = '']) => inside.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).map((quote) => (quote.length > 70 ? `${quote.slice(0, 70).trimEnd()}…` : quote));

/** A page counts as thinner when it lost this share of its words, and at least this many. */
export const thinnerBy = { share: 0.3, words: 50 };

const propertyOf = (html: string, name: string): string | undefined => {
  for (const [tag] of headOf(html).matchAll(/<meta\b[^>]*>/gi)) if (attribute(tag, 'property')?.toLowerCase() === name) return attribute(tag, 'content');
  return undefined;
};
/** How many words a visitor can read on a page: its body, without scripts, styles and tags. */
const wordsIn = (html: string): number =>
  html
    .replace(headOf(html), '')
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
const linksIn = (html: string): string[] => [...html.matchAll(/<a\b[^>]*?\shref\s*=\s*"([^"]*)"/gi)].map((match) => match[1] ?? '');
const hostOf = (href: string): string | undefined => /^(?:https?:)?\/\/([^/?#]+)/i.exec(href)?.[1]?.toLowerCase().replace(/^www\./, '');
/** A phone number or an email address a link holds, without what follows a `?`. */
const contactOf = (href: string): string | undefined => (/^(?:tel|mailto|sms):/i.test(href) ? decodeURIComponent(href.split('?')[0] ?? '').replace(/\s+/g, '').toLowerCase() : undefined);
const formsIn = (html: string): string[] => [...html.matchAll(/<form\b[^>]*>/gi)].map(([tag]) => attribute(tag, 'action') ?? '');
const setOf = <T>(pages: Map<string, string>, from: (html: string) => (T | undefined)[]): Set<T> =>
  new Set([...pages.values()].flatMap(from).filter((each): each is T => each !== undefined));

/** The files a site writes for search engines and AI tools, said by name when a change loses one. */
const forReaders = ['robots.txt', 'llms.txt', 'llms-full.txt'];

/** The kinds of thing a page's structured data names: every `@type` in its JSON-LD. A block that doesn't parse names none. */
export function kindsIn(html: string): string[] {
  const kinds = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (typeof value !== 'object' || value === null) return;
    const kind = (value as Record<string, unknown>)['@type'];
    for (const name of Array.isArray(kind) ? kind : [kind]) if (typeof name === 'string') kinds.add(name);
    Object.values(value).forEach(walk);
  };
  for (const [, json = ''] of html.matchAll(/<script\b[^>]*type\s*=\s*"application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(json));
    } catch {
      // Whether it parses is the check's to say.
    }
  }
  return [...kinds].sort();
}
const canonicalOf = (html: string): string => {
  for (const [tag] of headOf(html).matchAll(/<link\b[^>]*>/gi)) if (attribute(tag, 'rel')?.toLowerCase() === 'canonical') return attribute(tag, 'href') ?? '';
  return '';
};
/** Where a page's Markdown copy sits: `about/index.md` beside `about/index.html`. */
const copyOf = (address: string): string => `${address.slice(1)}index.md`;

/**
 * The addresses `robots.txt` tells every crawler to stay out of: what `Disallow` says under `User-agent: *`,
 * less what a longer `Allow` gives back. `*` and a closing `$` are read as crawlers read them.
 */
export function keptOut(robots: string): (address: string) => boolean {
  const rules: { allow: boolean; pattern: RegExp; length: number }[] = [];
  let everyone = false;
  let ruled = false;
  for (const written of robots.split('\n')) {
    const [name = '', ...rest] = written.replace(/#.*$/, '').split(':');
    const value = rest.join(':').trim();
    const field = name.trim().toLowerCase();
    if (field === 'user-agent') {
      // A new group starts at the first User-agent after a rule.
      if (ruled) everyone = false;
      ruled = false;
      everyone ||= value === '*';
    } else if (field === 'disallow' || field === 'allow') {
      ruled = true;
      if (!everyone || value === '') continue;
      const end = value.endsWith('$');
      const body = (end ? value.slice(0, -1) : value).split('*').map((piece) => piece.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
      rules.push({ allow: field === 'allow', pattern: new RegExp(`^${body}${end ? '$' : ''}`), length: value.length });
    }
  }
  return (address) => {
    // The longest rule that matches wins, and an Allow wins a tie.
    const [best] = rules.filter(({ pattern }) => pattern.test(address)).sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow));
    return best !== undefined && !best.allow;
  };
}

function filesUnder(dir: string, under = ''): string[] {
  if (!statSync(path.join(dir, under), { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(path.join(dir, under), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const file = under ? `${under}/${entry.name}` : entry.name;
      return entry.isDirectory() ? filesUnder(dir, file) : entry.isFile() ? [file] : [];
    });
}

/** `about/index.html` is `/about/`. A page that is a file of its own, such as `404.html`, keeps its name. */
export const addressOf = (file: string): string => `/${file.replace(/(^|\/)index\.html$/, '$1')}`;

/**
 * A built page with what changes on every build evened out: the hash in a built file's name, and the
 * hashes in the policy. A site built twice from the same files then reads the same.
 */
export function evenOut(html: string): string {
  return html
    .replace(/(\/[\w-]+\/[^"'\s()<>]*?)\.[A-Za-z0-9_-]{8}(?:_[A-Za-z0-9_-]+)?(\.[a-z0-9]{2,5})(?=["'\s)?#]|$)/g, '$1$2')
    .replace(/'sha(256|384|512)-[A-Za-z0-9+/=]+'/g, "'sha$1'");
}

/** A page as pieces: each tag and each run of words between tags. */
const piecesOf = (html: string): string[] => html.split(/(?=<)|(?<=>)/).filter((piece) => piece.trim() !== '');

const headOf = (html: string): string => /<head[\s>][\s\S]*?<\/head>/i.exec(html)?.[0] ?? '';
const attribute = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag)?.[1];
const metaOf = (html: string, name: string): string | undefined => {
  for (const [tag] of headOf(html).matchAll(/<meta\b[^>]*>/gi)) if (attribute(tag, 'name')?.toLowerCase() === name) return attribute(tag, 'content');
  return undefined;
};
const titleOf = (html: string): string => (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').trim();
const hidden = (html: string): boolean => /\bnoindex\b/i.test(metaOf(html, 'robots') ?? '');
const classesIn = (html: string): Set<string> => new Set([...html.matchAll(/\sclass\s*=\s*"([^"]*)"/gi)].flatMap((match) => (match[1] ?? '').split(/\s+/).filter(Boolean)));

/** What a tag in the head is called, for a person: `title`, `meta description`, `link stylesheet`. */
function headName(piece: string): string | undefined {
  const tag = /^<\/?([a-z][\w-]*)/i.exec(piece)?.[1]?.toLowerCase();
  // Words with no tag: the title's, or what a data block holds.
  if (!tag) return /^\s*[{[]/.test(piece) ? 'structured data' : 'title';
  if (tag === 'meta') return `meta ${attribute(piece, 'name') ?? attribute(piece, 'property') ?? attribute(piece, 'http-equiv') ?? ''}`.trim();
  if (tag === 'link') return `link ${attribute(piece, 'rel') ?? ''}`.trim();
  return tag;
}

/** The pieces one list has that the other doesn't, counting repeats. */
function onlyIn(a: readonly string[], b: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const piece of b) left.set(piece, (left.get(piece) ?? 0) + 1);
  return a.filter((piece) => {
    const n = left.get(piece) ?? 0;
    if (n > 0) left.set(piece, n - 1);
    return n === 0;
  });
}

/**
 * A stylesheet as its rules: each selector, with the at-rules it sits in, and what it sets. Enough to tell
 * which rules a change touched. It is not a CSS parser, and a rule it reads wrongly only makes the help less exact.
 */
export function rulesOf(css: string): Map<string, string> {
  const rules = new Map<string, string>();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const walk = (from: number, to: number, context: string): void => {
    let at = from;
    while (at < to) {
      const open = text.indexOf('{', at);
      if (open === -1 || open >= to) return;
      let depth = 1;
      let close = open + 1;
      while (close < to && depth > 0) {
        if (text[close] === '{') depth++;
        else if (text[close] === '}') depth--;
        close++;
      }
      // What stands before the brace, after the last declaration: a rule's own declarations can come before a nested rule.
      const prelude = (text.slice(at, open).split(';').pop() ?? '').replace(/^[\s}]+/, '').trim().replace(/\s+/g, ' ');
      const body = text.slice(open + 1, close - 1);
      const key = `${context}${prelude}`;
      const sets = (declarations: string): void => void rules.set(key, `${rules.get(key) ?? ''}${declarations.replace(/\s+/g, ' ').trim()};`);
      if (!body.includes('{')) {
        sets(body);
      } else if (/^@layer\b/.test(prelude)) {
        // A layer says which rules win, not which rules there are. Its rules are read by their own names, so a
        // site that moves to a Carapace whose styles are in a layer isn't told that every rule changed.
        walk(open + 1, close - 1, context);
      } else if (prelude.startsWith('@')) {
        // An at-rule that holds rules: they are read with it in front of their names.
        walk(open + 1, close - 1, `${key} `);
      } else {
        // Nested rules: the outer rule's own declarations, then the rules inside it.
        const cut = body.lastIndexOf(';', body.indexOf('{')) + 1;
        sets(body.slice(0, cut));
        walk(open + 1 + cut, close - 1, `${key} `);
      }
      at = close;
    }
  };
  walk(0, text.length, '');
  return rules;
}

function siteOf(dir: string): { pages: Map<string, string>; rules: Map<string, string>; sitemap: Set<string>; redirects: Map<string, string>; robots: string; files: Set<string> } {
  const files = filesUnder(dir);
  const read = (file: string): string => readFileSync(path.join(dir, file), 'utf8');
  const pages = new Map(files.filter((file) => file.endsWith('.html')).map((file) => [addressOf(file), evenOut(read(file))]));
  const rules = new Map<string, string>();
  for (const file of files.filter((each) => each.endsWith('.css'))) {
    for (const [selector, sets] of rulesOf(read(file))) rules.set(selector, `${rules.get(selector) ?? ''}${sets}`);
  }
  const sitemap = new Set(
    files
      .filter((file) => /(^|\/)sitemap[\w-]*\.xml$/.test(file))
      .flatMap((file) => [...read(file).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => match[1] ?? ''))
      .filter((address) => !address.endsWith('.xml')),
  );
  const redirects = new Map<string, string>();
  if (files.includes('_redirects')) {
    for (const line of read('_redirects').split('\n')) {
      const [from, to] = line.trim().split(/\s+/);
      if (from && to && !from.startsWith('#')) redirects.set(from, to);
    }
  }
  return { pages, rules, sitemap, redirects, robots: files.includes('robots.txt') ? read('robots.txt') : '', files: new Set(files) };
}

/** The classes a selector names, without what its at-rules say. */
const classesOf = (selector: string): string[] => [...selector.replace(/@[^{]*?\)\s|@[\w-]+ [\w-]* ?/g, ' ').matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1] ?? '');
/** The custom properties a rule sets, with their values. */
const tokensOf = (sets: string): Map<string, string> => new Map([...sets.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((match) => [match[1] ?? '', (match[2] ?? '').trim()]));

/** Compares main's built site with a change's. `redirects` is the change's redirect list, old address to new, for a build that wrote none. */
export function compareBuilt(mainDir: string, changeDir: string, redirects?: ReadonlyMap<string, string>): Comparison {
  const before = siteOf(mainDir);
  const outWas = keptOut(before.robots);
  const after = siteOf(changeDir);
  const outNow = keptOut(after.robots);
  // The build `carapace check` makes writes no `_redirects`, so the check hands over what the change's own list says.
  if (after.redirects.size === 0 && redirects) for (const [from, to] of redirects) after.redirects.set(from, to);

  // The rules that differ. A token that changed counts as a change to every rule that uses it.
  const selectors = [...new Set([...before.rules.keys(), ...after.rules.keys()])];
  const direct = selectors.filter((selector) => before.rules.get(selector) !== after.rules.get(selector));
  const tokens = new Set<string>();
  for (const selector of direct) {
    const [was, now] = [tokensOf(before.rules.get(selector) ?? ''), tokensOf(after.rules.get(selector) ?? '')];
    for (const name of new Set([...was.keys(), ...now.keys()])) if (was.get(name) !== now.get(name)) tokens.add(name);
  }
  const uses = (sets: string): boolean => [...tokens].some((name) => new RegExp(`var\\(\\s*${name}\\b`).test(sets));
  const reached = selectors.filter((selector) => !direct.includes(selector) && uses(after.rules.get(selector) ?? ''));
  // A rule whose only change is to the tokens it sets (`:root`) shows nothing itself. The rules that use the tokens do.
  const withoutTokens = (sets: string): string => sets.split(';').filter((each) => !each.trim().startsWith('--')).join(';');
  const onlyTokens = (selector: string): boolean => withoutTokens(before.rules.get(selector) ?? '') === withoutTokens(after.rules.get(selector) ?? '');
  const touched = [...direct.filter((selector) => !onlyTokens(selector)), ...reached];

  const pageClasses = new Map([...after.pages].map(([address, html]) => [address, classesIn(html)]));
  const ruleReach = touched.map((selector) => {
    const classes = classesOf(selector);
    const on = [...pageClasses].filter(([, has]) => classes.length === 0 || classes.every((name) => has.has(name))).map(([address]) => address);
    return { selector, on, every: classes.length === 0 };
  });

  const changed: ChangedPage[] = [];
  const titles: Comparison['titles'] = [];
  const descriptions: string[] = [];
  const noindex = { hidden: [] as string[], shown: [] as string[] };
  const data: Comparison['data'] = [];
  const canonical: string[] = [];
  const copies: string[] = [];
  const thinner: Comparison['thinner'] = [];
  const forms: Comparison['forms'] = [];
  const share: string[] = [];
  for (const [address, now] of after.pages) {
    const was = before.pages.get(address);
    if (was === undefined) continue;
    const rules = ruleReach.filter(({ on }) => on.includes(address)).map(({ selector }) => selector);
    if (titleOf(was) !== titleOf(now)) titles.push({ address, before: titleOf(was), after: titleOf(now) });
    if ((metaOf(was, 'description') ?? '') !== (metaOf(now, 'description') ?? '')) descriptions.push(address);
    if (!hidden(was) && hidden(now)) noindex.hidden.push(address);
    if (hidden(was) && !hidden(now)) noindex.shown.push(address);
    const [kindsWas, kindsNow] = [kindsIn(was), kindsIn(now)];
    const [lost, gained] = [kindsWas.filter((kind) => !kindsNow.includes(kind)), kindsNow.filter((kind) => !kindsWas.includes(kind))];
    if (lost.length + gained.length > 0) data.push({ address, lost, gained });
    if (canonicalOf(was) !== canonicalOf(now)) canonical.push(address);
    const [wordsWas, wordsNow] = [wordsIn(was), wordsIn(now)];
    // Not the 404 page: nobody reads it for its words, and a new site's first build takes the setup box off it.
    if (address !== '/404.html' && wordsWas - wordsNow >= Math.max(thinnerBy.words, wordsWas * thinnerBy.share)) thinner.push({ address, before: wordsWas, after: wordsNow });
    const [formsWas, formsNow] = [formsIn(was), formsIn(now)];
    if (formsNow.length < formsWas.length) forms.push({ address, what: 'gone' });
    else if (formsWas.length > 0 && formsWas.some((action) => !formsNow.includes(action))) forms.push({ address, what: 'sends' });
    if (propertyOf(was, 'og:image') !== undefined && propertyOf(now, 'og:image') === undefined && !hidden(now)) share.push(address);
    if (address.endsWith('/') && before.files.has(copyOf(address)) && !after.files.has(copyOf(address)) && !hidden(now)) copies.push(address);
    if (was === now && rules.length === 0) continue;
    const [headWas, headNow] = [headOf(was), headOf(now)];
    const [bodyWas, bodyNow] = [piecesOf(was.replace(headWas, '')), piecesOf(now.replace(headNow, ''))];
    const body = [...onlyIn(bodyNow, bodyWas), ...onlyIn(bodyWas, bodyNow)];
    const head = [...onlyIn(piecesOf(headNow), piecesOf(headWas)), ...onlyIn(piecesOf(headWas), piecesOf(headNow))];
    const counts = new Map<string, number>();
    for (const piece of body) for (const name of classesIn(piece)) counts.set(name, (counts.get(name) ?? 0) + 1);
    changed.push({
      address,
      pieces: body.length + head.length,
      classes: [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([name]) => name),
      head: [...new Set(head.map(headName).filter((name): name is string => name !== undefined))].sort(),
      rules,
      length: now.length,
      form: /<form\b/i.test(now),
    });
  }
  changed.sort((a, b) => b.pieces - a.pieces || b.rules.length - a.rules.length || (a.address < b.address ? -1 : 1));

  const origin = (address: string): string => address.replace(/^https?:\/\/[^/]+/, '');
  // Main's canonical and sitemap addresses count too, so the site's own address is never news.
  const hostsWas = new Set([...setOf(before.pages, (html) => [...linksIn(html), canonicalOf(html)].map(hostOf)), ...[...before.sitemap, ...after.sitemap].map(hostOf)]);
  // Where most pages say the site lives.
  const siteOfPages = (pages: Map<string, string>): string => {
    const counts = new Map<string, number>();
    for (const html of pages.values()) {
      const at = /^https?:\/\/[^/]+/i.exec(canonicalOf(html))?.[0];
      if (at) counts.set(at, (counts.get(at) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };
  const [siteWas, siteNow] = [siteOfPages(before.pages), siteOfPages(after.pages)];
  const [figuresWas, quotesWas] = [setOf(before.pages, figuresIn), setOf(before.pages, quotesIn)];
  const sumsWas = setOf(before.pages, sumsIn);
  const [contactsWas, contactsNow] = [setOf(before.pages, (html) => linksIn(html).map(contactOf)), setOf(after.pages, (html) => linksIn(html).map(contactOf))];
  const [mapWas, mapNow] = [new Set([...before.sitemap].map(origin)), new Set([...after.sitemap].map(origin))];
  return {
    pages: after.pages.size,
    changed,
    added: [...after.pages.keys()].filter((address) => !before.pages.has(address)).sort(),
    gone: [...before.pages.keys()]
      .filter((address) => !after.pages.has(address))
      .sort()
      .map((address) => {
        const redirect = after.redirects.get(address) ?? after.redirects.get(address.replace(/\/$/, ''));
        return redirect === undefined ? { address } : { address, redirect };
      }),
    tokens: [...tokens].sort(),
    rules: ruleReach.map(({ selector, on, every }) => ({ selector, pages: on.length, every })),
    titles,
    descriptions,
    noindex,
    sitemap: { added: [...mapNow].filter((address) => !mapWas.has(address)).sort(), dropped: [...mapWas].filter((address) => !mapNow.has(address)).sort() },
    redirects: [...after.redirects].filter(([from, to]) => before.redirects.get(from) !== to && !from.endsWith('/')).map(([from, to]) => `${from} → ${to}`),
    robots: {
      blocked: [...after.pages.keys()].filter((address) => outNow(address) && !outWas(address)).sort(),
      opened: [...after.pages.keys()].filter((address) => !outNow(address) && outWas(address)).sort(),
    },
    data,
    canonical,
    copies,
    thinner,
    outside: [...setOf(after.pages, (html) => linksIn(html).map(hostOf))].filter((host) => !hostsWas.has(host)).sort(),
    forms,
    ...(siteWas !== '' && siteNow !== '' && siteWas !== siteNow ? { address: { before: siteWas, after: siteNow } } : {}),
    assets: outNow('/_astro/page.css') && !outWas('/_astro/page.css'),
    claims: {
      figures: [...setOf(after.pages, figuresIn)].filter((each) => !figuresWas.has(each)).sort(),
      quotes: [...setOf(after.pages, quotesIn)].filter((each) => !quotesWas.has(each)).sort(),
      sums: [...setOf(after.pages, sumsIn)].filter((each) => !sumsWas.has(each)).sort(),
    },
    contacts: { gone: [...contactsWas].filter((each) => !contactsNow.has(each)).sort(), added: [...contactsNow].filter((each) => !contactsWas.has(each)).sort() },
    share,
    // A sitemap can go by another name, so it is gone only when no sitemap is left.
    lost: [...forReaders.filter((file) => before.files.has(file) && !after.files.has(file)), ...(before.sitemap.size > 0 && after.sitemap.size === 0 ? ['sitemap.xml'] : [])],
  };
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const code = (text: string): string => `\`${text.replaceAll('`', "'")}\``;

/** More pages than this gone in one change is said on its own line (step L5, point 3). */
export const manyGone = 10;

/** Nothing differs: the two built sites are the same but for what every build changes. */
export const same = (found: Comparison): boolean =>
  found.changed.length === 0 &&
  found.added.length === 0 &&
  found.gone.length === 0 &&
  found.titles.length === 0 &&
  found.descriptions.length === 0 &&
  found.noindex.hidden.length === 0 &&
  found.noindex.shown.length === 0 &&
  found.sitemap.added.length === 0 &&
  found.sitemap.dropped.length === 0 &&
  found.redirects.length === 0 &&
  found.robots.blocked.length === 0 &&
  found.robots.opened.length === 0 &&
  found.data.length === 0 &&
  found.canonical.length === 0 &&
  found.copies.length === 0 &&
  found.lost.length === 0 &&
  found.thinner.length === 0 &&
  found.outside.length === 0 &&
  found.forms.length === 0 &&
  found.contacts.gone.length === 0 &&
  found.contacts.added.length === 0 &&
  found.share.length === 0 &&
  found.address === undefined &&
  !found.assets &&
  found.claims.figures.length === 0 &&
  found.claims.quotes.length === 0 &&
  found.claims.sums.length === 0;

/** Why a change can cost the site its place in search results. A code names the kind and nothing about the site. */
export type SearchLoss = 'unlisted' | 'address-gone' | 'sitemap-lost' | 'data-lost' | 'site-address' | 'title';

/** Whether a site is still the starter's placeholder: `"setup": true` and no address, as `npm create carapace` leaves it. */
export function isStarter(folder: string): boolean {
  try {
    const site = JSON.parse(readFileSync(path.join(folder, 'content', 'site.json'), 'utf8')) as { setup?: unknown; url?: unknown };
    return site.setup === true && site.url === undefined;
  } catch {
    return false;
  }
}

/**
 * What in a change can take a page that is live out of search results, or move it where search engines
 * won't follow. Each is fine when it is meant and costly when it isn't, and nothing on the page shows it,
 * so the site's owner is the one to say (Mike, 2026-12-30). A new page is never one: it had no place to lose.
 */
export function searchLosses(found: Comparison): SearchLoss[] {
  // A new site's first build replaces the starter's page. No search engine knows that page, so nothing is lost by it.
  if (found.starter) return [];
  const losses: SearchLoss[] = [];
  if (found.noindex.hidden.length > 0 || found.robots.blocked.length > 0) losses.push('unlisted');
  if (found.gone.some(({ redirect }) => redirect === undefined)) losses.push('address-gone');
  if (found.lost.includes('sitemap.xml')) losses.push('sitemap-lost');
  if (found.data.some(({ lost }) => lost.length > 0)) losses.push('data-lost');
  if (found.address) losses.push('site-address');
  // A page in both builds: a new page's title is never a change (Mike, 2026-12-31).
  if (found.titles.length > 0) losses.push('title');
  return losses;
}

const lossWords: Record<SearchLoss, string> = {
  unlisted: 'a page that search engines list is now hidden from them',
  'address-gone': 'an address is gone with no redirect',
  'sitemap-lost': 'the sitemap is gone',
  'data-lost': 'structured data is gone',
  'site-address': 'the site’s address changed',
  title: 'the title of a live page changed',
};

const lossList = (losses: SearchLoss[]): string => {
  const words = losses.map((loss) => lossWords[loss]);
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
};

/** One line on why the pages changed, when one thing explains most of it. */
function why(found: Comparison): string | undefined {
  if (found.changed.length < 2) return undefined;
  const byRules = found.changed.filter(({ pieces, rules }) => pieces === 0 && rules.length > 0).length;
  if (byRules === found.changed.length) {
    const [first] = [...found.rules].sort((a, b) => Number(a.every) - Number(b.every) || b.pages - a.pages);
    if (found.tokens.length > 0) {
      return `Their words are the same. ${found.tokens.length === 1 ? 'A value of the theme changed' : 'Values of the theme changed'}, ${found.tokens.slice(0, 3).map(code).join(', ')}${found.tokens.length > 3 ? ` and ${found.tokens.length - 3} more` : ''}, and ${count(found.rules.length, 'style rule')} ${found.rules.length === 1 ? 'uses' : 'use'} ${found.tokens.length === 1 ? 'it' : 'them'}.`;
    }
    return first ? `Their words are the same. A style rule changed, ${code(first.selector)}${found.rules.length > 1 ? ` and ${found.rules.length - 1} more` : ''}.` : undefined;
  }
  const counts = new Map<string, number>();
  for (const { classes } of found.changed) for (const name of classes.slice(0, 3)) counts.set(name, (counts.get(name) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= found.changed.length * 0.8 ? `On most of them it is the part with the class ${code(top[0])}.` : undefined;
}

/**
 * The short form, for a person about to approve: at most about ten lines, as Markdown. `link` turns an
 * address into one that opens, such as the preview's. Empty when nothing differs.
 */
export function comparisonLines(found: Comparison, link: (address: string) => string = (address) => address): string[] {
  if (same(found)) return [];
  const lines: string[] = [];
  const show = (address: string): string => (link(address) === address ? code(address) : `[${address}](${link(address)})`);
  const everyRule = found.rules.some(({ every }) => every);
  const total = found.changed.length;
  if (total > 0 && (everyRule || total >= found.pages * 0.9) && total > 5) {
    // Nearly every page: three that differ from each other say more than a list.
    // The home page, the longest page and one with a form, as the handoff has it.
    const longest = found.changed.filter(({ address }) => address !== '/').sort((a, b) => b.length - a.length)[0];
    const pick = [found.changed.find(({ address }) => address === '/'), longest, found.changed.find(({ form, address }) => form && address !== '/' && address !== longest?.address)];
    const three = [...new Set([...pick, ...found.changed].filter((page): page is ChangedPage => page !== undefined).map(({ address }) => address))].slice(0, 3);
    lines.push(`- **This changes every page, or nearly.** Look at these first: ${three.map(show).join(', ')}.`);
  } else if (total > 0) {
    const first = found.changed.slice(0, 5).map(({ address }) => show(address));
    lines.push(`- **This changes ${count(total, 'page')}.** ${total > 5 ? 'Look at these first' : 'Look at'}: ${first.join(', ')}.`);
  }
  // Said near the top: the one part of a change that costs something no preview shows.
  const losses = searchLosses(found);
  if (found.starter) lines.unshift('- **This is the site’s first build.** The main branch is still the starter’s page, which no search engine knows, so nothing below can cost a place in search results.');
  if (losses.length > 0) lines.unshift(`- **This can cost the site its place in search results, so it needs the owner’s OK:** ${lossList(losses)}. Each is named below.`);
  // The whole site telling search engines it lives somewhere else: nothing on a page shows it, so it is said first.
  if (found.address) lines.unshift(`- **The site’s address changed from ${code(found.address.before)} to ${code(found.address.after)}.** Every page now tells search engines it lives there. If the site hasn’t moved, don’t approve it.`);
  // Many pages gone at once is how a site is emptied by mistake, so it is said first and by its number.
  if (found.gone.length > manyGone) lines.unshift(`- **This takes ${found.gone.length} pages off the site.** If that isn’t meant, don’t approve it.`);
  const reason = why(found);
  if (reason) lines.push(`- ${reason}`);
  if (found.added.length > 0) lines.push(`- ${count(found.added.length, 'new page')}: ${found.added.slice(0, 5).map(show).join(', ')}${found.added.length > 5 ? ` and ${found.added.length - 5} more` : ''}.`);
  const lost = found.gone.filter(({ redirect }) => redirect === undefined);
  const sent = found.gone.filter(({ redirect }) => redirect !== undefined);
  if (lost.length > 0) lines.push(`- **${count(lost.length, 'address')} ${lost.length === 1 ? 'is' : 'are'} gone with no redirect:** ${lost.slice(0, 5).map(({ address }) => code(address)).join(', ')}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''}. A link to ${lost.length === 1 ? 'it' : 'one'} from another site now finds nothing.`);
  if (sent.length > 0) lines.push(`- ${count(sent.length, 'address')} moved, and a redirect sends each on.`);
  if (found.noindex.hidden.length > 0) lines.push(`- **Now hidden from search engines:** ${found.noindex.hidden.slice(0, 5).map(code).join(', ')}.`);
  if (found.noindex.shown.length > 0) lines.push(`- No longer hidden from search engines: ${found.noindex.shown.slice(0, 5).map(code).join(', ')}.`);
  if (found.robots.blocked.length > 0) {
    lines.push(
      found.robots.blocked.length === found.pages
        ? '- **`robots.txt` now tells every search engine to stay out of the whole site.** If that isn’t meant, don’t approve it.'
        : `- **\`robots.txt\` now tells search engines to stay out of ${count(found.robots.blocked.length, 'page')}:** ${found.robots.blocked.slice(0, 5).map(code).join(', ')}${found.robots.blocked.length > 5 ? ` and ${found.robots.blocked.length - 5} more` : ''}.`,
    );
  }
  if (found.robots.opened.length > 0) lines.push(`- \`robots.txt\` no longer keeps search engines out of ${count(found.robots.opened.length, 'page')}.`);
  if (found.thinner.length > 0) {
    lines.push(
      `- **${count(found.thinner.length, 'page')} ${found.thinner.length === 1 ? 'holds' : 'hold'} far fewer words:** ${found.thinner.slice(0, 5).map(({ address, before, after }) => `${code(address)} (${before} to ${after})`).join(', ')}${found.thinner.length > 5 ? ` and ${found.thinner.length - 5} more` : ''}.`,
    );
  }
  const formGone = found.forms.filter(({ what }) => what === 'gone');
  const formSends = found.forms.filter(({ what }) => what === 'sends');
  if (formGone.length > 0) lines.push(`- **A form is gone from** ${formGone.slice(0, 5).map(({ address }) => code(address)).join(', ')}.`);
  if (formSends.length > 0) lines.push(`- **A form now sends what visitors write to another address:** ${formSends.slice(0, 5).map(({ address }) => code(address)).join(', ')}.`);
  // What no check can know is true. The owner is the only one who can say, so it is put in front of them.
  if (found.claims.figures.length > 0) lines.push(`- **New figures. Check each is true:** ${found.claims.figures.slice(0, 8).map(code).join(', ')}${found.claims.figures.length > 8 ? ` and ${found.claims.figures.length - 8} more` : ''}.`);
  if (found.claims.sums.length > 0) lines.push(`- **Sums with new numbers in them. Check each number is true:** ${found.claims.sums.slice(0, 8).map(code).join(', ')}${found.claims.sums.length > 8 ? ` and ${found.claims.sums.length - 8} more` : ''}.`);
  if (found.claims.quotes.length > 0) lines.push(`- **New quotes. Check each is real:** ${found.claims.quotes.slice(0, 4).map((quote) => `“${quote}”`).join(', ')}${found.claims.quotes.length > 4 ? ` and ${found.claims.quotes.length - 4} more` : ''}.`);
  // Counted and not named: the short lines go into a comment anyone can read.
  const contacts = found.contacts.gone.length + found.contacts.added.length;
  if (contacts > 0) lines.push(`- **A phone number or an email address in a link changed** (${found.contacts.added.length} new, ${found.contacts.gone.length} gone). Check each is right.`);
  if (found.outside.length > 0) lines.push(`- Links to ${count(found.outside.length, 'site')} this site didn’t link to before: ${found.outside.slice(0, 5).map(code).join(', ')}${found.outside.length > 5 ? ` and ${found.outside.length - 5} more` : ''}.`);
  if (found.share.length > 0) lines.push(`- ${count(found.share.length, 'page')} lost the picture shown when ${found.share.length === 1 ? 'it is' : 'they are'} shared.`);
  for (const file of found.lost) lines.push(`- **${code(file)} is gone.** Search engines and AI tools read it.`);
  const less = found.data.filter(({ lost }) => lost.length > 0);
  if (less.length > 0) {
    lines.push(
      `- **Structured data is gone from ${count(less.length, 'page')}:** ${less.slice(0, 5).map(({ address, lost }) => `${code(address)} (${lost.join(', ')})`).join(', ')}${less.length > 5 ? ` and ${less.length - 5} more` : ''}. Search engines use it to show more than a title.`,
    );
  }
  const more = found.data.filter(({ lost, gained }) => lost.length === 0 && gained.length > 0);
  if (more.length > 0) lines.push(`- Structured data added on ${count(more.length, 'page')}.`);
  if (found.assets) lines.push('- **`robots.txt` now keeps search engines from the site’s styles and scripts.** They then can’t see a page as a visitor does.');
  if (found.canonical.length > 0 && !found.address) lines.push(`- The canonical address changed on ${count(found.canonical.length, 'page')}. It tells search engines which address is the real one.`);
  if (found.copies.length > 0) lines.push(`- ${count(found.copies.length, 'page')} lost ${found.copies.length === 1 ? 'its' : 'their'} Markdown copy, which AI tools read: ${found.copies.slice(0, 5).map(code).join(', ')}${found.copies.length > 5 ? ` and ${found.copies.length - 5} more` : ''}.`);
  // A title is what a search result shows and what a ranking is won on, so its pages are named.
  if (found.titles.length > 0) lines.push(`- **The title changed on ${count(found.titles.length, 'live page')}:** ${found.titles.slice(0, 5).map(({ address }) => code(address)).join(', ')}${found.titles.length > 5 ? ` and ${found.titles.length - 5} more` : ''}. It is what a search result shows.`);
  if (found.descriptions.length > 0) lines.push(`- The description under a search result changed on ${count(found.descriptions.length, 'page')}.`);
  const fromMap = found.sitemap.dropped.filter((address) => !found.gone.some((gone) => gone.address === address));
  if (fromMap.length > 0) lines.push(`- **Left the sitemap:** ${fromMap.slice(0, 5).map(code).join(', ')}.`);
  if (found.redirects.length > 0) lines.push(`- ${count(found.redirects.length, 'redirect')} added.`);
  return lines;
}

/** The long form, for the agent that made the change, before it pushes: every page, what changed in it, and what to do. */
export function comparisonReport(found: Comparison): string[] {
  if (same(found)) return ['The built site is the same as the main branch’s. No page came out differently.'];
  const lines = [`Against the main branch, this change makes ${count(found.changed.length, 'page')} of ${found.pages} come out differently.`];
  for (const { address, pieces, classes, head, rules } of found.changed) {
    const parts = [
      pieces > 0 ? `${count(pieces, 'piece')} differ` : 'the same words',
      classes.length > 0 ? `classes: ${classes.slice(0, 6).join(', ')}` : '',
      head.length > 0 ? `in the head: ${head.join(', ')}` : '',
      rules.length > 0 ? `style rules: ${rules.slice(0, 4).join(' | ')}${rules.length > 4 ? ` and ${rules.length - 4} more` : ''}` : '',
    ].filter(Boolean);
    lines.push(`  ${address}  ${parts.join('. ')}.`);
  }
  if (found.changed.length > 0) lines.push('  fix: Open these pages in the preview, on a phone and on a computer, and tell the person which ones to look at.');
  const losses = searchLosses(found);
  if (found.starter) lines.push('', 'This is the site’s first build: the main branch is still the starter’s page, which no search engine knows. A new title or a page gone below costs nothing in search results.');
  if (losses.length > 0) {
    lines.push('', `This can cost the site its place in search results: ${lossList(losses)}. Each is named below.`, '  fix: Undo any the person didn’t ask for. For the rest, name each one to the person in your hand-over and in the pull request, and say it needs the owner’s OK before the merge.');
  }
  if (found.gone.length > manyGone) lines.push('', `This takes ${found.gone.length} pages off the site.`, '  fix: If the person didn’t ask for that, put the pages back. If they did, say so in the pull request, with the number.');
  const every = found.rules.filter((rule) => rule.every);
  if (every.length > 0) lines.push('', `Style rules with no class, which can reach any page: ${every.map(({ selector }) => selector).slice(0, 8).join(' | ')}.`);
  if (found.added.length > 0) lines.push('', `New pages: ${found.added.join(', ')}.`);
  for (const { address, redirect } of found.gone) {
    lines.push('', redirect ? `${address} is gone, and a redirect sends it to ${redirect}.` : `${address} is gone, and nothing sends its visitors on.`);
    if (!redirect) lines.push(`  fix: Add a redirect in content/redirects.json, or say in the pull request that the page is meant to go.`);
  }
  for (const address of found.noindex.hidden) lines.push('', `${address} is now hidden from search engines (noindex).`, '  fix: If that is not meant, take noindex out of the page’s metadata.');
  for (const address of found.noindex.shown) lines.push('', `${address} is no longer hidden from search engines.`);
  if (found.robots.blocked.length > 0) {
    lines.push(
      '',
      found.robots.blocked.length === found.pages
        ? 'robots.txt now tells every search engine to stay out of the whole site.'
        : `robots.txt now tells search engines to stay out of ${count(found.robots.blocked.length, 'page')}: ${found.robots.blocked.join(', ')}.`,
      '  fix: If the person didn’t ask for that, take the Disallow line out of public/robots.txt. To keep one page out of search, write noindex: true in that page’s metadata.',
    );
  }
  if (found.robots.opened.length > 0) lines.push('', `robots.txt no longer keeps search engines out of: ${found.robots.opened.join(', ')}.`);
  for (const { address, before, after } of found.thinner) lines.push('', `${address} holds ${after} words where the main branch holds ${before}.`, '  fix: If the person didn’t ask for words to be taken out, put them back. Say what was cut when they did.');
  for (const { address, what } of found.forms) {
    lines.push('', what === 'gone' ? `${address} had a form on the main branch and has none now.` : `The form on ${address} now sends what a visitor writes to another address.`, '  fix: If the person didn’t ask for that, undo it. If they did, say it in the pull request.');
  }
  if (found.claims.figures.length > 0) lines.push('', `New figures on the site: ${found.claims.figures.join(', ')}.`, '  fix: Each one must come from the person. Take out any that didn’t, and list it as an open question.');
  if (found.claims.sums.length > 0) lines.push('', `Sums on the site with new numbers in them: ${found.claims.sums.join(', ')}.`, '  fix: A price or a rate inside a formula must come from the person, like any other figure. Name each one in your hand-over.');
  if (found.claims.quotes.length > 0) lines.push('', `New quotes on the site: ${found.claims.quotes.map((quote) => `“${quote}”`).join(', ')}.`, '  fix: A quote is someone’s real words. Take out any the person didn’t give you.');
  if (found.contacts.added.length > 0) lines.push('', `New in a phone or email link: ${found.contacts.added.join(', ')}.`, '  fix: Use only a number or an address the person gave you or that is in content/site.json. Never make one up.');
  if (found.contacts.gone.length > 0) lines.push('', `No longer in any phone or email link: ${found.contacts.gone.join(', ')}.`);
  if (found.outside.length > 0) lines.push('', `Links to sites this site didn’t link to before: ${found.outside.join(', ')}.`, '  fix: Open each one and see that it is the page you meant. Take out any link you didn’t check.');
  if (found.share.length > 0) lines.push('', `No picture any more for when the page is shared: ${found.share.join(', ')}.`);
  for (const file of found.lost) lines.push('', `${file} is gone from the built site. Search engines and AI tools read it.`, '  fix: If the person didn’t ask for that, undo what stopped it being written.');
  for (const { address, lost, gained } of found.data) {
    if (lost.length > 0) lines.push('', `${address} no longer has structured data for: ${lost.join(', ')}.${gained.length > 0 ? ` It now has: ${gained.join(', ')}.` : ''}`, '  fix: If the person didn’t ask for that, put back the block or the metadata that wrote it.');
    else lines.push('', `${address} now has structured data for: ${gained.join(', ')}.`);
  }
  if (found.address) lines.push('', `The site’s address changed from ${found.address.before} to ${found.address.after}. Every page now tells search engines it lives there.`, '  fix: If the person didn’t ask to move the site, put "url" in content/site.json back. If they did, say so in the pull request, in the first line.');
  if (found.assets) lines.push('', 'robots.txt now keeps search engines from /_astro/, the site’s styles and scripts.', '  fix: Take that Disallow line out. A search engine that can’t load them can’t see the page as a visitor does.');
  if (found.canonical.length > 0 && !found.address) lines.push('', `The canonical address changed on: ${found.canonical.join(', ')}.`, '  fix: Tell the person. It tells search engines which address is the real one.');
  if (found.copies.length > 0) lines.push('', `No Markdown copy any more for: ${found.copies.join(', ')}.`, '  fix: A hand-written page has no copy. If the page was moved out of content/, tell the person.');
  for (const { address, before, after } of found.titles) lines.push('', `${address} has a new title: '${after}'. Before: '${before}'.`);
  if (found.descriptions.length > 0) lines.push('', `A new description: ${found.descriptions.join(', ')}.`);
  if (found.sitemap.added.length > 0) lines.push('', `Joined the sitemap: ${found.sitemap.added.join(', ')}.`);
  const dropped = found.sitemap.dropped.filter((address) => !found.gone.some((gone) => gone.address === address));
  if (dropped.length > 0) lines.push('', `Left the sitemap: ${dropped.join(', ')}.`, '  fix: A page leaves the sitemap when it is set to noindex or to a draft. Say in the pull request if that is meant.');
  if (found.redirects.length > 0) lines.push('', `Redirects added: ${found.redirects.join(', ')}.`);
  return lines;
}
