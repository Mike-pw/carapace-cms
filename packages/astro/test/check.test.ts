import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { check, checkPage, report, type FindFile, type Problem } from '../src/check/index.js';
import { legacyList } from '../src/legacy.js';
import { loadSettings } from '../src/load-settings.js';
import { settingsFrom } from '../src/settings.js';

const fixture = (name: string): string => path.join(import.meta.dirname, 'fixtures', name);
const bin = path.join(import.meta.dirname, '../bin/carapace.js');

/**
 * Runs the real command, the way a person or CI does. `pnpm test` builds it first.
 * The tests here pass --no-build or have content errors, so none of them builds a
 * fixture. The ones that build are in build.test.ts, where one build runs at a time.
 */
async function carapace(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [bin, ...args]);
    return { code: 0, stdout, stderr };
  } catch (error) {
    const { code = 1, stdout = '', stderr = '' } = error as { code?: number; stdout?: string; stderr?: string };
    return { code, stdout, stderr };
  }
}

// A valid page: four lines of metadata, a blank line, the title, a blank line. The body starts on line 8.
const frontmatter = '---\ntitle: Opening hours\ndescription: When the shop is open.\n---\n';
const page = (body: string): string => `${frontmatter}\n# Opening hours\n\n${body}`;
const bodyStarts = 8;

const problemsIn = (source: string): Problem[] => checkPage(source, 'content/index.mdoc');
/** An old block is refused by name on each use (block-grammar.test.ts). Its own rules are still read, and these tests are about them. */
const oldName = ({ message }: Problem): boolean => message.endsWith('is an old block. It no longer works.');
/** The errors, with no warning and no old name. */
const errors = (source: string): string[] => problemsIn(source).filter((each) => each.level === 'error' && !oldName(each)).map(({ line, message }) => `${line}: ${message}`);
/** Every problem in a page, as `line: message`. */
const found = (source: string): string[] => problemsIn(source).map(({ line, message }) => `${line}: ${message}`);

describe('the line', () => {
  // The proof of concept showed Markdoc's line one early: it counts from 0, and a file counts from 1.
  test('is the line of the tag itself, not the blank line before it', () => {
    const source = page('A paragraph.\n\n{% callout type="danger" %}\nText.\n{% /callout %}\n');
    expect(source.split('\n')[9]).toBe('{% callout type="danger" %}');
    expect(problemsIn(source).map(({ line }) => line)).toEqual([10]);
  });

  test('is the line inside a paragraph, not the line the paragraph starts on', () => {
    expect(found(page('One line.\nA second line.\nThen {% $name %} on the third.\n'))).toEqual([
      `${bodyStarts + 2}: Variables are not allowed. Found $name.`,
    ]);
  });

  test('is the line of a tag that is closed further down', () => {
    expect(found(page('{% card %}\nText.\n\nMore.\n{% /card %}\n\n{% lightbox %}\nText.\n{% /lightbox %}\n'))).toEqual([
      `${bodyStarts + 6}: 'lightbox' is not a tag in the registry.`,
    ]);
  });
});

describe('a page with five problems', () => {
  const root = fixture('problems');
  const expected = readFileSync(path.join(root, 'expected.txt'), 'utf8');

  test('has every one reported in one run, each on its own line', () => {
    const { pages, problems } = check(root);
    expect(pages).toBe(1);
    expect(problems.map(({ file, line, level }) => `${file}:${line} ${level}`)).toEqual([
      'content/index.mdoc:1 error', // no description
      'content/index.mdoc:7 error', // an unknown tag
      'content/index.mdoc:11 error', // an unknown attribute
      'content/index.mdoc:15 error', // a value that isn't allowed
      'content/index.mdoc:19 error', // a second '# ' heading
    ]);
    expect(report({ pages, problems })).toBe(expected);
  });

  test('every problem has a fix line', () => {
    for (const { fix, message } of check(root).problems) expect(fix.trim(), message).not.toBe('');
  });

  test('the command prints the same, and exits with 1', async () => {
    const result = await carapace('check', '--root', root);
    // Nothing is built while the content has errors, as in a build.
    expect(result.stdout).toBe(`${expected}\nThe built pages are checked once the content has no errors. Broken links, pages opened in a browser and what changed against main come then, so expect a second round.\n`);
    expect(result.code).toBe(1);
  });

  test('--json gives the same problems as data', async () => {
    const result = await carapace('check', '--json', '--root', root);
    expect(result.code).toBe(1);
    const data = JSON.parse(result.stdout);
    expect(data).toMatchObject({ pages: 1, errors: 5, warnings: 0, built: null });
    expect(data.problems).toEqual(check(root).problems);
    expect(Object.keys(data.problems[0])).toEqual(['level', 'file', 'line', 'message', 'fix']);
  });
});

