import { revealWays } from '../src/registry/index.js';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { checkPage } from '../src/check/page.js';
import { countFor, figureAt, figureOf, watchCounts, watchReveals } from '../src/scroll-in.js';
import { settingsFrom } from '../src/settings.js';
import { motionProblemsIn } from '../src/theme.js';

/** Fading in and counting up when a part of the page scrolls into view (step 19). Both are decoration. */

describe('reading a figure', () => {
  test.each([
    ['1,200', { before: '', value: 1200, after: '', decimals: 0, grouped: true }],
    ['4.9', { before: '', value: 4.9, after: '', decimals: 1, grouped: false }],
    ['$60', { before: '$', value: 60, after: '', decimals: 0, grouped: false }],
    ['38%', { before: '', value: 38, after: '%', decimals: 0, grouped: false }],
    ['£1,250,000+', { before: '£', value: 1250000, after: '+', decimals: 0, grouped: true }],
    ['12 k', { before: '', value: 12, after: ' k', decimals: 0, grouped: false }],
  ])('%s', (written, expected) => {
    expect(figureOf(written)).toEqual(expected);
  });

  test.each(['24/7', '9 to 5', 'Free', '1.200,50', '-4', '−4', '1,20', '007', '٢٤/7', ''])('%s is left alone', (written) => {
    expect(figureOf(written)).toBeUndefined();
  });

  test('part of the way there is written the way the whole one was', () => {
    expect(figureAt({ before: '$', value: 1200, after: '+', decimals: 0, grouped: true }, 0.5)).toBe('$600+');
    expect(figureAt({ before: '', value: 1250000, after: '', decimals: 0, grouped: true }, 0.999)).toBe('1,248,750');
    expect(figureAt({ before: '', value: 4.9, after: '', decimals: 1, grouped: false }, 0.5)).toBe('2.5');
    expect(figureAt({ before: '', value: 38, after: '%', decimals: 0, grouped: false }, 0)).toBe('0%');
  });
});

/** A page with a stand-in for the browser's watcher, whose `show` says an element came into view. */
const page = (body: string, { lessMotion = false, watcher = true, tops = {} as Record<string, number> } = {}) => {
  const { window } = new JSDOM(`<!doctype html><body>${body}</body>`, { pretendToBeVisual: true });
  const { document } = window;
  const watched = new Set<Element>();
  let seen: ((entries: { target: Element; isIntersecting: boolean }[]) => void) | undefined;
  if (watcher) {
    Object.assign(window, {
      IntersectionObserver: class {
        constructor(callback: typeof seen) {
          seen = callback;
        }
        observe(element: Element) {
          watched.add(element);
        }
        unobserve(element: Element) {
          watched.delete(element);
        }
      },
    });
  }
  window.matchMedia = ((query: string) => ({ matches: lessMotion && query.includes('reduce') })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window, 'innerHeight', { value: 800 });
  for (const element of document.querySelectorAll<HTMLElement>('[id]')) {
    element.getBoundingClientRect = () => ({ top: tops[element.id] ?? 2000 }) as DOMRect;
  }
  const frames: ((now: number) => void)[] = [];
  window.requestAnimationFrame = ((step: (now: number) => void) => frames.push(step)) as typeof window.requestAnimationFrame;
  const frame = (now: number): void => frames.shift()?.(now);
  const later: (() => void)[] = [];
  window.setTimeout = ((run: () => void) => later.push(run)) as unknown as typeof window.setTimeout;
  const wait = (): void => later.splice(0).forEach((run) => run());
  const show = (element: Element): void => seen?.([{ target: element, isIntersecting: true }]);
  return { document, watched, show, frame, wait };
};

