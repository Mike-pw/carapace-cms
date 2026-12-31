import { describe, expect, it } from 'vitest';
import { canBeApproved, classify, explain, isContent, verdictFromCount, LISTED_AT_MOST } from '../src/classify.js';

const held = (files: { filename: string; previous?: string }[], count = files.length) => {
  const verdict = classify(files, count, 'free');
  return verdict.pass ? 'PASSED' : [...verdict.held].sort();
};

describe('what counts as a content file', () => {
  it.each(['content/index.mdoc', 'content/blog/a-post.mdoc', 'content/team/anna.jpg', 'content/team/ANNA.JPEG', 'content/a.png', 'content/a.webp', 'content/a.avif', 'content/a.gif'])(
    'passes %s',
    (path) => expect(isContent(path)).toBe(true),
  );

  it.each([
    ['astro.config.mjs', 'a file outside content/'],
    ['src/content/index.mdoc', 'a folder that only ends in content/'],
    ['contents/index.mdoc', 'a folder that only starts with content'],
    ['Content/index.mdoc', 'the wrong case'],
    ['content/site.json', 'a file type that is not a page or an image'],
    ['content/logo.svg', 'an .svg, which can hold a script'],
    ['content/index.mdoc.js', 'a page name with code on the end'],
    ['content/script.js', 'code inside content/'],
    ['content/page.html', 'HTML inside content/'],
    ['content/../astro.config.mjs', 'a path that climbs out'],
    ['content//index.mdoc', 'an empty part in the path'],
    ['content/./index.mdoc', 'a dot part in the path'],
    ['content/.hidden/a.mdoc', 'a hidden folder'],
    ['content/.htaccess', 'a hidden file'],
    ['content/', 'the folder itself'],
    ['content', 'the folder with no slash'],
    ['', 'an empty path'],
  ])('holds %s (%s)', (path) => expect(isContent(path)).toBe(false));
});

describe('the rule', () => {
  it('passes a change whose files are all content', () => {
    expect(held([{ filename: 'content/a.mdoc' }, { filename: 'content/a.jpg' }])).toBe('PASSED');
  });

  it('holds a change with one file outside content, and names only that file', () => {
    expect(held([{ filename: 'content/a.mdoc' }, { filename: 'package.json' }])).toEqual(['package.json']);
  });

  it.each(['.github/workflows/check.yml', 'package.json', 'package-lock.json', 'astro.config.mjs', 'src/layouts/Base.astro', 'public/_headers', 'markdoc.config.mjs', 'AGENTS.md'])(
    'holds a change to %s',
    (path) => expect(held([{ filename: path }])).toEqual([path]),
  );

  it('holds a file renamed out of code into content, under its old path', () => {
    expect(held([{ filename: 'content/notes.mdoc', previous: 'src/notes.js' }])).toEqual(['src/notes.js']);
  });

  // Step L5, point 12: the site's own check reads these files, and the rule on the branch requires it.
  it.each(['src/styles/theme.css', 'content/site.json', 'public/robots.txt', 'src/assets/logo.png', 'SITE.md'])('passes %s, a file that can’t run code, and says so', (path) => {
    const verdict = classify([{ filename: path }, { filename: 'content/a.mdoc' }], 2, 'free');
    expect(verdict).toEqual({ pass: true, cantRun: true });
    expect(explain(verdict)).toBe('Every changed file is content or a file that can’t run code, such as the theme, a font, a picture or data. The site’s own check reads those.');
  });

  it('holds a file that can’t run code when it comes with one that can', () => {
    expect(held([{ filename: 'src/styles/theme.css' }, { filename: 'src/layouts/Site.astro' }])).toEqual(['src/layouts/Site.astro', 'src/styles/theme.css']);
    // A CSS rule can hide a page, so a stylesheet other than the theme waits for the owner by itself.
    expect(held([{ filename: 'src/styles/custom.css' }])).toEqual(['src/styles/custom.css']);
    expect(classify([{ filename: 'src/styles/custom.css' }], 1, 'free')).toMatchObject({ pass: false, why: 'needs-ok' });
  });

  it('holds a file renamed out of content into code, under its new path', () => {
    expect(held([{ filename: 'src/pages/index.astro', previous: 'content/index.mdoc' }])).toEqual(['src/pages/index.astro']);
  });

  it('passes a file renamed inside content', () => {
    expect(held([{ filename: 'content/home.mdoc', previous: 'content/index.mdoc' }])).toBe('PASSED');
  });

  it('names a path once when it is held twice', () => {
    expect(held([{ filename: 'a.js' }, { filename: 'b.js', previous: 'a.js' }])).toEqual(['a.js', 'b.js']);
  });

  it('holds an empty change', () => {
    expect(classify([], 0, 'free')).toEqual({ pass: false, why: 'empty', held: [] });
  });

  it('holds a change when GitHub lists nothing for it', () => {
    expect(classify([], 2, 'free')).toEqual({ pass: false, why: 'empty', held: [] });
  });

  it('holds a change of more files than GitHub will list', () => {
    const files = Array.from({ length: LISTED_AT_MOST }, (_, i) => ({ filename: `content/p${i}.mdoc` }));
    expect(classify(files, 3100, 'free')).toEqual({ pass: false, why: 'too-big', held: [] });
  });

  it('holds a change when the list is shorter than the count', () => {
    expect(classify([{ filename: 'content/a.mdoc' }], 2, 'free')).toEqual({ pass: false, why: 'too-big', held: [] });
  });

  it('passes exactly as many files as GitHub will list', () => {
    const files = Array.from({ length: LISTED_AT_MOST }, (_, i) => ({ filename: `content/p${i}.mdoc` }));
    expect(classify(files, LISTED_AT_MOST, 'free')).toEqual({ pass: true });
  });
});

