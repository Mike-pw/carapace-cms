import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { kindOf, kinds, levelOf, sort, type KindId } from '../src/levels.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

describe('the level of a path', () => {
  test.each<[string, number, KindId]>([
    // 1. Content.
    ['content/index.mdoc', 1, 'content'],
    ['content/team/anna.JPG', 1, 'content'],
    // 2. Can't run code.
    ['content/site.json', 2, 'siteData'],
    ['content/menu/prices.json', 2, 'data'],
    ['content/logo.svg', 2, 'data'],
    // The theme file alone passes: the check holds it to named values. A rule can hide a page, so any other stylesheet waits.
    ['src/styles/theme.css', 2, 'theme'],
    ['src/styles/Theme.css', 3, 'styles'],
    ['src/styles/custom.css', 3, 'styles'],
    ['src/styles/theme.min.css', 3, 'styles'],
    ['src/theme.css', 3, 'styles'],
    ['src/setup/setup.css', 3, 'styles'],
    ['src/assets/fonts/manrope-latin-wght-normal.woff2', 2, 'assets'],
    ['src/setup/ideas.json', 2, 'data'],
    ['public/robots.txt', 2, 'served'],
    ['public/favicon.svg', 2, 'served'],
    ['public/.well-known/security.txt', 2, 'served'],
    ['SITE.md', 2, 'notes'],
    ['README.md', 2, 'notes'],
    ['LICENSE', 2, 'notes'],
    ['docs/notes.md', 2, 'otherSafe'],
    // 3. The site's own code.
    ['carapace.settings.json', 3, 'settings'],
    ['src/blocks.mjs', 3, 'blocks'],
    ['src/blocks/Game.astro', 3, 'blocks'],
    ['src/layouts/Site.astro', 3, 'layout'],
    ['src/pages/404.astro', 3, 'pages'],
    ['src/pages/about.md', 3, 'pages'],
    ['src/middleware.ts', 3, 'code'],
    ['src/lib/repo.ts', 3, 'code'],
    ['src/behaviours/raindrops.ts', 3, 'code'],
    ['plugins/widgets.mjs', 3, 'code'],
    ['public/_redirects', 3, 'redirects'],
    ['public/game.js', 3, 'servedCode'],
    ['public/old/index.html', 3, 'servedCode'],
    // An XML file opened at its own address can hold a script, written as XHTML.
    ['public/feed.xml', 3, 'servedCode'],
    ['public/page.xhtml', 3, 'servedCode'],
    ['package.json', 3, 'packages'],
    ['package-lock.json', 3, 'packages'],
    ['pnpm-lock.yaml', 3, 'packages'],
    ['.carapace-version', 3, 'packages'],
    ['.gitignore', 3, 'git'],
    ['CNAME', 3, 'rootOther'],
    ['humans.txt', 3, 'rootOther'],
    ['content/script.js', 3, 'otherCode'],
    ['content/page.html', 3, 'otherCode'],
    ['content/.hidden/a.mdoc', 3, 'otherCode'],
    ['content/index.mdoc.js', 3, 'otherCode'],
    ['tools/build.py', 3, 'otherCode'],
    ['docs/thing.xyz', 3, 'otherCode'],
    // 4. Carapace's core.
    ['.github/workflows/check.yml', 4, 'checks'],
    ['.github/rulesets/guard.json', 4, 'checks'],
    ['astro.config.mjs', 4, 'build'],
    ['astro.config.ts', 4, 'build'],
    ['markdoc.config.mjs', 4, 'build'],
    ['postcss.config.cjs', 4, 'build'],
    ['src/styles/postcss.config.js', 4, 'build'],
    ['src/.postcssrc.cjs', 4, 'build'],
    ['src/content.config.ts', 4, 'build'],
    ['tsconfig.json', 4, 'build'],
    ['.env', 4, 'secrets'],
    ['.env.production', 4, 'secrets'],
    ['src/.env.local', 4, 'secrets'],
    ['.npmrc', 4, 'registry'],
    ['wrangler.jsonc', 4, 'host'],
    ['.node-version', 4, 'host'],
    ['public/_headers', 4, 'host'],
    ['public/_worker.js', 4, 'host'],
    ['public/_worker.js/index.js', 4, 'host'],
    ['public/_routes.json', 4, 'host'],
    ['functions/api.ts', 4, 'host'],
    ['scripts/check-after-edit.mjs', 4, 'scripts'],
    ['AGENTS.md', 4, 'instructions'],
    ['CLAUDE.md', 4, 'instructions'],
    // An agent reads the one nearest the file it works on, so the name counts in any folder.
    ['content/AGENTS.md', 4, 'instructions'],
    ['src/components/CLAUDE.md', 4, 'instructions'],
    ['public/.cursorrules', 4, 'instructions'],
    ['content/AGENTS.override.md', 4, 'instructions'],
    ['src/CLAUDE.local.md', 4, 'instructions'],
    ['.claude/settings.json', 4, 'instructions'],
    ['.claude/skills/build-site/SKILL.md', 4, 'instructions'],
    ['docs/agents/layout.md', 4, 'instructions'],
    ['evil.js', 4, 'rootCode'],
    ['.hidden', 4, 'rootCode'],
    ['Makefile', 3, 'rootOther'],
    ['content/../astro.config.mjs', 4, 'odd'],
    ['content//index.mdoc', 4, 'odd'],
    ['', 4, 'odd'],
  ])('%s is level %i (%s)', (path, level, id) => {
    expect(kindOf(path)).toBe(id);
    expect(levelOf(path)).toBe(level);
  });

  test('a path is compared in lower case, so a capital can’t slip past a rule', () => {
    expect(kindOf('.GitHub/workflows/check.yml')).toBe('checks');
    expect(kindOf('Package.json')).toBe('packages');
    expect(kindOf('ASTRO.CONFIG.MJS')).toBe('build');
    expect(kindOf('Agents.md')).toBe('instructions');
    expect(kindOf('Public/_Headers')).toBe('host');
  });

  test('level 1 needs the exact folder, because the build reads no other', () => {
    expect(levelOf('Content/index.mdoc')).toBeGreaterThan(1);
    expect(levelOf('contents/index.mdoc')).toBeGreaterThan(1);
    expect(levelOf('src/content/index.mdoc')).toBeGreaterThan(1);
  });
});

