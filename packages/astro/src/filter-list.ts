/**
 * A search box over the items of a grid, a stack or a collection. The build draws the box hidden,
 * with its label and the two lines it can say, and this shows it and makes it work. With no script
 * there is no box and every item shows. It runs in the browser, imports nothing and holds no word.
 */

/** Words as they are compared: small letters, no accents, one space between them. */
export function plain(words: string): string {
  return words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Whether an item's words hold every word that was typed, in any order. Nothing typed matches everything. */
export function matches(item: string, typed: string): boolean {
  const have = plain(item);
  return plain(typed).split(' ').every((word) => have.includes(word));
}

export function watchFilters(root: Document): void {
  for (const box of root.querySelectorAll<HTMLElement>('.filter[hidden]')) {
    const input = box.querySelector<HTMLInputElement>('input');
    const count = box.querySelector<HTMLElement>('.filter-count');
    // The list is the next thing after the box that isn't the build's own script, which sits after the first box.
    let list = box.nextElementSibling;
    while (list?.localName === 'script') list = list.nextElementSibling;
    if (!input || !count || !list) continue;
    // An item is something the page put in the list. A script, and the buttons a carousel keeps hidden or shown itself, are not.
    const items = ([...list.children] as HTMLElement[]).filter((child) => !child.matches('script, style, template, .carousel-buttons'));
    const { some = '', none = '' } = box.dataset;
    const look = (): void => {
      let shown = 0;
      let total = 0;
      for (const item of items) {
        const keep = matches(item.textContent ?? '', input.value);
        // An item with `visible` is hidden and shown by the page's sums, so the search marks it another way,
        // and one the sums have out is not counted.
        if (item.dataset.visible !== undefined) {
          item.toggleAttribute('data-out', !keep);
          if (item.hidden) continue;
        } else {
          item.hidden = !keep;
        }
        total += 1;
        if (keep) shown += 1;
      }
      // With nothing typed everything shows, and there is nothing to say.
      count.textContent = plain(input.value) === '' ? '' : shown === 0 ? none : some.replace('{n}', String(shown)).replace('{total}', String(total));
    };
    input.addEventListener('input', look);
    box.hidden = false;
    // A browser can bring back what was typed before the page was left.
    look();
  }
}
