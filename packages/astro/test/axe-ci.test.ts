import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { axeInstalled, axeLines, axePages, axeSource, prepareAxe, wantsAxe } from '../src/axe.js';
import { statement } from '../src/statement.js';

// This package's own install has axe-core and jsdom, for its tests. A site's never does.
const installed = path.join(import.meta.dirname, '..');

const page = (body: string, head = '<title>A page</title>'): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8">${head}</head><body>${body}</body></html>`;
const good = page('<header><a href="/">Home</a></header><main><h1>Opening hours</h1><p>Nine to five.</p></main><footer><p>The shop</p></footer>');

/** A built site: each address and its HTML. */
function built(pages: Record<string, string>): string {
  const dist = mkdtempSync(path.join(tmpdir(), 'carapace-axe-'));
  for (const [file, html] of Object.entries(pages)) {
    mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
    writeFileSync(path.join(dist, file), html);
  }
  return dist;
}

describe('which changes get a second opinion', () => {
  test('a change to what draws every page does', () => {
    for (const file of ['src/layouts/Default.astro', 'src/blocks/Price.astro', 'src/blocks.mjs', 'src/pages/shop.astro', 'src/styles/site.css', 'src/menu.ts', 'behaviours/tabs.js', 'astro.config.mjs', 'package-lock.json']) {
      expect(wantsAxe(['content/index.mdoc', file]), file).toBe(true);
    }
  });

  test('a change to content, settings or notes does not', () => {
    expect(wantsAxe(['content/index.mdoc', 'content/blog/a.mdoc', 'content/hero.jpg'])).toBe(false);
    expect(wantsAxe(['carapace.settings.json', 'site.md', 'README.md'])).toBe(false);
    expect(wantsAxe([])).toBe(false);
  });
});

describe('axe-core on built pages', () => {
  test('finds nothing on a sound page', async () => {
    const result = await axePages(built({ 'index.html': good, 'about/index.html': good }), installed);
    expect(result).toEqual({ looked: 2, pages: 2, findings: [] });
  });

  test('says what is wrong in plain words, with the pages and one example', async () => {
    const bad = page('<main><h1>Menu</h1><img src="/a.jpg"><img src="/b.jpg"><a href="/x"></a></main>');
    const { findings } = await axePages(built({ 'index.html': good, 'menu/index.html': bad, 'lunch/index.html': bad }), installed);
    const picture = findings.find(({ rule }) => rule === 'image-alt');
    expect(picture).toEqual({
      rule: 'image-alt',
      says: 'A picture has no words for someone who can’t see it.',
      pages: ['/lunch/', '/menu/'],
      example: '<img src="/a.jpg">',
      count: 4,
    });
    expect(findings.find(({ rule }) => rule === 'link-name')?.says).toBe('A link has no words, so a screen reader can only say “link”.');
  });

  test('a rule Carapace has no sentence for is said in axe-core’s own', async () => {
    const { findings } = await axePages(built({ 'index.html': page('<main><h1>Menu</h1><p role="nonsense">Now open</p></main>') }), installed);
    expect(findings.find(({ rule }) => rule === 'aria-roles')?.says).toMatch(/^ARIA roles .*[a-z]\.$/);
  });

  test('runs no script of the page, and stops at the limit, the home page first', async () => {
    const script = page(`<main><h1>Menu</h1><script>document.title = ''; document.querySelector('h1').remove()</script></main>`);
    const dist = built({ 'index.html': script, 'a/index.html': good, 'a/b/index.html': good, '404.html': good });
    const result = await axePages(dist, installed, 2);
    // The script would have emptied the title and removed the heading.
    expect(result).toEqual({ looked: 2, pages: 3, findings: [] });
  });

  test('colour contrast is left to the theme check', async () => {
    const pale = page('<main><h1 style="color:#fefefe;background:#fff">Menu</h1></main>');
    expect((await axePages(built({ 'index.html': pale }), installed)).findings).toEqual([]);
  });
});

