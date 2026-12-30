import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { checkPage } from '../src/check/page.js';
import { settingsFrom } from '../src/settings.js';
import { typeAtMost, typeFor, typeHeadings } from '../src/typed.js';

/** The heading of a hero with `typed` is written out a letter at a time, once, when the page opens (SPEC.md). Decoration. */

const hero = (heading: string, typed = true): string =>
  `<div class="hero hero-split hero-plain${typed ? ' hero-typed' : ''}"><div class="hero-words">${heading}<p>Repairs, parts and honest advice since 1987.</p></div></div>`;

/** A page whose frames the test runs by hand. */
const page = (body: string, { lessMotion = false, painted = false } = {}) => {
  const { window } = new JSDOM(`<!doctype html><body>${body}</body>`, { pretendToBeVisual: true });
  const { document } = window;
  window.matchMedia = ((query: string) => ({ matches: lessMotion && query.includes('reduce') })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window, 'performance', { value: { getEntriesByType: () => (painted ? [{ name: 'first-contentful-paint' }] : []) } });
  const frames: ((now: number) => void)[] = [];
  window.requestAnimationFrame = ((step: (now: number) => void) => frames.push(step)) as typeof window.requestAnimationFrame;
  const frame = (now: number): boolean => {
    const step = frames.shift();
    step?.(now);
    return step !== undefined;
  };
  const heading = document.querySelector('h1') as HTMLElement;
  /** What a visitor sees of the heading: every letter but those still to come. */
  const seen = (): string => {
    const copy = heading.cloneNode(true) as HTMLElement;
    for (const rest of copy.querySelectorAll('.typed-rest')) rest.remove();
    return copy.textContent ?? '';
  };
  return { document, heading, frame, seen, waiting: () => frames.length };
};

