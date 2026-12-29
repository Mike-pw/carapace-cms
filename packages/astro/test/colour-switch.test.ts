import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import { overrides, storedAs, themeOf, watchColourSwitch } from '../src/colour-switch.js';

/** The button that switches between the light and the dark colours (step 19, second part). */

const declared = (values: Record<string, string>) => {
  const names = Object.keys(values);
  return { length: names.length, item: (index: number) => names[index] ?? '', getPropertyValue: (name: string) => values[name] ?? '' };
};
const root = (values: Record<string, string>, selectorText = ':root') => ({ selectorText, style: declared(values) });
const dark = (values: Record<string, string>, conditionText = '(prefers-color-scheme: dark)') => ({ conditionText, cssRules: [root(values)] });
const sheets = [
  // Carapace's own.
  { cssRules: [root({ '--paper': '#ffffff', '--text': '#111111', '--radius': '14px', color: 'red' }), dark({ '--paper': '#0d1b2a', '--text': '#eeeeee' }), { conditionText: 'print', cssRules: [root({ '--paper': '#fff' })] }] },
  // The site's, which loads after it.
  { cssRules: [root({ '--paper': ' #fffaf0 ' }), root({ '--accent': '#b00020' }, '.card'), { media: { mediaText: '(prefers-color-scheme: dark)' }, cssRules: [root({ '--paper': '#101010' }), root({ '--text': '#abcdef' }, 'body')] }] },
];

describe('the theme, read from the page’s stylesheets', () => {
  test('holds every name on :root, and the ones set again for a device set to dark, with the later line winning', () => {
    const theme = themeOf(sheets);
    expect(Object.fromEntries(theme.light)).toEqual({ '--paper': '#fffaf0', '--text': '#111111', '--radius': '14px' });
    expect(Object.fromEntries(theme.dark)).toEqual({ '--paper': '#101010', '--text': '#eeeeee' });
  });

  test('a value for every visitor written after a dark one wins on a dark device too, so the switch leaves it alone', () => {
    // Carapace's sheet has a dark accent. The site sets one accent, once, with no dark value of its own.
    const own = [{ cssRules: [root({ '--accent': '#2f5bd3', '--paper': '#fff' }), dark({ '--accent': '#8fb0ff', '--paper': '#0d1b2a' })] }, { cssRules: [root({ '--accent': '#b00020' })] }];
    const theme = themeOf(own);
    expect(Object.fromEntries(theme.dark)).toEqual({ '--paper': '#0d1b2a' });
    expect(Object.fromEntries(overrides('dark', 'light', theme))).toEqual({ '--paper': '#0d1b2a' });
    // And a dark block written before the light one in the same file never shows.
    expect(themeOf([{ cssRules: [dark({ '--paper': '#111111' }), root({ '--paper': '#fafafa' })] }]).dark.size).toBe(0);
  });

  test('passes over a stylesheet it isn’t allowed to read', () => {
    const closed = {
      get cssRules(): never {
        throw new Error('SecurityError');
      },
    };
    expect(themeOf([closed, ...sheets]).dark.size).toBe(2);
  });
});

describe('what a choice sets on the page', () => {
  const theme = themeOf(sheets);
  test.each([
    ['no choice, on a light device', undefined, 'light', {}],
    ['no choice, on a dark device', undefined, 'dark', {}],
    ['dark on a dark device', 'dark', 'dark', {}],
    ['light on a light device', 'light', 'light', {}],
    ['dark on a light device', 'dark', 'light', { '--paper': '#101010', '--text': '#eeeeee' }],
    ['light on a dark device', 'light', 'dark', { '--paper': '#fffaf0', '--text': '#111111' }],
  ] as const)('%s', (_name, picked, device, expected) => {
    expect(Object.fromEntries(overrides(picked, device, theme))).toEqual(expected);
  });

  test('unsets a name the theme sets for dark alone, when light is picked', () => {
    const odd = { light: new Map<string, string>(), dark: new Map([['--only-dark', '#000']]) };
    expect(Object.fromEntries(overrides('light', 'dark', odd))).toEqual({ '--only-dark': 'initial' });
  });
});

