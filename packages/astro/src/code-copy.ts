/**
 * The button in the bar above a code block that copies what the block holds. The build draws the
 * button hidden, as two pages, and this shows it and makes it work. After a press the pages give way
 * to a tick for a moment, and a line nobody sees says so for a screen reader. It runs in the browser,
 * imports nothing and holds no word. With no script, or in a browser that won't copy, there is no
 * button, and a block with no title has no bar.
 */

/** How long the button says the code was copied, in milliseconds. */
export const saidFor = 1600;

/** On the button while it shows the tick. */
export const copiedClass = 'code-copied';

export function watchCodeCopy(root: Document): void {
  const view = root.defaultView;
  const status = root.querySelector<HTMLElement>('.code-copy-status');
  const copied = status?.dataset.copied;
  const clipboard = view?.navigator.clipboard as Clipboard | undefined;
  if (!view || !status || !copied || !clipboard) return;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let last: HTMLButtonElement | undefined;
  for (const button of root.querySelectorAll<HTMLButtonElement>('.code-block > .code-head > button.code-copy[hidden]')) {
    const bar = button.parentElement;
    const code = bar?.parentElement?.querySelector('pre > code');
    if (!bar || !code) continue;
    button.addEventListener('click', () => {
      clipboard.writeText(code.textContent ?? '').then(
        () => {
          if (wait !== undefined) clearTimeout(wait);
          last?.classList.remove(copiedClass);
          last = button;
          button.classList.add(copiedClass);
          status.textContent = copied;
          wait = setTimeout(() => {
            button.classList.remove(copiedClass);
            status.textContent = '';
          }, saidFor);
        },
        () => {
          // Copying was refused. The code is still there to select by hand, and the button says nothing untrue.
        },
      );
    });
    button.hidden = false;
    bar.hidden = false;
  }
}
