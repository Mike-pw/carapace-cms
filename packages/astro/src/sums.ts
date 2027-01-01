import type { Node } from '@markdoc/markdoc';
import { work } from './formula-run.js';
import { FormulaError, inOrder, isValueName, read, workAll, type Formula } from './formula.js';
import { choices, startsAt } from './registry/index.js';
import { shows } from './sums-run.js';

/**
 * A page's sums, read once from the page as it is written. `input` sets a value, `calc` works one out,
 * `output` shows one, and `visible` on a block shows or hides it. The check reports `problems`. The
 * build writes `answers` into the page, and the steps of each formula for the browser to work again.
 */

/** The blocks that take `visible`. */
export const visibleBlocks: readonly string[] = ['section', 'card', 'callout'];

export interface SumProblem {
  node: Node;
  message: string;
  fix: string;
  /** Words on the tag's own line, for a tag inside a paragraph that has others like it. */
  find?: string;
}

export interface PageSums {
  /** Whether the page has anything a sum draws or sets. */
  any: boolean;
  /** Every value's name, in the order written. */
  names: readonly string[];
  /** The answer for every value, from the fields' starting values. A sum with no answer is NaN. */
  answers: Readonly<Record<string, number>>;
  /** Each formula's steps, by the value's name. */
  steps: Readonly<Record<string, string>>;
  /** Each formula's place in the order to work them. */
  order: Readonly<Record<string, number>>;
  /** Every `input`'s name: what a button can set. */
  inputs: readonly string[];
  problems: SumProblem[];
}

const nameFix = 'A name starts with a lower-case letter, then lower-case letters, digits or _, such as guests or price_each. It can’t be a word a formula uses, such as round or and.';
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const number = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** A formula read, or the problem with it. */
function readFor(node: Node, what: string, written: string, problems: SumProblem[], values: readonly string[]): Formula | undefined {
  try {
    return read(written, values);
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    problems.push({ node, message: `${what}: ${error.message}`, fix: error.fix });
    return undefined;
  }
}

