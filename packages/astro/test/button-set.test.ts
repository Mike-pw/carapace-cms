import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { checkPage, type FindFile } from '../src/check/page.js';
import { read } from '../src/formula.js';
import { toMarkdown } from '../src/markdown.js';
import { registry } from '../src/registry/index.js';
import { settingsFrom } from '../src/settings.js';
import { watchSums } from '../src/sums-run.js';

/** A button that sets a value (SPEC.md, "Three small additions"): `set` names an input, `to` is the formula for its new value. */

const page = (body: string): string => `---\ntitle: A page\ndescription: A page with a button that sets a value, to read what the check says about it and what the build draws.\n---\n\n# A page\n\n${body}\n`;
const there: FindFile = (name) => ({ path: `content/${name.replace('./', '')}`, exists: true });
const found = (body: string) => checkPage(page(body), 'content/index.mdoc', settingsFrom(), there).filter(({ level }) => level === 'error');
const said = (body: string): string[] => found(body).map(({ message }) => message);

const step = '{% input name="step" label="Step" value=1 min=1 max=3 /%}';

describe('in the check', () => {
  test('a button that sets an input of the page passes, beside one that goes somewhere', () => {
    expect(said(`${step}\n\n{% button label="Next" set="step" to="step + 1" /%}\n\n{% button label="Start again" set="step" to="1" tone="plain" /%}\n\n{% button href="/contact/" label="Book a repair" /%}`)).toEqual([]);
  });

  test('a button still needs somewhere to go, or a value to set', () => {
    const [problem] = found('{% button label="Book a repair" /%}');
    expect(problem?.message).toBe(`'button' needs the attribute 'href'.`);
    expect(problem?.fix).toBe('Add href="/a-page/" to the opening tag. Where the button goes. Or set and to, to change a value on this page.');
    expect(problem?.line).toBe(8);
  });

  test('never both, and never half', () => {
    expect(said(`${step}\n\n{% button href="/next/" label="Next" set="step" to="step + 1" /%}`)).toEqual(['This button has href, and set or to as well.']);
    expect(said(`${step}\n\n{% button label="Next" set="step" /%}`)).toEqual(['This button has set and no to.']);
    expect(found(`${step}\n\n{% button label="Next" set="step" /%}`)[0]?.fix).toBe('Add to with the formula for the new value, such as to="step + 1" or to="0".');
    expect(said(`${step}\n\n{% button label="Next" to="step + 1" /%}`)).toEqual(['This button has to and no set.']);
  });

  test('set names an input of this page, and not a calc', () => {
    const [none] = found(`${step}\n\n{% button label="Next" set="stage" to="step + 1" /%}`);
    expect(none?.message).toBe(`This button sets 'stage', and no input on this page has that name.`);
    expect(none?.fix).toBe('The inputs on this page are step. A button changes an input, the way a visitor would.');
    expect(said(`${step}\n\n{% calc name="double" formula="step * 2" /%}\n\n{% button label="More" set="double" to="double + 1" /%}`)).toEqual([`This button sets 'double', which a calc works out.`]);
    expect(found('{% button label="Next" set="step" to="1" /%}')[0]?.fix).toBe('This page has no input yet. Add one with that name first. A button changes an input, the way a visitor would.');
  });

  test('to is a formula over the page’s values', () => {
    expect(said(`${step}\n\n{% button label="Next" set="step" to="step +" /%}`)[0]).toMatch(/^The formula in 'to': /);
    expect(said(`${step}\n\n{% button label="Next" set="step" to="stage + 1" /%}`)).toEqual([`The formula in 'to' uses 'stage', and no value on this page has that name.`]);
    // A calc may be read, and so may the input itself.
    expect(said(`${step}\n\n{% calc name="last" formula="3" /%}\n\n{% button label="To the end" set="step" to="last" /%}`)).toEqual([]);
  });

  test('the Markdown copy leaves it out: a press does nothing there', () => {
    const copy = toMarkdown(page(`${step}\n\nWords before.\n\n{% button label="Next" set="step" to="step + 1" /%}\n\n{% button href="/contact/" label="Book a repair" /%}`), registry);
    expect(copy).not.toContain('Next');
    expect(copy).toContain('[Book a repair](/contact/)');
  });
});

