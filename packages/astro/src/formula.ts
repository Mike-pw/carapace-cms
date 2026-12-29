import { isStep, work } from './formula-run.js';

/**
 * Reading a formula (SPEC.md, "Sums are one primitive, not four").
 *
 * A formula is written the way a spreadsheet cell is: `guests * (hours + 1)`. It holds numbers, the
 * four operations, brackets, comparisons, `and`, `or`, `not`, five functions and the names of other
 * values. This file reads one at build, says what is wrong with it in words an agent can act on, and
 * writes it as the steps `formula-run.ts` works out. Nothing here runs in a browser.
 */

/** A formula that can't be read, with where in it the trouble is and what to write. */
export class FormulaError extends Error {
  constructor(
    message: string,
    /** What to do about it, as a check's fix line. */
    readonly fix: string,
    /** How many characters into the formula the trouble starts. */
    readonly at: number,
  ) {
    super(message);
  }
}

/** A formula as the build keeps it. */
export interface Formula {
  /** The steps, for `work`: `guests hours 1 + *`. This is what goes into the page. */
  steps: string;
  /** The values it names, each once, in the order they first appear. */
  names: readonly string[];
}

/** The functions, and how many values each takes. */
const functions: Readonly<Record<string, number>> = { round: 1, roundup: 1, rounddown: 1, min: 2, max: 2 };
const words = ['and', 'or', 'not', ...Object.keys(functions)];
/**
 * The two that take a list. `total(basket)` adds every value on the page whose name starts `basket_`, and
 * `count(basket)` is how many of them are not 0. Neither is a word a value can't be named: `total` alone is a name.
 */
const lists = ['total', 'count'];
const everyFunction = [...Object.keys(functions), ...lists].join(', ');

/** The values of a list, by its name: every one whose name is the list's, a `_` and something more. */
export const listed = (list: string, values: readonly string[]): string[] => values.filter((name) => name.startsWith(`${list}_`) && name.length > list.length + 1);

/** A value's name: a lower-case letter, then letters, digits or `_`. No `-`, which is "minus" here. */
export const valueName = /^[a-z][a-z0-9_]*$/;

/** True for a name a value can have: the right shape, and not a word a formula already uses. */
export const isValueName = (name: string): boolean => valueName.test(name) && !words.includes(name);

/** Longer than this and it is no longer a sum someone can read. It also bounds the work a formula can ask for. */
export const longestFormula = 200;
/** Brackets inside brackets, at most. */
const deepest = 20;

type Token = { kind: 'number' | 'name' | 'sign'; text: string; at: number };

function tokens(text: string): Token[] {
  const found: Token[] = [];
  const part = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|!=|[-+*/()<>=,]))/y;
  let at = 0;
  while (at < text.length) {
    part.lastIndex = at;
    const match = part.exec(text);
    if (!match) {
      if (text.slice(at).trim() === '') break;
      const start = at + (text.slice(at).length - text.slice(at).trimStart().length);
      // A whole character, never half of one, and one that can't be seen by its number.
      const [char = ''] = Array.from(text.slice(start));
      const shown = /^[\p{C}\p{Z}]$/u.test(char) ? `U+${(char.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')}` : `'${char}'`;
      throw new FormulaError(
        `A formula can't hold ${shown}.`,
        char === '.'
          ? 'Write a number with digits and one point, such as 2.5, with a digit on both sides of the point.'
          : 'Use numbers, + - * /, brackets, = != < <= > >=, and, or, not, round, roundup, rounddown, min, max, total, count and the names of other values.',
        start,
      );
    }
    const [whole, number, name, sign] = match;
    const start = at + whole.length - (number ?? name ?? sign ?? '').length;
    found.push(number !== undefined ? { kind: 'number', text: number, at: start } : name !== undefined ? { kind: 'name', text: name, at: start } : { kind: 'sign', text: sign as string, at: start });
    at += whole.length;
  }
  return found;
}

/**
 * Reads a formula and gives back its steps and the values it names. It throws a `FormulaError` for
 * one that can't be read. Whether the values it names are there is `inOrder`'s to say, since that
 * takes every formula on the page.
 *
 * `values` is every value on the page, for `total` and `count`: the build writes a list out as the
 * steps that add its values, so the browser's half never learns what a list is.
 */
