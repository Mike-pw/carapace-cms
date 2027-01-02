import Markdoc, { type Node } from '@markdoc/markdoc';
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { registry } from '../src/registry/index.js';
import { settingsFrom } from '../src/settings.js';
import { holdTabs } from '../src/tab-sets.js';
import { moved, watchTabs } from '../src/tabs-move.js';

/** The tabs block (step 19): sections one under the other from the build, and a row of tabs once this script has run. */

describe('where a key goes', () => {
  test.each([
    ['right moves on', 'ArrowRight', 0, 3, false, 1],
    ['right wraps from the last to the first', 'ArrowRight', 2, 3, false, 0],
    ['left wraps from the first to the last', 'ArrowLeft', 0, 3, false, 2],
    ['right moves back where the page reads right to left', 'ArrowRight', 1, 3, true, 0],
    ['left moves on where the page reads right to left', 'ArrowLeft', 1, 3, true, 2],
    ['Home goes to the first', 'Home', 2, 3, false, 0],
    ['End goes to the last', 'End', 0, 3, false, 2],
    ['any other key goes nowhere', 'ArrowDown', 1, 3, false, undefined],
  ])('%s', (_name, key, from, count, rightToLeft, expected) => {
    expect(moved(key, from, count, rightToLeft)).toBe(expected);
  });
});

