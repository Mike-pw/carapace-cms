import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { countText, swipe, watchLightboxes } from '../src/lightbox-move.js';

/** What a script adds to a gallery picture that is open large (step 19): the bar the build drew hidden. */

describe('the count and the swipe', () => {
  test('the count is the site’s wording with the two numbers in', () => {
    expect(countText('{n} of {total}', 3, 12)).toBe('3 of 12');
    expect(countText('{n} sur {total}', 1, 2)).toBe('1 sur 2');
    expect(countText('{total} 中の {n}', 2, 5)).toBe('5 中の 2');
  });

  test.each([
    ['a long pull to the left is the next picture', -120, 10, 1],
    ['a long pull to the right is the one before', 120, -8, -1],
    ['a short one is nothing', -30, 0, 0],
    ['a pull down is nothing', -60, 200, 0],
    ['a slanted one is nothing', -100, 70, 0],
  ])('%s', (_name, dx, dy, expected) => {
    expect(swipe(dx, dy)).toBe(expected);
  });
});

describe('the bar on the page', () => {
  const box = (n: number): string =>
    `<button class="gallery-open" type="button" popovertarget="lightbox-${n}"></button><span class="lightbox" id="lightbox-${n}" popover><button class="lightbox-close" type="button" popovertarget="lightbox-${n}" popovertargetaction="hide" aria-label="Close"></button>` +
    `<span class="lightbox-bar" hidden data-count="{n} of {total}"><button class="lightbox-button" type="button" data-go="-1" aria-label="Previous"></button><span class="lightbox-count"></span><button class="lightbox-button" type="button" data-go="1" aria-label="Next"></button><button class="lightbox-button" type="button" data-full aria-label="Full screen" hidden></button></span></span>`;
  const page = (galleries: number[], { fill = false } = {}) => {
    let n = 0;
    const { window } = new JSDOM(`<!doctype html><html><body>${galleries.map((size) => `<div class="gallery">${Array.from({ length: size }, () => box((n += 1))).join('')}</div>`).join('')}</body></html>`);
    const { document } = window;
    const opened: string[] = [];
    let fullscreen: Element | null = null;
    let asked = 0;
    Object.defineProperty(document, 'fullscreenEnabled', { get: () => fill });
    Object.defineProperty(document, 'fullscreenElement', { get: () => fullscreen });
    document.exitFullscreen = async () => {
      fullscreen = null;
    };
    // A browser closes every open popover when something fills the screen (seen in Chrome, 2026-12-28).
    document.documentElement.requestFullscreen = async () => {
      asked += 1;
      fullscreen = document.documentElement;
      for (const each of boxes) if (!each.hasAttribute('popover')) close(each);
    };
    const toggled = (each: Element, newState: 'open' | 'closed'): void => {
      const event = new window.Event('toggle');
      Object.assign(event, { newState });
      each.dispatchEvent(event);
    };
    const boxes = [...document.querySelectorAll<HTMLElement>('.lightbox')];
    /** Opens one the way a browser does: any other closes first, and the two are told after, in that order. */
    const open = (each: HTMLElement): void => {
      const before = boxes.find((other) => !other.hasAttribute('popover'));
      before?.setAttribute('popover', '');
      // This DOM draws nothing with `popover` on it until it is open, and nothing undrawn takes the keyboard. Opening one draws it.
      each.removeAttribute('popover');
      opened.push(each.id);
      queueMicrotask(() => {
        if (before) toggled(before, 'closed');
        toggled(each, 'open');
      });
    };
    const close = (each: HTMLElement): void => {
      each.setAttribute('popover', '');
      queueMicrotask(() => toggled(each, 'closed'));
    };
    for (const each of boxes) each.showPopover = () => open(each);
    const bar = (id: number) => document.querySelector(`#lightbox-${id} .lightbox-bar`) as HTMLElement;
    const part = (id: number, which: string) => bar(id).querySelector(which) as HTMLElement;
    const get = (id: number) => document.querySelector(`#lightbox-${id}`) as HTMLElement;
    const settle = async (): Promise<void> => {
      for (let turn = 0; turn < 5; turn++) await Promise.resolve();
    };
    /** A press on a small picture: the large one opens and the keyboard stays on the small one. */
    const press = async (id: number): Promise<void> => {
      (document.querySelector(`.gallery-open[popovertarget="lightbox-${id}"]`) as HTMLElement).focus();
      open(get(id));
      await settle();
    };
    const key = (name: string, more: KeyboardEventInit = {}): boolean => (document.activeElement ?? document.body).dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more }));
    return { window, document, opened, bar, part, get, press, close, key, settle, asked: () => asked, isFilled: () => fullscreen };
  };

  test('each picture says which one it is, in its own gallery', () => {
    const { document, part, bar } = page([3, 2]);
    watchLightboxes(document);
    expect([1, 2, 3, 4, 5].map((id) => part(id, '.lightbox-count').textContent)).toEqual(['1 of 3', '2 of 3', '3 of 3', '1 of 2', '2 of 2']);
    expect(bar(1).hidden).toBe(false);
  });

  test('the first has no Previous and the last no Next, and each keeps its place in the bar', () => {
    const { document, part } = page([3]);
    watchLightboxes(document);
    expect(part(1, '[data-go="-1"]').style.visibility).toBe('hidden');
    expect(part(1, '[data-go="1"]').style.visibility).toBe('');
    expect(part(3, '[data-go="1"]').style.visibility).toBe('hidden');
    expect(part(1, '[data-go="-1"]').hidden).toBe(false);
  });

  test('Next opens the next picture of the same gallery and keeps the keyboard on Next', async () => {
    const { document, part, opened, press } = page([3, 2]);
    watchLightboxes(document);
    await press(1);
    part(1, '[data-go="1"]').click();
    expect(opened).toEqual(['lightbox-1', 'lightbox-2']);
    expect(document.activeElement).toBe(part(2, '[data-go="1"]'));
  });

  test('at the last picture the keyboard goes to the picture, since Next is gone', async () => {
    const { document, part, press } = page([3]);
    watchLightboxes(document);
    await press(2);
    part(2, '[data-go="1"]').click();
    expect(document.activeElement?.className).toBe('lightbox-close');
  });

  test('the arrow keys move straight after a press on a small picture, with the keyboard still on it', async () => {
    const { document, opened, press, key, settle } = page([3]);
    watchLightboxes(document);
    await press(2);
    expect(document.activeElement?.className).toBe('gallery-open');
    expect(key('ArrowRight')).toBe(false);
    await settle();
    expect(key('ArrowLeft')).toBe(false);
    expect(opened).toEqual(['lightbox-2', 'lightbox-3', 'lightbox-2']);
  });

  test('other keys, an arrow held with Alt or Cmd, and any key while no picture is open, are left to the browser', async () => {
    const { document, opened, press, key } = page([3]);
    watchLightboxes(document);
    expect(key('ArrowRight')).toBe(true);
    await press(2);
    expect(key('Escape')).toBe(true);
    expect(key('ArrowLeft', { altKey: true })).toBe(true);
    expect(key('ArrowLeft', { metaKey: true })).toBe(true);
    expect(opened).toEqual(['lightbox-2']);
  });

  test('the last picture of one gallery does not lead into the next gallery', async () => {
    const { document, opened, press, key } = page([2, 2]);
    watchLightboxes(document);
    await press(2);
    key('ArrowRight');
    expect(opened).toEqual(['lightbox-2']);
  });

  test('closing after moving on sends the keyboard to the small picture of the one that was open last', async () => {
    const { document, part, get, press, close, settle } = page([3]);
    watchLightboxes(document);
    await press(1);
    part(1, '[data-go="1"]').click();
    await settle();
    // The keyboard is on a button inside the second one. Closing it would leave it nowhere.
    close(get(2));
    await settle();
    expect(document.activeElement?.getAttribute('popovertarget')).toBe('lightbox-2');
  });

  test('a swipe with one finger moves, and it is not taken for the press that closes the picture', async () => {
    const { document, window, opened, get, press } = page([3]);
    watchLightboxes(document);
    await press(2);
    const touch = (type: string, touches: { clientX: number; clientY: number }[], changed = touches): boolean => {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { touches, changedTouches: changed });
      return get(2).dispatchEvent(event);
    };
    // Two fingers are the browser's pinch to zoom.
    touch('touchstart', [{ clientX: 300, clientY: 400 }, { clientX: 100, clientY: 400 }]);
    expect(touch('touchend', [], [{ clientX: 150, clientY: 410 }])).toBe(true);
    expect(opened).toEqual(['lightbox-2']);
    // A picture that is zoomed into is being looked over.
    Object.defineProperty(window, 'visualViewport', { value: { scale: 2 }, configurable: true });
    touch('touchstart', [{ clientX: 300, clientY: 400 }]);
    expect(touch('touchend', [], [{ clientX: 150, clientY: 410 }])).toBe(true);
    Object.defineProperty(window, 'visualViewport', { value: { scale: 1 }, configurable: true });
    touch('touchstart', [{ clientX: 300, clientY: 400 }]);
    expect(touch('touchend', [], [{ clientX: 150, clientY: 410 }])).toBe(false);
    expect(opened).toEqual(['lightbox-2', 'lightbox-3']);
  });

  test('full screen is offered only where the browser can, it is the page that fills the screen, and closing the picture leaves it', async () => {
    const none = page([2]);
    watchLightboxes(none.document);
    expect(none.part(1, '[data-full]').hidden).toBe(true);

    const { document, part, get, press, close, settle, asked, isFilled } = page([2], { fill: true });
    watchLightboxes(document);
    expect(part(1, '[data-full]').hidden).toBe(false);
    await press(1);
    part(1, '[data-full]').click();
    // A browser refuses an open popover, so the page is what is asked for.
    expect(isFilled()).toBe(document.documentElement);
    await settle();
    // The browser closed the picture as the screen filled. It is open again, the screen is still filled, and the keyboard is on the button.
    expect(get(1).hasAttribute('popover')).toBe(false);
    expect(isFilled()).toBe(document.documentElement);
    expect(document.activeElement).toBe(part(1, '[data-full]'));
    // Moving on keeps the screen filled, and asks for nothing more.
    part(1, '[data-go="1"]').click();
    await settle();
    expect(isFilled()).toBe(document.documentElement);
    expect(asked()).toBe(1);
    close(get(2));
    await settle();
    expect(isFilled()).toBe(null);
  });

  test('a full screen the visitor started some other way is not left when a picture closes', async () => {
    const { document, get, press, close, settle, isFilled } = page([2], { fill: true });
    watchLightboxes(document);
    await document.documentElement.requestFullscreen();
    await press(1);
    close(get(1));
    await settle();
    expect(isFilled()).toBe(document.documentElement);
  });

  test('one picture alone has full screen and nothing else, or no bar where the browser can’t', () => {
    const one = page([1], { fill: true });
    watchLightboxes(one.document);
    expect(one.bar(1).hidden).toBe(false);
    expect(one.part(1, '.lightbox-count').hidden).toBe(true);
    expect(one.part(1, '[data-go="1"]').hidden).toBe(true);

    const bare = page([1]);
    watchLightboxes(bare.document);
    expect(bare.bar(1).hidden).toBe(true);
  });

  test('the script holds no word a visitor sees', () => {
    const source = readFileSync(new URL('../src/lightbox-move.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(source).not.toMatch(/innerHTML|innerText|aria-label|'[A-Z][a-z]+ [a-z]/);
  });
});
