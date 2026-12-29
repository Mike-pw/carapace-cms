/**
 * Working a formula out (SPEC.md, "Sums are one primitive, not four").
 *
 * This half runs in the visitor's browser as well as in the build, so it is small and it reads nothing
 * but the steps the build wrote. The steps are the formula in the order a calculator with a stack
 * works them: `guests * (hours + 1)` is `guests hours 1 + *`. There is no `eval`, no loop a formula
 * can set going, and nothing here can touch the page or the network. The worst a wrong formula can do
 * is give a wrong number.
 */

/** Two sums that should be equal often differ in the last place: 0.1 + 0.2 is not quite 0.3. Equal here means equal to nine places. */
const same = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const has = (object: object, key: string): boolean => Object.prototype.hasOwnProperty.call(object, key);

/**
 * What each step takes off the stack and what it puts back. `1` for true and `0` for false, as a
 * spreadsheet has it, and rounding as a spreadsheet does it: `round` sends a half away from zero,
 * `roundup` goes away from zero and `rounddown` towards it, so -2.1 rounds up to -3.
 */
const steps: Readonly<Record<string, readonly [takes: number, work: (a: number, b: number) => number]>> = {
  '+': [2, (a, b) => a + b],
  '-': [2, (a, b) => a - b],
  '*': [2, (a, b) => a * b],
  '/': [2, (a, b) => a / b],
  '~': [1, (a) => -a],
  '=': [2, (a, b) => Number(same(a, b))],
  '!=': [2, (a, b) => Number(!same(a, b))],
  '<': [2, (a, b) => Number(a < b)],
  '<=': [2, (a, b) => Number(a <= b)],
  '>': [2, (a, b) => Number(a > b)],
  '>=': [2, (a, b) => Number(a >= b)],
  and: [2, (a, b) => Number(a !== 0 && b !== 0)],
  or: [2, (a, b) => Number(a !== 0 || b !== 0)],
  not: [1, (a) => Number(a === 0)],
  round: [1, (a) => Math.sign(a) * Math.round(Math.abs(a))],
  roundup: [1, (a) => Math.sign(a) * Math.ceil(Math.abs(a))],
  rounddown: [1, (a) => Math.trunc(a)],
  min: [2, (a, b) => Math.min(a, b)],
  max: [2, (a, b) => Math.max(a, b)],
};

/** True for a step that is one of the operations above, and not a number or a value's name. */
export const isStep = (step: string): boolean => has(steps, step);

/**
 * The answer to a formula's steps, given the values it names.
 *
 * It is `NaN` when there is no answer: a value that isn't there or isn't a number, a division by
 * zero, or steps that don't add up to one result. No answer anywhere in a sum is no answer for the
 * whole of it, so `not missing` is never a confident 0. Whoever shows the answer decides what "no
 * answer" looks like. It never throws, whatever it is handed, since it runs on a visitor's page.
 */
export function work(written: string, values: Readonly<Record<string, unknown>>): number {
  const stack: number[] = [];
  for (const step of written.split(' ')) {
    let put: unknown;
    const known = has(steps, step) ? steps[step] : undefined;
    if (known) {
      const [takes, does] = known;
      if (stack.length < takes) return NaN;
      const b = takes === 2 ? (stack.pop() as number) : 0;
      put = does(stack.pop() as number, b);
    } else if (/^\d+(?:\.\d+)?$/.test(step)) {
      put = Number(step);
    } else {
      // Only a number counts. Text from a field would join where it should add: '3' + '4' is '34'.
      put = has(values, step) ? values[step] : NaN;
    }
    if (typeof put !== 'number' || !Number.isFinite(put)) return NaN;
    // Never "-0", which a visitor would be shown.
    stack.push(put + 0);
  }
  const [answer] = stack;
  return stack.length === 1 && answer !== undefined ? answer : NaN;
}