describe('the command', () => {
  test('with --no-build, checks the content only', async () => {
    const result = await carapace('check', '--no-build', '--root', fixture('basic'));
    expect(result.stdout).toBe('No problems in 5 pages.\n');
    expect(result.code).toBe(0);
  });

  test('says so when there is no content folder', async () => {
    const result = await carapace('check', '--root', import.meta.dirname);
    expect(result.stderr).toContain('There is no content/ folder');
    expect(result.code).toBe(1);
  });

  test('with --changed and --statement, writes the statement for a pull request', async () => {
    const work = mkdtempSync(path.join(tmpdir(), 'carapace-'));
    const changed = path.join(work, 'changed.txt');
    const out = path.join(work, 'statement.md');
    writeFileSync(changed, 'astro.config.mjs\ncontent/index.mdoc\n');
    const result = await carapace('check', '--no-build', '--root', fixture('basic'), '--changed', changed, '--statement', out);
    expect(result.code).toBe(0);
    const text = readFileSync(out, 'utf8');
    expect(text).toContain('- **The site’s settings:** `astro.config.mjs`.');
    expect(text).toContain('Every check passed, on ');

    // A site with errors still gets its statement, and the command still fails.
    const failing = await carapace('check', '--root', fixture('problems'), '--changed', changed, '--statement', out);
    expect(failing.code).toBe(1);
    expect(readFileSync(out, 'utf8')).toContain('This change isn’t ready to merge.');
  });

  test('--changed and --statement go together', async () => {
    const result = await carapace('check', '--no-build', '--root', fixture('basic'), '--statement', path.join(tmpdir(), 'x.md'));
    expect(result.stderr).toContain('carapace check takes --changed and --statement together.');
    expect(result.code).toBe(1);
  });

  test('refuses a command or an option it does not have', async () => {
    expect((await carapace('publish')).stderr).toContain("carapace has no command 'publish'.");
    expect((await carapace('check', '--fast')).stderr).toContain("carapace check takes no option '--fast'.");
    expect((await carapace('--help')).code).toBe(0);
  });
});

describe('metadata', () => {
  test('is needed', () => {
    expect(found('# Opening hours\n')).toEqual(['1: The page has no metadata.']);
  });

  test('needs a title and a description', () => {
    expect(found('---\nnoindex: true\n---\n\n# Opening hours\n')).toEqual([
      "1: The metadata needs 'title'.",
      "1: The metadata needs 'description'.",
    ]);
  });

  test('takes no field outside the schema, and says which line it is on', () => {
    const [problem] = problemsIn('---\ntitle: Opening hours\ndescription: When.\nauthor: Mike\n---\n\n# Opening hours\n');
    expect(problem).toMatchObject({ line: 4, message: "The metadata has no field 'author'." });
    expect(problem?.fix).toContain('title, description, seoTitle, image, date, updated, draft, noindex');
    expect(problemsIn('---\ntitle: T\ndescription: D\ndescripton: E\n---\n\n# T\n')[0]?.fix).toContain("Did you mean 'description'?");
    // A name with a character a pattern reads is still found on its line.
    expect(problemsIn('---\ntitle: T\ndescription: D\nc++: true\n---\n\n# T\n')[0]).toMatchObject({ line: 4, message: "The metadata has no field 'c++'." });
  });

  test('checks the type of each field', () => {
    expect(found('---\ntitle: Opening hours\ndescription: When.\ndraft: maybe\ndate: soon\n---\n\n# Opening hours\n')).toEqual([
      "4: Metadata field 'draft' must be true or false.",
      "5: Metadata field 'date' must be a date.",
    ]);
  });

  test('takes every field in the schema', () => {
    const all = '---\ntitle: T\ndescription: D\nseoTitle: S\nimage: ./share.png\ndate: 2026-07-10\nupdated: 2026-07-11\ndraft: true\nnoindex: true\n---\n\n# T\n';
    expect(found(all)).toEqual([]);
  });

  test('has to be valid YAML', () => {
    const [problem, ...rest] = problemsIn('---\ntitle: Opening hours\ndescription: "When\n---\n\n# Opening hours\n');
    expect(problem?.message).toContain('The metadata is not valid YAML');
    expect(rest).toEqual([]);
  });
});