describe('a block that fades in', () => {
  const two = '<section id="top" class="section reveal">Top</section><section id="low" class="section reveal">Low</section>';

  test('what is on the screen when the page opens is left alone, and what is below waits', () => {
    const { document, watched } = page(two, { tops: { top: 100 } });
    watchReveals(document);
    expect(document.getElementById('top')?.className).toBe('section reveal');
    expect(document.getElementById('low')?.classList.contains('reveal-wait')).toBe(true);
    expect([...watched].map((element) => element.id)).toEqual(['low']);
  });

  test('coming into view shows it, once', () => {
    const { document, watched, show } = page(two, { tops: { top: 100 } });
    watchReveals(document);
    const low = document.getElementById('low') as HTMLElement;
    show(low);
    expect(low.className).toBe('section reveal reveal-in');
    expect(watched.size).toBe(0);
  });

  test('once it is in, the class goes, so a card in it keeps its own hover transition', () => {
    const { document, show, wait } = page(two, { tops: { top: 100 } });
    watchReveals(document);
    const low = document.getElementById('low') as HTMLElement;
    show(low);
    wait();
    expect(low.className).toBe('section reveal');
  });

  test('a visitor who asks for less motion, and a browser that can’t watch, get the page as the build drew it', () => {
    for (const how of [{ lessMotion: true }, { watcher: false }]) {
      const { document } = page(two, how);
      watchReveals(document);
      expect([...document.querySelectorAll('section')].map((section) => section.className)).toEqual(['section reveal', 'section reveal']);
    }
  });

  test('a second run hides nothing that was shown', () => {
    const { document, show } = page(two);
    watchReveals(document);
    show(document.getElementById('low') as HTMLElement);
    watchReveals(document);
    expect(document.getElementById('low')?.className).toBe('section reveal reveal-in');
  });
});

describe('figures that count up', () => {
  const stats = '<div class="stats stats-count"><ul><li><strong id="a">1,200</strong> bikes repaired a year</li><li><strong id="b">24/7</strong> on call</li><li><strong id="c">4.9</strong> out of 5</li></ul></div><div class="stats"><ul><li><strong id="d">38</strong> years</li></ul></div>';

  test('only a figure it can read, in a block with count, is watched', () => {
    const { document, watched } = page(stats);
    watchCounts(document);
    expect([...watched].map((element) => element.id)).toEqual(['a', 'c']);
  });

  test('a stat with count is watched by its figure, and one without is left alone', () => {
    const { document, watched, show } = page('<p class="stat stat-count"><strong id="a">1,200</strong> <span>bikes <strong id="b">3</strong></span></p><p class="stat"><strong id="c">38</strong> <span>years</span></p>');
    watchCounts(document);
    expect([...watched].map((element) => element.id)).toEqual(['a']);
    show(document.getElementById('a') as HTMLElement);
    expect(document.querySelector('#a [aria-hidden="true"]')?.textContent).toBe('0');
  });

  test('the page holds the real figure until it is seen, then it counts up and ends exactly as written', () => {
    const { document, show, frame } = page(stats);
    watchCounts(document);
    const figure = document.getElementById('a') as HTMLElement;
    expect(figure.textContent).toBe('1,200');
    show(figure);
    const moving = (): string | null | undefined => figure.querySelector('[aria-hidden="true"]')?.textContent;
    // The moving figure is kept from a screen reader, which still finds the real one.
    expect(moving()).toBe('0');
    expect(figure.querySelector('.count-said')?.textContent).toBe('1,200');
    frame(0);
    frame(countFor / 2);
    expect(moving()).toBe('1,050');
    frame(countFor);
    expect(figure.children.length).toBe(0);
    expect(figure.textContent).toBe('1,200');
    // Nothing more is asked of the browser once it is there.
    frame(countFor + 16);
    expect(figure.textContent).toBe('1,200');
  });

  test('a figure on the screen when the page opens starts at once', () => {
    const { document, watched } = page(stats, { tops: { a: 100 } });
    watchCounts(document);
    expect(document.querySelector('#a [aria-hidden="true"]')?.textContent).toBe('0');
    expect([...watched].map((element) => element.id)).toEqual(['c']);
  });

  test('a visitor who asks for less motion gets no counting', () => {
    const { document, watched } = page(stats, { lessMotion: true });
    watchCounts(document);
    expect(watched.size).toBe(0);
    expect(document.getElementById('a')?.textContent).toBe('1,200');
  });
});

