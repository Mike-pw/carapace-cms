import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, test, vi } from 'vitest';
import { saidFor, watchCodeCopy } from '../src/code-copy.js';
import { checkPage } from '../src/check/page.js';
import { settingsFrom } from '../src/settings.js';
import { hasCodeBlock } from '../src/site.js';

/** The Copy button on a code block (step 19): added by a script, with the page's own words. */

const status = '<p class="code-copy-status" role="status" data-copied="Copied"></p>';
const page = (body: string, clipboard: 'works' | 'refuses' | 'none' = 'works', line = status) => {
  const { window } = new JSDOM(`<!doctype html><body><main>${body}</main>${line}</body>`, { pretendToBeVisual: true });
  const { document } = window;
  const written: string[] = [];
  if (clipboard !== 'none') {
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText: (text: string) => (clipboard === 'works' ? (written.push(text), Promise.resolve()) : Promise.reject(new Error('refused'))) },
    });
  }
  watchCodeCopy(document);
  const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button.code-copy')];
  const bars = () => [...document.querySelectorAll<HTMLElement>('.code-head')];
  const said = () => (document.querySelector('.code-copy-status') as HTMLElement).textContent;
  return { document, written, buttons, bars, said };
};
const settle = (): Promise<void> => new Promise((done) => setImmediate(done));
// A code block as the build draws it: the bar hidden unless it has a title, and the button hidden in it.
const block = (title?: string): string =>
  `<div class="code-block"><div class="code-head"${title ? '' : ' hidden'}>${title ? `<span class="code-title">${title}</span>` : ''}<button class="code-copy" type="button" hidden>Copy</button></div><pre data-language="js"><code><span class="code-keyword">const</span> a = 1;\nlet b;</code></pre></div>`;

describe('the copy button', () => {
  test('the script shows each button, and the bar it is in', () => {
    const { buttons, bars } = page(block() + block('src/site.js'));
    expect(buttons().map((button) => button.hidden)).toEqual([false, false]);
    expect(bars().map((bar) => bar.hidden)).toEqual([false, false]);
  });

  test('a press copies the code and not the title, says so on the button and to a screen reader, then goes back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { written, buttons, said } = page(block('src/site.js'));
    buttons()[0]?.click();
    await settle();
    expect(written).toEqual(['const a = 1;\nlet b;']);
    expect(buttons()[0]?.classList.contains('code-copied')).toBe(true);
    expect(said()).toBe('Copied');
    vi.advanceTimersByTime(saidFor);
    expect(buttons()[0]?.classList.contains('code-copied')).toBe(false);
    expect(said()).toBe('');
    vi.useRealTimers();
  });

  test('a press on a second block takes the tick off the first', async () => {
    const { buttons } = page(block() + block());
    buttons()[0]?.click();
    await settle();
    buttons()[1]?.click();
    await settle();
    expect(buttons().map((button) => button.classList.contains('code-copied'))).toEqual([false, true]);
  });

  test('where copying is refused the button says nothing untrue', async () => {
    const { buttons, said } = page(block(), 'refuses');
    buttons()[0]?.click();
    await settle();
    expect(buttons()[0]?.classList.contains('code-copied')).toBe(false);
    expect(said()).toBe('');
  });

  test('a browser that can’t copy, and a page without the line, keep the button hidden, and a bar with no title too', () => {
    for (const { buttons, bars } of [page(block() + block('src/site.js'), 'none'), page(block() + block('src/site.js'), 'works', '')]) {
      expect(buttons().map((button) => button.hidden)).toEqual([true, true]);
      expect(bars().map((bar) => bar.hidden)).toEqual([true, false]);
    }
  });

  test('a second run wires nothing twice', async () => {
    const { document, written, buttons } = page(block());
    watchCodeCopy(document);
    buttons()[0]?.click();
    await settle();
    expect(written).toHaveLength(1);
  });

  test('the script holds no word of its own', () => {
    const code = readFileSync(new URL('../src/code-copy.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const strings = [...code.matchAll(/'([^']*)'|`([^`]*)`/g)].map((found) => found[1] ?? found[2] ?? '');
    expect(strings.filter((value) => /[a-z] [a-z]/i.test(value))).toEqual([]);
    expect(code).not.toMatch(/'Cop/);
  });
});

describe('which pages have a code block', () => {
  test.each([
    ['backticks', 'Words.\n\n```js\nconst a = 1;\n```\n', true],
    ['tildes', 'Words.\n\n~~~\nplain\n~~~\n', true],
    ['inside a list, indented', '- One\n\n   ```sh\n   npm run check\n   ```\n', true],
    ['inside a quote', '> ```js\n> let a;\n> ```\n', true],
    ['code in a line', 'Run `npm run check` first.', false],
    ['no code', '# A page\n\nWords.', false],
  ])('%s', (_name, written, expected) => {
    expect(hasCodeBlock(written)).toBe(expected);
  });
});

describe('a code block’s title, in the check', () => {
  const page = (body: string): string => `---\ntitle: A page\ndescription: A page that holds one code block, to read what the check says about it.\n---\n\n# A page\n\n${body}\n`;
  const said = (body: string): string[] => checkPage(page(body), 'content/index.mdoc', settingsFrom(), () => ({ path: '', exists: true })).filter(({ level }) => level === 'error').map(({ message }) => message);

  test('a title is taken, and any other attribute is still refused', () => {
    expect(said('```sh {% title="In your site’s folder" %}\nnpm run check\n```')).toEqual([]);
    expect(said('```sh {% name="x" %}\nnpm run check\n```')).toEqual([`Markdown takes no attribute 'name' here.`]);
  });
});
