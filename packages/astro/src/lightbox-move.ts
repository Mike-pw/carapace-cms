/**
 * What a script adds to a gallery picture that is open large (SPEC.md,
 * "Built in first"; Mike, 2026-12-28: "block is default simple with
 * behaviors"). With scripts off the picture opens in the browser's own
 * popover and a press or Escape closes it. This script shows the bar the
 * build drew hidden under each one: the next and the previous picture of the
 * same gallery, by button, by arrow key and by a swipe, which one it is
 * ("3 of 12"), and a button that fills the screen where a browser can.
 * When the last one closes, the keyboard goes to the small picture of it.
 *
 * It holds no words: the names and the count's wording are written by the
 * build, from the site's words. It runs in a browser, so it imports nothing.
 */

/** The count as the site words it: `{n} of {total}` with the two numbers in. */
export const countText = (wording: string, n: number, total: number): string => wording.replace('{n}', String(n)).replace('{total}', String(total));

/** Whether a finger's path was a swipe sideways, and which way: 1 for the next picture, -1 for the one before, 0 for neither. */
export function swipe(dx: number, dy: number): 1 | -1 | 0 {
  // Long enough to be meant, and more sideways than up or down, so a pinch or a drag down isn't taken for one.
  if (Math.abs(dx) < 48 || Math.abs(dx) < 2 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

/** Makes the bar under each large picture in `root` work. A gallery whose pictures have no bar is left alone. */
export function watchLightboxes(root: Document): void {
  const view = root.defaultView;
  if (!view) return;
  // A browser refuses to fill the screen with a popover that is open. The page itself can fill it, and the
  // open picture covers the page, so that is what the button asks for.
  const page = root.documentElement;
  const canFill = root.fullscreenEnabled === true && typeof page.requestFullscreen === 'function';
  /** The picture that is open, how to move from it, and the one being moved to while the browser closes the first. */
  let shown: HTMLElement | undefined;
  let heading: HTMLElement | undefined;
  /** True once this script filled the screen, so it leaves only a full screen it started. */
  let filled = false;
  const moves = new Map<HTMLElement, (way: 1 | -1) => void>();
  // In a language written right to left the next picture is to the left: the arrow keys and a swipe follow that.
  const turned = (box: HTMLElement): 1 | -1 => (view.getComputedStyle(box).direction === 'rtl' ? -1 : 1);

  for (const gallery of root.querySelectorAll('.gallery')) {
    const boxes = [...gallery.querySelectorAll<HTMLElement>('.lightbox')].filter((box) => box.querySelector('.lightbox-bar'));
    boxes.forEach((box, index) => {
      const bar = box.querySelector<HTMLElement>('.lightbox-bar')!;
      const button = (which: string): HTMLButtonElement | null => bar.querySelector<HTMLButtonElement>(`button[${which}]`);
      const [back, on, full] = [button('data-go="-1"'), button('data-go="1"'), button('data-full')];
      const count = bar.querySelector<HTMLElement>('.lightbox-count');
      const several = boxes.length > 1;
      // One picture, in a browser that can't fill the screen, has nothing to put in a bar.
      if (!several && !canFill) return;

      if (count) count.textContent = several ? countText(bar.dataset.count ?? '', index + 1, boxes.length) : '';
      // A button at an end isn't drawn. It keeps its place in the bar, so the others don't jump.
      if (back) back.style.visibility = index > 0 ? '' : 'hidden';
      if (on) on.style.visibility = index < boxes.length - 1 ? '' : 'hidden';
      if (!several) for (const part of [back, on, count]) if (part) part.hidden = true;
      if (full) full.hidden = !canFill;
      bar.hidden = false;

      const go = (way: 1 | -1): void => {
        const to = boxes[index + way];
        if (!to || typeof to.showPopover !== 'function') return;
        heading = to;
        // Opening one popover closes the other: that is the browser's rule for them.
        to.showPopover();
        // The keyboard stays on the same button, or on the picture where that button is at its end.
        const same = to.querySelector<HTMLButtonElement>(`.lightbox-bar button[data-go="${way}"]`);
        (same && same.style.visibility !== 'hidden' ? same : to.querySelector<HTMLElement>('.lightbox-close'))?.focus();
      };
      moves.set(box, go);
      back?.addEventListener('click', () => go(-1));
      on?.addEventListener('click', () => go(1));

      // A swipe. One finger only, so two fingers stay the browser's own pinch to zoom.
      let from: { x: number; y: number } | undefined;
      box.addEventListener(
        'touchstart',
        (event) => {
          const [touch] = event.touches;
          // A picture the visitor has zoomed into is being looked over, and a finger across it is not a swipe.
          const zoomed = (view.visualViewport?.scale ?? 1) > 1.01;
          from = event.touches.length === 1 && touch && !zoomed ? { x: touch.clientX, y: touch.clientY } : undefined;
        },
        { passive: true },
      );
      box.addEventListener(
        'touchend',
        (event) => {
          const [touch] = event.changedTouches;
          if (!from || !touch || event.touches.length > 0) return;
          const way = swipe(touch.clientX - from.x, touch.clientY - from.y);
          from = undefined;
          if (way === 0) return;
          // The whole picture is a button that closes it. A swipe that ends on it is not a press.
          event.preventDefault();
          go((way * turned(box)) as 1 | -1);
        },
        { passive: false },
      );

      full?.addEventListener('click', () => {
        if (root.fullscreenElement) {
          filled = false;
          void root.exitFullscreen().catch(() => undefined);
        } else {
          filled = true;
          // A browser closes every popover when something fills the screen. The picture is opened again once it has.
          heading = box;
          void page.requestFullscreen().then(
            () => {
              try {
                box.showPopover();
              } catch {
                // It stayed open, which a browser may let it do.
              }
              full?.focus();
            },
            () => {
              filled = false;
              heading = undefined;
            },
          );
        }
      });

      box.addEventListener('toggle', (event) => {
        if ((event as ToggleEvent).newState === 'open') {
          shown = box;
          if (heading === box) heading = undefined;
          return;
        }
        if (shown === box) shown = undefined;
        // Closed because the next picture opened, or because the screen is being filled and this one opens again.
        if (heading) return;
        // Closing the picture leaves the full screen this script started.
        if (filled && root.fullscreenElement) void root.exitFullscreen().catch(() => undefined);
        filled = false;
        // The browser sends the keyboard back to the picture that was pressed first, which may be hidden behind
        // nothing by now. It goes to the small picture of the one that was open last.
        if (root.activeElement === root.body || box.contains(root.activeElement)) root.querySelector<HTMLElement>(`.gallery-open[popovertarget="${box.id}"]`)?.focus();
      });
    });
  }

  // The arrow keys, wherever the keyboard is while a picture is open: a press on a small picture opens the
  // large one and leaves the keyboard on the small one. A key held with Alt, Ctrl, Cmd or Shift is the browser's.
  root.addEventListener('keydown', (event) => {
    if (!shown || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    moves.get(shown)?.(((event.key === 'ArrowRight' ? 1 : -1) * turned(shown)) as 1 | -1);
  });
}
