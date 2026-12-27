import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

const folder = path.join(import.meta.dirname, '../agents');
const guides = readdirSync(folder).sort();
const read = (name: string): string => readFileSync(path.join(folder, name), 'utf8');

describe('the guides agents read, in the package', () => {
  test('are the six guides and the block list', () => {
    expect(guides).toEqual(['analytics.md', 'blocks.md', 'build-site.md', 'change-site.md', 'guardrails.md', 'interactive.md', 'layout.md']);
  });

  test.each(guides)('%s names no guide by its old place in the site, and no file that is gone', (name) => {
    expect(read(name)).not.toMatch(/docs\/agents|docs\/blocks|\.claude\/skills|public\/_headers|carapace\(\{/);
  });

  test.each(guides)('%s points only at guides that are beside it', (name) => {
    for (const [, other] of read(name).matchAll(/`([\w-]+\.md)`, beside this file/g)) expect(guides).toContain(other);
  });

  test('a settings file a guide shows is valid JSON', () => {
    const shown = guides.flatMap((name) => [...read(name).matchAll(/```json\n([\s\S]*?)```/g)].map(([, text]) => text ?? ''));
    expect(shown.length).toBeGreaterThan(0);
    for (const text of shown) expect(() => JSON.parse(text)).not.toThrow();
  });
});