describe('a hero with typed', () => {
  const written = '<h1 id="bikes">Bikes fixed while you wait</h1>';

  test('is written out a letter at a time, at its full size, and ends exactly as the page had it', () => {
    const { document, heading, frame, seen } = page(hero(written));
    typeHeadings(document);
    // Before the first frame nothing is seen, and every letter still takes its room.
    expect(seen()).toBe('');
    expect(heading.textContent).toBe('Bikes fixed while you wait');
    expect(heading.querySelector('.typed-rest')?.textContent).toBe('Bikes fixed while you wait');
    frame(1000);
    expect(seen()).toBe('B');
    frame(1000 + typeFor * 4);
    expect(seen()).toBe('Bikes');
    expect(heading.textContent).toBe('Bikes fixed while you wait');
    frame(1000 + typeFor * 9.5);
    expect(seen()).toBe('Bikes fixe');
    frame(1000 + typeFor * 200);
    expect(heading.outerHTML).toBe(written);
    // Once, and then it stops.
    expect(frame(99999)).toBe(false);
  });

  test('a screen reader is given the heading whole while it is written', () => {
    const { document, heading, frame } = page(hero('<h1>Bikes   fixed\n while you wait</h1>'));
    typeHeadings(document);
    expect(heading.getAttribute('aria-label')).toBe('Bikes fixed while you wait');
    frame(0);
    expect(heading.getAttribute('aria-label')).toBe('Bikes fixed while you wait');
    frame(typeAtMost + 1);
    expect(heading.hasAttribute('aria-label')).toBe(false);
  });

  test('words in bold, in italics and in a link are written in their place', () => {
    const marked = '<h1>Bikes <em>fixed</em> while <a href="/wait/">you <strong>wait</strong></a></h1>';
    const { document, heading, frame, seen } = page(hero(marked));
    typeHeadings(document);
    frame(0);
    frame(typeFor * 7.5);
    expect(seen()).toBe('Bikes fi');
    expect(heading.querySelector('em')?.firstChild?.nodeValue).toBe('fi');
    frame(typeFor * 20.5);
    expect(seen()).toBe('Bikes fixed while you');
    frame(typeAtMost + 1);
    expect(heading.outerHTML).toBe(marked);
  });

  test('a long heading is written faster, to be done in time', () => {
    const long = 'A heading that runs on for a good deal longer than any heading on a home page ever should, to see it end';
    const { document, heading, frame, seen } = page(hero(`<h1>${long}</h1>`));
    typeHeadings(document);
    frame(0);
    frame(typeAtMost / 2);
    expect(seen().length).toBeGreaterThan(long.length / 2 - 2);
    expect(seen().length).toBeLessThan(long.length / 2 + 2);
    frame(typeAtMost);
    expect(heading.outerHTML).toBe(`<h1>${long}</h1>`);
  });

  test('an accent and an emoji are never written in halves', () => {
    const { document, frame, seen } = page(hero('<h1>Cafe\u0301 👩‍🔧 open</h1>'));
    typeHeadings(document);
    frame(0);
    frame(typeFor * 3.5);
    expect(seen()).toBe('Cafe\u0301');
    frame(typeFor * 5.5);
    expect(seen()).toBe('Cafe\u0301 👩‍🔧');
  });

  test('a heading that holds an icon stays as written', () => {
    const withIcon = '<h1><svg class="icon" aria-hidden="true"></svg> Bikes fixed</h1>';
    const { document, heading, waiting } = page(hero(withIcon));
    typeHeadings(document);
    expect(heading.outerHTML).toBe(withIcon);
    expect(waiting()).toBe(0);
  });

  test('a visitor who asks for less motion gets the heading as it is', () => {
    const { document, heading, waiting } = page(hero(written), { lessMotion: true });
    typeHeadings(document);
    expect(heading.outerHTML).toBe(written);
    expect(waiting()).toBe(0);
  });

  test('a heading the visitor has already seen is not taken away to be written out', () => {
    const { document, heading, waiting } = page(hero(written), { painted: true });
    typeHeadings(document);
    expect(heading.outerHTML).toBe(written);
    expect(waiting()).toBe(0);
  });

  test('a hero without it, and a heading outside a hero, are left alone', () => {
    const { document, waiting } = page(`${hero(written, false)}<h2>Further down</h2>`);
    typeHeadings(document);
    expect(document.body.innerHTML).not.toContain('typed-rest');
    expect(waiting()).toBe(0);
  });
});

describe('in the check, the stylesheet and the script', () => {
  const said = (body: string): string[] =>
    checkPage(`---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n${body}\n`, 'content/index.mdoc', settingsFrom(), () => ({ path: '', exists: true }))
      .filter(({ level }) => level === 'error')
      .map(({ message }) => message);

  test('hero takes typed, and no other block does', () => {
    expect(said('{% hero typed=true %}\n# A page\n\nWords.\n{% /hero %}')).toEqual([]);
    expect(said('# A page\n\n{% section typed=true %}\nWords.\n{% /section %}')).toEqual([`'section' has no attribute 'typed'.`]);
    expect(said('{% hero typed="yes" %}\n# A page\n\nWords.\n{% /hero %}')).toEqual([`Attribute 'typed' of 'hero' must be true or false.`]);
  });

  test('the letters still to come take their room unseen, and print', () => {
    const css = readFileSync(new URL('../styles/carapace.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.typed-rest \{\s*visibility: hidden;\s*\}/);
    expect(css).toMatch(/\.typed-rest \{\s*visibility: visible !important;\s*\}/);
  });

  test('the script holds no word of its own', () => {
    const code = readFileSync(new URL('../src/typed.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const strings = [...code.matchAll(/'([^']*)'|`([^`]*)`/g)].map((found) => found[1] ?? found[2] ?? '');
    expect(strings.filter((value) => /[a-z] [a-z]/i.test(value) && !value.includes(':') && !value.includes('>') && !value.includes(','))).toEqual([]);
  });
});
