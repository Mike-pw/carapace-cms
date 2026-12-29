import { describe, expect, test } from 'vitest';
import { FormulaError, inOrder, isValueName, longestFormula, read, workAll } from '../src/formula.js';
import { work } from '../src/formula-run.js';

/** Sums (step 19, last part): a formula is read at build, checked, and worked out by a small stack and never by eval. */

const answer = (text: string, values: Record<string, number> = {}): number => work(read(text).steps, values);
const refused = (text: string): FormulaError => {
  try {
    read(text);
  } catch (error) {
    if (error instanceof FormulaError) return error;
    throw error;
  }
  throw new Error(`'${text}' was read, and it should have been refused.`);
};

describe('a formula is read the way a spreadsheet reads one', () => {
  test.each([
    ['1 + 2', 3],
    ['2 + 3 * 4', 14],
    ['(2 + 3) * 4', 20],
    ['10 - 4 - 3', 3],
    ['24 / 4 / 2', 3],
    ['-3 + 5', 2],
    ['2 * -3', -6],
    ['--4', 4],
    ['2.5 * 2', 5],
    ['round(2.5)', 3],
    ['round(2.4)', 2],
    ['roundup(2.1)', 3],
    ['rounddown(2.9)', 2],
    ['min(3, 7)', 3],
    ['max(3, 7)', 7],
    ['max(1, max(5, 2))', 5],
    ['3 > 2', 1],
    ['3 < 2', 0],
    ['2 = 2', 1],
    ['2 != 2', 0],
    ['2 <= 2', 1],
    ['3 >= 4', 0],
    ['1 + 1 = 2', 1],
    ['3 > 2 and 2 > 1', 1],
    ['3 > 2 and 2 > 5', 0],
    ['0 or 4', 1],
    ['not 0', 1],
    ['not 3 > 2', 0],
    ['1 or 0 and 0', 1],
    ['(3 > 2) * 10', 10],
  ])('%s is %d', (text, expected) => {
    expect(answer(text)).toBe(expected);
  });

  test('the names of other values stand for their numbers', () => {
    expect(answer('guests * (hours + 1)', { guests: 12, hours: 3 })).toBe(48);
    expect(read('guests * (hours + 1)')).toEqual({ steps: 'guests hours 1 + *', names: ['guests', 'hours'] });
    // Each name once, in the order it first appears.
    expect(read('a + b + a').names).toEqual(['a', 'b']);
  });

  test('the first test’s party planner: three things set, four worked out', () => {
    const formulas = {
      pizzas: read('roundup(guests * 3 / 8)'),
      drinks: read('guests * hours'),
      cost: read('pizzas * 14 + drinks * 2'),
      each: read('round(cost / guests)'),
    };
    const { order, problems } = inOrder(['guests', 'hours', 'budget'], formulas);
    expect(problems).toEqual([]);
    expect(order.indexOf('cost')).toBeGreaterThan(order.indexOf('pizzas'));
    expect(order.indexOf('each')).toBeGreaterThan(order.indexOf('cost'));
    expect(workAll({ guests: 10, hours: 3, budget: 200 }, formulas, order)).toMatchObject({ pizzas: 4, drinks: 30, cost: 116, each: 12 });
  });
});

describe('a formula with no answer', () => {
  test.each([
    ['a division by zero', '1 / 0', {}],
    ['a value that isn’t there', 'guests * 2', {}],
    ['a value that isn’t a number', 'guests * 2', { guests: NaN }],
  ])('%s gives no number, and throws nothing', (_name, text, values) => {
    expect(answer(text, values)).toBeNaN();
  });

  test('steps that were not written by the build give no number either', () => {
    for (const written of ['+', '1 2', '1 +', '', 'constructor', '__proto__ 1 +', '1 2 3 + + +']) expect(work(written, {})).toBeNaN();
  });
});

describe('a formula that can’t be read says what is wrong and what to write', () => {
  test.each([
    ['', 'The formula is empty.', 0],
    ['2 +', 'The formula stops where a number or a name should be.', 3],
    ['2 * * 3', "The formula has '*' where a number or a name should be.", 4],
    ['(2 + 3', "The formula stops where ')' should be.", 6],
    ['2 + 3)', "The formula has ')' where it should end or carry on with + - * /.", 5],
    ['2 3', "The formula has '3' where it should end or carry on with + - * /.", 2],
    ['a < b < c', "The formula compares twice in a row, at '<'.", 6],
    ['min(1)', 'min takes 2 values, and this one has 1.', 0],
    ['round(1, 2)', 'round takes one value, and this one has 2.', 0],
    ['round 2', "The formula has '2' where '(' after round should be.", 6],
    ['Guests * 2', "'Guests' can't be the name of a value.", 0],
    ['2 & 3', "A formula can't hold '&'.", 2],
    ['2 ^ 3', "A formula can't hold '^'.", 2],
    ['.5 + 1', "A formula can't hold '.'.", 0],
    ['"a" + 1', `A formula can't hold '"'.`, 0],
    ['a; b', "A formula can't hold ';'.", 1],
    ['and 2', "'and' can't be the name of a value.", 0],
  ])('%s', (text, message, at) => {
    const error = refused(text);
    expect(error.message).toBe(message);
    expect(error.at).toBe(at);
    expect(error.fix).not.toBe('');
  });

  test('nothing that could reach the page is read: no call, no member, no string, no assignment', () => {
    for (const text of ['alert(1)', 'window.location', 'a.b', 'a[0]', "'x'", 'a = b = c', 'x => x', 'a ? b : c', 'a ** b', 'a % b', '`x`', 'new Date', 'a, b']) {
      expect(() => read(text), text).toThrow(FormulaError);
    }
  });

  test('a long one is refused before it is read, and so is one with brackets too deep', () => {
    expect(refused(`1${' + 1'.repeat(60)}`).message).toBe(`The formula is 241 characters, and the longest one read is ${longestFormula}.`);
    expect(refused(`${'('.repeat(21)}1${')'.repeat(21)}`).message).toBe('The formula has brackets more than 20 deep.');
    expect(answer(`${'('.repeat(20)}1${')'.repeat(20)}`)).toBe(1);
  });

  test('a name is lower-case letters, digits and _, and never a word a formula uses', () => {
    expect(['guests', 'guest_count', 'x2'].every(isValueName)).toBe(true);
    expect(['Guests', '2x', 'guest-count', '_x', 'min', 'and', '', 'a b'].some(isValueName)).toBe(false);
  });
});

describe('the formulas of one page, taken together', () => {
  test('a name nobody has is a problem, with the names there are', () => {
    const { problems } = inOrder(['guests'], { total: read('guest * 2') });
    expect(problems).toEqual([
      { name: 'total', message: "The formula for 'total' uses 'guest', and no value on this page has that name.", fix: "Did you mean 'guests'? The values here are guests, total." },
    ]);
  });

  test('a circle is one problem that names the whole circle, and its values are left out of the order', () => {
    const { order, problems } = inOrder([], { a: read('b + 1'), b: read('c + 1'), c: read('a + 1'), d: read('2 * 2') });
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toBe('These formulas go round in a circle: a needs b needs c needs a.');
    expect(order).toEqual(['d']);
  });

  test('a formula that needs itself is a circle of one', () => {
    expect(inOrder([], { a: read('a + 1') }).problems[0]?.message).toBe('These formulas go round in a circle: a needs a.');
  });

  test('one name can’t be both set and worked out', () => {
    expect(inOrder(['total'], { total: read('2 * 2') }).problems[0]?.message).toBe("'total' is set by the visitor and worked out by a formula.");
  });
});
