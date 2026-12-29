import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { checkPage } from '../src/check/page.js';
import { toMarkdown } from '../src/markdown.js';
import { numberOf, storedUnder, watchNotices } from '../src/notice-close.js';
import { registry } from '../src/registry/index.js';
import { settingsFrom } from '../src/settings.js';

/** A callout a visitor can close (step 19, the last piece): `close=true`. */

const notice = (words: string): string => `<div class="callout callout-note" role="note" data-close=""><p>${words}</p><button class="callout-close" type="button" aria-label="Close" hidden></button></div>`;
const open = (body: string, storage: 'works' | 'refused' = 'works') => {
  const { window } = new JSDOM(`<html lang="en"><body><main>${body}</main></body></html>`, { url: 'https://example.com/' });
  if (storage === 'refused') {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('refused');
      },
    });
  }
  const notices = () => [...window.document.querySelectorAll<HTMLElement>('.callout')];
  return { window, notices };
};

describe('a callout a visitor can close', () => {
  test('the button is shown, and a press takes the notice out and remembers it by its words', () => {
    const { window, notices } = open(`${notice('We are closed on Monday.')}<script type="module"></script><template></template><p>After it.</p>`);
    const button = window.document.querySelector('button') as HTMLButtonElement;
    expect(button.hidden).toBe(true);
    watchNotices(window.document);
    expect(button.hidden).toBe(false);
    button.click();
    expect(notices()).toHaveLength(0);
    expect(window.localStorage.getItem(storedUnder + numberOf('We are closed on Monday.'))).toBe('1');
    // Whoever pressed carries on from what came after the notice.
    expect(window.document.activeElement?.textContent).toBe('After it.');
  });

  test('a closed notice is out on the next page, and one with new words shows', () => {
    const { window, notices } = open(notice('We are closed on Monday.') + notice('We are closed on Tuesday.'));
    window.localStorage.setItem(storedUnder + numberOf('We are closed on Monday.'), '1');
    watchNotices(window.document);
    expect(notices().map((each) => each.textContent)).toEqual(['We are closed on Tuesday.']);
  });

  test('the same words give the same number however they are spaced, and other words another', () => {
    expect(numberOf('  We are\n closed. ')).toBe(numberOf('We are closed.'));
    expect(numberOf('We are closed.')).not.toBe(numberOf('We are open.'));
    expect(numberOf('')).toMatch(/^[0-9a-z]+$/);
  });

  test('with no storage a press still closes it, and nothing throws', () => {
    const { window, notices } = open(notice('We are closed on Monday.'), 'refused');
    watchNotices(window.document);
    (window.document.querySelector('button') as HTMLButtonElement).click();
    expect(notices()).toHaveLength(0);
  });

  test('a callout with no close is left alone, and so is a page with none', () => {
    const { window, notices } = open('<div class="callout callout-note" role="note"><p>Stays.</p></div>');
    watchNotices(window.document);
    expect(notices()).toHaveLength(1);
    expect(window.document.querySelector('button')).toBeNull();
  });

  test('the check takes close, and the Markdown copy still holds the notice', () => {
    const page = '---\ntitle: A page\ndescription: A page that holds a notice a visitor can close, to read what the check says about it.\n---\n\n# A page\n\n{% callout close=true %}\nWe are closed on Monday.\n{% /callout %}\n';
    expect(checkPage(page, 'content/index.mdoc', settingsFrom(), () => ({ path: '', exists: true })).filter(({ level }) => level === 'error')).toEqual([]);
    expect(toMarkdown(page, registry)).toContain('We are closed on Monday.');
  });

  test('the script holds no word of its own and makes no call', () => {
    const code = readFileSync(new URL('../src/notice-close.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).not.toMatch(/fetch|XMLHttpRequest|import /);
    expect(code).not.toMatch(/textContent\s*=|innerHTML|aria-label/);
  });
});
