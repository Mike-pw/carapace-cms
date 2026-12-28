import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { Problem } from './page.js';

type Element = DefaultTreeAdapterTypes.Element;
type Node = DefaultTreeAdapterTypes.Node;

/**
 * Budgets on the built pages (SPEC.md, "Budgets in the check"): what makes a
 * page slow on a phone. Every one is a warning. The numbers are far above
 * what a Carapace site built from its blocks weighs, so a warning means
 * something was added by hand.
 */

/** A page's HTML with the stylesheets and scripts it loads from the site, in bytes. */
export const pageBudget = 500_000;
/** One picture file, in bytes. */
export const pictureBudget = 500_000;
/** Font files a page's stylesheets name. */
export const fontBudget = 4;

const attribute = (element: Element, name: string): string | undefined => element.attrs.find((each) => each.name === name)?.value;

function* elements(node: Node): Generator<Element> {
  if ('tagName' in node) yield node;
  if ('childNodes' in node) for (const child of node.childNodes) yield* elements(child);
}

const kb = (bytes: number): string => `${Math.round(bytes / 1000).toLocaleString('en-US')} KB`;

/** Each address in a `srcset`: `a.webp 640w, b.webp 1280w` is `a.webp` and `b.webp`. */
const candidates = (srcset: string): string[] =>
  srcset
    .split(',')
    .map((each) => each.trim().split(/\s+/)[0] ?? '')
    .filter(Boolean);

export interface BudgetPage {
  file: string;
  html: string;
}

/** `read` gives the bytes of a file of the built site by the address a page names, or undefined for one that isn't the site's. */
export function budgetProblems(pages: readonly BudgetPage[], read: (src: string) => Uint8Array | undefined): Problem[] {
  const found: Problem[] = [];
  const sizes = new Map<string, number | undefined>();
  const size = (src: string): number | undefined => {
    if (!sizes.has(src)) sizes.set(src, read(src)?.byteLength);
    return sizes.get(src);
  };
  const text = new Map<string, string>();
  const sheet = (src: string): string => {
    if (!text.has(src)) text.set(src, new TextDecoder().decode(read(src) ?? new Uint8Array()));
    return text.get(src) ?? '';
  };
  const heavy = new Set<string>();

  for (const { file, html } of pages) {
    const document = parse(html, { sourceCodeLocationInfo: true });
    const all = [...elements(document)];
    const warn = (element: Element | undefined, message: string, fix: string): void => {
      found.push({ level: 'warn', file, line: element?.sourceCodeLocation?.startLine ?? 1, message, fix });
    };
    const inHead = new Set(all.filter((element) => element.tagName === 'head').flatMap((head) => [...elements(head)]));

    const sheets = all.filter((element) => element.tagName === 'link' && (attribute(element, 'rel') ?? '').toLowerCase().split(/\s+/).includes('stylesheet')).flatMap((element) => attribute(element, 'href') ?? []);
    const scripts = all.filter((element) => element.tagName === 'script' && attribute(element, 'src') !== undefined);

    const weight = Buffer.byteLength(html) + [...sheets, ...scripts.map((script) => attribute(script, 'src') ?? '')].reduce((sum, src) => sum + (size(src) ?? 0), 0);
    if (weight > pageBudget) {
      warn(undefined, `This page with its stylesheets and scripts is ${kb(weight)}. Past ${kb(pageBudget)} a page is slow to open on a phone.`, 'Look for what was added by hand: a large script, a stylesheet from a library, or a long page that could be two. Pictures are not in this number.');
    }

    for (const script of scripts) {
      const type = (attribute(script, 'type') ?? '').toLowerCase();
      if (inHead.has(script) && type !== 'module' && attribute(script, 'async') === undefined && attribute(script, 'defer') === undefined) {
        warn(script, `<script src="${attribute(script, 'src')}"> is in the page’s head with no defer, so the page shows nothing until it has loaded and run.`, 'Write it as a plain <script> in an Astro component, which Astro loads without holding the page. Or add defer.');
      }
    }

    for (const element of all) {
      if (element.tagName !== 'img' && element.tagName !== 'source') continue;
      for (const src of [attribute(element, 'src') ?? '', ...candidates(attribute(element, 'srcset') ?? '')].filter(Boolean)) {
        const bytes = size(src);
        if (bytes === undefined || bytes <= pictureBudget || heavy.has(src)) continue;
        // Said once, on the first page that shows it.
        heavy.add(src);
        warn(element, `The picture ${src} is ${kb(bytes)}. Past ${kb(pictureBudget)} a picture is slow to load on a phone.`, 'Put the picture in content/ next to the page and write it as ![What it shows](./photo.jpg), so the build makes smaller copies. A picture in public/ is sent as it is: make it smaller there by hand.');
      }
    }

    const fonts = new Set(sheets.flatMap((src) => [...sheet(src).matchAll(/url\(\s*["']?([^"')]+\.(?:woff2?|ttf|otf))["']?\s*\)/gi)].map((match) => match[1] ?? '')));
    if (fonts.size > fontBudget) {
      warn(undefined, `This page’s stylesheets name ${fonts.size} font files. Past ${fontBudget}, each one a visitor’s browser fetches holds the words back.`, 'Keep to one family for headings and one for text, and to the weights the site uses. A variable font is one file for every weight.');
    }
  }
  return found;
}
