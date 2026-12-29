/**
 * A callout a visitor can close (`close=true`). The build draws the callout whole, with a button that is
 * hidden: with no script the notice simply stays. This shows the button, and a press takes the notice out
 * of the page and remembers that in the visitor's own browser, so it stays out on their next page and
 * their next visit. What is remembered is a number worked out from the notice's words, so a notice with
 * new words shows again. It imports nothing, holds no word, and makes no call.
 */

/** The name a closed notice is remembered under, before its number. */
export const storedUnder = 'carapace-closed-';

/** A short number for some words: the same words always give the same one, and other words almost never do. */
export function numberOf(words: string): string {
  let sum = 5381;
  for (const char of words.replace(/\s+/g, ' ').trim()) sum = (Math.imul(sum, 33) ^ (char.codePointAt(0) ?? 0)) >>> 0;
  return sum.toString(36);
}

export function watchNotices(root: Document): void {
  const view = root.defaultView;
  if (!view) return;
  for (const notice of root.querySelectorAll<HTMLElement>('.callout[data-close]')) {
    const button = notice.querySelector<HTMLButtonElement>(':scope > button.callout-close');
    if (!button) continue;
    const key = storedUnder + numberOf(notice.textContent ?? '');
    let closed = false;
    try {
      closed = view.localStorage.getItem(key) !== null;
    } catch {
      // No storage: the notice shows, and a press closes it for this page.
    }
    if (closed) {
      notice.remove();
      continue;
    }
    button.addEventListener('click', () => {
      // Whoever pressed with the keyboard carries on from what came after the notice, and not from the top of the page.
      // Astro writes this script straight after the first such notice, and a calc waits in a template: neither is words.
      let after = notice.nextElementSibling;
      while (after && (after.tagName === 'SCRIPT' || after.tagName === 'TEMPLATE')) after = after.nextElementSibling;
      notice.remove();
      if (after instanceof view.HTMLElement) {
        if (!after.hasAttribute('tabindex')) after.setAttribute('tabindex', '-1');
        after.focus({ preventScroll: true });
      }
      try {
        view.localStorage.setItem(key, '1');
      } catch {
        // It is closed for this page all the same.
      }
    });
    button.hidden = false;
  }
}
