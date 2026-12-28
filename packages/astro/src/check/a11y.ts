import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { Problem } from './page.js';

type Element = DefaultTreeAdapterTypes.Element;
type Node = DefaultTreeAdapterTypes.Node;

/**
 * What a built page must have for a person who can't see it, or who uses a
 * keyboard, to use it (SPEC.md, "Accessibility rules in the check"). The
 * rules are Carapace's own, on the page a browser gets. What is certainly
 * wrong is an error. What takes a judgement is a warning.
 */

const attribute = (element: Element, name: string): string | undefined => element.attrs.find((each) => each.name === name)?.value;

const has = (element: Element, name: string): boolean => (attribute(element, name) ?? '').trim() !== '';

function* elements(node: Node): Generator<Element> {
  if ('tagName' in node) yield node;
  if ('childNodes' in node) for (const child of node.childNodes) yield* elements(child);
}

/** True for a part of the page nobody is shown or read. */
const hidden = (element: Element): boolean => attribute(element, 'hidden') !== undefined || attribute(element, 'aria-hidden') === 'true';

/** The words an element is read as: its text, a picture's alt text and a drawing's title, without what is hidden. */
function words(node: Node): string {
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterTypes.TextNode).value;
  if (!('tagName' in node) || hidden(node)) return '';
  if (node.tagName === 'img') return attribute(node, 'alt') ?? '';
  if (has(node, 'aria-label')) return attribute(node, 'aria-label') ?? '';
  return node.childNodes.map(words).join(' ');
}

/** True when a screen reader has a name to say for the element. `aria-labelledby` and `title` count. */
const named = (element: Element): boolean =>
  has(element, 'aria-label') || has(element, 'aria-labelledby') || has(element, 'title') || words(element).trim() !== '';

/** The opening tag, to find the element by. */
function written(element: Element): string {
  const tag = `<${element.tagName}${element.attrs.map(({ name, value }) => (value === '' ? ` ${name}` : ` ${name}="${value.length > 60 ? `${value.slice(0, 57)}...` : value}"`)).join('')}>`;
  return tag.length > 160 ? `${tag.slice(0, 157)}...` : tag;
}

/** Inputs a person never types in or picks from, so they need no label. A button's words are its `value`. */
const unlabelled = new Set(['hidden', 'submit', 'reset', 'button', 'image']);

/** Link words that say nothing out of their sentence, which is how a screen reader's list of links reads them. */
const vague = new Set(['click here', 'here', 'read more', 'more', 'this link', 'link', 'this page']);

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();

export function a11yProblems(html: string, file: string): Problem[] {
  const document = parse(html, { sourceCodeLocationInfo: true });
  const all = [...elements(document)];
  const found: Problem[] = [];
  const say = (level: Problem['level'], element: Element | undefined, message: string, fix: string): void => {
    found.push({ level, file, line: element?.sourceCodeLocation?.startLine ?? 1, message: element ? `${written(element)} ${message}` : message, fix });
  };

  // Everything inside something hidden is left alone: nobody meets it.
  const shown: Element[] = [];
  const within = new Map<Element, Element[]>();
  (function walk(node: Node, above: Element[]): void {
    if ('tagName' in node) {
      if (hidden(node)) return;
      shown.push(node);
      within.set(node, above);
      above = [...above, node];
    }
    if ('childNodes' in node) for (const child of node.childNodes) walk(child, above);
  })(document, []);
  const inside = (element: Element, tag: string): boolean => (within.get(element) ?? []).some((each) => each.tagName === tag);

  const root = all.find((element) => element.tagName === 'html');
  if (root && !has(root, 'lang')) {
    say('error', root, 'The page doesn’t say which language it is in, so a screen reader may read it in the wrong one.', 'Set "lang" in content/site.json, such as "lang": "en". A layout of the site’s own writes it as <html lang="...">.');
  }

  const ids = new Map<string, Element>();
  for (const element of all) {
    const id = attribute(element, 'id');
    if (!id) continue;
    if (ids.has(id)) {
      say('error', element, `The id '${id}' is on the page twice, so a link or a label that names it reaches only the first.`, 'Give one of them another id. Two headings with the same words get the same id: change the words of one, or give it its own id with {% #other-id %}.');
    } else ids.set(id, element);
  }

  const labelled = new Set(all.filter((element) => element.tagName === 'label').map((label) => attribute(label, 'for')).filter(Boolean));
  let mains = 0;
  let last = 0;
  let firsts = 0;

  for (const element of shown) {
    const { tagName: tag } = element;

    if (tag === 'img' && attribute(element, 'alt') === undefined) {
      say('error', element, 'This picture has no alt text, so a person who can’t see it gets nothing.', 'Say what the picture shows: ![A red bike against a wall](./bike.jpg). A picture that is only decoration gets alt="" in a component.');
    }

    if ((tag === 'input' && !unlabelled.has((attribute(element, 'type') ?? 'text').toLowerCase())) || tag === 'select' || tag === 'textarea') {
      const id = attribute(element, 'id');
      if (!(id && labelled.has(id)) && !inside(element, 'label') && !has(element, 'aria-label') && !has(element, 'aria-labelledby') && !has(element, 'title')) {
        say('error', element, 'This field has no label, so a screen reader can’t say what to type in it.', 'Use the form block, which labels every field. In a component, give the field an id and a <label for="..."> with that id.');
      }
    }

    if (tag === 'a' && attribute(element, 'href') !== undefined && !named(element)) {
      say('error', element, 'This link has no words, so a screen reader says only "link".', 'Put words between the link’s tags. A link that holds only a picture needs the picture’s alt text, and one that holds only an icon needs aria-label="...".');
    }
    if (tag === 'button' && !named(element)) {
      say('error', element, 'This button has no words, so a screen reader says only "button".', 'Put words between the button’s tags, or aria-label="..." on a button that holds only an icon.');
    }

    if (tag === 'a' && attribute(element, 'href') !== undefined && vague.has(tidy(words(element)).toLowerCase().replace(/[.!»›→]+$/, '').trim())) {
      say('warn', element, `The link says only “${tidy(words(element))}”, which tells nobody where it goes when it is read out of its sentence.`, 'Make the link’s words say where it goes: [See our prices](/prices/), not "To see our prices, [click here](/prices/)".');
    }

    if (tag === 'main') {
      mains += 1;
      if (mains === 2) say('error', element, 'The page has a second <main>. A page has one, which holds what the page is about.', 'In the site’s own layout, keep one <main> and make the other a <div> or a <section>.');
    }

    const level = /^h([1-6])$/.exec(tag)?.[1];
    if (level) {
      const now = Number(level);
      if (now === 1) {
        firsts += 1;
        if (firsts === 2) say('warn', element, 'The page has a second top heading. A page has one, which says what the page is.', 'Keep one line that starts with a single #, and make the others ## headings.');
      }
      if (last > 0 && now > last + 1) {
        say('warn', element, `This heading is level ${now} straight after level ${last}, so a level is skipped and the page’s outline has a hole.`, `Make it level ${last + 1} (${'#'.repeat(last + 1)}), or put a level ${last + 1} heading above it. Pick a heading by its place in the outline, not by its size.`);
      }
      last = now;
    }
  }

  if (firsts === 0 && root) {
    say('warn', undefined, 'The page has no top heading, so nothing says what the page is.', 'Start the page with one line that begins with a single #, such as # About us.');
  }
  return found;
}