describe('the lines for the pull request', () => {
  test('a pass says how many pages were looked at', () => {
    expect(axeLines({ looked: 12, pages: 12, findings: [] }).join('\n')).toBe(
      '### Accessibility, a second opinion\n\nThis change touches what draws every page, so axe-core, a widely used accessibility checker, looked at all 12 built pages. **It found nothing wrong.**',
    );
    expect(axeLines({ looked: 100, pages: 340, findings: [] }).at(-1)).toContain('looked at 100 of the 340 built pages');
    expect(axeLines({ looked: 1, pages: 1, findings: [] }).at(-1)).toContain('looked at the 1 built page.');
  });

  test('findings are a list, and never stop the change', () => {
    const lines = axeLines({
      looked: 5,
      pages: 5,
      findings: [
        { rule: 'image-alt', says: 'A picture has no words for someone who can’t see it.', pages: ['/', '/a/', '/b/', '/c/'], example: '<img src="`x`.jpg">', count: 9 },
        { rule: 'label', says: 'A field of a form has no label, so nobody using a screen reader knows what to type in it.', pages: ['/contact/'], example: '<input name="email">', count: 1 },
      ],
    });
    expect(lines[2]).toContain('**It found 2 things.** This doesn’t stop the change. Read them before you merge.');
    expect(lines[4]).toBe("- **A picture has no words for someone who can’t see it.** On `/`, `/a/`, `/b/` and 1 more, 9 times. For example `<img src=\"'x'.jpg\">`. (axe-core calls this `image-alt`.)");
    expect(lines[5]).toContain('On `/contact/`. For example `<input name="email">`.');
  });

  test('a run that failed says so, and is no finding', () => {
    expect(axeLines({ failure: 'It couldn’t be installed.' }).at(-1)).toBe('axe-core couldn’t be run on this change, so it has no second opinion. It couldn’t be installed.');
  });

  test('the statement carries it after what the checks found, and its verdict is the checks’ alone', () => {
    const axe = axeLines({ looked: 1, pages: 1, findings: [{ rule: 'label', says: 'A field has no label.', pages: ['/'], example: '<input>', count: 1 }] });
    const text = statement({ changed: ['src/layouts/Default.astro'], pages: 1, errors: 0, warnings: 0, problems: [], axe });
    expect(text).toContain('Every check passed, on 1 page.');
    expect(text.indexOf('### Accessibility, a second opinion')).toBeGreaterThan(text.indexOf('### What the checks found'));
    expect(statement({ changed: ['content/index.mdoc'], pages: 1, errors: 0, warnings: 0, problems: [] })).not.toContain('second opinion');
  });
});

describe('what is installed for it', () => {
  test('the package ships a package.json and a lockfile that pin both, and nothing of a site’s', () => {
    const json = JSON.parse(readFileSync(path.join(axeSource, 'package.json'), 'utf8')) as { private: boolean; dependencies: Record<string, string> };
    expect(json.private).toBe(true);
    expect(Object.keys(json.dependencies).sort()).toEqual(['axe-core', 'jsdom']);
    // An exact version each: the lockfile pins the rest.
    for (const version of Object.values(json.dependencies)) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    const lock = JSON.parse(readFileSync(path.join(axeSource, 'package-lock.json'), 'utf8')) as { packages: Record<string, { version?: string; integrity?: string; hasInstallScript?: boolean }> };
    expect(lock.packages['node_modules/axe-core']?.version).toBe(json.dependencies['axe-core']);
    for (const [name, entry] of Object.entries(lock.packages)) {
      if (name === '') continue;
      expect(entry.integrity, name).toMatch(/^sha512-/);
      // Installed with scripts off, so nothing in it may need one.
      expect(entry.hasInstallScript, name).toBeUndefined();
    }
  });

  test('prepareAxe copies the two files, and a folder with no install is not one', () => {
    const folder = path.join(mkdtempSync(path.join(tmpdir(), 'carapace-axe-')), 'axe');
    prepareAxe(folder);
    expect(readFileSync(path.join(folder, 'package-lock.json'), 'utf8')).toBe(readFileSync(path.join(axeSource, 'package-lock.json'), 'utf8'));
    expect(existsSync(path.join(folder, 'package.json'))).toBe(true);
    expect(axeInstalled(folder)).toBe(false);
    expect(axeInstalled(installed)).toBe(true);
  });
});
