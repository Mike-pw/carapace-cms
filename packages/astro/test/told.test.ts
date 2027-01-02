import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { findKeys } from '../src/secrets.js';
import { afterEdit, changedAgainstMain, levelLines, levelLinesOnce } from '../src/told.js';
import { isNewer, updateLine } from '../src/update-line.js';

const bin = path.join(import.meta.dirname, '../bin/carapace.js');
const basic = path.join(import.meta.dirname, 'fixtures/basic');

// Made-up keys, each in its service's own format. They are put together here so that no file in
// this repository holds text shaped like a key.
const made = {
  github: `ghp_${'a1B2c3D4e5F6'.repeat(3)}`,
  stripe: `sk_live_${'4eC39HqLyjWDarjtT1zdp7dc'}`,
  aws: `AKIA${'IOSFODNN7EXAMPL2'}`,
  cloudflare: `cfut_${'Zx9'.repeat(14)}`,
  slackHook: `https://hooks.slack.com/services/T${'A1B2C3D4'}/B${'E5F6G7H8'}/${'a1B2c3D4e5F6g7H8i9J0k1L2'}`,
  privateKey: `-----BEGIN ${'RSA PRIVATE'} KEY-----\n${'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7'.repeat(2)}\n`,
};

/** A copy of a site, inside this repository so it finds its packages, in a folder git ignores. */
const copies = path.join(import.meta.dirname, 'fixtures-tmp-told');
rmSync(copies, { recursive: true, force: true });
mkdirSync(copies, { recursive: true });
function site(): string {
  const root = realpathSync(mkdtempSync(path.join(copies, 'site-')));
  cpSync(basic, root, { recursive: true, filter: (from) => !/node_modules|dist$|\.timestamp-/.test(from) });
  return root;
}
afterAll(() => rmSync(copies, { recursive: true, force: true }));

