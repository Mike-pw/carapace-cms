/**
 * What a script adds to a gallery picture that is open large (SPEC.md,
 * "Built in first"; Mike, 2026-12-28: "block is default simple with
 * behaviors"). With scripts off the picture opens in the browser's own
 * popover and a press or Escape closes it. This script shows the bar the
 * build drew hidden under each one: the next and the previous picture of the
 * same gallery, by button, by arrow key and by a swipe, which one it is
 * ("3 of 12"), and a button that fills the screen where a browser can.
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
  for (const gallery of root.querySelectorAll('.gallery')) {
    const boxes = [...gallery.querySelectorAll<HTMLElement>('.lightbox')].filter((box) => box.querySelector('.lightbox-bar'));
    boxes.forEach((box, index) => {
      const bar = box.querySelector<HTMLElement>('.lightbox-bar')!;
      const button = (which: string): HTMLButtonElement | null => bar.querySelector<HTMLButtonElement>(`button[${which}]`);
      const [back, on, full] = [button('data-go="-1"'), button('data-go="1"'), button('data-full')];
      const count = bar.querySelector<HTMLElement>('.lightbox-count');
      const several = boxes.length > 1;
      const canFill = root.fullscreenEnabled === true && typeof box.requestFullscreen === 'function';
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
        const filled = root.fullscreenElement === box;
        // Opening one popover closes the other: that is the browser's rule for them.
        to.showPopover();
        if (filled) void to.requestFullscreen().catch(() => undefined);
        // The keyboard stays on the same button, or on the picture where that button is at its end.
        const same = to.querySelector<HTMLButtonElement>(`.lightbox-bar button[data-go="${way}"]`);
        (same && same.style.visibility !== 'hidden' ? same : to.querySelector<HTMLElement>('.lightbox-close'))?.focus();
      };
      back?.addEventListener('click', () => go(-1));
      on?.addEventListener('click', () => go(1));

      // The arrow keys follow the page's direction: in a language written right to left, the left arrow is the next one.
      const turned = (): 1 | -1 => (view.getComputedStyle(box).direction === 'rtl' ? -1 : 1);
      box.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        go(((event.key === 'ArrowRight' ? 1 : -1) * turned()) as 1 | -1);
      });

      // A swipe. One finger only, so two fingers stay the browser's own pinch to zoom.
      let from: { x: number; y: number } | undefined;
      box.addEventListener(
        'touchstart',
        (event) => {
          const [touch] = event.touches;
          from = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY } : undefined;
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
          go((way * turned()) as 1 | -1);
        },
        { passive: false },
      );

      full?.addEventListener('click', () => {
        if (root.fullscreenElement) void root.exitFullscreen().catch(() => undefined);
        else void box.requestFullscreen().catch(() => undefined);
      });
      // Closing the picture leaves full screen with it.
      box.addEventListener('toggle', (event) => {
        if ((event as ToggleEvent).newState === 'closed' && root.fullscreenElement === box) void root.exitFullscreen().catch(() => undefined);
      });
    });
  }
}
