/**
 * Working a formula out (SPEC.md, "Sums are one primitive, not four").
 *
 * This half runs in the visitor's browser as well as in the build, so it is small and it reads nothing
 * but the steps the build wrote. The steps are the formula in the order a calculator with a stack
 * works them: `guests * (hours + 1)` is `guests hours 1 + *`. There is no `eval`, no loop a formula
 * can set going, and nothing here can touch the page or the network. The worst a wrong formula can do
 * is give a wrong number.
 */

/** What each step takes off the stack and what it puts back. `1` for true and `0` for false, as a spreadsheet has it. */
const steps: Readonly<Record<string, readonly [takes: number, work: (a: number, b: number) => number]>> = {
  '+': [2, (a, b) => a + b],
  '-': [2, (a, b) => a - b],
  '*': [2, (a, b) => a * b],
  '/': [2, (a, b) => a / b],
  '~': [1, (a) => -a],
  '=': [2, (a, b) => Number(a === b)],
  '!=': [2, (a, b) => Number(a !== b)],
  '<': [2, (a, b) => Number(a < b)],
  '<=': [2, (a, b) => Number(a <= b)],
  '>': [2, (a, b) => Number(a > b)],
  '>=': [2, (a, b) => Number(a >= b)],
  and: [2, (a, b) => Number(a !== 0 && b !== 0)],
  or: [2, (a, b) => Number(a !== 0 || b !== 0)],
  not: [1, (a) => Number(a === 0)],
  round: [1, (a) => Math.round(a)],
  roundup: [1, (a) => Math.ceil(a)],
  rounddown: [1, (a) => Math.floor(a)],
  min: [2, (a, b) => Math.min(a, b)],
  max: [2, (a, b) => Math.max(a, b)],
};

/** True for a step that is one of the operations above, and not a number or a value's name. */
export const isStep = (step: string): boolean => Object.hasOwn(steps, step);

/**
 * The answer to a formula's steps, given the values it names.
 *
 * It is `NaN` when there is no answer: a value that isn't there or isn't a number, a division by
 * zero, or steps that don't add up to one result. Whoever shows the answer decides what "no answer"
 * looks like. It never throws, since it runs on a visitor's page.
 */
export function work(written: string, values: Readonly<Record<string, number>>): number {
  const stack: number[] = [];
  for (const step of written.split(' ')) {
    const known = Object.hasOwn(steps, step) ? steps[step] : undefined;
    if (known) {
      const [takes, does] = known;
      if (stack.length < takes) return NaN;
      const b = takes === 2 ? (stack.pop() as number) : 0;
      const a = stack.pop() as number;
      stack.push(takes === 2 ? does(a, b) : does(a, 0));
    } else if (/^\d/.test(step)) {
      stack.push(Number(step));
    } else {
      stack.push(Object.hasOwn(values, step) ? (values[step] as number) : NaN);
    }
  }
  const [answer] = stack;
  return stack.length === 1 && answer !== undefined && Number.isFinite(answer) ? answer : NaN;
}