export function read(text: string, values: readonly string[] = []): Formula {
  if (text.trim() === '') throw new FormulaError('The formula is empty.', 'Write a sum, such as guests * 2.', 0);
  if (text.length > longestFormula) {
    throw new FormulaError(
      `The formula is ${text.length} characters, and the longest one read is ${longestFormula}.`,
      'Split it: give a part of it a name of its own, and use that name here.',
      longestFormula,
    );
  }
  const list = tokens(text);
  const steps: string[] = [];
  const names: string[] = [];
  let next = 0;
  let depth = 0;

  const peek = (): Token | undefined => list[next];
  const sign = (...texts: string[]): Token | undefined => {
    const token = peek();
    return token && token.kind !== 'number' && texts.includes(token.text) ? list[next++] : undefined;
  };
  const end = (): number => text.length;
  const need = (what: string, after: Token | undefined): never => {
    const token = peek();
    throw new FormulaError(
      token ? `The formula has '${token.text}' where ${what} should be.` : `The formula stops where ${what} should be.`,
      after ? `Look at what follows '${after.text}'.` : 'Write a sum, such as guests * 2.',
      token?.at ?? end(),
    );
  };

  // Each level takes the one below it, so * binds before +, and + before a comparison.
  const either = (): void => {
    both();
    while (sign('or')) {
      both();
      steps.push('or');
    }
  };
  const both = (): void => {
    opposite();
    while (sign('and')) {
      opposite();
      steps.push('and');
    }
  };
  const opposite = (): void => {
    if (sign('not')) {
      opposite();
      steps.push('not');
    } else compared();
  };
  const compared = (): void => {
    added();
    const how = sign('=', '!=', '<', '<=', '>', '>=');
    if (!how) return;
    added();
    steps.push(how.text);
    const again = sign('=', '!=', '<', '<=', '>', '>=');
    if (again) {
      throw new FormulaError(
        `The formula compares twice in a row, at '${again.text}'.`,
        "Join two comparisons with 'and': a < b and b < c.",
        again.at,
      );
    }
  };
  const added = (): void => {
    multiplied();
    for (let how = sign('+', '-'); how; how = sign('+', '-')) {
      multiplied();
      steps.push(how.text);
    }
  };
  const multiplied = (): void => {
    signed();
    for (let how = sign('*', '/'); how; how = sign('*', '/')) {
      signed();
      steps.push(how.text);
    }
  };
  const signed = (): void => {
    if (sign('-')) {
      signed();
      steps.push('~');
    } else one();
  };
  const one = (): void => {
    const token = peek();
    if (!token) return need('a number or a name', list[next - 1]);
    const before = list[next - 1];
    if (token.kind === 'sign' && before?.kind === 'sign' && before.at + before.text.length === token.at) {
      if (before.text === '=' && token.text === '=') throw new FormulaError("The formula has '=='.", "Write one '=' for 'equal to'.", before.at);
      if (before.text === '<' && token.text === '>') throw new FormulaError("The formula has '<>'.", "Write '!=' for 'not equal to'.", before.at);
    }
    if (token.kind === 'number') {
      next++;
      steps.push(token.text);
      return;
    }
    if (token.text === '(') {
      next++;
      if (++depth > deepest) {
        throw new FormulaError(`The formula has brackets more than ${deepest} deep.`, 'Give the inner part a name of its own, and use that name here.', token.at);
      }
      either();
      depth--;
      if (!sign(')')) need("')'", token);
      return;
    }
    if (token.kind === 'name' && lists.includes(token.text) && list[next + 1]?.text === '(') {
      next += 2;
      const named = peek();
      const example = `Write ${token.text}(basket), and name each value in the list basket_ and then its own word: basket_bread, basket_milk.`;
      if (!named || named.kind !== 'name' || !valueName.test(named.text) || list[next + 1]?.text !== ')') {
        throw new FormulaError(`${token.text} takes the name of a list, and nothing else.`, example, named?.at ?? end());
      }
      next += 2;
      const members = listed(named.text, values);
      if (members.length === 0) {
        throw new FormulaError(`${token.text}(${named.text}) is over every value whose name starts '${named.text}_', and this page has none.`, example, named.at);
      }
      members.forEach((member, at) => {
        if (!names.includes(member)) names.push(member);
        steps.push(member);
        if (token.text === 'count') steps.push('0', '!=');
        if (at > 0) steps.push('+');
      });
      return;
    }
    if (token.kind === 'name') {
      next++;
      const takes = functions[token.text];
      if (takes !== undefined && Object.hasOwn(functions, token.text)) {
        const open = sign('(');
        if (!open) need(`'(' after ${token.text}`, token);
        if (++depth > deepest) {
          throw new FormulaError(`The formula has brackets more than ${deepest} deep.`, 'Give the inner part a name of its own, and use that name here.', token.at);
        }
        either();
        let given = 1;
        while (sign(',')) {
          either();
          given++;
        }
        depth--;
        if (given !== takes) {
          throw new FormulaError(
            `${token.text} takes ${takes === 1 ? 'one value' : `${takes} values`}, and this one has ${given}.`,
            takes === 1
              ? `Write ${token.text}(a). A number is written with a point and never a comma: 2.5.`
              : `Write ${token.text}(a, b). For three, put one inside another: ${token.text}(a, ${token.text}(b, c)).`,
            token.at,
          );
        }
        if (!sign(')')) need("')'", token);
        steps.push(token.text);
        return;
      }
      if (!isValueName(token.text)) {
        throw new FormulaError(
          `'${token.text}' can't be the name of a value.`,
          token.text === 'not'
            ? 'Put brackets round it: 1 + (not a).'
            : words.includes(token.text)
              ? `'${token.text}' is a word formulas use. Put a value on each side of it.`
              : words.includes(token.text.toLowerCase())
                ? `Write it in lower case: ${token.text.toLowerCase()}.`
                : 'A name starts with a lower-case letter, then lower-case letters, digits or _: guest_count.',
          token.at,
        );
      }
      if (!names.includes(token.text)) names.push(token.text);
      steps.push(token.text);
      return;
    }
    return need('a number or a name', list[next - 1]);
  };

  either();
  const left = peek();
  if (left) {
    const before = list[next - 1];
    if (left.text === '(' && before?.kind === 'name') {
      throw new FormulaError(`'${before.text}' is not a function a formula has.`, `The functions are ${everyFunction}. Anything else is written out with + - * / and comparisons.`, before.at);
    }
    throw new FormulaError(
      `The formula has '${left.text}' where it should end or carry on with + - * /.`,
      left.text === ')'
        ? "Take the ')' out, or put its '(' in."
        : left.text === ','
          ? 'A number is written with a point and never a comma: 2.5.'
          : left.kind === 'sign'
            ? `Look at what comes before '${left.text}'.`
            : `Put + - * / or a comparison before '${left.text}'.`,
      left.at,
    );
  }
  // What `work` reads must be what was written: a step is never mistaken for a name or the other way round.
  if (steps.some((step) => step.includes(' ')) || names.some(isStep)) throw new FormulaError('The formula could not be written out.', 'Tell the people who make Carapace.', 0);
  return { steps: steps.join(' '), names };
}