describe('one heading', () => {
  test('a page with no title heading', () => {
    // Line 5 is the first line after the metadata, where the title goes.
    expect(found(`${frontmatter}\nJust text.\n`)).toEqual(["5: The page has no '# ' heading."]);
  });

  test('a title inside a block counts', () => {
    expect(found(`${frontmatter}\n{% section %}\n# Opening hours\n{% /section %}\n`)).toEqual([]);
  });
});

describe('block tags go on their own lines', () => {
  test('a block on one line is refused, with how to write it', () => {
    const [problem, ...rest] = problemsIn(page('{% card %}Text.{% /card %}\n'));
    expect(problem).toMatchObject({
      line: bodyStarts,
      message: "'card' must have its opening and closing tags on their own lines.",
      fix: 'Put {% card %} on one line, the content on the next lines, and {% /card %} on its own line.',
    });
    expect(rest).toEqual([]);
  });

  test('so is a block in the middle of a sentence', () => {
    expect(found(page('See the film {% embed src="./a.mp4" alt="A door" /%} here.\n'))).toEqual([
      `${bodyStarts}: 'embed' must have its opening and closing tags on their own lines.`,
    ]);
  });

  test('an icon is the exception', () => {
    expect(found(page('Free {% icon name="check" label="Included" /%} delivery.\n\n{% icon name="x" /%}\n'))).toEqual([]);
  });
});

describe('HTML written into a page', () => {
  test('is a warning, because the page would show it as text', () => {
    expect(problemsIn(page('<div class="box">Hello</div>\n'))).toEqual([
      {
        level: 'warn',
        file: 'content/index.mdoc',
        line: bodyStarts,
        message: `<div class="box"> is HTML written into the page. A page shows it as text and doesn't read it as HTML.`,
        fix: 'Use a block from the block reference in its place, or plain Markdown. To show these characters on purpose, put them in backticks.',
      },
    ]);
  });

  test('a script says it never runs, and that the owner should be told', () => {
    const [problem, ...rest] = problemsIn(page('Text.\n\n<script src="/game.js"></script>\n'));
    expect(rest).toEqual([]);
    expect(problem).toMatchObject({
      level: 'warn',
      line: bodyStarts + 2,
      message: '<script src="/game.js"> is a script written into the page. A page never runs one, so a visitor would see it as text.',
    });
    expect(problem?.fix).toContain('tell the site owner that content can’t hold a script');
  });

  test.each([
    ['in backticks', 'Use `<b>` for bold.\n'],
    ['in a code block', '```html\n<p>code</p>\n```\n'],
    ['a less-than sign', 'Is 1 < 2 and 3 > 2? And a <3.\n'],
    ['an address in angle brackets', 'See <https://example.com/>.\n'],
  ])('%s is not HTML', (_, body) => {
    expect(found(page(body))).toEqual([]);
  });
});

describe('alt text', () => {
  test('embed needs alt', () => {
    expect(found(page('{% embed src="./a.mp4" /%}\n'))).toEqual([`${bodyStarts}: 'embed' needs the attribute 'alt'.`]);
    expect(found(page('{% embed src="./a.mp4" alt="  " /%}\n'))).toEqual([`${bodyStarts}: 'embed' needs alt text.`]);
    expect(found(page('{% embed src="./a.mp4" alt="A tour" /%}\n'))).toEqual([]);
  });

  test('the old media needs alt', () => {
    const [problem, ...rest] = problemsIn(page('{% media src="./a.jpg" /%}\n')).filter((each) => each.level === 'error' && !oldName(each));
    expect(problem).toMatchObject({ line: bodyStarts, message: "'media' needs alt text." });
    expect(problem?.fix).toContain('decorative=true');
    expect(rest).toEqual([]);
    expect(errors(page('{% media src="./a.jpg" alt="  " /%}\n'))).toEqual([`${bodyStarts}: 'media' needs alt text.`]);
  });

  test('or decorative=true', () => {
    expect(errors(page('{% media src="./a.jpg" decorative=true /%}\n'))).toEqual([]);
    expect(errors(page('{% media src="./a.jpg" alt="A red door" /%}\n'))).toEqual([]);
    expect(errors(page('{% media src="./a.jpg" decorative=false /%}\n'))).toEqual([`${bodyStarts}: 'media' needs alt text.`]);
  });

  test('a Markdown image needs it too', () => {
    expect(found(page('![](./a.jpg)\n'))).toEqual([`${bodyStarts}: The image has no alt text.`]);
    expect(found(page('![A red door](./a.jpg)\n'))).toEqual([]);
  });
});

