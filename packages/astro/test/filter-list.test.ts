import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { matches, plain, watchFilters } from '../src/filter-list.js';
import { settingsFrom } from '../src/settings.js';

/** The search box over a grid, a stack or a collection (step 19): drawn hidden by the build, shown by this script. */

describe('how words are compared', () => {
  test('small letters, no accents, one space', () => {
    expect(plain('  Crème   BRÛLÉE\n')).toBe('creme brulee');
  });

  test.each([
    ['one word', 'Gears and brakes adjusted', 'brakes', true],
    ['part of a word', 'Gears and brakes adjusted', 'brak', true],
    ['two words in another order', 'Gears and brakes adjusted', 'brakes gears', true],
    ['one word of two is missing', 'Gears and brakes adjusted', 'brakes wheels', false],
    ['an accent typed or not', 'Café au lait', 'cafe', true],
    ['capitals', 'Café au lait', 'CAFÉ', true],
    ['nothing typed', 'Anything', '   ', true],
  ])('%s', (_name, item, typed, expected) => {
    expect(matches(item, typed)).toBe(expected);
  });
});

describe('the search box on the page', () => {
  const box = '<p class="filter" hidden data-some="{n} of {total}" data-none="Nothing matches"><label><span class="filter-label">Search the services</span><input class="filter-input" type="search" autocomplete="off"></label><span class="filter-count" role="status"></span></p>';
  const cards = ['Tune-up: gears and brakes', 'Wheel build', 'Brake bleed'].map((words) => `<div class="card">${words}</div>`).join('');
  const page = (body = `${box}<div class="grid">${cards}</div>`) => {
    const { window } = new JSDOM(`<!doctype html><body>${body}</body>`);
    const { document } = window;
    watchFilters(document);
    const input = document.querySelector('input') as HTMLInputElement;
    const type = (words: string, into = input) => {
      into.value = words;
      into.dispatchEvent(new window.Event('input', { bubbles: true }));
    };
    const shown = (list = document.querySelector('.grid') as HTMLElement) => [...list.children].map((item) => !(item as HTMLElement).hidden);
    const said = () => (document.querySelector('.filter-count') as HTMLElement).textContent;
    return { document, window, input, type, shown, said };
  };

  test('the box shows, every item shows, and nothing is said', () => {
    const { document, shown, said } = page();
    expect((document.querySelector('.filter') as HTMLElement).hidden).toBe(false);
    expect(shown()).toEqual([true, true, true]);
    expect(said()).toBe('');
  });

  test('typing hides what has no match and says how many are left, in the site’s words', () => {
    const { type, shown, said } = page();
    type('brake');
    expect(shown()).toEqual([true, false, true]);
    expect(said()).toBe('2 of 3');
    type('brake bleed');
    expect(shown()).toEqual([false, false, true]);
    expect(said()).toBe('1 of 3');
  });

  test('no match says so, and clearing the box brings everything back', () => {
    const { type, shown, said } = page();
    type('tandem');
    expect(shown()).toEqual([false, false, false]);
    expect(said()).toBe('Nothing matches');
    type('');
    expect(shown()).toEqual([true, true, true]);
    expect(said()).toBe('');
  });

  test('words inside a closed details are found', () => {
    const { type, shown } = page(`${box}<div class="grid"><details><summary>Do you fix e-bikes?</summary><p>Yes, the motor too.</p></details><details><summary>Opening hours</summary><p>Nine to five.</p></details></div>`);
    type('motor');
    expect(shown()).toEqual([true, false]);
  });

  test('the build’s script between the box and the list is stepped over', () => {
    const { type, shown, said } = page(`${box}<script type="module"></script><div class="grid">${cards}</div>`);
    type('wheel');
    expect(shown()).toEqual([false, true, false]);
    expect(said()).toBe('1 of 3');
  });

  test('a script and a carousel’s buttons in the list are not items, and are left as they were', () => {
    const { document, type, shown, said } = page(`${box}<div class="stack"><div class="card">Wheel build</div><div class="carousel">Photos of wheels</div><p class="carousel-buttons" hidden></p><script type="module">document.title</script></div>`);
    type('document');
    expect(said()).toBe('Nothing matches');
    type('wheel');
    expect(said()).toBe('2 of 2');
    type('');
    expect((document.querySelector('.carousel-buttons') as HTMLElement).hidden).toBe(true);
    expect(shown(document.querySelector('.stack') as HTMLElement)).toEqual([true, true, false, true]);
  });

  test('two boxes on a page each search their own list', () => {
    const { document, window, type, shown } = page(`${box}<div class="grid">${cards}</div>${box}<div class="stack">${cards}</div>`);
    const second = document.querySelectorAll('input')[1] as HTMLInputElement;
    type('wheel', second);
    expect(shown()).toEqual([true, true, true]);
    expect(shown(document.querySelector('.stack') as HTMLElement)).toEqual([false, true, false]);
    expect(window.document.querySelectorAll('.filter[hidden]')).toHaveLength(0);
  });

  test('words a browser brought back are searched for at once', () => {
    const { window } = new JSDOM(`<!doctype html><body>${box}<div class="grid">${cards}</div></body>`);
    (window.document.querySelector('input') as HTMLInputElement).value = 'wheel';
    watchFilters(window.document);
    expect([...window.document.querySelectorAll<HTMLElement>('.card')].map((item) => !item.hidden)).toEqual([false, true, false]);
  });

  test('the script holds no word of its own', () => {
    const code = readFileSync(new URL('../src/filter-list.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const strings = [...code.matchAll(/'([^']*)'|`([^`]*)`/g)].map((found) => found[1] ?? found[2] ?? '');
    expect(strings.filter((value) => /[a-z] [a-z]/i.test(value))).toEqual([]);
  });
});

describe('filter, in the check', () => {
  const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n# A page\n\n${body}\n`;
  const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
  const settings = settingsFrom({ collections: { drinks: { pages: true, fields: {} } } });
  const said = (body: string): string[] => checkPage(page(body), 'content/index.mdoc', settings, there).filter(({ level }) => level === 'error').map(({ message }) => message);

  test('a grid, a stack and a collection take it', () => {
    expect(said('{% grid filter="Search the services" %}\n{% card %}\nA tune-up.\n{% /card %}\n{% /grid %}')).toEqual([]);
    expect(said('{% stack filter="Search the questions" %}\n{% details summary="Hours" %}\nNine to five.\n{% /details %}\n{% /stack %}')).toEqual([]);
    expect(said('{% collection from="drinks" filter="Search the drinks" /%}')).toEqual([]);
  });

  test('a list split over pages can’t have one, since it would search one page', () => {
    expect(said('{% collection from="drinks" perPage=12 filter="Search the drinks" /%}')).toEqual([`'collection' has both 'filter' and 'perPage'.`]);
  });
});
