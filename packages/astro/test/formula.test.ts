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
    // Rounding as a spreadsheet does it.
    ['roundup(-2.1)', -3],
    ['rounddown(-2.9)', -2],
    ['round(-2.5)', -3],
    ['round(0.4)', 0],
    // Equal to nine places, so a sum that should be equal is.
    ['0.1 + 0.2 = 0.3', 1],
    ['0.1 + 0.2 != 0.3', 0],
    ['007', 7],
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
    ['a missing value under not', 'not missing', {}],
    ['a missing value in a comparison', 'missing != 3', {}],
    ['a missing value beside or', 'missing or 1', {}],
    ['a division by zero inside a comparison', '1 / 0 > 5', {}],
    ['a division by zero inside min', 'min(1 / 0, 5)', {}],
  ])('%s gives no number, and throws nothing', (_name, text, values) => {
    expect(answer(text, values)).toBeNaN();
  });

  test('only a number counts as a value, and nothing handed in makes it throw', () => {
    const steps = read('a + b').steps;
    // Text from a field would join: '3' + '4' is '34'.
    expect(work(steps, { a: '3', b: '4' })).toBeNaN();
    for (const odd of [1n, Symbol('x'), true, null, [5], { valueOf: () => 5 }, undefined]) expect(work(steps, { a: odd, b: 1 })).toBeNaN();
    // A key every object has is not a value.
    expect(work('toString', {})).toBeNaN();
  });

  test('zero is never shown as minus zero', () => {
    expect(Object.is(answer('0 * -1'), 0)).toBe(true);
    expect(Object.is(answer('-0'), 0)).toBe(true);
  });

  test('steps that were not written by the build give no number either', () => {
    for (const written of ['+', '1 2', '1 +', '', 'constructor', '__proto__ 1 +', '1 2 3 + + +', '0x10', '1e3', '1\n']) expect(work(written, {})).toBeNaN();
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
    ['a == b', "The formula has '=='.", 2],
    ['a <> b', "The formula has '<>'.", 2],
    ['1 + not b', "'not' can't be the name of a value.", 4],
    ['ROUND(1)', "'ROUND' can't be the name of a value.", 0],
    ['1,5', "The formula has ',' where it should end or carry on with + - * /.", 1],
    ['\u{1F600} + 1', "A formula can't hold '\u{1F600}'.", 0],
    ['1 \u200B+ 1', "A formula can't hold U+200B.", 2],
  ])('%s', (text, message, at) => {
    const error = refused(text);
    expect(error.message).toBe(message);
    expect(error.at).toBe(at);
    expect(error.fix).not.toBe('');
  });

  test('the fix says what to write for the mistakes people make most', () => {
    expect(refused('1 + not b').fix).toBe('Put brackets round it: 1 + (not a).');
    expect(refused('ROUND(1)').fix).toBe('Write it in lower case: round.');
    expect(refused('round(2,5)').fix).toBe('Write round(a). A number is written with a point and never a comma: 2.5.');
    expect(refused('1,5').fix).toBe('A number is written with a point and never a comma: 2.5.');
    expect(refused('a == b').fix).toBe("Write one '=' for 'equal to'.");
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

  test('the name offered is the closest one, and never the formula’s own', () => {
    const fix = (set: string[], name: string, text: string): string | undefined => inOrder(set, { [name]: read(text) }).problems[0]?.fix;
    expect(fix(['t', 'total'], 'sum', 'total_price * 2')).toBe("Did you mean 'total'? The values here are t, total, sum.");
    expect(fix(['t'], 'sum', 'tx * 2')).toBe('The values here are t, sum.');
    expect(fix(['guest_count'], 'guestcount2', 'guestcount * 2')).toBe("Did you mean 'guest_count'? The values here are guest_count, guestcount2.");
  });

  test('a value that uses one in a circle keeps its place and has no answer', () => {
    const formulas = { a: read('b + 1'), b: read('a + 1'), c: read('a * 2'), d: read('2 * 2') };
    const { order, problems } = inOrder([], formulas);
    expect(problems).toHaveLength(1);
    expect(order).toEqual(['c', 'd']);
    const values = workAll({}, formulas, order);
    expect(values.c).toBeNaN();
    expect(values.d).toBe(4);
  });

  test('a page with more formulas than any page needs is one problem, and nothing is put in order', () => {
    const many = Object.fromEntries(Array.from({ length: 501 }, (_unused, index) => [`v${index}`, read(index ? `v${index - 1} + 1` : '1')]));
    const { order, problems } = inOrder([], many);
    expect(order).toEqual([]);
    expect(problems[0]?.message).toBe('This page has 501 formulas, and the most one page takes is 500.');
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