describe('the registry is the whole grammar', () => {
  test('if is refused', () => {
    expect(found(page('{% if true %}\nShown.\n{% /if %}\n'))).toEqual([
      `${bodyStarts}: The 'if' tag is not allowed. Content never holds logic.`,
    ]);
  });

  test('else is refused, on its own line', () => {
    expect(found(page('{% if true %}\nShown.\n{% else /%}\nHidden.\n{% /if %}\n'))).toEqual([
      `${bodyStarts}: The 'if' tag is not allowed. Content never holds logic.`,
      `${bodyStarts + 2}: The 'else' tag is not allowed. Content never holds logic.`,
    ]);
  });

  test('partial is refused', () => {
    expect(found(page('{% partial file="footer.mdoc" /%}\n'))).toEqual([
      `${bodyStarts}: The 'partial' tag is not allowed. A page holds all of its own content.`,
    ]);
  });

  test('slot is refused', () => {
    expect(found(page('{% card %}\n{% slot "top" %}\nText.\n{% /slot %}\n{% /card %}\n'))).toEqual([
      `${bodyStarts + 1}: The 'slot' tag is not allowed. No block has slots.`,
    ]);
  });

  test('a variable is refused, in the text and as a value', () => {
    expect(found(page('Hello {% $user.name %}.\n'))).toEqual([`${bodyStarts}: Variables are not allowed. Found $user.name.`]);
    expect(found(page('{% card href=$link %}\nText.\n{% /card %}\n'))).toEqual([
      `${bodyStarts}: Variables are not allowed. Found $link.`,
    ]);
  });

  test('a function is refused, in the text and as a value', () => {
    expect(found(page('Hello {% upper("you") %}.\n'))).toEqual([`${bodyStarts}: Functions are not allowed. Found upper().`]);
    expect(found(page('{% card href=default($link, "/pricing/") %}\nText.\n{% /card %}\n'))).toEqual([
      `${bodyStarts}: Functions are not allowed. Found default().`,
    ]);
  });

  test('a class on a block that doesn’t lay the page out, and an id on any block, are refused', () => {
    expect(found(page('{% callout .big %}\nText.\n{% /callout %}\n'))).toEqual([`${bodyStarts}: A class can't be set on 'callout'.`]);
    expect(found(page('{% card #first %}\nText.\n{% /card %}\n'))).toEqual([`${bodyStarts}: An id can't be set on 'card'.`]);
    expect(found(page('{% details summary="More" class="big" %}\nText.\n{% /details %}\n'))).toEqual([`${bodyStarts}: A class can't be set on 'details'.`]);
  });

  test('a class or an id on Markdown is refused', () => {
    const refused = [`${bodyStarts}: A class or an id can't be set on Markdown.`];
    expect(found(page('## Prices {% .big %}\n'))).toEqual(refused);
    expect(found(page('## Prices {% #prices %}\n'))).toEqual(refused);
    expect(found(page('A paragraph. {% id="first" %}\n'))).toEqual(refused);
    expect(found(page('A paragraph. {% class="big" %}\n'))).toEqual(refused);
  });

  test('a block that lays the page out takes a name of the site’s own, written as Markdoc’s dot or as class', () => {
    expect(problemsIn(page('{% section .intro .wide-type %}\nText.\n{% /section %}\n\n{% card class="lead" %}\nText.\n{% /card %}\n\n{% hero .big %}\n# A second heading is its own problem\n{% /hero %}\n')).filter(({ message }) => /name/.test(message))).toEqual([]);
  });

  test('a name Carapace’s own stylesheet uses, one that isn’t a name, and a name on a block that takes none are refused', () => {
    const told = (source: string): string[] => problemsIn(page(source)).map(({ message, fix }) => `${message} ${fix}`);
    expect(told('{% section .reveal-wait %}\nText.\n{% /section %}\n')).toEqual([
      "'.reveal-wait' is a name Carapace’s own stylesheet uses, so it would change how the block is drawn. Pick one of the site’s own, such as .site-reveal-wait. Write a name of the site’s own after a dot, such as {% section .intro %}, and style it as .intro in src/styles/custom.css.",
    ]);
    expect(told('{% card class="Bad_Name" %}\nText.\n{% /card %}\n')[0]).toContain("A block’s name is small letters, digits and hyphens, starting with a letter, such as .intro. Got '.Bad_Name' instead.");
    expect(told('{% callout .loud %}\nText.\n{% /callout %}\n')[0]).toBe("A class can't be set on 'callout'. Remove it. Styling comes from the block's own attributes: type, visible, close. A name for the site's own styles goes on the block that holds this one: section, grid, stack, card, hero.");
  });

  test('a tag outside the registry gets the nearest name', () => {
    const [problem] = problemsIn(page('{% callot %}\nText.\n{% /callot %}\n'));
    expect(problem?.message).toBe("'callot' is not a tag in the registry.");
    expect(problem?.fix).toBe("Did you mean 'callout'? blocks.md lists every block. Or write it as plain Markdown.");
  });

  test('a name another tool uses gets the block that does that job here, and a name that means nothing gets the list', () => {
    const fixOf = (tag: string): string | undefined => problemsIn(page(`{% ${tag} %}\nText.\n{% /${tag} %}\n`))[0]?.fix;
    expect(fixOf('pricing-table')).toBe("Did you mean 'plan'? blocks.md lists every block. Or write it as plain Markdown.");
    expect(fixOf('testimonial')).toBe("Did you mean 'quote'? blocks.md lists every block. Or write it as plain Markdown.");
    expect(fixOf('faq')).toBe("Did you mean 'details'? blocks.md lists every block. Or write it as plain Markdown.");
    expect(fixOf('zzzzzz')).toMatch(/^Use one of: section, grid, .*\. Or write it as plain Markdown\.$/);
  });

  test('table is in it', () => {
    expect(found(page('{% table %}\n- Day\n- Hours\n---\n- Monday\n- 9 to 5\n{% /table %}\n'))).toEqual([]);
    expect(found(page('{% table %}\n- Day\n- Hours\n---\nNot a list.\n{% /table %}\n'))).toEqual([
      `${bodyStarts + 4}: A table holds only lists and --- lines.`,
    ]);
  });
});