describe('the button on the page', () => {
  const page = (deviceDark: boolean, stored?: string, withDark = true) => {
    const { window } = new JSDOM('<!doctype html><html><body><p class="colour-switch" hidden><button class="colour-switch-button" type="button" aria-pressed="false">Dark colours</button></p></body></html>', { url: 'https://example.com/' });
    const listeners: (() => void)[] = [];
    const device = { matches: deviceDark, addEventListener: (_: string, heard: () => void) => listeners.push(heard) };
    Object.defineProperty(window, 'matchMedia', { value: () => device, configurable: true });
    Object.defineProperty(window.document, 'styleSheets', { value: withDark ? sheets : [sheets[0] && { cssRules: [root({ '--paper': '#fff' })] }], configurable: true });
    if (stored) window.localStorage.setItem(storedAs, stored);
    watchColourSwitch(window.document);
    const holder = window.document.querySelector('.colour-switch') as HTMLElement;
    const button = holder.querySelector('button') as HTMLButtonElement;
    const html = window.document.documentElement;
    return { window, holder, button, html, device, changed: () => listeners.forEach((heard) => heard()) };
  };

  test('is shown, and not pressed, on a light device with no choice made', () => {
    const { holder, button, html } = page(false);
    expect(holder.hidden).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(html.getAttribute('style')).toBeNull();
  });

  test('is pressed on a dark device, with nothing set on the page', () => {
    const { button, html } = page(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(html.style.getPropertyValue('--paper')).toBe('');
  });

  test('a press on a light device sets the dark colours and keeps the choice', () => {
    const { window, button, html } = page(false);
    button.click();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(html.style.getPropertyValue('--paper')).toBe('#101010');
    expect(html.style.getPropertyValue('color-scheme')).toBe('dark');
    expect(window.localStorage.getItem(storedAs)).toBe('dark');
  });

  test('a second press goes back to the device, sets nothing and keeps nothing', () => {
    const { window, button, html } = page(false);
    button.click();
    button.click();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(html.style.getPropertyValue('--paper')).toBe('');
    expect(html.style.getPropertyValue('color-scheme')).toBe('');
    expect(window.localStorage.getItem(storedAs)).toBeNull();
  });

  test('a choice kept from an earlier page is drawn at once', () => {
    const { button, html } = page(true, 'light');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(html.style.getPropertyValue('--paper')).toBe('#fffaf0');
    expect(html.style.getPropertyValue('color-scheme')).toBe('light');
  });

  test('when the device changes to what was picked, nothing is left set on the page', () => {
    const { window, button, html, device, changed } = page(false);
    button.click();
    device.matches = true;
    changed();
    expect(html.style.getPropertyValue('--paper')).toBe('');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    // The device agrees now, so the choice is forgotten, and the page follows the device from here.
    expect(window.localStorage.getItem(storedAs)).toBeNull();
    device.matches = false;
    changed();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(html.style.getPropertyValue('--paper')).toBe('');
  });

  test('a page brought back by the Back button draws the choice made since', () => {
    const { window, button, html } = page(false);
    window.localStorage.setItem(storedAs, 'dark');
    const shown = new window.Event('pageshow');
    Object.defineProperty(shown, 'persisted', { value: true });
    window.dispatchEvent(shown);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(html.style.getPropertyValue('--paper')).toBe('#101010');
  });

  test('a choice made on another tab is drawn on this one', () => {
    const { window, button } = page(false);
    window.localStorage.setItem(storedAs, 'dark');
    const told = new window.Event('storage');
    Object.defineProperty(told, 'key', { value: storedAs });
    window.dispatchEvent(told);
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  test('stays hidden on a site whose theme has no dark colours', () => {
    expect(page(false, undefined, false).holder.hidden).toBe(true);
  });

  test('ignores a kept value that is neither look', () => {
    const { html } = page(false, 'purple');
    expect(html.getAttribute('style')).toBeNull();
  });
});
