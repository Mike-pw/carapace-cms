/**
 * Two things that happen when a part of the page scrolls into view: a block with `reveal` fades in,
 * and the figure of a `stat` with `count` counts up. Both are decoration. The page is whole
 * without them: with no script, with a browser that can't watch for it, or for a visitor who asks
 * their device for less motion, every block is simply there and every figure is its real value.
 * It runs in the browser, imports nothing and holds no word.
 */

/** How long a figure takes to count up, in milliseconds. */
export const countFor = 1200;

/** How long a block keeps the class it fades in with, in milliseconds. Longer than the fade and its delays. */
export const revealFor = 2000;

/** A figure as written, taken apart: what is before the number, the number, and what is after it. */
export interface Figure {
  before: string;
  value: number;
  after: string;
  /** How many digits after the point. */
  decimals: number;
  /** Whether the thousands are set apart by commas. */
  grouped: boolean;
}

/**
 * Reads a figure such as "1,200", "4.9", "$60" or "38%". Anything else, such as "24/7", a range or a
 * number written another way, is left alone: nothing is returned and the figure stays as written.
 */
export function figureOf(written: string): Figure | undefined {
  const found = /^(\D*?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\D*)$/.exec(written.trim());
  if (!found) return undefined;
  const [, before = '', whole = '', fraction = '', after = ''] = found;
  // A sign before the number is part of what it means, so such a figure is left alone.
  if (/[-−–]\s*$/.test(before)) return undefined;
  // Digits of another script beside it, or zeros in front ("007"), are not a number this can write part of.
  if (/\p{Nd}/u.test(before + after) || /^0\d/.test(whole)) return undefined;
  return { before, value: Number(whole.replaceAll(',', '') + fraction), after, decimals: Math.max(fraction.length - 1, 0), grouped: whole.includes(',') };
}

/** A figure part of the way there, written the way the whole one was. `part` runs from 0 to 1. */
export function figureAt({ before, value, after, decimals, grouped }: Figure, part: number): string {
  const [whole = '0', fraction] = (value * part).toFixed(decimals).split('.');
  const set = grouped ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole;
  return `${before}${set}${fraction === undefined ? '' : `.${fraction}`}${after}`;
}

/** Fast at first and slower at the end, so the last digits can be read as they arrive. */
const eased = (part: number): number => 1 - (1 - part) ** 3;

/** Runs `seen` once for each element, when it first comes into view. Returns false where nothing can watch, and runs nothing. */
function whenSeen(view: Window, elements: Element[], seen: (element: Element) => void): boolean {
  const Watcher = (view as Window & { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver;
  if (!Watcher || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  const watcher = new Watcher(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        watcher.unobserve(entry.target);
        seen(entry.target);
      }
    },
    // Any part of it, a little way up from the bottom edge. Not a share of its height: a block taller than
    // the screen would never reach a share, and would stay hidden.
    { rootMargin: '0px 0px -10% 0px' },
  );
  for (const element of elements) watcher.observe(element);
  return true;
}

/** What is already on the screen when the page opens stays as it is: only what is below waits to fade in. */
const below = (view: Window, element: Element): boolean => element.getBoundingClientRect().top >= view.innerHeight;

export function watchReveals(root: Document): void {
  const view = root.defaultView;
  if (!view) return;
  const waiting = [...root.querySelectorAll<HTMLElement>('.reveal:not(.reveal-wait, .reveal-in)')].filter((element) => below(view, element));
  const watched = whenSeen(view, waiting, (element) => {
    element.classList.remove('reveal-wait');
    element.classList.add('reveal-in');
    // Once it is in, the class goes, so its transition stops standing over the block's own (a card's hover).
    view.setTimeout(() => element.classList.remove('reveal-in'), revealFor);
  });
  // Hidden only once something is watching that will show it again.
  if (watched) for (const element of waiting) element.classList.add('reveal-wait');
}

export function watchCounts(root: Document): void {
  const view = root.defaultView;
  if (!view) return;
  const figures = new Map<Element, Figure>();
  for (const element of root.querySelectorAll<HTMLElement>('.stat-count > strong, .stats-count li > strong:first-child')) {
    const figure = figureOf(element.textContent ?? '');
    // A figure with markup inside it, and one that reads as nothing to count, stay as written.
    if (figure && element.children.length === 0 && figure.value > 0) figures.set(element, figure);
  }
  const count = (element: Element): void => {
    const figure = figures.get(element);
    if (!figure) return;
    figures.delete(element);
    const written = element.textContent ?? '';
    // While it counts, the real figure stays on the page for a screen reader, out of sight, and the
    // moving one is kept from it.
    const said = root.createElement('span');
    said.className = 'count-said';
    said.textContent = written;
    const shown = root.createElement('span');
    shown.setAttribute('aria-hidden', 'true');
    shown.textContent = figureAt(figure, 0);
    element.replaceChildren(said, shown);
    let began: number | undefined;
    const step = (now: number): void => {
      began ??= now;
      const part = Math.min((now - began) / countFor, 1);
      if (part < 1) {
        shown.textContent = figureAt(figure, eased(part));
        view.requestAnimationFrame(step);
        // The last frame writes the figure back exactly as the page had it.
      } else element.textContent = written;
    };
    view.requestAnimationFrame(step);
  };
  const waiting = [...figures.keys()].filter((element) => below(view, element));
  const here = [...figures.keys()].filter((element) => !waiting.includes(element));
  if (!whenSeen(view, waiting, count)) return;
  // A figure on the screen when the page opens starts at once, so it isn't seen whole and then at nothing.
  for (const element of here) count(element);
}