describe('in the check, the stylesheet and the script', () => {
  const said = (body: string): string[] =>
    checkPage(`---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n# A page\n\n${body}\n`, 'content/index.mdoc', settingsFrom(), () => ({ path: '', exists: true }))
      .filter(({ level }) => level === 'error')
      .map(({ message }) => message)
      .filter((message) => !message.endsWith('is an old block. It no longer works.'));

  test('section, grid and figure take reveal, and stat and the old stats take count', () => {
    expect(said('{% section reveal=true %}\nWords.\n{% /section %}')).toEqual([]);
    expect(said('{% grid reveal=true %}\n{% card %}\nOne.\n{% /card %}\n{% /grid %}')).toEqual([]);
    expect(said('{% stat value="38" label="years on Mill Lane" count=true /%}')).toEqual([]);
    expect(said('{% stats count=true %}\n- **38** years on Mill Lane\n{% /stats %}')).toEqual([]);
    expect(said('{% card reveal=true %}\nOne.\n{% /card %}')).toHaveLength(1);
  });

  test('reveal takes one of five names, and true still means up', () => {
    for (const way of ['"up"', '"fade"', '"left"', '"right"', '"zoom"', 'true', 'false']) {
      expect(said(`{% section reveal=${way} %}\nWords.\n{% /section %}`), way).toEqual([]);
      expect(said(`{% grid reveal=${way} %}\n{% card %}\nOne.\n{% /card %}\n{% /grid %}`), way).toEqual([]);
      expect(said(`{% figure caption="The workshop." reveal=${way} %}\nWords.\n{% /figure %}`), way).toEqual([]);
    }
  });

  test('another name fails like any other option’s value, with the five and what true means', () => {
    const found = checkPage(`---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n# A page\n\n{% section reveal="down" %}\nWords.\n{% /section %}\n`, 'content/index.mdoc', settingsFrom(), () => ({ path: '', exists: true }));
    expect(found.map(({ line, message, fix }) => `${line} ${message} ${fix}`)).toEqual([
      `8 Attribute 'reveal' of 'section' must be one of "up", "fade", "left", "right", "zoom". Got 'down' instead. Set reveal to one of: "up", "fade", "left", "right", "zoom". reveal=true is "up".`,
    ]);
    expect(said('{% section reveal=2 %}\nWords.\n{% /section %}')).toEqual([`Attribute 'reveal' of 'section' must be one of "up", "fade", "left", "right", "zoom".`]);
  });

  test('each name has its rule, and the page never scrolls sideways for a block waiting to the right', () => {
    const css = readFileSync(new URL('../styles/carapace.css', import.meta.url), 'utf8');
    for (const way of revealWays.filter((each) => each !== 'up')) expect(css, way).toContain(`.reveal-${way}.reveal-wait:not(.reveal-each)`);
    // From a side it is what the block holds that moves, and the block cuts it off. test/browser.test.ts opens such a page at a phone's width.
    expect(css).toMatch(/\.reveal-right\.reveal-wait > \* \{\s*translate: 1\.5rem 0;/);
    expect(css).toMatch(/\.reveal-right:is\(\.reveal-wait, \.reveal-in\) \{\s*overflow-x: clip;/);
    // Paper doesn't scroll, so nothing prints small or to one side.
    expect(css).toMatch(/translate: none !important;\s*scale: none !important;/);
  });

  test('Carapace’s own stylesheet still passes its own motion rules', () => {
    const css = readFileSync(new URL('../styles/carapace.css', import.meta.url), 'utf8');
    expect(motionProblemsIn(css, 'carapace.css')).toEqual([]);
  });

  test('the script holds no word of its own', () => {
    const code = readFileSync(new URL('../src/scroll-in.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const strings = [...code.matchAll(/'([^']*)'|`([^`]*)`/g)].map((found) => found[1] ?? found[2] ?? '');
    expect(strings.filter((value) => /[a-z] [a-z]/i.test(value) && !value.includes(':') && !value.includes('>'))).toEqual([]);
  });
});
