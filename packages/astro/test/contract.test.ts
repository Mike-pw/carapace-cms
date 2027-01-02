import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { registry } from '../src/registry/index.js';
import { settingsFile } from '../src/settings-file.js';

/**
 * The block contract: what every block of Carapace's own holds to, so the
 * content, the look, the Markdown copy and the behaviours work as one system.
 * A new block passes these before it ships. Each block's own example is the
 * page that is tested.
 */

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
const isElement = (node: Node): node is Element => 'tagName' in node;
const children = (node: Node): Node[] => ('childNodes' in node ? node.childNodes : []);
const all = (node: Node): Element[] => children(node).flatMap((child) => (isElement(child) ? [child, ...all(child)] : all(child)));
const attribute = (element: Element, name: string): string | undefined => element.attrs.find((each) => each.name === name)?.value;
/** The words a visitor reads or hears: the text, and the alt text of a picture. Nothing from a hidden part. */
function words(node: Node): string {
  if ('value' in node && node.nodeName === '#text') return node.value;
  if (isElement(node)) {
    if (['script', 'style', 'template'].includes(node.tagName) || attribute(node, 'aria-hidden') === 'true' || attribute(node, 'hidden') !== undefined) return '';
    if (node.tagName === 'img') return ` ${attribute(node, 'alt') ?? ''} `;
  }
  return children(node).map(words).join(' ');
}
const wordList = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));
const tags = Object.keys(registry);

describe('the block contract', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-contract/site');
  const built = (tag: string, file: string): string => readFileSync(path.join(root, 'dist/blocks', tag, file), 'utf8');
  const main = (tag: string): Element => {
    const found = all(parse(built(tag, 'index.html'))).find((element) => element.tagName === 'main');
    if (!found) throw new Error(`The page of '${tag}' has no <main>.`);
    return found;
  };

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    const site = JSON.parse(readFileSync(path.join(root, 'content/site.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(path.join(root, 'content/site.json'), JSON.stringify({ ...site, url: 'https://bikes.example' }));
    // Whatever an example names has to be there: a form, and a picture beside the page.
    writeFileSync(
      path.join(root, settingsFile),
      JSON.stringify({
        forms: { contact: { endpoint: 'https://forms.example/f', fields: [{ name: 'email', label: 'Email', type: 'email', required: true }], submit: 'Send message' } },
        // And a collection, for the block that shows one.
        collections: (JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures/lists', settingsFile), 'utf8')) as { collections: unknown }).collections,
      }),
    );
    cpSync(path.join(import.meta.dirname, 'fixtures/lists/content/drinks'), path.join(root, 'content/drinks'), { recursive: true });
    mkdirSync(path.join(root, 'content/blocks'), { recursive: true });
    for (const tag of tags) {
      const example = (registry[tag]?.example ?? '').replaceAll('./workshop.jpg', './workshop.png');
      writeFileSync(
        path.join(root, 'content/blocks', `${tag}.mdoc`),
        `---\ntitle: The ${tag} block\ndescription: A page that holds the example of the ${tag} block and nothing else, for the contract.\n---\n\n${/^# /m.test(example) ? '' : `# The ${tag} block\n\n`}${example}`,
      );
    }
    // A page for every address an example links to, since a link to a page the site lacks fails the check.
    const linked = new Set(tags.flatMap((tag) => [...(registry[tag]?.example ?? '').matchAll(/(?:href="|\]\()(\/[a-z0-9-]+)\/[")]/g)].map(([, address]) => address ?? '')));
    for (const address of linked) {
      writeFileSync(path.join(root, `content${address}.mdoc`), `---\ntitle: A page an example links to\ndescription: A page at ${address}/ that exists so that the example of a block has a real page to link to.\n---\n\n# A page\n`);
    }
    // The picture the examples name. The fixtures hold it as a PNG, so the pages name that one.
    cpSync(path.join(import.meta.dirname, 'fixtures/basic/content/workshop.png'), path.join(root, 'content/blocks/workshop.png'));
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', root], { env });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      throw new Error(`The contract's site didn't build.\n${stdout}${stderr}`);
    }
  }, 180_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test.each(tags)('%s works as plain HTML: its page sends no script unless the block has a behaviour', (tag) => {
    const scripts = all(parse(built(tag, 'index.html'))).filter((element) => element.tagName === 'script' && attribute(element, 'type') !== 'application/ld+json');
    expect(scripts.length > 0).toBe(registry[tag]?.behaviour !== null);
  });

  test.each(tags)('%s works by keyboard and for a screen reader: native controls, a name on each, and nothing pulled out of order', (tag) => {
    const elements = all(main(tag));
    for (const element of elements) {
      const said = `<${element.tagName}> in '${tag}'`;
      // Nothing takes the keyboard out of the page's own order.
      expect(Number(attribute(element, 'tabindex') ?? 0), `${said} has a tabindex above 0`).toBeLessThanOrEqual(0);
      // Only a real control acts like one.
      const role = attribute(element, 'role');
      if (role === 'button' || role === 'link') expect(['button', 'a'], `${said} plays a control`).toContain(element.tagName);
      if (element.tagName === 'img') expect(attribute(element, 'alt'), `${said} has no alt`).toBeDefined();
      if (element.tagName === 'a') expect(attribute(element, 'href'), `${said} goes nowhere`).toBeTruthy();
      if (element.tagName === 'a' || element.tagName === 'button') {
        expect(wordList(`${words(element)} ${attribute(element, 'aria-label') ?? ''}`).length, `${said} has no name`).toBeGreaterThan(0);
      }
      if (element.tagName === 'iframe') expect(attribute(element, 'title'), `${said} has no title`).toBeTruthy();
    }
    // Every field sits in a label, or is named by one.
    const labelled = new Set(elements.filter((element) => element.tagName === 'label').flatMap((label) => all(label)));
    for (const control of elements.filter((element) => ['input', 'select', 'textarea'].includes(element.tagName) && attribute(element, 'type') !== 'hidden')) {
      expect(labelled.has(control) || attribute(control, 'aria-label') !== undefined, `<${control.tagName}> in '${tag}' has no label`).toBe(true);
    }
  });

  test.each(tags)('%s reads the same as Markdown: every word a visitor gets is in the page’s Markdown copy', (tag) => {
    const copy = new Set(wordList(built(tag, 'index.md')));
    const missing = [...new Set(wordList(words(main(tag))))].filter((word) => !copy.has(word));
    expect(missing).toEqual([]);
  });
});

