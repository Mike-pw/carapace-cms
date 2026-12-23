import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import Markdoc from '@markdoc/markdoc';
import { describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { check } from '../src/check/index.js';
import { formatPage } from '../src/format.js';
import { packageVersion, versionFile } from '../src/version.js';

const fixtures = path.join(import.meta.dirname, 'fixtures');
const website = path.join(import.meta.dirname, '../../../apps/website');
const bin = path.join(import.meta.dirname, '../bin/carapace.js');

/** Every page of every fixture, and of the website, as its path from the repo's packages/astro folder. */
const allPages = [...readdirSync(fixtures).map((name) => path.join(fixtures, name)), website].flatMap((root) =>
  readdirSync(path.join(root, 'content'), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.mdoc'))
    .map((file) => path.join(root, 'content', file)),
);

const frontmatter = '---\ntitle: Opening hours\ndescription: When the shop is open.\n---\n';
/** A page in canonical form, with this body. The body starts on line 8. */
const page = (body: string): string => `${frontmatter}\n# Opening hours\n\n${body}`;

/** A site on disk, with the version file and these files. */
function site(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-'));
  for (const [file, source] of Object.entries({ [versionFile]: `${packageVersion}\n`, ...files })) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), source);
  }
  return root;
}

async function carapace(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [bin, ...args]);
    return { code: 0, stdout, stderr };
  } catch (error) {
    const { code = 1, stdout = '', stderr = '' } = error as { code?: number; stdout?: string; stderr?: string };
    return { code, stdout, stderr };
  }
}

describe('formatting', () => {
  test('finds every page', () => {
    // 33 on the website, and the fixtures' own.
    expect(allPages.length).toBeGreaterThan(40);
  });

  test.each(allPages.map((file) => [path.relative(path.join(import.meta.dirname, '../../..'), file), file]))(
    '%s is in canonical form, and formatting it twice gives the same bytes',
    (_, file) => {
      const source = readFileSync(file, 'utf8');
      expect(formatPage(source)).toEqual({ status: 'formatted' });
      const once = Markdoc.format(Markdoc.parse(source));
      expect(Markdoc.format(Markdoc.parse(once))).toBe(once);
    },
  );

  test('rewrites a page and reports the first line that changes', () => {
    const result = formatPage(page('{% callout type="note" %}\nHi\n{% /callout %}\nAfter.\n'));
    expect(result).toEqual({
      status: 'changed',
      text: page('{% callout type="note" %}\nHi\n{% /callout %}\n\nAfter.\n'),
      line: 11,
    });
    // The result is stable: formatting it again changes nothing.
    if (result.status === 'changed') expect(formatPage(result.text)).toEqual({ status: 'formatted' });
  });

  test('renumbers an ordered list and turns Windows line endings into plain ones', () => {
    expect(formatPage(page('1. One\n2. Two\n'))).toMatchObject({ status: 'changed', line: 9 });
    expect(formatPage(page('Text.\n').replaceAll('\n', '\r\n'))).toMatchObject({ status: 'changed', line: 1, text: page('Text.\n') });
  });
});

describe('the guard', () => {
  test('refuses a tag shown as text with a backslash, which formatting would make a real tag', () => {
    expect(formatPage(page('Write\n\\{% card %} for a card.\n'))).toEqual({
      status: 'refused',
      line: 9,
      message:
        'A tag is shown as text with a backslash (\\{%), and carapace format would turn it into a real tag, so the page is left unformatted.',
      fix: 'Put the tag in backticks to show it as code, like `{% card %}`, and take the backslash out.',
      checked: true,
    });
  });

  test.each([
    ['1\\. Not a list.', '\\.'],
    ['\\- Not a list.', '\\-'],
    ['Not \\*emphasis\\*.', '\\*'],
    ['Not \\_emphasis\\_.', '\\_'],
    ['\\[Not\\](a-link)', '\\['],
  ])('refuses %s, whose backslash formatting would drop', (body, escape) => {
    expect(formatPage(page(`${body}\n`))).toEqual({
      status: 'refused',
      line: 8,
      message: `The backslash in '${escape}' keeps it from being Markdown, and carapace format would drop it and change the page, so the page is left unformatted.`,
      fix: `Write it without the backslash: put it in backticks to show it as code, or reword the line so '${escape.slice(1)}' isn't read as Markdown.`,
    });
  });

  test('leaves a backslash alone where formatting keeps it', () => {
    expect(formatPage(page('\\# Not a heading, `\\{% card %}` in code.\n'))).toEqual({ status: 'formatted' });
    // Mid-line, > is never a quote, so dropping its backslash changes nothing, and the guard lets it through.
    expect(formatPage(page('A \\> B.\n'))).toEqual({ status: 'changed', line: 8, text: page('A > B.\n') });
  });

  test('leaves a page Markdoc can’t read to the content check, which names the error', () => {
    // Formatting would add {% /card %} at the end of the file.
    expect(formatPage(page('{% card %}\nText.\n'))).toEqual({ status: 'unreadable', line: 8 });
  });
});

