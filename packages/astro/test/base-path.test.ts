import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { basePathProblems } from '../src/check/builtin.js';

const site = (config?: string): string => {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-base-'));
  if (config !== undefined) writeFileSync(path.join(root, 'astro.config.mjs'), config);
  return root;
};

describe('a site built under a path', () => {
  test('a site at the root says nothing', () => {
    expect(basePathProblems(site("export default { site: 'https://example.com' };\n"), '/')).toEqual([]);
  });

  test('a base path is a warning on the line that sets it, and says which links lead outside', () => {
    const root = site("export default {\n  site: 'https://example.com',\n  base: '/docs/',\n};\n");
    expect(basePathProblems(root, '/docs/')).toEqual([
      {
        level: 'warn',
        file: 'astro.config.mjs',
        line: 3,
        message:
          'This site is built under /docs/, and a Carapace site lives at the root of its address. The site’s name in the header, the breadcrumb and a folder’s menu link to / and so lead outside the site.',
        fix: 'Take `base` out of the Astro config and give the site an address of its own, such as docs.example.com. In a layout of your own, start those links with import.meta.env.BASE_URL.',
      },
    ]);
  });

  test('with no config file to read, it is still said, on line 1', () => {
    expect(basePathProblems(site(), '/docs/')).toMatchObject([{ level: 'warn', file: 'astro.config.mjs', line: 1 }]);
  });
});