describe('what can be said from the count alone', () => {
  it('holds zero, a negative number and a count that is not a whole number', () => {
    for (const count of [0, -1, 1.5, Number.NaN]) expect(verdictFromCount(count)).toEqual({ pass: false, why: 'empty', held: [] });
  });
  it('holds more than GitHub will list', () => {
    expect(verdictFromCount(LISTED_AT_MOST + 1)).toEqual({ pass: false, why: 'too-big', held: [] });
  });
  it('says nothing for a count it has to list', () => {
    expect(verdictFromCount(1)).toBeNull();
    expect(verdictFromCount(LISTED_AT_MOST)).toBeNull();
  });
});

describe('the one line on the check', () => {
  it('never names a file', () => {
    const line = explain(classify([{ filename: 'secret-plans/q3.setup.js' }], 1, 'free'));
    expect(line).toBe('1 changed file is outside the site’s pages and images.');
    expect(line).not.toContain('secret-plans');
  });
  it('counts more than one', () => {
    expect(explain(classify([{ filename: 'src/a.js' }, { filename: 'src/b.js' }], 2, 'free'))).toBe('2 changed files are outside the site’s pages and images.');
  });
  it('says so when the change would touch the core, and counts only those files', () => {
    const verdict = classify([{ filename: 'a.js' }, { filename: 'src/b.js' }, { filename: 'content/a.mdoc' }], 3, 'free');
    expect(verdict).toMatchObject({ pass: false, why: 'not-allowed' });
    expect(explain(verdict)).toBe('1 changed file would change Carapace’s core, which no change may do.');
    expect(canBeApproved(verdict)).toBe(false);
  });
  it('lets a yes pass the site’s own code and an empty change, and nothing bigger than the list', () => {
    expect(canBeApproved(classify([{ filename: 'src/b.js' }], 1, 'free'))).toBe(true);
    expect(canBeApproved(classify([], 0, 'free'))).toBe(true);
    expect(canBeApproved(classify([{ filename: 'content/a.mdoc' }], 2, 'free'))).toBe(false);
  });
});