describe('code blocks', () => {
  // Found building the website: Markdoc runs tags inside a fence.
  test('a tag in a code block would render, so it is refused', () => {
    const [problem, ...rest] = problemsIn(page('```markdoc\n{% callout %}\nText.\n{% /callout %}\n```\n'));
    expect(problem).toMatchObject({
      line: bodyStarts,
      message: 'This code block holds a Markdoc tag, which would render as a real block.',
    });
    expect(problem?.fix).toContain('{% process=false %}');
    expect(rest).toEqual([]);
  });

  test('half a tag in a code block is the same problem', () => {
    expect(found(page('```markdoc\n{% callout %}\n```\n'))).toEqual([
      `${bodyStarts}: This code block holds a Markdoc tag, which would render as a real block.`,
    ]);
  });

  test('process=false shows the tag as text', () => {
    expect(found(page('```markdoc {% process=false %}\n{% lightbox %}\nText.\n{% /lightbox %}\n```\n'))).toEqual([]);
    expect(found(page('Write `{% card %}` to open a card.\n'))).toEqual([]);
  });
});

describe('one problem for one mistake', () => {
  test('a number in quotes', () => {
    const [problem, ...rest] = problemsIn(page('{% grid columns="3" %}\nText.\n{% /grid %}\n'));
    expect(problem).toMatchObject({
      message: "Attribute 'columns' of 'grid' must be a number.",
      fix: 'Write it without quotes: columns=3.',
    });
    expect(rest).toEqual([]);
  });

  test('a tag that takes no content, written without its slash', () => {
    expect(found(page('{% embed src="./a.mp4" alt="A door" %}\n\nMore text.\n'))).toEqual([`${bodyStarts}: 'embed' is not closed.`]);
  });

  test('a tag that is never closed', () => {
    const [problem, ...rest] = problemsIn(page('{% callout %}\nText.\n'));
    expect(problem).toMatchObject({ line: bodyStarts, fix: 'Add {% /callout %} on its own line after the content.' });
    expect(rest).toEqual([]);
  });

  test('a closing tag with no opening', () => {
    expect(found(page('Text.\n\n{% /card %}\n'))).toEqual([`${bodyStarts + 2}: 'card' is closed here, but it was never opened.`]);
  });

  test('a tag that is cut short stays in the page as text', () => {
    expect(found(page('{% card\n\nText.\n'))).toEqual([`${bodyStarts}: A tag on this line is not complete, so it would show as text.`]);
  });

  test('an icon Lucide does not have', () => {
    const [problem] = problemsIn(page('{% icon name="arow-right" /%}\n'));
    expect(problem?.fix).toBe('Write name="arrow-right", or the name of another Lucide icon.');
  });

  test('an address that is not safe', () => {
    const [problem, ...rest] = problemsIn(page('{% card href="javascript:alert(1)" %}\nText.\n{% /card %}\n'));
    expect(problem?.message).toContain("Got 'javascript:alert(1)' instead.");
    expect(problem?.fix).toBe('Use a site path (/about/), an http(s) address, a phone number (tel:+15550100) or an email address (mailto:hello@example.com).');
    expect(rest).toEqual([]);
  });

  test('a required attribute left out', () => {
    const [problem] = problemsIn(page('{% figure %}\nText.\n{% /figure %}\n'));
    expect(problem?.message).toBe("'figure' needs the attribute 'caption'.");
    expect(problem?.fix).toContain('Add caption="..." to the opening tag.');
  });
});

