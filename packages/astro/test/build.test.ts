import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { build } from 'astro';
import { expect, test } from 'vitest';

const root = path.join(import.meta.dirname, 'fixtures/basic');
const page = path.join(root, 'dist/index.html');

test('the basic fixture builds its content page', { timeout: 60_000 }, async () => {
  // Start clean, so a page left by an earlier run can't pass the test.
  rmSync(path.join(root, 'dist'), { recursive: true, force: true });

  await build({ root, logLevel: 'error' });

  expect(existsSync(page)).toBe(true);
  expect(readFileSync(page, 'utf8')).toContain('One paragraph of plain Markdown.');
});