/** The hook, as an agent's tool runs it: the tool's input on stdin, the site's folder in the environment. */
function hook(root: string, toolInput: object): { code: number | null; said: string } {
  const run = spawnSync(process.execPath, [bin, 'after-edit'], {
    input: JSON.stringify({ tool_input: toolInput }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  });
  return { code: run.status, said: run.stderr + run.stdout };
}

describe('keys in a known format', () => {
  test.each([
    ['a GitHub token', made.github],
    ['a Stripe live key', made.stripe],
    ['an AWS access key', made.aws],
    ['a Cloudflare token', made.cloudflare],
    ['a Slack webhook address', made.slackHook],
    ['a private key', made.privateKey],
  ])('finds %s, by kind and line', (kind, key) => {
    expect(findKeys(`first line\nconst value = "${key}";\n`)).toEqual([{ kind, line: 2 }]);
  });

  test.each([
    ['a key AWS prints in its own docs', `AKIA${'IOSFODNN7'}EXAMPLE`],
    ['a private key’s header alone, as a how-to page prints it', `-----BEGIN ${'RSA PRIVATE'} KEY-----\nand then your key goes here`],
    ['Stripe’s own placeholder', 'sk_live_...'],
    ['a Stripe test key, which is a warning and not a refusal', `sk_test_${'4eC39HqLyjWDarjtT1zdp7dc'}`],
    ['a Google key, which Google says is fine in a page', `AIza${'SyA1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q'}`],
    ['an ordinary long word', 'a'.repeat(60)],
  ])('passes %s', (_, text) => expect(findKeys(text)).toEqual([]));
});

describe('the hook after an edit', () => {
  test('an edit to astro.config.mjs comes back at once, with where the change belongs', () => {
    const root = site();
    const { code, said } = hook(root, { file_path: path.join(root, 'astro.config.mjs') });
    expect(code).toBe(2);
    expect(said).toContain('astro.config.mjs  Level 4, not allowed  How the site is built.');
    expect(said).toContain('Carapace Guard refuses a pull request that changes this file');
    expect(said).toContain('A setting goes in carapace.settings.json.');
  });

  test('a made-up key written into a page comes back with its kind and its line, and never the key', () => {
    const root = site();
    writeFileSync(path.join(root, 'content/keys.mdoc'), `---\ntitle: Keys\ndescription: A page that should never have held a key, used by a test of the hook.\n---\n\n# Keys\n\nOur key is ${made.github} today.\n`);
    const { code, said } = hook(root, { file_path: path.join(root, 'content/keys.mdoc') });
    expect(code).toBe(2);
    expect(said).toContain('content/keys.mdoc:8  This line holds a GitHub token. It must not be committed.');
    expect(said).toContain('It belongs in a build secret at the host');
    expect(said).toContain('the owner has to replace the key at the service');
    expect(said).not.toContain(made.github);
    expect(said).not.toContain(made.github.slice(0, 12));
  });

  test('a key in a source file is named too', () => {
    const root = site();
    mkdirSync(path.join(root, 'src/lib'), { recursive: true });
    writeFileSync(path.join(root, 'src/lib/pay.ts'), `export const key = '${made.stripe}';\n`);
    const { lines } = afterEdit(root, { file_path: 'src/lib/pay.ts' });
    expect(lines[0]).toBe('src/lib/pay.ts:1  This line holds a Stripe live key. It must not be committed.');
    expect(lines.join('\n')).not.toContain(made.stripe);
  });

  test('still checks content, as it always has', () => {
    const root = site();
    writeFileSync(path.join(root, 'content/wrong.mdoc'), '---\ntitle: Wrong\ndescription: A page with a block that Carapace does not have, for a test of the hook.\n---\n\n# Wrong\n\n{% carousel /%}\n');
    const { code, said } = hook(root, { file_path: path.join(root, 'content/wrong.mdoc') });
    expect(code).toBe(2);
    expect(said).toContain('content/wrong.mdoc:8');
    expect(said).toContain('Fix these before you write another page. Then run: npm run check');
  });

  test('says nothing about a good edit to a page, or to a style that names no block', () => {
    const root = site();
    for (const file of ['content/index.mdoc', 'src/styles/custom.css']) {
      expect(hook(root, { file_path: path.join(root, file) }), file).toEqual({ code: 0, said: '' });
    }
    expect(afterEdit(root, { file_path: 'src/styles/custom.css', old_string: 'body { margin: 0 }', new_string: 'body { margin: 1px }' }).lines).toEqual([]);
  });

  test('after an edit to a style, a block or the layout it says how far the edit reaches (step L5, point 11)', () => {
    const root = site();
    const page = (words: string): string => `---\ntitle: A page\ndescription: A page made to see which pages an edit to a block or a style reaches, for a test.\n---\n\n# A page\n\n${words}\n`;
    writeFileSync(path.join(root, 'content/cards.mdoc'), page('{% card %}\nOne\n{% /card %}\n\n{% pullquote by="Dana" %}\nFast.\n{% /pullquote %}'));
    writeFileSync(path.join(root, 'content/quote.mdoc'), page('{% pullquote by="Ana" %}\nGood.\n{% /pullquote %}'));
    mkdirSync(path.join(root, 'src/blocks'), { recursive: true });
    writeFileSync(path.join(root, 'src/blocks/Pullquote.astro'), '<blockquote class="pullquote"><slot /></blockquote>\n');
    writeFileSync(path.join(root, 'src/blocks.mjs'), "export const blocks = {\n  pullquote: {\n    description: 'A line someone said.',\n    attributes: { by: { type: 'string' } },\n    component: './src/blocks/Pullquote.astro',\n  },\n};\n");

    // A style: the classes in the edit, each traced to the block its name starts with.
    const style = afterEdit(root, { file_path: 'src/styles/custom.css', old_string: '.card-accent { color: red }', new_string: '.card-accent { color: blue }\n.pullquote footer { margin: 0 }' }).lines;
    expect(style[0]).toBe("src/styles/custom.css  For your information, nothing is wrong. This edit styles 'card', 'pullquote', which 3 pages use: content/cards.mdoc, content/index.mdoc, content/quote.mdoc.");
    expect(style[1]).toContain('npm run check -- --against main');
    // A whole file written at once is read the same way.
    expect(afterEdit(root, { file_path: 'src/styles/custom.css', content: '.pullquote { margin: 0 }' }).lines[0]).toContain("This edit styles 'pullquote'");

    // A value of the theme.
    expect(afterEdit(root, { file_path: 'src/styles/custom.css', new_string: ':root { --accent: #06f; }' }).lines[0]).toContain('This edit sets --accent. A value of the theme reaches every rule that uses it');

    // One of the site's own blocks, by its component and by the file that names it.
    const expected = "For your information, nothing is wrong. The block 'pullquote' is used on 2 pages: content/cards.mdoc, content/quote.mdoc.";
    expect(afterEdit(root, { file_path: 'src/blocks/Pullquote.astro' }).lines[0]).toBe(`src/blocks/Pullquote.astro  ${expected}`);
    expect(afterEdit(root, { file_path: 'src/blocks.mjs' }).lines[0]).toBe(`src/blocks.mjs  ${expected}`);

    // The layout reaches every page, so it gives the number and three kinds of page to look at.
    const layout = hook(root, { file_path: path.join(root, 'src/layouts/Site.astro') });
    expect(layout.code).toBe(2);
    expect(layout.said).toMatch(/src\/layouts\/Site\.astro {2}For your information, nothing is wrong\. A layout or a behaviour can reach every page, and the site has \d+\./);
  });

  test('says nothing about a file outside the site, and nothing when there is no input', () => {
    const root = site();
    expect(afterEdit(root, { file_path: '/etc/hosts' })).toEqual({ lines: [], content: false });
    expect(afterEdit(root, { file_path: '../other/astro.config.mjs' })).toEqual({ lines: [], content: false });
    const empty = spawnSync(process.execPath, [bin, 'after-edit'], { input: '', encoding: 'utf8' });
    expect(empty.status).toBe(0);
  });

  test('a shell command that names content/ has the pages checked', () => {
    expect(afterEdit(site(), { command: 'cat > content/new.mdoc <<EOF' }).content).toBe(true);
    expect(afterEdit(site(), { command: 'ls src' }).content).toBe(false);
  });
});

describe('the starter’s hook file', () => {
  const script = path.join(import.meta.dirname, '../../../starter/scripts/check-after-edit.mjs');
  const through = (root: string, toolInput: object) =>
    spawnSync(process.execPath, [script], { input: JSON.stringify({ tool_input: toolInput }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root } });

  test('hands the edit to the package’s command, and hands back what it says', () => {
    const root = site();
    mkdirSync(path.join(root, 'node_modules/@carapace-cms'), { recursive: true });
    symlinkSync(path.join(import.meta.dirname, '..'), path.join(root, 'node_modules/@carapace-cms/astro'), 'junction');
    const run = through(root, { file_path: path.join(root, 'astro.config.mjs') });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('A setting goes in carapace.settings.json.');
    expect(through(root, { file_path: path.join(root, 'content/index.mdoc') }).status).toBe(0);
  });

  test('does nothing in a site whose packages aren’t installed yet', () => {
    const run = through(site(), { file_path: 'astro.config.mjs' });
    expect(run.status).toBe(0);
    expect(run.stderr).toBe('');
  });
});

describe('what carapace check says about the files a change touches', () => {
  test('names each kind at level 3 or 4, the refused first, with where the change belongs', () => {
    const lines = levelLines(['content/a.mdoc', 'src/styles/theme.css', 'src/layouts/Site.astro', 'astro.config.mjs']);
    expect(lines[2]).toBe('astro.config.mjs  Level 4, not allowed  How the site is built. The build’s own config. The build runs these files as code, before any check reads them.');
    expect(lines[3]).toMatch(/^ {2}fix: Undo this change\. A setting goes in carapace\.settings\.json\./);
    expect(lines[5]).toMatch(/^src\/layouts\/Site\.astro {2}Level 3, needs the owner’s OK {2}The layout\./);
    expect(lines.at(-1)).toContain('A pull request with a level 4 file in it is refused whole.');
    // Levels 1 and 2 need nobody, so they aren't named.
    expect(lines.some((line) => line.startsWith('src/styles/theme.css') || line.startsWith('content/a.mdoc'))).toBe(false);
  });

  test('says nothing for content and the theme alone, and a CSS rule waits for the owner', () => {
    expect(levelLines(['content/a.mdoc', 'src/styles/theme.css', 'content/site.json'])).toEqual([]);
    const rules = levelLines(['content/a.mdoc', 'src/styles/custom.css']);
    expect(rules[2]).toBe('src/styles/custom.css  Level 3, needs the owner’s OK  CSS rules. How any part of a page is drawn. A rule can move, cover or hide anything on a page.');
    expect(rules[3]).toContain('A colour, a font or a size is a named value in src/styles/theme.css, which passes by itself.');
  });

  test('the text is said in full once, then as one line while it is the same, and a refused file is always in full', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-once-'));
    const changed = ['content/a.mdoc', 'src/layouts/Site.astro'];
    // With no node_modules there is nowhere to keep what was said.
    expect(levelLinesOnce(root, changed)).toEqual(levelLines(changed));
    expect(levelLinesOnce(root, changed)).toEqual(levelLines(changed));
    mkdirSync(path.join(root, 'node_modules'));
    expect(levelLinesOnce(root, changed)).toEqual(levelLines(changed));
    expect(levelLinesOnce(root, changed)).toEqual(['As the last check said: src/layouts/Site.astro still needs the owner’s OK.']);
    // Another file is news.
    const more = [...changed, 'src/styles/custom.css'];
    expect(levelLinesOnce(root, more)).toEqual(levelLines(more));
    expect(levelLinesOnce(root, more)).toEqual(['As the last check said: src/styles/custom.css, src/layouts/Site.astro still need the owner’s OK.']);
    const refused = [...changed, 'astro.config.mjs'];
    expect(levelLinesOnce(root, refused)).toEqual(levelLines(refused));
    expect(levelLinesOnce(root, refused)).toEqual(levelLines(refused));
    expect(levelLinesOnce(root, ['content/a.mdoc'])).toEqual([]);
    rmSync(root, { recursive: true, force: true });
  });

  test('with --changed, the lines follow the result and the exit code doesn’t change', () => {
    const root = site();
    const list = path.join(root, 'changed.txt');
    writeFileSync(list, 'content/index.mdoc\nsrc/blocks.mjs\n');
    const run = spawnSync(process.execPath, [bin, 'check', '--no-build', '--root', root, '--changed', list, '--statement', path.join(root, 'statement.md')], { encoding: 'utf8' });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('src/blocks.mjs  Level 3, needs the owner’s OK  The site’s own blocks.');
    expect(run.stdout).toContain('needs the owner’s OK. The site’s first build is one pull request whatever it holds. After that, keep it apart');
  });

  test('with no list, git says what this branch changed against main', () => {
    const root = site();
    const git = (...args: string[]): string => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], { cwd: root, encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'the site');
    expect(changedAgainstMain(root)).toEqual([]);
    git('checkout', '-q', '-b', 'change');
    mkdirSync(path.join(root, 'src/styles'), { recursive: true });
    writeFileSync(path.join(root, 'src/styles/custom.css'), '/* a change */\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'a style');
    // One committed, one changed and not committed, one new and untracked.
    writeFileSync(path.join(root, 'astro.config.mjs'), '// changed\n');
    writeFileSync(path.join(root, 'evil.js'), '// new\n');
    expect(changedAgainstMain(root)).toEqual(['astro.config.mjs', 'evil.js', 'src/styles/custom.css']);

    const run = spawnSync(process.execPath, [bin, 'check', '--no-build', '--root', root], { encoding: 'utf8' });
    expect(run.stdout).toContain('astro.config.mjs  Level 4, not allowed');
    expect(run.stdout).toContain('evil.js  Level 4, not allowed  A new file at the top of the repository.');
  });

  test('a folder that isn’t a git repository, or sits inside a bigger one, gets no lines', () => {
    expect(changedAgainstMain(site())).toEqual([]);
    expect(changedAgainstMain(basic)).toEqual([]);
    expect(changedAgainstMain(mkdtempSync(path.join(tmpdir(), 'carapace-told-')))).toEqual([]);
  });
});

