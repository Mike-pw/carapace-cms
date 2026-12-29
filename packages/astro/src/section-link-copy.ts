/**
 * The small link beside a section's heading leads to the place the visitor is already at, so
 * following it only makes the page jump. This makes a press copy the section's address instead,
 * and say so. It runs in the browser, imports nothing and holds no word: what it says is on the
 * page, put there by the build. With no script, or where copying is refused, the link is followed
 * as any link is.
 */

/** How long the link says it was copied, in milliseconds. */
export const saidFor = 1600;

export function watchSectionLinks(root: Document): void {
  const view = root.defaultView;
  const status = root.querySelector<HTMLElement>('.heading-link-status');
  const word = status?.dataset.copied;
  if (!view || !status || !word) return;
  let wait: ReturnType<typeof setTimeout> | undefined;
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a.heading-link')) {
    link.addEventListener('click', (event) => {
      const clipboard = view.navigator.clipboard as Clipboard | undefined;
      // A press with a key held is the visitor asking for a new tab or window, which stays theirs.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !clipboard) return;
      event.preventDefault();
      const address = new URL(link.getAttribute('href') ?? '', view.location.href).href;
      clipboard.writeText(address).then(
        () => {
          // The address bar shows the section too, without the page moving.
          view.history.replaceState(null, '', address);
          for (const other of root.querySelectorAll<HTMLElement>('a.heading-link[data-copied]')) delete other.dataset.copied;
          link.dataset.copied = word;
          status.textContent = word;
          if (wait !== undefined) clearTimeout(wait);
          wait = setTimeout(() => {
            delete link.dataset.copied;
            status.textContent = '';
          }, saidFor);
        },
        () => {
          // Copying was refused, so the link does what a link does.
          view.location.href = address;
        },
      );
    });
  }
}