describe('the tabs on the page', () => {
  const tab = (label: string, body: string): string => `<section class="tab"><p class="tab-label">${label}</p>${body}</section>`;
  const three = tab('By phone', '<p>Call us.</p>') + tab('Online', '<h3 id="booking">Booking</h3><p>Pick a day.</p>') + tab('In person', '<p>Drop in.</p>');
  const page = (inside = three, more = '', address = 'https://example.com/') => {
    const { window } = new JSDOM(`<!doctype html><html><body><div class="tabs" data-label="Ways to book">${inside}</div>${more}</body></html>`, { url: address, pretendToBeVisual: true });
    const { document } = window;
    watchTabs(document);
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const panels = [...document.querySelectorAll<HTMLElement>('.tab')];
    const press = (key: string, more: KeyboardEventInit = {}) => {
      const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
      (document.activeElement ?? document.body).dispatchEvent(event);
      return event;
    };
    return { window, document, buttons, panels, press, shown: () => panels.map((panel) => !panel.hidden) };
  };

  test('the labels become a row of tabs, named by the block, and the first section shows', () => {
    const { document, buttons, panels, shown } = page();
    const list = document.querySelector('.tab-list') as HTMLElement;
    expect(list.getAttribute('role')).toBe('tablist');
    expect(list.getAttribute('aria-label')).toBe('Ways to book');
    expect(list.parentElement?.firstElementChild).toBe(list);
    expect(buttons.map((button) => button.textContent)).toEqual(['By phone', 'Online', 'In person']);
    expect(buttons.map((button) => button.type)).toEqual(['button', 'button', 'button']);
    expect(shown()).toEqual([true, false, false]);
    expect(buttons.map((button) => button.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(buttons.map((button) => button.tabIndex)).toEqual([0, -1, -1]);
    panels.forEach((panel, index) => {
      expect(panel.getAttribute('role')).toBe('tabpanel');
      expect(panel.getAttribute('aria-labelledby')).toBe(buttons[index]?.id);
      expect(buttons[index]?.getAttribute('aria-controls')).toBe(panel.id);
      expect(panel.tabIndex).toBe(0);
      expect((panel.querySelector('.tab-label') as HTMLElement).hidden).toBe(true);
    });
    expect(document.querySelector('.tabs')?.classList.contains('tabs-on')).toBe(true);
  });

  test('a press shows that section and hides the others', () => {
    const { buttons, shown } = page();
    buttons[2]?.click();
    expect(shown()).toEqual([false, false, true]);
    expect(buttons.map((button) => button.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
    expect(buttons.map((button) => button.tabIndex)).toEqual([-1, -1, 0]);
  });

  test('the arrows, Home and End move along the row, choose and take the focus', () => {
    const { document, buttons, press, shown } = page();
    buttons[0]?.focus();
    expect(press('ArrowRight').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(buttons[1]);
    expect(shown()).toEqual([false, true, false]);
    press('End');
    expect(document.activeElement).toBe(buttons[2]);
    press('ArrowRight');
    expect(document.activeElement).toBe(buttons[0]);
    press('ArrowLeft');
    expect(document.activeElement).toBe(buttons[2]);
    press('Home');
    expect(shown()).toEqual([true, false, false]);
  });

  test('a key with a modifier, and any other key, are left to the browser', () => {
    const { buttons, press, shown } = page();
    buttons[0]?.focus();
    expect(press('ArrowRight', { altKey: true }).defaultPrevented).toBe(false);
    expect(press('ArrowDown').defaultPrevented).toBe(false);
    expect(shown()).toEqual([true, false, false]);
  });

  test('one section is no choice, so it stays as the build drew it', () => {
    const { document, buttons } = page(tab('Only', '<p>One way.</p>'));
    expect(buttons).toHaveLength(0);
    expect(document.querySelector('.tab-list')).toBeNull();
    expect((document.querySelector('.tab-label') as HTMLElement).hidden).toBe(false);
  });

  test('a link to something inside a section that is not shown opens that section', () => {
    const { shown } = page(three, '', 'https://example.com/#booking');
    expect(shown()).toEqual([false, true, false]);
  });

  test('a link pressed later opens its section too, and a link to anywhere else changes nothing', () => {
    const { window, shown } = page(three, '<h2 id="after">After</h2>');
    window.location.hash = '#after';
    window.dispatchEvent(new window.HashChangeEvent('hashchange'));
    expect(shown()).toEqual([true, false, false]);
    window.location.hash = '#booking';
    window.dispatchEvent(new window.HashChangeEvent('hashchange'));
    expect(shown()).toEqual([false, true, false]);
  });

  test('an address that can not be decoded stops nothing: a later link still opens its section', () => {
    const { window, shown } = page(three, '', 'https://example.com/#100%');
    window.location.hash = '#booking';
    window.dispatchEvent(new window.HashChangeEvent('hashchange'));
    expect(shown()).toEqual([false, true, false]);
  });

  test('a link to where the address already points opens its section again', () => {
    const { document, buttons, shown } = page(three, '<p><a href="#booking">Booking</a></p>', 'https://example.com/#booking');
    buttons[0]?.click();
    expect(shown()).toEqual([true, false, false]);
    (document.querySelector('a') as HTMLAnchorElement).click();
    expect(shown()).toEqual([false, true, false]);
  });

  test('an id the page already has is left alone, and a second run adds no second row', () => {
    const { window } = new JSDOM(`<!doctype html><body><h2 id="tabs-1-tab-1">Taken</h2><div class="tabs">${tab('A', '<p>a</p>') + tab('B', '<p>b</p>')}</div></body>`, { pretendToBeVisual: true });
    const { document } = window;
    watchTabs(document);
    watchTabs(document);
    expect(document.querySelectorAll('.tab-list')).toHaveLength(1);
    expect(document.querySelector('[role="tab"]')?.id).toBe('tabs-2-tab-1');
    expect(document.querySelector('.tab')?.getAttribute('aria-labelledby')).toBe('tabs-2-tab-1');
  });

  test('two blocks on a page keep to themselves, and no two ids are the same', () => {
    const { window } = new JSDOM(`<!doctype html><body><div class="tabs">${tab('A', '<p>a</p>') + tab('B', '<p>b</p>')}</div><div class="tabs">${tab('C', '<p>c</p>') + tab('D', '<p>d</p>')}</div></body>`, { pretendToBeVisual: true });
    const { document } = window;
    watchTabs(document);
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    buttons[3]?.click();
    expect([...document.querySelectorAll<HTMLElement>('.tab')].map((panel) => !panel.hidden)).toEqual([true, false, false, true]);
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(document.querySelector('.tab-list')?.hasAttribute('aria-label')).toBe(false);
  });

  test('the script holds no word of its own', async () => {
    const { readFile } = await import('node:fs/promises');
    const source = await readFile(new URL('../src/tabs-move.ts', import.meta.url), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const strings = [...code.matchAll(/'([^']*)'|`([^`]*)`/g)].map((found) => found[1] ?? found[2] ?? '');
    // Every string is a class, an attribute, a key or an id: none has a space between two words.
    expect(strings.filter((value) => /[a-z] [a-z]/i.test(value))).toEqual([]);
  });
});

describe('tabs, in the check and as Markdown', () => {
  const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds one block, to read what the check says about it.\n---\n\n# A page\n\n${body}\n`;
  const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
  const said = (body: string): string[] => checkPage(page(body), 'content/index.mdoc', settingsFrom(), there).filter(({ level }) => level === 'error').map(({ message }) => message).filter((message) => !message.endsWith('is an old block. It no longer works.'));
  const phone = '{% tab label="By phone" %}\nCall the workshop.\n{% /tab %}';

  test('tabs holds tab blocks and nothing else', () => {
    expect(said(`{% tabs label="Ways to book" %}\n${phone}\n\n{% tab label="Online" %}\nPick a day.\n{% /tab %}\n{% /tabs %}`)).toEqual([]);
    expect(said(`{% tabs %}\n${phone}\n\nSome words.\n{% /tabs %}`)).toEqual([`'tabs' holds 'tab' blocks and nothing else.`]);
    expect(said('{% tabs %}\n{% /tabs %}')).toEqual([`'tabs' holds 'tab' blocks and nothing else.`]);
  });

  const online = '{% tab label="Online" %}\nPick a day.\n{% /tab %}';

  test('tabs written one after another pass with no holder, anywhere a block goes', () => {
    expect(said(`${phone}\n\n${online}`)).toEqual([]);
    expect(said(`{% section %}\n${phone}\n\n${online}\n{% /section %}`)).toEqual([]);
  });

  test('a tab with no tab beside it is refused, with what to write, and a tab needs its label', () => {
    expect(said(phone)).toEqual([`This 'tab' has no other tab beside it.`]);
    expect(said(`${phone}\n\nSome words.\n\n${online}`)).toEqual([`This 'tab' has no other tab beside it.`, `This 'tab' has no other tab beside it.`]);
    expect(said(`{% tab %}\nCall the workshop.\n{% /tab %}\n\n${online}`)).toHaveLength(1);
  });

  test('the build puts each run of tabs in one holder, and a second pass changes nothing', () => {
    const document = Markdoc.parse(`${phone}\n\n${online}\n\nSome words.\n\n{% section %}\n${phone}\n\n${online}\n\n${online}\n{% /section %}\n\n{% tabs %}\n${phone}\n\n${online}\n{% /tabs %}`);
    const shape = (): string => {
      const names = (node: Node): string => (node.type === 'tag' ? `${node.attributes.tabSet === true ? 'set' : node.tag}(${node.children.filter((child) => child.type === 'tag').map(names).join(' ')})` : '');
      return document.children.filter((child) => child.type === 'tag').map(names).join(' ');
    };
    holdTabs(document);
    expect(shape()).toBe('set(tab() tab()) section(set(tab() tab() tab())) tabs(tab() tab())');
    holdTabs(document);
    expect(shape()).toBe('set(tab() tab()) section(set(tab() tab() tab())) tabs(tab() tab())');
  });

  test('the Markdown copy is each label in bold above what it holds', () => {
    expect(registry.tab?.markdown({ label: 'By phone ' }, ['Call.'])).toBe('**By phone**\n\nCall.');
    expect(registry.tab?.markdown({ label: 'By phone' }, ['Call the workshop.'])).toBe('**By phone**\n\nCall the workshop.');
  });
});
