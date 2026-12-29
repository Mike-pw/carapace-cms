/**
 * The two buttons under a carousel (SPEC.md, "Built in first"). The build
 * draws them hidden, so a page with scripts off has the row as it always
 * was: it scrolls by touch, by the pointer and by the arrow keys. This
 * script shows the buttons when the row holds more than fits, moves the row
 * one item on a press, and marks the button at an end as unavailable.
 *
 * It holds no words: the buttons' names are written by the build, from the
 * site's words. It runs in a browser, so it imports nothing.
 */

/** Where a row is: nothing more to scroll, at its start, at its end. `scrolled` is how far from the start, never negative. */
export function place(scrolled: number, shown: number, whole: number): { fits: boolean; start: boolean; end: boolean } {
  // A browser's numbers are off by a fraction of a pixel on a zoomed page.
  const slack = 2;
  return { fits: whole <= shown + slack, start: scrolled <= slack, end: scrolled + shown >= whole - slack };
}

/** Makes the buttons after each carousel in `root` work. A carousel with no buttons after it is left alone. */
export function watchCarousels(root: ParentNode): void {
  for (const row of root.querySelectorAll<HTMLElement>('.carousel')) {
    const buttons = row.nextElementSibling;
    if (!(buttons instanceof row.ownerDocument.defaultView!.HTMLElement) || !buttons.classList.contains('carousel-buttons')) continue;
    const back = buttons.querySelector<HTMLButtonElement>('button[data-move="-1"]');
    const on = buttons.querySelector<HTMLButtonElement>('button[data-move="1"]');
    if (!back || !on) continue;
    const view = row.ownerDocument.defaultView!;
    // In a language written right to left the row starts at its right, and a browser counts the scroll down from zero.
    const turned = (): number => (view.getComputedStyle(row).direction === 'rtl' ? -1 : 1);

    const mark = (): void => {
      const { fits, start, end } = place(Math.abs(row.scrollLeft), row.clientWidth, row.scrollWidth);
      buttons.hidden = fits;
      // Not `disabled`: a button that is disabled while it has the keyboard drops it, and the next Tab starts from the top of the page.
      back.setAttribute('aria-disabled', String(start));
      on.setAttribute('aria-disabled', String(end));
    };
    const move = (button: HTMLButtonElement, way: 1 | -1): void => {
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-disabled') === 'true') return;
        // A paragraph holds the items inside it, but a stat is a paragraph and one item. A script a block brought with it is no item. One item and the gap after it: the distance between the first two items, or the row's width when it holds one.
        const [first, second] = row.querySelectorAll<HTMLElement>(':scope > :not(p, script, style, template), :scope > p.stat, :scope > p:not(.stat) > *');
        const step = first && second ? Math.abs(second.getBoundingClientRect().left - first.getBoundingClientRect().left) : row.clientWidth;
        // The glide, and its absence for a visitor who asked for less motion, are the stylesheet's.
        row.scrollBy({ left: way * turned() * step });
      });
    };
    move(back, -1);
    move(on, 1);

    let waiting = false;
    row.addEventListener(
      'scroll',
      () => {
        if (waiting) return;
        waiting = true;
        view.requestAnimationFrame(() => {
          waiting = false;
          mark();
        });
      },
      { passive: true },
    );
    // A turned phone or a resized window changes what fits.
    if ('ResizeObserver' in view) new view.ResizeObserver(mark).observe(row);
    mark();
  }
}
