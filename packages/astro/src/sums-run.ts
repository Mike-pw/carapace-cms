/**
 * Sums in the visitor's browser. The build writes each answer into the page from the starting values,
 * so the page reads right with no script. This turns the fields on, and from then on works the page's
 * formulas out again whenever a field changes. A button with `set` changes a field the way a visitor would. It imports the stack that works a formula out and
 * nothing else, holds no word, and makes no call.
 */
import { work } from './formula-run.js';

/** What stands in a sentence where a sum has no answer, such as a division by zero or an empty field. */
export const noAnswer = '–';

/** A number as the page's language writes it. `percent` shows 0.25 as 25%. No answer is a dash. */
export function say(value: number, format: string, lang: string): string {
  if (!Number.isFinite(value)) return noAnswer;
  const percent = format === 'percent';
  const options: Intl.NumberFormatOptions = percent ? { style: 'percent', maximumFractionDigits: 1 } : { maximumFractionDigits: 2 };
  // A number too small to show is 0, and never "-0".
  const shown = Math.abs(value) < (percent ? 0.0005 : 0.005) ? 0 : value;
  try {
    return new Intl.NumberFormat(lang || 'en', options).format(shown);
  } catch {
    // A language the browser doesn't know.
    return new Intl.NumberFormat('en', options).format(shown);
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

/** The most of a block's words that are read out when it comes into the page. */
const heard = 200;

const limit = (written: string): number | undefined => (written === '' ? undefined : Number(written));

/** What a field gives the sums: a tick box 1 or 0, a choice its number, and a number or a slider what it holds. */
function holds(field: HTMLInputElement | HTMLSelectElement): number {
  if (!('checked' in field)) return held(field.value);
  return field.type === 'checkbox' ? Number(field.checked) : held(field.value, limit(field.min), limit(field.max));
}

/** Whether a field is no longer as the build drew it. */
function moved(field: HTMLInputElement | HTMLSelectElement): boolean {
  if (!('checked' in field)) return [...field.options].some((option) => option.selected !== option.defaultSelected);
  return field.type === 'checkbox' ? field.checked !== field.defaultChecked : field.value !== field.defaultValue;
}

/**
 * What a field would hold once a number is put in it, the way a visitor would: a number or a slider inside its
 * limits, a tick box 1 for anything but 0, a choice the number of one of its choices. A choice with no such
 * number stays where it is.
 */
function after(field: HTMLInputElement | HTMLSelectElement, value: number): number {
  if (!('checked' in field)) return [...field.options].some((option) => Number(option.value) === value) ? value : holds(field);
  if (field.type === 'checkbox') return Number(value !== 0);
  // Nine places, so 0.1 + 0.2 is 0.3.
  return Number(held(String(value), limit(field.min), limit(field.max)).toFixed(9));
}

function put(field: HTMLInputElement | HTMLSelectElement, value: number): void {
  const next = after(field, value);
  if (!('checked' in field)) field.selectedIndex = [...field.options].findIndex((option) => Number(option.value) === next);
  else if (field.type === 'checkbox') field.checked = next !== 0;
  else field.value = String(next);
}

export function watchSums(root: Document): void {
  const fields = [...root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-sum]')];
  if (fields.length === 0) return;
  // The build numbers the formulas in the order to work them, since one can use another written further down the page.
  const formulas = [...root.querySelectorAll<HTMLElement>('template[data-calc]')]
    .filter((formula) => Number.isFinite(Number(formula.dataset.order ?? 'none')))
    .sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order));
  const outputs = [...root.querySelectorAll<HTMLElement>('output[data-value]')];
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-visible]')];
  // A button that sets a value. One whose formula the build couldn't read has no steps, and stays off.
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[data-set][data-to]')].filter((button) => fields.some((field) => field.dataset.sum === button.dataset.set));
  const lang = root.documentElement.lang;
  // A block that comes into the page is read out: its own words, in a line nobody sees. Made at the first change.
  let status: HTMLElement | undefined;
  const announce = (words: string): void => {
    if (!status) {
      status = root.createElement('p');
      status.className = 'sums-status';
      status.setAttribute('role', 'status');
      root.body.append(status);
    }
    status.textContent = words;
  };

  /** Every value of the page as the fields stand now. */
  const worked = (): Record<string, number> => {
    const values = Object.create(null) as Record<string, number>;
    for (const field of fields) values[field.dataset.sum ?? ''] = holds(field);
    for (const formula of formulas) values[formula.dataset.calc ?? ''] = work(formula.dataset.steps ?? '', values);
    return values;
  };

  /**
   * A button whose press would change nothing, such as Next on the last step, says so and keeps its place:
   * it is marked and not turned off, so the keyboard doesn't lose it.
   */
  const mark = (values: Readonly<Record<string, number>>): void => {
    for (const button of buttons) {
      const field = fields.find((each) => each.dataset.sum === button.dataset.set);
      const next = work(button.dataset.to ?? '', values);
      if (!field) continue;
      const same = !Number.isFinite(next) || after(field, next) === holds(field);
      if (same) button.setAttribute('aria-disabled', 'true');
      else button.removeAttribute('aria-disabled');
    }
  };

  /** Works the page out again. Returns the blocks that came into the page. */
  const run = (): HTMLElement[] => {
    const values = worked();
    for (const output of outputs) {
      const said = say(values[output.dataset.value ?? ''] ?? Number.NaN, output.dataset.format ?? 'number', lang);
      // Written only when it changed, so a screen reader hears each new answer once.
      if (output.textContent !== said) output.textContent = said;
    }
    const came: HTMLElement[] = [];
    for (const block of blocks) {
      const show = shows(work(block.dataset.visible ?? '', values));
      if (show && block.hidden) came.push(block);
      block.hidden = !show;
    }
    // A heading and the line under it are two things to hear, so each part of a block is kept apart from the next.
    const words = (block: HTMLElement): string => (block.children.length > 0 ? [...block.children].map((part) => part.textContent ?? '').join(' ') : (block.textContent ?? '')).replace(/\s+/g, ' ').trim().slice(0, heard);
    if (came.length > 0) announce(came.map(words).join(' '));
    mark(values);
    return came;
  };

  /** A slider's value, in the words beside it. */
  const shown = (field: HTMLInputElement | HTMLSelectElement): void => {
    const beside = field.parentElement?.querySelector('output.input-value');
    if (beside && beside.textContent !== field.value) beside.textContent = field.value;
  };
  for (const field of fields) {
    field.addEventListener('input', () => {
      shown(field);
      run();
    });
    field.disabled = false;
    shown(field);
  }
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      const field = fields.find((each) => each.dataset.sum === button.dataset.set);
      const next = work(button.dataset.to ?? '', worked());
      if (!field || !Number.isFinite(next)) return;
      put(field, next);
      shown(field);
      const came = run();
      // A button inside a block it has just hidden, such as Next inside a step, would leave the keyboard
      // nowhere. The first block that came in takes it, so the next step is where the visitor is.
      const first = came[0];
      if (first && button.closest('[hidden]')) {
        if (!first.hasAttribute('tabindex')) first.tabIndex = -1;
        first.focus();
      }
    });
    button.disabled = false;
  }
  // A browser can bring back what was typed before the page was left. Otherwise the build's answers stand.
  if (fields.some(moved)) run();
  else mark(worked());
}