describe('the stylesheet’s side of the contract', () => {
  const css = readFileSync(path.join(import.meta.dirname, '../styles/carapace.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  /** Each rule outside the two blocks that set the theme's values. */
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector = '', body = '']) => ({ selector: selector.trim(), body }));
  const blocks = rules.filter(({ selector }) => selector !== ':root');

  test('a colour is written once, as a theme value, and a block only names it', () => {
    const raw = blocks.filter(({ body }) => /#[0-9a-f]{3,8}\b|\b(rgb|hsl|oklch|lab|lch)a?\(/i.test(body)).map(({ selector }) => selector);
    expect(raw).toEqual([]);
  });

  test('every transition and animation runs at the theme’s speed', () => {
    const fixed = blocks.filter(({ body }) => /\b(transition|animation)(-duration)?\s*:/.test(body) && /\b\d+(\.\d+)?m?s\b/.test(body.replace(/var\([^)]*\)/g, ''))).map(({ selector }) => selector);
    expect(fixed).toEqual([]);
  });

  test('a visitor who asks for less motion gets none, whatever speed a site sets after', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:root \{\s*--speed: 0s !important;/);
  });

  // The built-in set, one test each. The speed is the theme's, by the test above.
  const bodyOf = (selector: string): string => rules.find((rule) => rule.selector === selector)?.body ?? '';

  test.each(['a', '.button', 'a.card'])('%s fades under the pointer', (selector) => {
    expect(bodyOf(selector)).toMatch(/transition:[^;]*var\(--speed\) var\(--ease\)/);
  });

  test('the main button is the one thing that lifts, and only under the pointer', () => {
    expect(bodyOf('.button-accent:hover')).toContain('transform: translateY(-1px)');
    expect(css).not.toMatch(/infinite/);
  });

  test('a details in a page fades open and shuts at once, and the header’s menus are left alone', () => {
    const closed = bodyOf("details:not([name='site-nav'], .site-menu)::details-content");
    expect(closed).toContain('opacity: 0');
    // The line that is always there keeps its own room and weight (a change once dropped this rule, and no test saw it).
    expect(bodyOf('summary')).toMatch(/font-weight: 650;[\s\S]*padding: 0\.9rem 0/);
    // It shuts at once: the transition is on the open state only.
    expect(closed).not.toContain('transition');
    const open = bodyOf("details:not([name='site-nav'], .site-menu)[open]::details-content");
    expect(open).toContain('opacity: 1');
    // Twice as long as a colour under the pointer, and nothing when the visitor asked for less motion, since --speed is 0 then.
    const twice = 'calc\\(var\\(--speed\\) \\* 2\\)';
    expect(open).toMatch(new RegExp(`transition:\\s*opacity ${twice} var\\(--ease\\),\\s*translate ${twice} var\\(--ease\\),\\s*content-visibility ${twice} allow-discrete`));
    // A mark at the far end takes the browser's arrow off, and says nothing aloud.
    expect(bodyOf(':is(.details-plus, .details-chevron) > summary')).toMatch(/justify-content: space-between;[\s\S]*list-style: none/);
    expect(bodyOf('.details-plus > summary::after')).toContain("content: '+' / ''");
    expect(bodyOf('.details-plus[open] > summary::after')).toContain("content: '−' / ''");
    expect(bodyOf('.details-chevron[open] > summary::after')).toContain('rotate: -135deg');
  });

  test('a browser with no popover draws no large picture in the page', () => {
    expect(css).toMatch(/@supports not selector\(:popover-open\) \{\s*\.lightbox \{\s*display: none;/);
  });

  test('one page fades into the next, only for a visitor who hasn’t asked for less motion', () => {
    const at = css.indexOf('@view-transition');
    expect(css.slice(css.lastIndexOf('@media', at), at)).toMatch(/^@media \(prefers-reduced-motion: no-preference\) \{\s*$/);
    expect(css.match(/@view-transition/g)).toHaveLength(1);
    expect(bodyOf('::view-transition-group(root)')).toContain('animation-duration: calc(var(--speed) * 2)');
  });

  test('on paper there is no header, footer, button or form, and a link’s address follows its words', () => {
    const print = css.slice(css.indexOf('@media print'));
    expect(print).toMatch(/\.site-header,\s*\.site-footer,\s*\.skip,\s*\.button,\s*\.carousel-buttons,\s*form \{\s*display: none;/);
    expect(print).toContain("content: ' (' attr(href) ')'");
    expect(print).toContain('--text: #000 !important');
    expect(print).toMatch(/details:not\(\[name='site-nav'\], \.site-menu\)::details-content \{\s*content-visibility: visible;/);
  });
});
