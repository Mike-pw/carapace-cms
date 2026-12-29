/**
 * The button in the bar above a code block that copies what the block holds. The build draws the
 * button hidden, with its word, and this shows it and makes it work. It runs in the browser, imports
 * nothing and holds no word: what it says after a press is on the page too. With no script, or in a
 * browser that won't copy, there is no button, and a block with no title has no bar.
 */

/** How long the button says the code was copied, in milliseconds. */
export const saidFor = 1600;

export function watchCodeCopy(root: Document): void {
  const view = root.defaultView;
  const status = root.querySelector<HTMLElement>('.code-copy-status');
  const copied = status?.dataset.copied;
  const clipboard = view?.navigator.clipboard as Clipboard | undefined;
  if (!view || !status || !copied || !clipboard) return;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let last: { button: HTMLButtonElement; word: string } | undefined;
  for (const button of root.querySelectorAll<HTMLButtonElement>('.code-block > .code-head > button.code-copy[hidden]')) {
    const bar = button.parentElement;
    const code = bar?.parentElement?.querySelector('pre > code');
    if (!bar || !code) continue;
    const word = button.textContent ?? '';
    button.addEventListener('click', () => {
      clipboard.writeText(code.textContent ?? '').then(
        () => {
          if (wait !== undefined) clearTimeout(wait);
          if (last) last.button.textContent = last.word;
          last = { button, word };
          button.textContent = copied;
          status.textContent = copied;
          wait = setTimeout(() => {
            button.textContent = word;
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