describe('in the browser', () => {
  const steps = (formula: string, names = ['step', 'on', 'size']): string => read(formula, names).steps;
  const html = `<html lang="en"><body>
<p class="input"><label>Step <input type="number" value="1" min="1" max="3" data-sum="step" disabled></label></p>
<p class="input input-check"><label><input type="checkbox" data-sum="on" disabled> Gift wrap</label></p>
<p class="input"><label>Size <select data-sum="size" disabled><option value="8" selected>Small</option><option value="12">Large</option></select></label></p>
<section id="one" data-visible="${steps('step = 1')}"><p>Step one.</p><button id="next-in" type="button" data-set="step" data-to="${steps('step + 1')}" disabled>Next</button></section>
<section id="two" data-visible="${steps('step = 2')}" hidden><h2>Pick a time</h2><p>Step two.</p></section>
<section id="three" data-visible="${steps('step = 3')}" hidden><p>Step three.</p></section>
<button id="back" type="button" data-set="step" data-to="${steps('step - 1')}" disabled>Back</button>
<button id="next" type="button" data-set="step" data-to="${steps('step + 1')}" disabled>Next</button>
<button id="wrap" type="button" data-set="on" data-to="${steps('1 - on')}" disabled>Gift wrap on or off</button>
<button id="large" type="button" data-set="size" data-to="12" disabled>Large</button>
<button id="huge" type="button" data-set="size" data-to="40" disabled>Huge</button>
<button id="unread" type="button" data-set="step" disabled>Unread</button>
<button id="nothing" type="button" data-set="gone" data-to="1" disabled>Nothing</button>
</body></html>`;
  const open = () => {
    const { window } = new JSDOM(html);
    const { document } = window;
    const by = <Kind extends HTMLElement>(id: string): Kind => document.getElementById(id) as Kind;
    const field = document.querySelector('input[type=number]') as HTMLInputElement;
    const press = (id: string): void => by<HTMLButtonElement>(id).click();
    const off = (id: string): boolean => by(id).getAttribute('aria-disabled') === 'true';
    const showing = (): string[] => ['one', 'two', 'three'].filter((id) => !by(id).hidden);
    watchSums(document);
    return { window, document, by, field, press, off, showing };
  };

  test('each is turned on, and one whose press would change nothing says so and keeps its place', () => {
    const { by, off } = open();
    for (const id of ['back', 'next', 'next-in', 'wrap', 'large', 'huge']) expect(by<HTMLButtonElement>(id).disabled, id).toBe(false);
    // Step is at its min, and no choice has the number 40.
    expect(off('back')).toBe(true);
    expect(off('huge')).toBe(true);
    expect(off('next')).toBe(false);
  });

  test('one with no formula the build could read, or no such input, stays off', () => {
    const { by } = open();
    expect(by<HTMLButtonElement>('unread').disabled).toBe(true);
    expect(by<HTMLButtonElement>('nothing').disabled).toBe(true);
  });

  test('a press changes the input the way a visitor would, and every block follows', () => {
    const { field, press, off, showing, document } = open();
    press('next');
    expect(field.value).toBe('2');
    expect(showing()).toEqual(['two']);
    expect(off('back')).toBe(false);
    // The block that came in is read out, in the line the sums already write.
    expect(document.querySelector('.sums-status')?.textContent).toBe('Pick a time Step two.');
    press('next');
    expect(showing()).toEqual(['three']);
    expect(off('next')).toBe(true);
    // The input's max holds: a press at the end changes nothing.
    press('next');
    expect(field.value).toBe('3');
    press('back');
    press('back');
    expect(field.value).toBe('1');
    expect(showing()).toEqual(['one']);
  });

  test('a button inside the block it hides hands the keyboard to the block that came in', () => {
    const { window, by, press, showing } = open();
    by('next-in').focus();
    press('next-in');
    expect(showing()).toEqual(['two']);
    expect(window.document.activeElement).toBe(by('two'));
    expect(by('two').getAttribute('tabindex')).toBe('-1');
    // One outside what it hides keeps the keyboard.
    by('next').focus();
    press('next');
    expect(window.document.activeElement).toBe(by('next'));
  });

  test('a tick box is switched, and a choice is set by its number', () => {
    const { document, press, off } = open();
    const box = document.querySelector('input[type=checkbox]') as HTMLInputElement;
    const choice = document.querySelector('select') as HTMLSelectElement;
    press('wrap');
    expect(box.checked).toBe(true);
    press('wrap');
    expect(box.checked).toBe(false);
    press('large');
    expect(choice.value).toBe('12');
    expect(off('large')).toBe(true);
    press('huge');
    expect(choice.value).toBe('12');
  });

  test('typing in the field moves the buttons too', () => {
    const { window, field, off } = open();
    field.value = '3';
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
    expect(off('next')).toBe(true);
    expect(off('back')).toBe(false);
  });
});