describe('the line for a site that has fallen behind', () => {
  const npm = (body: unknown, ok = true): typeof fetch => (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as typeof fetch;

  test('names both versions and the command, when npm has a newer one', async () => {
    expect(await updateLine('0.1.8', npm({ version: '0.2.0' }))).toBe(
      'A newer Carapace is out: 0.2.0. This site has 0.1.8. To update, run npm install @carapace-cms/astro@0.2.0 and open a pull request that holds package.json and package-lock.json and nothing else.',
    );
  });

  test('says nothing when the site is up to date, ahead on a beta, or npm sends anything odd', async () => {
    expect(await updateLine('0.2.0', npm({ version: '0.2.0' }))).toBeNull();
    expect(await updateLine('0.2.0-beta.1', npm({ version: '0.1.8' }))).toBeNull();
    expect(await updateLine('0.1.8', npm({ version: '$(rm -rf ~)' }))).toBeNull();
    expect(await updateLine('0.1.8', npm({}))).toBeNull();
    expect(await updateLine('0.1.8', npm({ version: '9.9.9' }, false))).toBeNull();
  });

  test('says nothing when there is no network', async () => {
    const down = (async () => {
      throw new Error('getaddrinfo ENOTFOUND');
    }) as typeof fetch;
    expect(await updateLine('0.1.8', down)).toBeNull();
  });

  test('a release is newer than its own beta, and a later beta than an earlier one', () => {
    expect(isNewer('0.2.0', '0.2.0-beta.1')).toBe(true);
    expect(isNewer('0.2.0-beta.2', '0.2.0-beta.1')).toBe(true);
    expect(isNewer('0.2.0-beta.10', '0.2.0-beta.9')).toBe(true);
    expect(isNewer('0.2.0-beta.1', '0.2.0')).toBe(false);
    expect(isNewer('0.1.9', '0.1.10')).toBe(false);
  });

  test('the check workflow’s command asks nothing of npm', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(path.join(import.meta.dirname, '../src/ci.ts'), 'utf8')).toContain("'--no-update-line'");
  });
});