describe('the embed list', () => {
  const embed = (src: string): string => page(`{% embed src="${src}" alt="A tour of the workshop" /%}\n`);
  const list = 'www.youtube-nocookie.com and player.vimeo.com';

  test.each(['https://www.youtube-nocookie.com/embed/M7lc1UVf-VE', 'https://player.vimeo.com/video/76979871'])(
    'an embed from %s passes',
    (src) => expect(found(embed(src))).toEqual([]),
  );

  test('an embed from any other host fails, with the line that made it', () => {
    const [problem, ...rest] = problemsIn(embed('https://evil.example.com/widget'));
    expect(rest).toEqual([]);
    expect(problem).toMatchObject({
      line: bodyStarts,
      message: `An embed comes only from ${list}, over https. Got 'https://evil.example.com/widget'.`,
      fix:
        'Use an address on one of those hosts. To allow another host, the site owner adds it to the embed list ' +
        'in carapace.settings.json: "embeds": ["..."].',
    });
  });

  test.each([
    // An entry is an exact host. It never covers a subdomain.
    'https://evil.player.vimeo.com/video/1',
    'https://youtube-nocookie.com/embed/M7lc1UVf-VE',
    'http://player.vimeo.com/video/1',
  ])('so does %s', (src) => {
    expect(found(embed(src))).toEqual([`${bodyStarts}: An embed comes only from ${list}, over https. Got '${src}'.`]);
  });

  test('the address of a watch page gets the embed address to use', () => {
    expect(problemsIn(embed('https://www.youtube.com/watch?v=M7lc1UVf-VE'))[0]?.fix).toBe(
      "Use YouTube's embed address: https://www.youtube-nocookie.com/embed/ and then the video's id.",
    );
    expect(problemsIn(embed('https://vimeo.com/76979871'))[0]?.fix).toBe(
      "Use Vimeo's embed address: https://player.vimeo.com/video/ and then the video's id.",
    );
  });

  test('a video or an audio file from another host is no embedded page, and passes', () => {
    expect(found(embed('https://videos.example.com/a.mp4'))).toEqual([]);
    expect(found(embed('https://videos.example.com/a.mp3?v=2'))).toEqual([]);
  });

  test('a site’s own list replaces the default', () => {
    const settings = settingsFrom({ embeds: ['www.loom.com'] });
    const loom = embed('https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184');
    expect(checkPage(loom, 'content/index.mdoc', settings)).toEqual([]);
    expect(checkPage(embed('https://player.vimeo.com/video/76979871'), 'content/index.mdoc', settings)[0]?.message).toBe(
      "An embed comes only from www.loom.com, over https. Got 'https://player.vimeo.com/video/76979871'.",
    );
    // Without the site's settings, Loom is not on the list.
    expect(found(loom)).toHaveLength(1);
  });

  test('the command reads the list from the site’s Astro config', async () => {
    // The fixture's config allows Vimeo and Loom, and its page embeds one of each.
    const result = await carapace('check', '--no-build', '--root', fixture('embeds'));
    expect(result.stdout).toBe('No problems in 1 page.\n');
    expect(result.code).toBe(0);
  });

  test('the command says so when it can’t read the config', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'carapace-'));
    mkdirSync(path.join(root, 'content'));
    writeFileSync(path.join(root, 'content/index.mdoc'), page('Text.\n'));
    writeFileSync(path.join(root, 'astro.config.mjs'), "throw new Error('The config is broken.');\n");
    const result = await carapace('check', '--root', root);
    expect(result.stderr).toBe("carapace check couldn't read astro.config.mjs: The config is broken.\n");
    expect(result.code).toBe(1);
  });
});

