import { JSDOM } from 'jsdom';
import { describe, expect, test, vi } from 'vitest';
import { saidFor, watchSectionLinks } from '../src/section-link-copy.js';
import { hasSectionLinks } from '../src/site.js';

/** The link beside a section's heading: a press copies the section's address, and says so. */

const page = (clipboard: { writeText: (text: string) => Promise<void> } | undefined, status = '<p class="heading-link-status" role="status" data-copied="Link copied"></p>') => {
  const { window } = new JSDOM(
    `<!doctype html><html><body><h2 id="prices">Prices<a class="heading-link" href="#prices" aria-label="Link to this section"></a></h2><h2 id="hours">Hours<a class="heading-link" href="#hours" aria-label="Link to this section"></a></h2>${status}</body></html>`,
    { url: 'https://example.com/shop/' },
  );
  if (clipboard) Object.defineProperty(window.navigator, 'clipboard', { value: clipboard, configurable: true });
  watchSectionLinks(window.document);
  const [prices, hours] = [...window.document.querySelectorAll<HTMLAnchorElement>('a.heading-link')] as [HTMLAnchorElement, HTMLAnchorElement];
  const press = (link: HTMLAnchorElement, keys: MouseEventInit = {}) => {
    const event = new window.MouseEvent('click', { bubbles: true, cancelable: true, ...keys });
    link.dispatchEvent(event);
    return event;
  };
  return { window, prices, hours, press, said: window.document.querySelector('.heading-link-status') as HTMLElement };
};
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('a press on a section’s link', () => {
  test('copies the whole address, shows it in the address bar, and says so', async () => {
    const written: string[] = [];
    const { window, prices, press, said } = page({ writeText: async (text) => void written.push(text) });
    const event = press(prices);
    expect(event.defaultPrevented).toBe(true);
    await settled();
    expect(written).toEqual(['https://example.com/shop/#prices']);
    expect(window.location.href).toBe('https://example.com/shop/#prices');
    expect(prices.dataset.copied).toBe('Link copied');
    expect(said.textContent).toBe('Link copied');
  });

  test('stops saying so after a moment, and only one link says it at a time', async () => {
    vi.useFakeTimers();
    try {
      const { prices, hours, press, said } = page({ writeText: async () => undefined });
      press(prices);
      await vi.advanceTimersByTimeAsync(0);
      press(hours);
      await vi.advanceTimersByTimeAsync(0);
      expect(prices.dataset.copied).toBeUndefined();
      expect(hours.dataset.copied).toBe('Link copied');
      await vi.advanceTimersByTimeAsync(saidFor);
      expect(hours.dataset.copied).toBeUndefined();
      expect(said.textContent).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  test.each([['metaKey'], ['ctrlKey'], ['shiftKey'], ['altKey']])('with %s held is left to the browser', async (key) => {
    const written: string[] = [];
    const { prices, press } = page({ writeText: async (text) => void written.push(text) });
    expect(press(prices, { [key]: true }).defaultPrevented).toBe(false);
    await settled();
    expect(written).toEqual([]);
  });

  test('is an ordinary link where the browser has no clipboard', () => {
    const { prices, press } = page(undefined);
    expect(press(prices).defaultPrevented).toBe(false);
  });

  test('says nothing when copying is refused', async () => {
    const { prices, press, said } = page({ writeText: () => Promise.reject(new Error('refused')) });
    press(prices);
    await settled();
    expect(prices.dataset.copied).toBeUndefined();
    expect(said.textContent).toBe('');
  });

  test('is an ordinary link on a page without the line that holds the words', () => {
    const { prices, press } = page({ writeText: async () => undefined }, '');
    expect(press(prices).defaultPrevented).toBe(false);
  });
});

describe('which pages have the links', () => {
  const on = { sectionLinks: true };
  test.each([
    ['an article', on, { shape: 'article' }, true],
    ['a docs page', on, { shape: 'docs' }, true],
    ['a landing page', on, { shape: 'landing' }, false],
    ['a page with no shape', on, {}, false],
    ['a plain page that asks for them', on, { sectionLinks: true }, true],
    ['an article that says no', on, { shape: 'article', sectionLinks: false }, false],
    ['an article on a site that turned them off', { sectionLinks: false }, { shape: 'article' }, false],
    ['a page that asks, on a site that turned them off', { sectionLinks: false }, { sectionLinks: true }, false],
  ])('%s', (_name, site, data, expected) => {
    expect(hasSectionLinks(site, data)).toBe(expected);
  });
});
