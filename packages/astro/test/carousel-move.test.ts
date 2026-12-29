import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { place, watchCarousels } from '../src/carousel-move.js';

/** The two buttons under a carousel (step 19): drawn hidden by the build, and made to work by this script. */

describe('where a row is', () => {
  test.each([
    ['everything fits', 0, 600, 600, { fits: true, start: true, end: true }],
    ['at the start of a longer row', 0, 600, 1500, { fits: false, start: true, end: false }],
    ['in the middle', 450, 600, 1500, { fits: false, start: false, end: false }],
    ['at the end', 900, 600, 1500, { fits: false, start: false, end: true }],
    ['a fraction of a pixel short of the end, on a zoomed page', 898.6, 600, 1500, { fits: false, start: false, end: true }],
  ])('%s', (_name, scrolled, shown, whole, expected) => {
    expect(place(scrolled, shown, whole)).toEqual(expected);
  });
});

describe('the buttons on the page', () => {
  const buttons = '<p class="carousel-buttons" hidden><button class="carousel-button" type="button" data-move="-1" aria-label="Previous"></button><button class="carousel-button" type="button" data-move="1" aria-label="Next"></button></p>';
  const page = (sizes: { shown: number; whole: number }, direction = 'ltr') => {
    const { window } = new JSDOM(`<!doctype html><html dir="${direction}"><body><div class="carousel" role="region" aria-label="Photos" tabindex="0" style="direction: ${direction}"><p><img alt="One"><img alt="Two"><img alt="Three"></p></div>${buttons}</body></html>`, { pretendToBeVisual: true });
    const { document } = window;
    const row = document.querySelector('.carousel') as HTMLElement;
    let scrolled = 0;
    const moves: number[] = [];
    Object.defineProperties(row, {
      clientWidth: { get: () => sizes.shown },
      scrollWidth: { get: () => sizes.whole },
      scrollLeft: { get: () => scrolled, set: (to: number) => (scrolled = to) },
    });
    row.scrollBy = ((how: ScrollToOptions) => {
      moves.push(how.left ?? 0);
      scrolled += how.left ?? 0;
      row.dispatchEvent(new window.Event('scroll'));
    }) as typeof row.scrollBy;
    // Each item is 300 wide with 20 between.
    [...row.querySelectorAll('img')].forEach((item, index) => {
      item.getBoundingClientRect = () => ({ left: index * 320, width: 300 }) as DOMRect;
    });
    const [back, on] = [...document.querySelectorAll('button')] as [HTMLButtonElement, HTMLButtonElement];
    const frame = (): Promise<void> => new Promise((done) => window.requestAnimationFrame(() => done()));
    return { document, row, back, on, moves, frame, shownButtons: () => !(document.querySelector('.carousel-buttons') as HTMLElement).hidden };
  };

  test('a row that fits keeps its buttons hidden', () => {
    const { document, shownButtons } = page({ shown: 1000, whole: 1000 });
    watchCarousels(document);
    expect(shownButtons()).toBe(false);
  });

  test('a longer row shows them, with Previous marked as unavailable at the start', () => {
    const { document, back, on, shownButtons } = page({ shown: 600, whole: 940 });
    watchCarousels(document);
    expect(shownButtons()).toBe(true);
    expect(back.getAttribute('aria-disabled')).toBe('true');
    expect(on.getAttribute('aria-disabled')).toBe('false');
    // Never `disabled`: the keyboard would lose its place.
    expect(back.disabled).toBe(false);
  });

  test('a press moves the row by one item and its gap, and the marks follow', async () => {
    const { document, back, on, moves, frame } = page({ shown: 600, whole: 940 });
    watchCarousels(document);
    on.click();
    await frame();
    expect(moves).toEqual([320]);
    expect(back.getAttribute('aria-disabled')).toBe('false');
    on.click();
    await frame();
    // 640 scrolled and 600 shown reach the end of 940.
    expect(on.getAttribute('aria-disabled')).toBe('true');
    on.click();
    expect(moves).toEqual([320, 320]);
    back.click();
    expect(moves).toEqual([320, 320, -320]);
  });

  test('a script a block brought with it is not counted as an item', () => {
    const { document, row, on, moves } = page({ shown: 600, whole: 940 });
    // A stat that counts is a paragraph and one item, and it draws its script right after itself.
    row.innerHTML = '<p class="stat stat-count"><strong>1</strong> <span>one</span></p><script type="module"></script><p class="stat"><strong>2</strong> <span>two</span></p>';
    [...row.querySelectorAll('p')].forEach((item, index) => {
      item.getBoundingClientRect = () => ({ left: index * 320, width: 300 }) as DOMRect;
    });
    watchCarousels(document);
    on.click();
    expect(moves).toEqual([320]);
  });

  test('in a language written right to left, Next moves the other way', () => {
    const { document, on, moves } = page({ shown: 600, whole: 940 }, 'rtl');
    watchCarousels(document);
    on.click();
    expect(moves).toEqual([-320]);
  });

  test('a carousel with no buttons after it is left alone', () => {
    const { window } = new JSDOM('<!doctype html><html><body><div class="carousel"></div><p>Words.</p></body></html>');
    expect(() => watchCarousels(window.document)).not.toThrow();
  });

  test('the script holds no word a visitor sees', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('../src/carousel-move.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(source).not.toMatch(/textContent|innerHTML|innerText|aria-label/);
  });
});
