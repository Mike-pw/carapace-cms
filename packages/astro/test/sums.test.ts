import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import Markdoc, { type Config } from '@markdoc/markdoc';
import { describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { watchFilters } from '../src/filter-list.js';
import carapaceMarkdoc from '../src/markdoc/index.js';
import { toMarkdown } from '../src/markdown.js';
import { registry } from '../src/registry/index.js';
import { settingsFrom } from '../src/settings.js';
import { held, noAnswer, say, shows, watchSums } from '../src/sums-run.js';
import { pageSums, visibleAt } from '../src/sums.js';

/**
 * Sums in a page (step 19, fifth part, second half): `input` sets a value, `calc` works one out,
 * `output` shows one in a sentence, and `visible` shows a block while a formula is true.
 */

const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds a sum, to read what the check says about it and what the build draws.\n---\n\n# A page\n\n${body}\n`;
const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
const found = (body: string) => checkPage(page(body), 'content/index.mdoc', settingsFrom(), there).filter(({ level }) => level === 'error');
const said = (body: string): string[] => found(body).map(({ message }) => message);

/** The first test's party planner: three values set, four worked out. */
const party = `{% input name="guests" label="Guests" value=10 min=1 /%}

{% input name="hours" label="Hours" value=3 /%}

{% calc name="cost" formula="pizzas * 14 + drinks * 2" /%}

{% calc name="pizzas" formula="roundup(guests * 3 / 8)" /%}

{% calc name="drinks" formula="guests * hours" /%}

{% calc name="each" formula="round(cost / guests)" /%}

You need {% output value="pizzas" /%} pizzas and {% output value="drinks" /%} drinks. That is {% output value="cost" /%} dollars, or {% output value="each" /%} each.

{% callout visible="guests > 20" %}
Order a day ahead for a party this size.
{% /callout %}

{% section visible="guests <= 20" %}
A party this size needs no notice.
{% /section %}`;

describe('a page’s sums, read at build', () => {
  test('the party planner has its answers, whatever order the formulas are written in', () => {
    const sums = pageSums(Markdoc.parse(party));
    expect(sums.problems).toEqual([]);
    expect(sums.any).toBe(true);
    expect({ ...sums.answers }).toEqual({ guests: 10, hours: 3, pizzas: 4, drinks: 30, cost: 116, each: 12 });
    expect(sums.steps.pizzas).toBe('guests 3 * 8 / roundup');
    // `cost` is written first and worked out after the two it uses.
    expect(sums.order.cost).toBeGreaterThan(sums.order.pizzas as number);
    expect(sums.order.cost).toBeGreaterThan(sums.order.drinks as number);
  });

  test('a page with none of the four has nothing', () => {
    const sums = pageSums(Markdoc.parse('Just words.\n\n{% callout %}\nA note.\n{% /callout %}'));
    expect(sums.any).toBe(false);
    expect(sums.problems).toEqual([]);
  });

  test('visible is worked out from the starting values', () => {
    const { answers } = pageSums(Markdoc.parse(party));
    expect(visibleAt('guests > 20', answers)).toEqual({ steps: 'guests 20 >', shown: false });
    expect(visibleAt('guests <= 20', answers)?.shown).toBe(true);
    // No answer hides the block, and so does a formula that can't be read.
    expect(visibleAt('guests / 0', answers)?.shown).toBe(false);
    expect(visibleAt('guests >', answers)).toBeUndefined();
    expect(visibleAt(undefined, answers)).toBeUndefined();
  });
});

describe('sums, in the check', () => {
  test('the party planner passes', () => {
    expect(said(party)).toEqual([]);
  });

  test.each([
    ['a name with a capital', '{% input name="Guests" label="Guests" /%}', '‘Guests’ can’t be the name of a value.'.replace(/‘|’(?= )/g, "'")],
    ['a name that is a formula’s word', '{% calc name="round" formula="1" /%}', "'round' can’t be the name of a value."],
    ['two inputs with one name', '{% input name="a" label="A" /%}\n\n{% input name="a" label="B" /%}', "Two values on this page are named 'a'."],
    ['an input and a calc with one name', '{% input name="a" label="A" /%}\n\n{% calc name="a" formula="1" /%}', "Two values on this page are named 'a'."],
    ['min over max', '{% input name="a" label="A" value=5 min=9 max=2 /%}', "This input's min (9) is more than its max (2)."],
    ['a start under the min', '{% input name="a" label="A" min=1 /%}', 'This input starts at 0, which is outside its min (1).'],
    ['a start over the max', '{% input name="a" label="A" value=9 max=5 /%}', 'This input starts at 9, which is outside its max (5).'],
    ['a step of nothing', '{% input name="a" label="A" step=0 /%}', "This input's step is 0."],
    ['a formula that stops short', '{% calc name="a" formula="2 *" /%}', "The formula for 'a': The formula stops where a number or a name should be."],
    ['a formula that uses a name nobody has', '{% input name="guests" label="Guests" /%}\n\n{% calc name="a" formula="guest * 2" /%}', "The formula for 'a' uses 'guest', and no value on this page has that name."],
    ['a circle', '{% calc name="a" formula="b + 1" /%}\n\n{% calc name="b" formula="a + 1" /%}', 'These formulas go round in a circle: a needs b needs a.'],
    ['an output of a name nobody has', '{% calc name="total" formula="4" /%}\n\nIt is {% output value="totl" /%}.', "'output' shows 'totl', and no value on this page has that name."],
    ['visible with a name nobody has', '{% callout visible="guests > 2" %}\nA note.\n{% /callout %}', "The formula in 'visible' uses 'guests', and no value on this page has that name."],
    ['visible that can’t be read', '{% input name="a" label="A" /%}\n\n{% card visible="a ==" %}\nA card.\n{% /card %}', "The formula in 'visible': The formula has '=='."],
  ])('%s is a problem', (_name, body, message) => {
    expect(said(body)).toEqual([message]);
  });

  test('a problem is on its own line, with a fix, and an output in a sentence is found by its text', () => {
    const [problem] = found('{% calc name="total" formula="4" /%}\n\nSome words.\n\nIt is {% output value="totl" /%}.');
    expect(problem?.line).toBe(12);
    expect(problem?.fix).toBe('The values on this page are total.');
  });

  test('visible goes on a section, a card and a callout, and nowhere else', () => {
    const all = said('{% input name="a" label="A" /%}\n\n{% grid visible="a > 1" %}\nWords.\n{% /grid %}');
    expect(all).toHaveLength(1);
    expect(all[0]).toContain('visible');
  });

  test('each output in a paragraph of several lines is reported on its own line', () => {
    const lines = found('{% calc name="t" formula="4" /%}\n\nIt is {% output value="t" /%},\nnot {% output value="nope" /%},\nnor {% output value="nix" /%}.').map(({ line }) => line);
    expect(lines).toEqual([11, 12]);
  });

  test('an input needs a label with words in it', () => {
    expect(said('{% input name="a" label="  " /%}')).toEqual(['This input has no label.']);
  });

  test('a start the steps don’t reach from min is refused, and one with no min is fine', () => {
    expect(said('{% input name="a" label="A" value=2.5 min=0 /%}')).toEqual(['This input starts at 2.5, which steps of 1 from its min (0) don’t reach.']);
    expect(said('{% input name="a" label="A" value=2.5 min=0 step=0.5 /%}')).toEqual([]);
    expect(said('{% input name="a" label="A" value=0.3 min=0 step=0.1 /%}')).toEqual([]);
    expect(said('{% input name="a" label="A" value=2.5 /%}')).toEqual([]);
  });

  test('a name that was refused is not reported again by the output that shows it', () => {
    const all = found('{% input name="guest-count" label="Guests" /%}\n\nThere are {% output value="guest-count" /%}.\n\n{% callout visible="guests > 1" %}\nWords.\n{% /callout %}');
    expect(all.map(({ message }) => message)).toEqual(['\'guest-count\' can’t be the name of a value.', 'The formula in \'visible\' uses \'guests\', and no value on this page has that name.']);
    expect(all[1]?.fix).toContain('\'guest-count\' is not one until its name is put right.');
  });

  test('a function a formula doesn’t have is named', () => {
    expect(said('{% input name="a" label="A" /%}\n\n{% calc name="b" formula="sum(a, 2)" /%}')).toEqual(['The formula for \'b\': \'sum\' is not a function a formula has.']);
  });

  test('output goes in a sentence, and input and calc on lines of their own', () => {
    expect(said('{% calc name="a" formula="1" /%}\n\nThere are {% output value="a" /%} of them.')).toEqual([]);
  });
});

describe('sums, in the Markdown copy', () => {
  test('the copy reads as the page does with no script', () => {
    const copy = toMarkdown(page(party), registry);
    expect(copy).toContain('Guests: 10');
    expect(copy).toContain('You need 4 pizzas and 30 drinks. That is 116 dollars, or 12 each.');
    expect(copy).toContain('A party this size needs no notice.');
    expect(copy).not.toContain('Order a day ahead');
    expect(copy).not.toContain('roundup');
  });

  test('an input with no value starts at 0 in the copy too', () => {
    expect(toMarkdown(page('{% input name="a" label="A" /%}'), registry)).toContain('A: 0');
  });

  test('an answer too small to show is 0, and never -0', () => {
    expect([say(-0.004, 'number', 'en'), say(-0.0004, 'percent', 'en'), say(-0.006, 'number', 'en'), say(-0.0006, 'percent', 'en')]).toEqual(['0', '0%', '-0.01', '-0.1%']);
  });

  test('a number is written the site’s way', () => {
    const body = '{% calc name="a" formula="1234.5" /%}\n\nIt is {% output value="a" /%}.';
    expect(toMarkdown(page(body), registry)).toContain('It is 1,234.5.');
    expect(toMarkdown(page(body), registry, { forms: {}, lang: 'de' })).toContain('It is 1.234,5.');
  });
});

describe('how a number is said', () => {
  test.each([
    [4, 'number', 'en', '4'],
    [1234.567, 'number', 'en', '1,234.57'],
    [1234.5, 'number', 'de', '1.234,5'],
    [0.25, 'percent', 'en', '25%'],
    [0.1 + 0.2, 'number', 'en', '0.3'],
    [Number.NaN, 'number', 'en', noAnswer],
    [Number.POSITIVE_INFINITY, 'number', 'en', noAnswer],
    [7, 'number', 'not a language', '7'],
    [7, 'number', '', '7'],
  ])('%s as %s in %s is %s', (value, format, lang, expected) => {
    expect(say(value, format, lang)).toBe(expected);
  });

  test('what a field holds is a number inside its limits, or no answer', () => {
    expect(held('12')).toBe(12);
    expect(held(' 2.5 ')).toBe(2.5);
    expect(held('0', 1, 9)).toBe(1);
    expect(held('40', 1, 9)).toBe(9);
    expect(held('')).toBeNaN();
    expect(held('abc')).toBeNaN();
    expect(held('1e999')).toBeNaN();
  });

  test('a block shows for any answer but 0 and no answer', () => {
    expect([shows(1), shows(-2), shows(0), shows(Number.NaN)]).toEqual([true, true, false, false]);
  });
});

describe('sums in the browser', () => {
  const html = `<html lang="en"><body>
<p class="input"><label>Guests <input type="number" value="10" min="1" max="50" data-sum="guests" disabled></label></p>
<template data-calc="cost" data-steps="pizzas 14 *" data-order="1"></template>
<template data-calc="pizzas" data-steps="guests 3 * 8 / roundup" data-order="0"></template>
<p>You need <output data-value="pizzas" data-format="number">4</output> pizzas, <output data-value="cost" data-format="number">56</output> dollars.</p>
<div class="callout" data-visible="guests 20 >" hidden>Order a day ahead.</div>
</body></html>`;
  const open = () => {
    const { window } = new JSDOM(html);
    const field = window.document.querySelector('input') as HTMLInputElement;
    const outputs = [...window.document.querySelectorAll('output')].map((each) => each as HTMLElement);
    const callout = window.document.querySelector('.callout') as HTMLElement;
    const type = (value: string): void => {
      field.value = value;
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    };
    return { window, field, outputs, callout, type };
  };

  test('the field is turned on, and the build’s answers are left as they are', () => {
    const { window, field, outputs, callout } = open();
    expect(field.disabled).toBe(true);
    watchSums(window.document);
    expect(field.disabled).toBe(false);
    expect(outputs.map((each) => each.textContent)).toEqual(['4', '56']);
    expect(callout.hidden).toBe(true);
  });

  test('a change works every formula out again, in the build’s order', () => {
    const { window, outputs, callout, type } = open();
    watchSums(window.document);
    type('24');
    expect(outputs.map((each) => each.textContent)).toEqual(['9', '126']);
    expect(callout.hidden).toBe(false);
    type('8');
    expect(outputs.map((each) => each.textContent)).toEqual(['3', '42']);
    expect(callout.hidden).toBe(true);
  });

  test('a number outside the limits is worked out at the limit, and nothing typed is no answer', () => {
    const { window, outputs, callout, type } = open();
    watchSums(window.document);
    type('900');
    expect(outputs.map((each) => each.textContent)).toEqual(['19', '266']);
    type('');
    expect(outputs.map((each) => each.textContent)).toEqual([noAnswer, noAnswer]);
    expect(callout.hidden).toBe(true);
  });

  test('a value the browser brought back is worked out at once', () => {
    const { window, field, outputs } = open();
    field.value = '16';
    watchSums(window.document);
    expect(outputs.map((each) => each.textContent)).toEqual(['6', '84']);
  });

  test('a page with no field is left alone', () => {
    const { window } = new JSDOM('<html lang="en"><body><template data-calc="a" data-steps="2 3 *" data-order="0"></template><p><output data-value="a" data-format="number">6</output></p></body></html>');
    watchSums(window.document);
    expect(window.document.querySelector('output')?.textContent).toBe('6');
  });

  test('a name that is on every object is only a value when the page has it', () => {
    // The values sit on an object with nothing behind it, so a field can even be named after what every object has.
    const { window } = new JSDOM('<html lang="en"><body><input type="number" value="1" data-sum="__proto__"><p><output data-value="constructor" data-format="number">x</output> <output data-value="__proto__" data-format="number">x</output></p></body></html>');
    const field = window.document.querySelector('input') as HTMLInputElement;
    watchSums(window.document);
    field.value = '2';
    field.dispatchEvent(new window.Event('input'));
    expect([...window.document.querySelectorAll('output')].map((each) => each.textContent)).toEqual([noAnswer, '2']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test('a block that comes into the page is read out, once, in a line nobody sees', () => {
    const { window, type } = open();
    watchSums(window.document);
    expect(window.document.querySelector('[role=status]')).toBeNull();
    type('24');
    const status = window.document.querySelector('[role=status]') as HTMLElement;
    expect(status.className).toBe('sums-status');
    expect(status.textContent).toBe('Order a day ahead.');
    type('8');
    expect(window.document.querySelectorAll('[role=status]')).toHaveLength(1);
  });

  test('a formula with no place in the order is not worked out', () => {
    const { window } = new JSDOM(`<html lang="en"><body><input type="number" value="1" data-sum="n">
<template data-calc="x" data-steps="y 1 +" data-order="1"></template>
<template data-calc="a" data-steps="n 1 +"></template>
<template data-calc="y" data-steps="n 1 +" data-order="0"></template>
<p><output data-value="x" data-format="number">3</output> <output data-value="a" data-format="number">–</output></p></body></html>`);
    const field = window.document.querySelector('input') as HTMLInputElement;
    watchSums(window.document);
    field.value = '5';
    field.dispatchEvent(new window.Event('input'));
    expect([...window.document.querySelectorAll('output')].map((each) => each.textContent)).toEqual(['7', noAnswer]);
  });

  test('the script holds no word of its own', () => {
    const code = readFileSync(new URL('../src/sums-run.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const strings = [...code.matchAll(/'([^']*)'|`([^`]*)`/g)].map((each) => each[1] ?? each[2] ?? '');
    expect(strings.filter((value) => /[a-z] [a-z]/i.test(value))).toEqual([]);
  });
});

describe('sums beside the rest of a page', () => {
  test('a search box and the sums each hide a card their own way', () => {
    const { window } = new JSDOM(`<html lang="en"><body><input type="number" value="10" data-sum="guests" disabled>
<div class="filter" hidden data-some="{n} of {total}" data-none="None"><label>Find <input class="filter-input" type="search"></label><p class="filter-count" role="status"></p></div>
<div class="grid"><div class="card" data-visible="guests 20 >" hidden>Big party</div><div class="card" data-visible="guests 20 <=">Small party</div><div class="card">Party hats</div></div></body></html>`);
    const { document } = window;
    const [big, small, hats] = [...document.querySelectorAll<HTMLElement>('.card')] as [HTMLElement, HTMLElement, HTMLElement];
    const type = (into: HTMLInputElement, value: string): void => {
      into.value = value;
      into.dispatchEvent(new window.Event('input', { bubbles: true }));
    };
    watchFilters(document);
    watchSums(document);
    // At the start the card the sums keep out stays out.
    expect([big.hidden, small.hidden, hats.hidden]).toEqual([true, false, false]);
    type(document.querySelector('.filter-input') as HTMLInputElement, 'party');
    expect(document.querySelector('.filter-count')?.textContent).toBe('2 of 2');
    expect(big.hidden).toBe(true);
    type(document.querySelector('.filter-input') as HTMLInputElement, 'hats');
    expect([small.hasAttribute('data-out'), hats.hidden]).toEqual([true, false]);
    // A change to the sum leaves what the search hid as it is.
    type(document.querySelector('input[data-sum]') as HTMLInputElement, '30');
    expect([big.hidden, small.hidden]).toEqual([false, true]);
    expect([big.hasAttribute('data-out'), small.hasAttribute('data-out')]).toEqual([true, true]);
  });

  test('a picture in a block that is out at the start is not the page’s first', () => {
    const config = carapaceMarkdoc();
    const source = '{% input name="guests" label="Guests" value=10 /%}\n\n{% card visible="guests > 20" %}\n![Hills](./hills.jpg)\n{% /card %}\n\n{% card visible="guests <= 20" %}\n![Sea](./sea.jpg)\n{% /card %}\n\n![Sky](./sky.jpg)\n';
    const made = Markdoc.transform(Markdoc.parse(source), { ...config, variables: { carapaceImage: 'img' } } as Config);
    const pictures: Record<string, unknown>[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!Markdoc.Tag.isTag(node)) return;
      if (node.name === 'img') pictures.push(node.attributes);
      node.children.forEach(walk);
    };
    walk(made);
    expect(pictures.map(({ alt, first }) => [alt, first])).toEqual([['Hills', undefined], ['Sea', true], ['Sky', undefined]]);
  });

  test('a formula in a circle gets no place, so the browser is handed nothing for it', () => {
    const config = carapaceMarkdoc();
    const source = '{% input name="n" label="N" /%}\n\n{% calc name="a" formula="b + 1" /%}\n\n{% calc name="b" formula="a + 1" /%}\n\n{% calc name="c" formula="n + 1" /%}\n';
    const made = Markdoc.transform(Markdoc.parse(source), config as Config);
    const calcs: Record<string, unknown>[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!Markdoc.Tag.isTag(node)) return;
      if ('formula' in node.attributes) calcs.push(node.attributes);
      node.children.forEach(walk);
    };
    walk(made);
    expect(calcs.map(({ name, steps, order }) => [name, steps, order])).toEqual([['a', undefined, undefined], ['b', undefined, undefined], ['c', 'n 1 +', 0]]);
  });
});