describe('the registry examples', () => {
  test('the basic fixture, which uses every block, has no problems', async () => {
    // With the site's own settings: its two forms are named in its Astro config.
    const root = fixture('basic');
    expect(check(root, await loadSettings(root))).toEqual({ pages: 5, problems: [] });
  });
});

describe('a form', () => {
  const settings = settingsFrom({
    forms: { contact: { endpoint: 'https://forms.example.com/contact' }, newsletter: { endpoint: '/api/newsletter' } },
  });
  const form = (name: string): string => page(`{% form name="${name}" /%}\n`);
  const add = (name: string): string =>
    `the site owner sets it in carapace.settings.json: "forms": { "${name}": { "endpoint": "https://..." } }.`;

  test('named in the site’s config passes', () => {
    expect(checkPage(form('contact'), 'content/index.mdoc', settings)).toEqual([]);
  });

  test('with a name the config doesn’t have fails, with the line and the names it does have', () => {
    expect(checkPage(form('contcat'), 'content/index.mdoc', settings)).toEqual([
      {
        level: 'error',
        file: 'content/index.mdoc',
        line: bodyStarts,
        message: "The site has no form named 'contcat'. Its forms are: contact, newsletter.",
        fix: `Did you mean 'contact'? Use one of those names. To add a form, ${add('contcat')}`,
      },
    ]);
  });

  test('fails on a site with no forms at all', () => {
    expect(problemsIn(form('contact'))).toMatchObject([
      {
        line: bodyStarts,
        message: "The site has no form named 'contact'.",
        fix: `The site has no forms yet. To add one, ${add('contact')}`,
      },
    ]);
  });

  test('is found by the command, which reads the names from the site’s Astro config', async () => {
    const result = await carapace('check', '--root', fixture('no-endpoint'));
    expect(result.stdout).toContain("content/index.mdoc:8  error  The site has no form named 'contact'.");
    expect(result.code).toBe(1);
  });
});