describe('the table', () => {
  test('every kind says what it decides and where the change goes instead, and what to look at when it can be approved', () => {
    for (const [id, kind] of Object.entries(kinds)) {
      expect(kind.name, id).not.toBe('');
      expect(kind.decides, id).toMatch(/\.$/);
      expect(kind.instead, id).toMatch(/\.$/);
      if (kind.level === 4) expect(kind.look, id).toBeUndefined();
      else expect(kind.look, id).toMatch(/\.$/);
    }
  });

  test('imports nothing, so the guard’s Worker can read it', () => {
    expect(readFileSync(`${repo}packages/astro/src/levels.ts`, 'utf8')).not.toMatch(/^import |\brequire\(/m);
  });
});

describe('a change', () => {
  test('takes the highest level among its files, and names only the kinds at that level first', () => {
    const sorted = sort(['content/a.mdoc', 'src/styles/theme.css', 'src/layouts/Site.astro', 'src/blocks.mjs']);
    expect(sorted.level).toBe(3);
    expect(sorted.top.map(({ id }) => id)).toEqual(['blocks', 'layout']);
    expect(sorted.all.map(({ id }) => id)).toEqual(['theme', 'blocks', 'layout']);
  });

  test('of content alone is level 1', () => {
    expect(sort(['content/a.mdoc', 'content/a.jpg'])).toEqual({ level: 1, top: [], all: [] });
  });

  test('with one core file is level 4', () => {
    expect(sort(['content/a.mdoc', '.github/workflows/check.yml']).level).toBe(4);
  });
});

describe('the starter', () => {
  const files = execFileSync('git', ['ls-files', 'starter'], { cwd: repo, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map((file) => file.slice('starter/'.length));

  test('has no file whose level comes from a fallback', () => {
    expect(files.length).toBeGreaterThan(30);
    const unnamed = files.filter((file) => !kinds[kindOf(file)].named);
    expect(unnamed).toEqual([]);
  });

  test('has its files at the levels the spec gives them', () => {
    const at = (level: number): string[] => files.filter((file) => levelOf(file) === level && !file.startsWith('content/'));
    // What an agent changes on an ordinary day is never refused.
    for (const file of ['src/styles/custom.css', 'src/layouts/Site.astro', 'SITE.md', 'content/site.json']) expect(levelOf(file)).toBeLessThan(4);
    // What holds the protection is.
    for (const file of ['.github/workflows/check.yml', 'astro.config.mjs', 'markdoc.config.mjs', 'src/content.config.ts', 'AGENTS.md', 'wrangler.jsonc', 'scripts/check-after-edit.mjs'])
      expect(at(4)).toContain(file);
    expect(at(3)).toEqual(expect.arrayContaining(['package.json', 'package-lock.json', 'src/layouts/Site.astro', 'src/pages/404.astro']));
  });
});
