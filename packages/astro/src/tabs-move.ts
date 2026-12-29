/**
 * Tabs. The build draws each tab as a section under the one before, with its label above it, which
 * is the whole block with scripts off. This turns the labels into a row of tabs and shows one
 * section at a time. It runs in the browser, imports nothing and holds no word: every label is the
 * page's own.
 *
 * The keys are the ones a row of tabs has everywhere: the arrows move along it and choose, Home and
 * End go to its ends, and Tab leaves it for the section that is shown.
 */

/** Where an arrow, Home or End goes from tab `from` of `count`, or nothing for any other key. The ends wrap round. */
export function moved(key: string, from: number, count: number, rightToLeft: boolean): number | undefined {
  const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  if (step !== 0) return (from + (rightToLeft ? -step : step) + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return undefined;
}

export function watchTabs(root: Document): void {
  const view = root.defaultView;
  if (!view) return;
  let made = 0;
  const all: { panels: HTMLElement[]; choose: (index: number, focus: boolean) => void }[] = [];

  for (const holder of root.querySelectorAll<HTMLElement>('.tabs')) {
    const panels = [...holder.children].filter((child): child is HTMLElement => child.classList.contains('tab'));
    const labels = panels.map((panel) => [...panel.children].find((child): child is HTMLElement => child.classList.contains('tab-label')));
    // One section is no choice, so it stays as it is.
    // And a block this has already been through keeps the row it has.
    if (panels.length < 2 || labels.some((label) => !label) || holder.classList.contains('tabs-on')) continue;
    // An id the page already has is left to the page.
    do made += 1;
    while (panels.some((_, index) => root.getElementById(`tabs-${made}-tab-${index + 1}`) || root.getElementById(`tabs-${made}-panel-${index + 1}`)));
    const list = root.createElement('div');
    list.className = 'tab-list';
    list.setAttribute('role', 'tablist');
    if (holder.dataset.label) list.setAttribute('aria-label', holder.dataset.label);
    const buttons = panels.map((panel, index) => {
      const button = root.createElement('button');
      button.type = 'button';
      button.className = 'tab-button';
      button.id = `tabs-${made}-tab-${index + 1}`;
      button.setAttribute('role', 'tab');
      button.textContent = labels[index]?.textContent ?? '';
      panel.id ||= `tabs-${made}-panel-${index + 1}`;
      button.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', button.id);
      // The section can be reached with Tab, so a keyboard gets from the row to what it shows.
      panel.tabIndex = 0;
      const label = labels[index];
      if (label) label.hidden = true;
      list.append(button);
      return button;
    });

    const choose = (index: number, focus: boolean): void => {
      buttons.forEach((button, at) => {
        const on = at === index;
        button.setAttribute('aria-selected', String(on));
        button.tabIndex = on ? 0 : -1;
        const panel = panels[at];
        if (panel) panel.hidden = !on;
      });
      if (focus) buttons[index]?.focus();
    };

    buttons.forEach((button, index) => button.addEventListener('click', () => choose(index, false)));
    list.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const from = buttons.indexOf(root.activeElement as HTMLButtonElement);
      if (from < 0) return;
      const to = moved(event.key, from, buttons.length, view.getComputedStyle(list).direction === 'rtl');
      if (to === undefined) return;
      event.preventDefault();
      choose(to, true);
    });

    holder.prepend(list);
    holder.classList.add('tabs-on');
    choose(0, false);
    all.push({ panels, choose });
  }

  // A link to something inside a section that isn't shown opens that section, so the link lands on it.
  const follow = (): void => {
    const written = view.location.hash.slice(1);
    let id = written;
    try {
      id = decodeURIComponent(written);
    } catch {
      // An address that can't be decoded is looked for as it is written.
    }
    const target = id ? root.getElementById(id) : null;
    if (!target) return;
    for (const { panels, choose } of all) {
      const index = panels.findIndex((panel) => panel.contains(target));
      if (index >= 0 && panels[index]?.hidden) {
        choose(index, false);
        target.scrollIntoView?.();
      }
    }
  };
  view.addEventListener('hashchange', follow);
  // A link to where the address already points changes nothing a browser tells of, so the press is watched too.
  root.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (link && link.hash !== '' && link.hash === view.location.hash) follow();
  });
  follow();
}