describe('a file next to the page', () => {
  /** A site where only these files are next to the page. */
  const beside =
    (...there: string[]): FindFile =>
    (src) => ({ path: `content/${src.replace(/^\.\//, '')}`, exists: there.includes(src) });
  const using = (source: string, find: FindFile): string[] =>
    checkPage(source, 'content/index.mdoc', settingsFrom(), find).map(({ line, message }) => `${line}: ${message}`);

  test('that is there passes, in embed and in a Markdown image', () => {
    const source = page('{% embed src="./tour.mp4" alt="A tour" /%}\n\n![A wheel](./wheel.png)\n');
    expect(using(source, beside('./tour.mp4', './wheel.png'))).toEqual([]);
  });

  test('that is missing fails, with the line and where it was looked for', () => {
    const source = page('{% embed src="./tour.mp4" alt="A tour" /%}\n\n![A wheel](./wheel.png)\n');
    expect(checkPage(source, 'content/index.mdoc', settingsFrom(), beside())).toMatchObject([
      {
        line: bodyStarts,
        message: "'embed' names './tour.mp4', and there is no file at content/tour.mp4.",
        fix: 'Put the file there, next to the page, or fix the name.',
      },
      { line: bodyStarts + 2, message: "The image names './wheel.png', and there is no file at content/wheel.png." },
    ]);
  });

  test('named by the metadata’s image has to be there too', () => {
    const source = `---\ntitle: Opening hours\ndescription: When the shop is open.\nimage: ./share.png\n---\n\n# Opening hours\n`;
    expect(using(source, beside())).toEqual([
      "4: Metadata field 'image' names './share.png', and there is no file at content/share.png.",
    ]);
    expect(using(source, beside('./share.png'))).toEqual([]);
  });

  test('of the old media has to be a file its type loads', () => {
    const find = beside('./tour.mp4', './notes.pdf');
    expect(checkPage(page('{% media src="./tour.mp4" alt="A tour" /%}\n'), 'content/index.mdoc', settingsFrom(), find).filter((each) => each.level === 'error' && !oldName(each))).toMatchObject([
      {
        line: bodyStarts,
        message: `'media' with type="image" loads a png, jpg, jpeg, webp, avif, gif or svg file. Got './tour.mp4'.`,
        fix: 'Set type="video", or name an image file.',
      },
    ]);
    const wrong = (source: string): string[] => using(source, find).filter((each) => !each.includes("'media' is an old block"));
    expect(wrong(page('{% media src="./tour.mp4" type="video" alt="A tour" /%}\n'))).toEqual([]);
    expect(wrong(page('{% media src="./notes.pdf" type="audio" alt="Notes" /%}\n'))).toEqual([
      `${bodyStarts}: 'media' with type="audio" loads a mp3, m4a, ogg or wav file. Got './notes.pdf'.`,
    ]);
  });

  test('a site path or an address on another host is not looked for', () => {
    const source = page('{% embed src="/tour.mp4" alt="A tour" /%}\n\n![A wheel](https://images.example.com/wheel.png)\n');
    expect(using(source, beside())).toEqual([]);
  });

  test('is found by the command, in the real folder', async () => {
    const result = await carapace('check', '--root', fixture('missing-file'));
    expect(result.stdout).toContain(
      "content/index.mdoc:8  error  'embed' names './nowhere.mp4', and there is no file at content/nowhere.mp4.",
    );
    expect(result.code).toBe(1);
    // The basic fixture has its file: content/workshop.png, named by content/about.mdoc.
    expect(check(fixture('basic'), await loadSettings(fixture('basic'))).problems).toEqual([]);
  });

  test('a form and a file that are both wrong are both reported, in one run', () => {
    const source = page('{% form name="signup" /%}\n\n{% embed src="./tour.mp4" alt="A tour" /%}\n');
    expect(using(source, beside())).toEqual([
      `${bodyStarts}: The site has no form named 'signup'.`,
      `${bodyStarts + 2}: 'embed' names './tour.mp4', and there is no file at content/tour.mp4.`,
    ]);
  });
});

describe('the legacy list', () => {
  const root = fixture('legacy');
  const skipped = 'This page is on the legacy list, so the allow-list and the Content Security Policy skip it.';

  test('names every page on it, on every run, as a warning', async () => {
    const result = check(root, await loadSettings(root));
    expect(result.problems.map(({ level, file, line, message }) => `${file}:${line} ${level} ${message}`)).toEqual([
      `src/pages/old/about.astro:1 warn ${skipped}`,
      `src/pages/old/index.astro:1 warn ${skipped}`,
      // An entry that matches no file is said too, with its line in the config.
      "astro.config.mjs:12 warn The legacy list names 'src/pages/gone.astro', and no file matches it.",
    ]);
    expect(report(result)).toContain('3 warnings in 3 files. 1 page checked.\n');
  });

  test('a warning doesn’t fail the command', async () => {
    const result = await carapace('check', '--no-build', '--root', root);
    expect(result.stdout).toContain(`src/pages/old/index.astro:1  warning  ${skipped}`);
    expect(result.code).toBe(0);
  });

  test('can’t hold a page in content/: those are always checked', () => {
    for (const entry of ['content/**', 'content', 'content/old/page.mdoc', 'src/pages/old.mdoc', './content/blog/**']) {
      expect(() => legacyList([entry]), entry).toThrow("is always checked, so it can't be on the legacy list.");
    }
    expect(() => settingsFrom({ legacy: ['content/**'] })).toThrow(
      "A page in content/ is always checked, so it can't be on the legacy list. Remove 'content/**'.",
    );
  });

  test('takes files and patterns from the site’s root, and nothing outside it', () => {
    expect(legacyList(['src/pages/old/**', './src/pages/about.astro'])).toEqual(['src/pages/old/**', 'src/pages/about.astro']);
    for (const entry of ['', '/etc/**', '../other-site/**', 'src/../../x']) {
      expect(() => legacyList([entry]), entry).toThrow('An entry in the legacy list is a file or a pattern from the site\'s root');
    }
  });

  test('is empty unless the site sets it: there is no way to turn the checks off for a whole site', () => {
    expect(settingsFrom().legacy).toEqual([]);
  });
});
