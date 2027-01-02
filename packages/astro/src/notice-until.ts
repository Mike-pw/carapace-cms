/**
 * A notice with a last day (`"until": "2027-01-02"` in `content/site.json`). The build leaves the notice
 * out once that day is over, and a site that isn't built again would go on showing it. This takes it
 * out of a page built before, by the visitor's own calendar: the day after the last one, it is gone.
 * With no script the notice stays. It imports nothing, holds no word, and makes no call.
 */

/** The day on a visitor's own calendar, as `2027-01-02`. */
export function dayHere(now: Date): string {
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function endNotices(root: Document, now: Date = new Date()): void {
  const today = dayHere(now);
  for (const notice of root.querySelectorAll<HTMLElement>('.site-notice[data-until]')) {
    const until = notice.dataset.until ?? '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(until) && until < today) notice.remove();
  }
}
