/**
 * The heading of a `hero` with `typed` is written out a letter at a time, once, when the page opens.
 * Decoration. The page is whole without it: the build draws the whole heading, and with no script, for a
 * visitor who asks their device for less motion, or once the page has been seen, it is simply there.
 * While it is written the heading keeps its full size, so nothing under it moves, and a screen reader
 * is given it whole. It runs in the browser, imports nothing and holds no word.
 */

/** How long a letter takes, in milliseconds. */
export const typeFor = 45;

/** How long a whole heading takes at most, in milliseconds. A long one is written faster to fit. */
export const typeAtMost = 1800;

/** What a heading may hold besides its words and still be written out. Anything else, such as an icon, and it stays as written. */
const plain = 'em, strong, a, code';

/** A text as the letters a reader counts, so an accent or an emoji is never written in halves. */
function lettersOf(view: Window, text: string): string[] {
  const Segmenter = (view as Window & { Intl?: { Segmenter?: typeof Intl.Segmenter } }).Intl?.Segmenter ?? (typeof Intl === 'undefined' ? undefined : Intl.Segmenter);
  return Segmenter ? [...new Segmenter().segment(text)].map(({ segment }) => segment) : Array.from(text);
}

interface Part {
  /** The text as the page had it, put back when the writing is done. */
  text: Text;
  letters: string[];
  /** What has been written so far. */
  shown: Text;
  /** What is still to come: it takes its room and is not seen. */
  rest: HTMLElement;
}

function write(view: Window, root: Document, heading: HTMLElement): void {
  if ([...heading.querySelectorAll('*')].some((element) => !element.matches(plain))) return;
  const texts: Text[] = [];
  const walker = root.createTreeWalker(heading, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node as Text);
  const parts = texts.map((text): Part => {
    const rest = root.createElement('span');
    rest.className = 'typed-rest';
    return { text, letters: lettersOf(view, text.data), shown: root.createTextNode(''), rest };
  });
  const total = parts.reduce((sum, { letters }) => sum + letters.length, 0);
  if (total === 0) return;

  const draw = (count: number): void => {
    let left = count;
    for (const { letters, shown, rest } of parts) {
      const here = Math.min(left, letters.length);
      shown.data = letters.slice(0, here).join('');
      rest.textContent = letters.slice(here).join('');
      left -= here;
    }
  };
  // A screen reader is given the heading whole while it is written.
  heading.setAttribute('aria-label', (heading.textContent ?? '').replace(/\s+/g, ' ').trim());
  for (const { text, shown, rest } of parts) text.replaceWith(shown, rest);
  draw(0);

  const each = Math.min(typeFor, typeAtMost / total);
  let began: number | undefined;
  const step = (now: number): void => {
    began ??= now;
    const count = Math.min(Math.floor((now - began) / each) + 1, total);
    if (count < total) {
      draw(count);
      view.requestAnimationFrame(step);
      return;
    }
    // The last frame puts the heading back exactly as the page had it.
    for (const { text, shown, rest } of parts) {
      rest.remove();
      shown.replaceWith(text);
    }
    heading.removeAttribute('aria-label');
  };
  view.requestAnimationFrame(step);
}

export function typeHeadings(root: Document): void {
  const view = root.defaultView;
  if (!view || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  // A heading the visitor has already seen whole stays: taking it away to write it out would be a flash.
  if ((view.performance?.getEntriesByType?.('paint').length ?? 0) > 0) return;
  for (const hero of root.querySelectorAll<HTMLElement>('.hero-typed')) {
    const heading = hero.querySelector<HTMLElement>('.hero-words :is(h1, h2)');
    if (heading && !heading.hasAttribute('aria-label')) write(view, root, heading);
  }
}