/** More than this on one page is a mistake, and it bounds the work of putting them in order. */
export const mostFormulas = 500;

/** What is wrong among a page's formulas when each reads well alone. */
export interface OrderProblem {
  /** The value whose formula has the trouble. */
  name: string;
  message: string;
  fix: string;
}

/**
 * The order to work a page's formulas out in, so each comes after the values it uses.
 *
 * `set` holds the names a visitor or the page sets directly: a number field, a toggle. `formulas`
 * holds the worked-out values, by name. A formula that names a value nobody has, or one that needs
 * its own answer to get its answer, is a problem and not an order. A value that only uses one in a
 * circle keeps its place, and comes out with no answer.
 */
export function inOrder(set: readonly string[], formulas: Readonly<Record<string, Formula>>): { order: string[]; problems: OrderProblem[] } {
  const problems: OrderProblem[] = [];
  const known = [...set, ...Object.keys(formulas)];
  if (Object.keys(formulas).length > mostFormulas) {
    return { order: [], problems: [{ name: Object.keys(formulas)[mostFormulas] as string, message: `This page has ${Object.keys(formulas).length} formulas, and the most one page takes is ${mostFormulas}.`, fix: 'Split the page.' }] };
  }
  for (const name of Object.keys(formulas)) {
    if (set.includes(name)) {
      problems.push({ name, message: `'${name}' is set by the visitor and worked out by a formula.`, fix: 'Give one of the two another name.' });
    }
    for (const used of (formulas[name] as Formula).names) {
      if (known.includes(used)) continue;
      // The closest other name: the same but for a `_`, or else the longest one that starts the same way.
      const others = known.filter((other) => other !== name);
      const near =
        others.find((other) => other.replaceAll('_', '') === used.replaceAll('_', '')) ??
        others
          .filter((other) => Math.min(other.length, used.length) >= 3 && (other.startsWith(used) || used.startsWith(other)))
          .sort((a, b) => b.length - a.length)[0];
      problems.push({
        name,
        message: `The formula for '${name}' uses '${used}', and no value on this page has that name.`,
        fix: near ? `Did you mean '${near}'? The values here are ${known.join(', ')}.` : known.length ? `The values here are ${known.join(', ')}.` : 'Add a value with that name first.',
      });
    }
  }
  const order: string[] = [];
  const state = new Map<string, 'going' | 'done'>();
  const circled = new Set<string>();
  const visit = (name: string, path: string[]): void => {
    if (state.get(name) === 'done' || !Object.hasOwn(formulas, name)) return;
    if (state.get(name) === 'going') {
      const circle = [...path.slice(path.indexOf(name)), name];
      if (!circle.some((one) => circled.has(one))) {
        problems.push({
          name,
          message: `These formulas go round in a circle: ${circle.join(' needs ')}.`,
          fix: 'One of them has to be worked out from values that don’t need it.',
        });
      }
      for (const one of circle) circled.add(one);
      return;
    }
    state.set(name, 'going');
    for (const used of (formulas[name] as Formula).names) visit(used, [...path, name]);
    state.set(name, 'done');
    order.push(name);
  };
  for (const name of Object.keys(formulas)) visit(name, []);
  return { order: order.filter((name) => !circled.has(name)), problems };
}

/**
 * Every worked-out value on a page, from the values it starts with. This is the answer the build
 * writes into the page, so a visitor with scripts off sees a real number.
 */
export function workAll(start: Readonly<Record<string, number>>, formulas: Readonly<Record<string, Formula>>, order: readonly string[]): Record<string, number> {
  const values: Record<string, number> = Object.assign(Object.create(null) as Record<string, number>, start);
  for (const name of order) values[name] = work((formulas[name] as Formula).steps, values);
  return values;
}