describe('carapace check', () => {
  test('flags an unformatted page at the first line that differs, with the fix', () => {
    const root = site({ 'content/index.mdoc': page('{% callout type="note" %}\nHi\n{% /callout %}\nAfter.\n') });
    expect(check(root).problems).toEqual([
      {
        level: 'error',
        file: 'content/index.mdoc',
        line: 11,
        message: 'The page is not in canonical form, from this line on.',
        fix: 'Run carapace format.',
      },
    ]);
  });

  test('gives a page the guard refuses its own fix, not one that would lead nowhere', () => {
    const root = site({ 'content/index.mdoc': page('Not \\*emphasis\\*.\n') });
    expect(check(root).problems.map(({ line, fix }) => `${line}: ${fix}`)).toEqual([
      "8: Write it without the backslash: put it in backticks to show it as code, or reword the line so '*' isn't read as Markdown.",
    ]);
  });

  test('leaves a tag shown with a backslash to the content check, which already refuses it', () => {
    const root = site({ 'content/index.mdoc': page('Write\n\\{% card %} for a card.\n') });
    expect(check(root).problems.map(({ line, message, fix }) => `${line}: ${message} ${fix}`)).toEqual([
      '9: A tag on this line is not complete, so it would show as text. Write the whole tag on one line, from {% to %}. To show a tag as an example, put it in backticks.',
    ]);
  });

  test('says nothing about format on a page Markdoc can’t read, where the content check speaks', () => {
    const root = site({ 'content/index.mdoc': page('{% card %}\nText.\n') });
    expect(check(root).problems.map(({ line, message }) => `${line}: ${message}`)).toEqual(["8: 'card' is not closed."]);
  });

  test('fails a site with no version file, and names the installed version in the fix', () => {
    const root = site({ 'content/index.mdoc': page('Text.\n') });
    rmSync(path.join(root, versionFile));
    expect(check(root).problems).toEqual([
      {
        level: 'error',
        file: '.carapace-version',
        line: 1,
        message: 'The site has no .carapace-version file.',
        fix: `Write ${packageVersion}, the installed version of @carapace-cms/astro, in a file named .carapace-version at the site's root, and commit it.`,
      },
    ]);
  });

  test('fails a version file that holds something other than a version', () => {
    const root = site({ [versionFile]: 'latest\n', 'content/index.mdoc': page('Text.\n') });
    expect(check(root).problems.map(({ file, message }) => `${file}: ${message}`)).toEqual([
      `.carapace-version: .carapace-version should hold a version such as ${packageVersion}, and it holds 'latest'.`,
    ]);
  });

  test('passes a site whose pages are formatted and whose version file is there', () => {
    expect(check(site({ 'content/index.mdoc': page('Text.\n') })).problems).toEqual([]);
  });
});

describe('carapace format', () => {
  test('rewrites what it can, leaves the rest with a reason, and changes nothing the second time', async () => {
    const refused = page('Write\n\\{% card %} for a card.\n');
    const root = site({
      'content/index.mdoc': page('Text.\n'),
      'content/about.mdoc': page('1. One\n2. Two\n'),
      'content/docs/tags.mdoc': refused,
    });

    const first = await carapace('format', '--root', root);
    expect(first.stdout).toBe(
      [
        'content/about.mdoc  formatted',
        '',
        'content/docs/tags.mdoc:9  left alone  A tag is shown as text with a backslash (\\{%), and carapace format would turn it into a real tag, so the page is left unformatted.',
        '  fix: Put the tag in backticks to show it as code, like `{% card %}`, and take the backslash out.',
        '',
        '1 page formatted, 1 left alone. 3 pages read.',
        '',
      ].join('\n'),
    );
    expect(first.code).toBe(1);
    expect(readFileSync(path.join(root, 'content/about.mdoc'), 'utf8')).toBe(page('1. One\n1. Two\n'));
    expect(readFileSync(path.join(root, 'content/docs/tags.mdoc'), 'utf8')).toBe(refused);

    writeFileSync(path.join(root, 'content/docs/tags.mdoc'), page('Write `{% card %}` for a card.\n'));
    const second = await carapace('format', '--root', root);
    expect(second.stdout).toBe('All 3 pages already formatted.\n');
    expect(second.code).toBe(0);
    expect(check(root).problems).toEqual([]);
  });

  test('says where to run it when there is no content folder', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-'));
    const result = await carapace('format', '--root', root);
    expect(result.stderr).toBe(`There is no content/ folder in ${root}. Run carapace format from the site's root, or pass --root.\n`);
    expect(result.code).toBe(1);
  });
});
