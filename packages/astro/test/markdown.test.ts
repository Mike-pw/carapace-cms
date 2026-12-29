import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { toMarkdown } from '../src/markdown.js';
import { registry } from '../src/registry/index.js';

const page = (body: string): string => `---\ntitle: Try\ndescription: A page to turn into Markdown.\n---\n\n${body}`;
const md = (body: string): string => toMarkdown(page(body), registry);

describe('a page as Markdown', () => {
  test('what is already Markdown comes back as it was, without the metadata', () => {
    const body = '# Try\n\nSome **bold** words and a [link](/about/).\n\n- One\n- Two\n\n```js\nconst a = 1;\n```\n';
    expect(md(body)).toBe(body);
  });

  test('a block reads the way its registry entry says', () => {
    expect(md('{% callout type="warning" %}\nMind the step.\n{% /callout %}\n')).toBe('> **Warning**\n>\n> Mind the step.\n');
    expect(md('{% button href="/pricing/" label="See the plans" /%}\n')).toBe('[See the plans](/pricing/)\n');
  });

  test('blocks inside blocks are read from the inside out', () => {
    const out = md('{% grid columns=2 %}\n{% card %}\n### One\n\nFirst.\n{% /card %}\n\n{% card href="/two/" %}\n### Two\n\nSecond.\n{% /card %}\n{% /grid %}\n');
    expect(out).toContain('- ### One\n\n  First.');
    expect(out).toContain('- ### Two\n\n  Second.');
    expect(out).toContain('(/two/)');
    expect(out).not.toContain('{%');
  });

  test('a tag inside a sentence is replaced where it stands', () => {
    const out = md('Call us {% icon name="phone" label="by phone" /%} any day.\n');
    expect(out).not.toContain('{%');
    expect(out).toMatch(/^Call us .*by phone.* any day\.\n$/);
  });

  test('Markdoc’s table tag becomes a pipe table, with the first row as the header', () => {
    const out = md('{% table %}\n- Day\n- Hours\n---\n- Monday\n- 9 to 5\n---\n- Saturday\n- 10 | 2\n{% /table %}\n');
    expect(out).toBe('| Day | Hours |\n| --- | --- |\n| Monday | 9 to 5 |\n| Saturday | 10 \\| 2 |\n');
  });

  test('a pipe table in the page is still a table', () => {
    const out = md('| Day | Hours |\n| --- | --- |\n| Monday | 9 to 5 |\n');
    expect(out).toBe('| Day | Hours |\n| --- | --- |\n| Monday | 9 to 5 |\n');
  });

  test('a code sample that shows a tag keeps it, because it is the sample', () => {
    const body = '```markdoc\n{% callout type="note" %}\nText.\n{% /callout %}\n```\n';
    expect(md(body)).toBe(body);
  });

  test('a tag the site doesn’t know writes nothing', () => {
    expect(md('Before.\n\n{% mystery /%}\n\nAfter.\n')).toBe('Before.\n\nAfter.\n');
  });
});

/** Every tag outside a code sample: what a Markdown reader would see as noise. */
const tagsLeft = (markdown: string): string[] =>
  markdown
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\s*$/gm, '')
    .replace(/`[^`\n]*`/g, '')
    .split('\n')
    .filter((line) => /\{%|%\}/.test(line));

describe('every page we have', () => {
  const folders = ['../../starter/content', 'test/fixtures/site/content', 'test/fixtures/basic/content'];
  const files = folders.flatMap((folder) => {
    const from = path.join(import.meta.dirname, '..', folder);
    return readdirSync(from, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.mdoc'))
      .map((file) => path.join(from, file));
  });

  test('there are pages to try', () => {
    expect(files.length).toBeGreaterThan(8);
  });

  test.each(files.map((file) => [path.relative(path.join(import.meta.dirname, '../../..'), file), file]))(
    '%s turns into Markdown with no tag left over',
    (_, file) => {
      const out = toMarkdown(readFileSync(file, 'utf8'), registry);
      expect(tagsLeft(out)).toEqual([]);
      expect(out.trim()).not.toBe('');
    },
  );
});

test('a code block’s title is the line above it, and the code is as written', () => {
  expect(md('```sh {% title="In your site’s folder" %}\nnpm run check\n```')).toContain('In your site’s folder:\n\n```sh\nnpm run check\n```');
  expect(md('```sh\nnpm run check\n```')).toContain('```sh\nnpm run check\n```');
  // Inside a list too.
  const inList = md('- First\n\n  ```sh {% title="In the site folder" %}\n  npm run check\n  ```\n');
  expect(inList).toContain('In the site folder:');
  expect(inList.indexOf('In the site folder:')).toBeLessThan(inList.indexOf('npm run check'));
});
