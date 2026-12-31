import { describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { changedFiles, statement, touched } from '../src/statement.js';

const passed = { pages: 3, errors: 0, warnings: 0, problems: [] };

describe('the list of changed files', () => {
  test('is one path on each line, with blanks and repeats dropped, in order', () => {
    expect(changedFiles('content/b.mdoc\n\n./astro.config.mjs\ncontent/b.mdoc\n  content/a b.mdoc  \n')).toEqual([
      'astro.config.mjs',
      'content/a b.mdoc',
      'content/b.mdoc',
    ]);
  });
});

describe('what a change touches', () => {
  test('content is counted and not named', () => {
    expect(touched(['content/index.mdoc', 'content/blog/photo.jpg', 'content/drawing.svg'])).toEqual({ content: 3, groups: [] });
  });

  test.each([
    ['astro.config.mjs', 'The site’s settings'],
    ['astro.config.ts', 'The site’s settings'],
    ['markdoc.config.mjs', 'The site’s settings'],
    ['.carapace-version', 'The site’s settings'],
    ['package.json', 'What the site installs'],
    ['package-lock.json', 'What the site installs'],
    ['.npmrc', 'What the site installs'],
    ['.github/workflows/check.yml', 'How changes are checked'],
    ['.github/CODEOWNERS', 'How changes are checked'],
    ['src/layouts/Layout.astro', 'The site’s own code'],
    ['behaviours/quiz.js', 'The site’s own code'],
    ['wrangler.jsonc', 'How the site is hosted'],
    ['public/_headers', 'Files served exactly as they are'],
    ['AGENTS.md', 'The instructions agents read'],
    ['.claude/skills/build-site/SKILL.md', 'The instructions agents read'],
    ['content/site.json', 'The site’s name, address and menu'],
    ['README.md', 'Other files'],
    // Not content: a folder that only starts with the same letters.
    ['content-old/index.mdoc', 'Other files'],
  ])('%s is under "%s"', (file, name) => {
    expect(touched([file]).groups.map((group) => group.name)).toEqual([name]);
  });
});

describe('the statement', () => {
  test('a change to content only says so, in two short parts', () => {
    expect(statement({ ...passed, changed: ['content/index.mdoc', 'content/about.mdoc'] })).toBe(
      [
        '<!-- carapace-statement -->',
        '### What this change touches',
        '',
        'Only your content: 2 files in `content/`.',
        '',
        '### What the checks found',
        '',
        'Every check passed, on 3 pages.',
        '',
        'Written by `carapace check` from the files in this change, not by the agent that made it. The checks stop a mistake. They can’t stop a change to the checks themselves, which is why those files are named here.',
        '',
      ].join('\n'),
    );
  });

  test('a change outside content names each file, the checks first', () => {
    const text = statement({ ...passed, changed: ['content/index.mdoc', 'package.json', 'astro.config.mjs', '.github/workflows/check.yml'] });
    expect(text).toContain('3 files outside your content. They decide how the site is built, checked or run, so look at them before you merge.');
    expect(text).toContain(
      '- **How changes are checked:** `.github/workflows/check.yml`. These files run the checks on a change like this one.\n' +
        '- **What the site installs:** `package.json`. Code from a package runs every time the site is built.\n' +
        '- **The site’s settings:** `astro.config.mjs`. They decide which rules the content is held to.\n',
    );
    expect(text).toContain('And 1 file in `content/`.');
  });

  test('the theme, a font and a picture are said to pass by themselves, and a CSS rule is not', () => {
    const quiet = statement({ ...passed, changed: ['src/styles/theme.css', 'src/assets/fonts/Manrope.woff2', 'src/assets/hill.jpg'] });
    expect(quiet).toContain('3 files outside your content, and none of them can run code.');
    expect(quiet).toContain('- **The site’s look:** `src/assets/fonts/Manrope.woff2`, `src/assets/hill.jpg`, `src/styles/theme.css`. The theme’s named values, fonts and pictures. None of these can run code, so they pass by themselves.');
    expect(quiet).not.toContain('The site’s own code');
    const mixed = statement({ ...passed, changed: ['src/styles/theme.css', 'src/styles/custom.css', 'src/layouts/Page.astro'] });
    expect(mixed).toContain('3 files outside your content. 2 of them decide how the site is built, checked or run, so look at those before you merge. The rest can’t run code.');
    expect(mixed).toContain('- **CSS rules:** `src/styles/custom.css`. A rule can hide or cover anything on a page.');
    expect(mixed).toContain('- **The site’s own code:** `src/layouts/Page.astro`.');
  });

  test('one file outside content is "it"', () => {
    expect(statement({ ...passed, changed: ['astro.config.mjs'] })).toContain('1 file outside your content. It decides how the site is built, checked or run, so look at it before you merge.');
  });

  test('a long list is cut, with how many more', () => {
    const changed = Array.from({ length: 11 }, (_, index) => `src/components/Block${String(index).padStart(2, '0')}.astro`);
    expect(statement({ ...passed, changed })).toContain('`src/components/Block07.astro` and 3 more. The layout, a block or a script.');
  });

  test('errors say the change is not ready, with the first of them', () => {
    const text = statement({ changed: ['content/index.mdoc'], pages: 3, errors: 2, warnings: 1, problems: ['content/index.mdoc:8  Unknown tag.', 'content/index.mdoc:12  No alt text.'] });
    expect(text).toContain('**2 errors.** This change isn’t ready to merge.\n\n```\ncontent/index.mdoc:8  Unknown tag.\ncontent/index.mdoc:12  No alt text.\n```');
    expect(text).not.toContain('Every check passed');
  });

  test('a build that failed is not a pass', () => {
    const text = statement({ ...passed, changed: ['src/layouts/Layout.astro'], failure: 'The build failed.' });
    expect(text).toContain('**The site didn’t build**, so the built pages weren’t checked. This change isn’t ready to merge.');
    expect(text).not.toContain('Every check passed');
  });

  test('warnings are counted beside a pass', () => {
    expect(statement({ ...passed, warnings: 2, changed: ['content/index.mdoc'] })).toContain('Every check passed, on 3 pages, with 2 warnings.');
  });

  test('a file name can’t break out of its code marks', () => {
    expect(statement({ ...passed, changed: ['src/`**Every check passed**`.astro'] })).toContain("`src/'**Every check passed**'.astro`");
  });
});