export function pageSums(document: Node): PageSums {
  const problems: SumProblem[] = [];
  const start: Record<string, number> = Object.create(null) as Record<string, number>;
  const formulas: Record<string, Formula> = Object.create(null) as Record<string, Formula>;
  const nodes = new Map<string, Node>();
  /** Names that were refused, so what uses one isn't reported a second time. */
  const refused: string[] = [];
  const shown: Node[] = [];
  const conditions: [Node, Formula][] = [];
  /** Formulas wait until every name on the page is known, since `total` and `count` are over names. */
  const calcs: [Node, string | undefined, string][] = [];
  const visibles: [Node, string][] = [];
  /** Buttons that set a value: the button, the input it names and its formula. */
  const sets: [Node, string, string][] = [];
  let any = false;

  /** A name nothing else on the page has, or a problem. */
  const fresh = (node: Node, tag: string): string | undefined => {
    const name = text(node.attributes.name);
    if (name === undefined) return undefined;
    if (!isValueName(name)) {
      problems.push({ node, message: `'${name}' can’t be the name of a value.`, fix: nameFix });
      refused.push(name);
      return undefined;
    }
    if (nodes.has(name)) {
      problems.push({ node, message: `Two values on this page are named '${name}'.`, fix: `Give this ${tag} another name. Every input and calc on a page has a name of its own.` });
      return undefined;
    }
    nodes.set(name, node);
    return name;
  };

  for (const node of document.walk()) {
    if (node.type !== 'tag') continue;
    if (node.tag === 'input') {
      any = true;
      const name = fresh(node, 'input');
      const kind = text(node.attributes.type) ?? 'number';
      const written = number(node.attributes.value);
      if (text(node.attributes.label)?.trim() === '') problems.push({ node, message: 'This input has no label.', fix: 'Write what it is in label, such as label="Guests".' });
      // What a kind doesn't take is refused, so nothing written is ever quietly left out.
      const extra = (kind === 'select' || kind === 'checkbox' ? ['min', 'max', 'step'] : []).concat(kind === 'select' ? [] : ['options']).filter((each) => node.attributes[each] !== undefined);
      if (extra.length > 0) problems.push({ node, message: `An input with type="${kind}" doesn’t take ${extra.join(' or ')}.`, fix: kind === 'select' || kind === 'checkbox' ? 'Take it out. Limits and steps are for a number and a slider.' : 'Take it out, or set type="select" for a choice.' });
      let value = written ?? 0;
      if (kind === 'checkbox') {
        if (value !== 0 && value !== 1) problems.push({ node, message: `This tick box starts at ${value}.`, fix: 'A tick box is 1 when ticked and 0 when not. Write value=1 to start ticked, or leave value out.' });
      } else if (kind === 'select') {
        const list = choices(node.attributes.options);
        const fix = 'Write each choice as its words, a colon and its number, with commas between, such as options="Small: 8, Large: 12". The words can’t hold a comma.';
        if (!list) problems.push({ node, message: node.attributes.options === undefined ? 'This select has no options.' : 'This select’s options can’t be read.', fix });
        else if (list.length < 2) problems.push({ node, message: 'This select has one choice.', fix: `A choice is between two or more. ${fix}` });
        else if (startsAt(list, written) < 0) problems.push({ node, message: `This select starts at ${value}, and none of its choices has that number.`, fix: `Set value to one of ${[...new Set(list.map((option) => option.value))].join(', ')}, or leave it out to start at the first choice.` });
        else value = list[startsAt(list, written)]?.value ?? 0;
      } else {
        const min = number(node.attributes.min);
        const max = number(node.attributes.max);
        const step = number(node.attributes.step) ?? 1;
        // A slider with no limits runs from 0 to 100 in a browser, which is rarely what the page means.
        if (kind === 'range' && (min === undefined || max === undefined)) problems.push({ node, message: 'This slider has no min or no max.', fix: 'Write both ends, such as min=0 max=50.' });
        if (min !== undefined && max !== undefined && min > max) {
          problems.push({ node, message: `This input's min (${min}) is more than its max (${max}).`, fix: 'Swap them, or leave one out.' });
        } else if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
          problems.push({ node, message: `This input starts at ${value}, which is outside its ${min !== undefined && value < min ? `min (${min})` : `max (${max})`}.`, fix: 'Set value to a number the limits allow. With no value it starts at 0.' });
        }
        if (step <= 0) problems.push({ node, message: `This input's step is ${step}.`, fix: 'A step is more than 0, such as step=1 or step=0.5.' });
        // A browser counts steps from min, and marks a field that starts between two of them as wrong.
        else if (min !== undefined && value >= min && Math.abs((value - min) / step - Math.round((value - min) / step)) > 1e-9) {
          problems.push({ node, message: `This input starts at ${value}, which steps of ${step} from its min (${min}) don’t reach.`, fix: 'Set step to the smallest change that makes sense, such as step=0.5, or start at a number the steps reach.' });
        }
      }
      if (name !== undefined) start[name] = value;
    } else if (node.tag === 'calc') {
      any = true;
      const name = fresh(node, 'calc');
      const written = text(node.attributes.formula);
      if (written !== undefined) calcs.push([node, name, written]);
    } else if (node.tag === 'output') {
      any = true;
      shown.push(node);
    } else if (node.tag === 'button') {
      // A button goes somewhere, or it sets a value on this page. Never both, and never neither.
      const set = text(node.attributes.set);
      const to = text(node.attributes.to);
      const either = 'A button either goes somewhere, with href, or changes a value on this page, with set and to.';
      if (set === undefined && to === undefined) {
        if (node.attributes.href === undefined) problems.push({ node, message: `'button' needs the attribute 'href'.`, fix: `Add href="/a-page/" to the opening tag. Where the button goes. Or set and to, to change a value on this page.` });
      } else {
        any = true;
        if (node.attributes.href !== undefined) problems.push({ node, message: 'This button has href, and set or to as well.', fix: `Take one out. ${either}` });
        if (set === undefined) problems.push({ node, message: 'This button has to and no set.', fix: `Add set with the name of the input to change, such as set="step". ${either}` });
        else if (to === undefined) problems.push({ node, message: 'This button has set and no to.', fix: `Add to with the formula for the new value, such as to="${isValueName(set) ? set : 'step'} + 1" or to="0".` });
        else sets.push([node, set, to]);
      }
    }
    const condition = text(node.attributes.visible);
    if (condition !== undefined && visibleBlocks.includes(node.tag ?? '')) {
      any = true;
      visibles.push([node, condition]);
    }
  }

  const every = [...nodes.keys()];
  for (const [node, name, written] of calcs) {
    const formula = readFor(node, `The formula${name ? ` for '${name}'` : ''}`, written, problems, every);
    if (name !== undefined && formula) formulas[name] = formula;
  }
  for (const [node, condition] of visibles) {
    const formula = readFor(node, `The formula in 'visible'`, condition, problems, every);
    if (formula) conditions.push([node, formula]);
  }

  const known = [...Object.keys(start), ...Object.keys(formulas)];
  const values = known.length ? `The values on this page are ${known.join(', ')}.` : 'This page has no input and no calc yet. Add one with that name first.';
  const waits = refused.length ? ` '${refused.join("', '")}' is not one until its name is put right.` : '';
  const placed = inOrder(Object.keys(start), formulas);
  for (const { name, message, fix } of placed.problems) problems.push({ node: nodes.get(name) ?? document, message, fix });
  for (const node of shown) {
    const name = text(node.attributes.value);
    if (name !== undefined && !known.includes(name) && !refused.includes(name)) problems.push({ node, message: `'output' shows '${name}', and no value on this page has that name.`, fix: values + waits, find: `value="${name}"` });
  }
  for (const [node, formula] of conditions) {
    for (const name of formula.names) {
      if (!known.includes(name)) problems.push({ node, message: `The formula in 'visible' uses '${name}', and no value on this page has that name.`, fix: values + waits });
    }
  }
  const inputs = Object.keys(start);
  for (const [node, set, to] of sets) {
    // Only what a visitor could set by hand: a calc is worked out, so setting it would be undone at once.
    if (!inputs.includes(set) && !refused.includes(set)) {
      problems.push({
        node,
        message: Object.hasOwn(formulas, set) ? `This button sets '${set}', which a calc works out.` : `This button sets '${set}', and no input on this page has that name.`,
        fix: `${inputs.length ? `The inputs on this page are ${inputs.join(', ')}.` : 'This page has no input yet. Add one with that name first.'} A button changes an input, the way a visitor would.${waits}`,
      });
    }
    const formula = readFor(node, `The formula in 'to'`, to, problems, every);
    for (const name of formula?.names ?? []) {
      if (!known.includes(name)) problems.push({ node, message: `The formula in 'to' uses '${name}', and no value on this page has that name.`, fix: values + waits });
    }
  }

  return {
    any,
    names: every,
    answers: workAll(start, formulas, placed.order),
    steps: Object.fromEntries(Object.entries(formulas).map(([name, formula]) => [name, formula.steps])),
    order: Object.fromEntries(placed.order.map((name, at) => [name, at])),
    inputs,
    problems,
  };
}

/** A block's `visible`, as the build draws it: the steps for the browser, and whether it shows at the start. Nothing for a formula that can't be read. */
export function visibleAt(written: unknown, { answers, names }: Pick<PageSums, 'answers' | 'names'>): { steps: string; shown: boolean } | undefined {
  if (typeof written !== 'string') return undefined;
  try {
    const { steps } = read(written, names);
    return { steps, shown: shows(work(steps, answers)) };
  } catch {
    return undefined;
  }
}

/** A button's `to`, as the build draws it: the steps for the browser. Nothing for a button that sets no input of the page, or whose formula can't be read. */
export function setAt(set: unknown, to: unknown, { inputs, names }: Pick<PageSums, 'inputs' | 'names'>): string | undefined {
  if (typeof set !== 'string' || typeof to !== 'string' || !inputs.includes(set)) return undefined;
  try {
    return read(to, names).steps;
  } catch {
    return undefined;
  }
}
