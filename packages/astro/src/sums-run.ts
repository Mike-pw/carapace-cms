/**
 * Sums in the visitor's browser. The build writes each answer into the page from the starting values,
 * so the page reads right with no script. This turns the fields on, and from then on works the page's
 * formulas out again whenever a field changes. It imports the stack that works a formula out and
 * nothing else, holds no word, and makes no call.
 */
import { work } from './formula-run.js';

/** What stands in a sentence where a sum has no answer, such as a division by zero or an empty field. */
export const noAnswer = '–';

/** A number as the page's language writes it. `percent` shows 0.25 as 25%. No answer is a dash. */
export function say(value: number, format: string, lang: string): string {
  if (!Number.isFinite(value)) return noAnswer;
  const options: Intl.NumberFormatOptions = format === 'percent' ? { style: 'percent', maximumFractionDigits: 1 } : { maximumFractionDigits: 2 };
  try {
    return new Intl.NumberFormat(lang || 'en', options).format(value);
  } catch {
    // A language the browser doesn't know.
    return new Intl.NumberFormat('en', options).format(value);
  }
}

/** The number a field holds, kept inside its limits. Nothing typed, or not a number, is no answer. */
export function held(typed: string, min?: number, max?: number): number {
  const value = typed.trim() === '' ? Number.NaN : Number(typed);
  if (!Number.isFinite(value)) return Number.NaN;
  const least = min !== undefined && Number.isFinite(min) ? Math.max(value, min) : value;
  return max !== undefined && Number.isFinite(max) ? Math.min(least, max) : least;
}

/** Whether a block with `visible` shows: its formula has an answer, and the answer isn't 0. */
export const shows = (answer: number): boolean => Number.isFinite(answer) && answer !== 0;

const limit = (written: string): number | undefined => (written === '' ? undefined : Number(written));

export function watchSums(root: Document): void {
  const fields = [...root.querySelectorAll<HTMLInputElement>('input[data-sum]')];
  if (fields.length === 0) return;
  // The build numbers the formulas in the order to work them, since one can use another written further down the page.
  const formulas = [...root.querySelectorAll<HTMLElement>('template[data-calc]')].sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order));
  const outputs = [...root.querySelectorAll<HTMLElement>('output[data-value]')];
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-visible]')];
  const lang = root.documentElement.lang;

  const run = (): void => {
    const values = Object.create(null) as Record<string, number>;
    for (const field of fields) values[field.dataset.sum ?? ''] = held(field.value, limit(field.min), limit(field.max));
    for (const formula of formulas) values[formula.dataset.calc ?? ''] = work(formula.dataset.steps ?? '', values);
    for (const output of outputs) {
      const said = say(values[output.dataset.value ?? ''] ?? Number.NaN, output.dataset.format ?? 'number', lang);
      // Written only when it changed, so a screen reader hears each new answer once.
      if (output.textContent !== said) output.textContent = said;
    }
    for (const block of blocks) block.hidden = !shows(work(block.dataset.visible ?? '', values));
  };

  for (const field of fields) {
    field.addEventListener('input', run);
    field.disabled = false;
  }
  // A browser can bring back what was typed before the page was left. Otherwise the build's answers stand.
  if (fields.some((field) => field.value !== field.defaultValue)) run();
}
