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
    const filled: string[] = [];
    let fullscreen: Element | null = null;
    Object.defineProperty(document, 'fullscreenEnabled', { get: () => fill });
    Object.defineProperty(document, 'fullscreenElement', { get: () => fullscreen });
    document.exitFullscreen = async () => {
      fullscreen = null;
    };
    for (const each of document.querySelectorAll<HTMLElement>('.lightbox')) {
      // This DOM draws nothing with `popover` on it until it is open, and nothing undrawn takes the keyboard. Opening one draws it.
      each.showPopover = () => {
        opened.push(each.id);
        each.removeAttribute('popover');
      };
      each.requestFullscreen = async () => {
        fullscreen = each;
        filled.push(each.id);
      };
    }
    const bar = (id: number) => document.querySelector(`#lightbox-${id} .lightbox-bar`) as HTMLElement;
    const part = (id: number, which: string) => bar(id).querySelector(which) as HTMLElement;
    return { window, document, opened, filled, bar, part, isFilled: () => fullscreen };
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

  test('Next opens the next picture of the same gallery and keeps the keyboard on Next', () => {
    const { document, part, opened } = page([3, 2]);
    watchLightboxes(document);
    part(1, '[data-go="1"]').click();
    expect(opened).toEqual(['lightbox-2']);
    expect(document.activeElement).toBe(part(2, '[data-go="1"]'));
  });

  test('at the last picture the keyboard goes to the picture, since Next is gone', () => {
    const { document, part } = page([3]);
    watchLightboxes(document);
    part(2, '[data-go="1"]').click();
    expect(document.activeElement?.className).toBe('lightbox-close');
  });

  test('the last picture of one gallery does not lead into the next gallery', () => {
    const { document, window, opened } = page([2, 2]);
    watchLightboxes(document);
    document.querySelector('#lightbox-2')!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(opened).toEqual([]);
  });

  test('the arrow keys move, and other keys are left to the browser', () => {
    const { document, window, opened } = page([3]);
    watchLightboxes(document);
    const second = document.querySelector('#lightbox-2')!;
    const press = (key: string): boolean => second.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    expect(press('ArrowRight')).toBe(false);
    expect(press('ArrowLeft')).toBe(false);
    expect(press('Escape')).toBe(true);
    expect(opened).toEqual(['lightbox-3', 'lightbox-1']);
  });

  test('a swipe with one finger moves, and it is not taken for the press that closes the picture', () => {
    const { document, window, opened } = page([3]);
    watchLightboxes(document);
    const second = document.querySelector('#lightbox-2')!;
    const touch = (type: string, touches: { clientX: number; clientY: number }[], changed = touches): boolean => {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { touches, changedTouches: changed });
      return second.dispatchEvent(event);
    };
    touch('touchstart', [{ clientX: 300, clientY: 400 }]);
    expect(touch('touchend', [], [{ clientX: 150, clientY: 410 }])).toBe(false);
    expect(opened).toEqual(['lightbox-3']);
    // Two fingers are the browser's pinch to zoom.
    touch('touchstart', [{ clientX: 300, clientY: 400 }, { clientX: 100, clientY: 400 }]);
    expect(touch('touchend', [], [{ clientX: 150, clientY: 410 }])).toBe(true);
    expect(opened).toEqual(['lightbox-3']);
  });

  test('full screen is offered only where the browser can, and closing the picture leaves it', () => {
    const none = page([2]);
    watchLightboxes(none.document);
    expect(none.part(1, '[data-full]').hidden).toBe(true);

    const { document, window, part, filled, isFilled } = page([2], { fill: true });
    watchLightboxes(document);
    expect(part(1, '[data-full]').hidden).toBe(false);
    part(1, '[data-full]').click();
    expect(filled).toEqual(['lightbox-1']);
    const closed = new window.Event('toggle');
    Object.assign(closed, { newState: 'closed' });
    document.querySelector('#lightbox-1')!.dispatchEvent(closed);
    expect(isFilled()).toBe(null);
  });

  test('moving on while the screen is filled keeps it filled', () => {
    const { document, part, filled } = page([2], { fill: true });
    watchLightboxes(document);
    part(1, '[data-full]').click();
    part(1, '[data-go="1"]').click();
    expect(filled).toEqual(['lightbox-1', 'lightbox-2']);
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
