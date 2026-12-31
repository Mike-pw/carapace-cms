import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import Markdoc from '@markdoc/markdoc';
import { describe, expect, test } from 'vitest';
import { checkPage } from '../src/check/page.js';
import { formatPage } from '../src/format.js';
import { settingsFrom } from '../src/settings.js';
import { pageSums } from '../src/sums.js';

const folder = path.join(import.meta.dirname, '../agents');
// The guides, and never the folder that holds one file for each block.
const guides = readdirSync(folder).filter((name) => name.endsWith('.md')).sort();
const read = (name: string): string => readFileSync(path.join(folder, name), 'utf8');

describe('the guides agents read, in the package', () => {
  test('are the fifteen guides, the block list and a line where a guide had another name', () => {
    expect(guides).toEqual(['analytics.md', 'blocks.md', 'build-site.md', 'change-site.md', 'collections.md', 'form-fallback.md', 'forms.md', 'guardrails.md', 'interactive.md', 'layout.md', 'lists.md', 'motion.md', 'move-in.md', 'own-blocks.md', 'ship.md', 'sums.md', 'theme.md']);
  });

  test('the examples in the guide to a site’s own blocks are the ones the tests build', () => {
    const tested = readFileSync(path.join(import.meta.dirname, 'site-blocks.test.ts'), 'utf8');
    for (const line of ["component: './src/blocks/Pullquote.astro',", "component: './src/blocks/PriceCard.astro',", '...registry.card,']) {
      expect(read('own-blocks.md')).toContain(line);
      expect(tested).toContain(line);
    }
  });

  test.each(guides)('%s names no guide by its old place in the site, and no file that is gone', (name) => {
    expect(read(name)).not.toMatch(/docs\/agents|docs\/blocks|\.claude\/skills|public\/_headers|carapace\(\{/);
  });

  test.each(guides)('%s points only at guides that are beside it', (name) => {
    for (const [, other] of read(name).matchAll(/`([\w-]+\.md)`, beside this file/g)) expect(guides).toContain(other);
  });

  test('each worked example of the built-in sums passes the check, is in canonical form and builds its answers', () => {
    const shown = [...read('sums.md').matchAll(/```markdoc\n([\s\S]*?)```/g)].map(([, text]) => text ?? '');
    expect(shown).toHaveLength(6);
    const answers: Record<string, number>[] = [];
    for (const body of shown) {
      const page = `---\ntitle: A worked example\ndescription: One of the worked examples from the guide to something interactive, checked as a page of its own.\n---\n\n# A worked example\n\n${body}`;
      expect(checkPage(page, 'content/index.mdoc', settingsFrom(), () => ({ path: '', exists: true })).filter(({ level }) => level === 'error')).toEqual([]);
      expect(formatPage(page)).toEqual({ status: 'formatted' });
      answers.push({ ...pageSums(Markdoc.parse(body)).answers });
    }
    // The second is the score, with nothing ticked: salt is right and rye is not. The last is one loaf and no wrapping.
    expect(answers[1]).toMatchObject({ score: 1 });
    expect(answers[4]).toMatchObject({ due: 6 });
    // The steps start at the first.
    expect(answers[5]).toMatchObject({ step: 1 });
  });

  test('a settings file a guide shows is valid JSON', () => {
    const shown = guides.flatMap((name) => [...read(name).matchAll(/```json\n([\s\S]*?)```/g)].map(([, text]) => text ?? ''));
    expect(shown.length).toBeGreaterThan(0);
    for (const text of shown) expect(() => JSON.parse(text)).not.toThrow();
  });
});
