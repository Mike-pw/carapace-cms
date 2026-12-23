import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { check, checkPage, report, type Problem } from '../src/check/index.js';
import { settingsFrom } from '../src/settings.js';

const fixture = (name: string): string => path.join(import.meta.dirname, 'fixtures', name);
const bin = path.join(import.meta.dirname, '../bin/carapace.js');

/** Runs the real command, the way a person or CI does. `pnpm test` builds it first. */
async function carapace(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [bin, ...args]);
    return { code: 0, stdout, stderr };
  } catch (error) {
    const { code = 1, stdout = '', stderr = '' } = error as { code?: number; stdout?: string; stderr?: string };
    return { code, stdout, stderr };
  }
}

// A valid page: four lines of front matter, a blank line, the title, a blank line. The body starts on line 8.
const frontmatter = '---\ntitle: Opening hours\ndescription: When the shop is open.\n---\n';
const page = (body: string): string => `${frontmatter}\n# Opening hours\n\n${body}`;
const bodyStarts = 8;

const problemsIn = (source: string): Problem[] => checkPage(source, 'content/index.mdoc');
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
    expect(found(page('{% card %}\nText.\n\nMore.\n{% /card %}\n\n{% gallery %}\nText.\n{% /gallery %}\n'))).toEqual([
      `${bodyStarts + 6}: 'gallery' is not a tag in the registry.`,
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
    expect(result.stdout).toBe(expected);
    expect(result.code).toBe(1);
  });

  test('--json gives the same problems as data', async () => {
    const result = await carapace('check', '--json', '--root', root);
    expect(result.code).toBe(1);
    const data = JSON.parse(result.stdout);
    expect(data).toMatchObject({ pages: 1, errors: 5, warnings: 0 });
    expect(data.problems).toEqual(check(root).problems);
    expect(Object.keys(data.problems[0])).toEqual(['level', 'file', 'line', 'message', 'fix']);
  });
});

describe('the command', () => {
  test('passes a site with no problems, and exits with 0', async () => {
    const result = await carapace('check', '--root', fixture('basic'));
    expect(result.stdout).toBe('No problems in 5 pages.\n');
    expect(result.code).toBe(0);
  });

  test('says so when there is no content folder', async () => {
    const result = await carapace('check', '--root', import.meta.dirname);
    expect(result.stderr).toContain('There is no content/ folder');
    expect(result.code).toBe(1);
  });

  test('refuses a command or an option it does not have', async () => {
    expect((await carapace('publish')).stderr).toContain("carapace has no command 'publish'.");
    expect((await carapace('check', '--fast')).stderr).toContain("carapace check takes no option '--fast'.");
    expect((await carapace('--help')).code).toBe(0);
  });
});

describe('front matter', () => {
  test('is needed', () => {
    expect(found('# Opening hours\n')).toEqual(['1: The page has no front matter.']);
  });

  test('needs a title and a description', () => {
    expect(found('---\nnoindex: true\n---\n\n# Opening hours\n')).toEqual([
      "1: Front matter needs 'title'.",
      "1: Front matter needs 'description'.",
    ]);
  });

  test('takes no field outside the schema, and says which line it is on', () => {
    const [problem] = problemsIn('---\ntitle: Opening hours\ndescription: When.\nauthor: Mike\n---\n\n# Opening hours\n');
    expect(problem).toMatchObject({ line: 4, message: "Front matter has no field 'author'." });
    expect(problem?.fix).toContain('title, description, seoTitle, image, date, updated, draft, noindex');
    expect(problemsIn('---\ntitle: T\ndescription: D\ndescripton: E\n---\n\n# T\n')[0]?.fix).toContain("Did you mean 'description'?");
  });

  test('checks the type of each field', () => {
    expect(found('---\ntitle: Opening hours\ndescription: When.\ndraft: maybe\ndate: soon\n---\n\n# Opening hours\n')).toEqual([
      "4: Front matter field 'draft' must be true or false.",
      "5: Front matter field 'date' must be a date.",
    ]);
  });

  test('takes every field in the schema', () => {
    const all = '---\ntitle: T\ndescription: D\nseoTitle: S\nimage: ./share.png\ndate: 2026-07-10\nupdated: 2026-07-11\ndraft: true\nnoindex: true\n---\n\n# T\n';
    expect(found(all)).toEqual([]);
  });

  test('has to be valid YAML', () => {
    const [problem, ...rest] = problemsIn('---\ntitle: Opening hours\ndescription: "When\n---\n\n# Opening hours\n');
    expect(problem?.message).toContain('The front matter is not valid YAML');
    expect(rest).toEqual([]);
  });
});

describe('one heading', () => {
  test('a page with no title heading', () => {
    // Line 5 is the first line after the front matter, where the title goes.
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
    expect(found(page('See the photo {% media src="./a.jpg" alt="A door" /%} here.\n'))).toEqual([
      `${bodyStarts}: 'media' must have its opening and closing tags on their own lines.`,
    ]);
  });

  test('an icon is the exception', () => {
    expect(found(page('Free {% icon name="check" label="Included" /%} delivery.\n\n{% icon name="x" /%}\n'))).toEqual([]);
  });
});

describe('alt text', () => {
  test('media needs alt', () => {
    const [problem, ...rest] = problemsIn(page('{% media src="./a.jpg" /%}\n'));
    expect(problem).toMatchObject({ line: bodyStarts, message: "'media' needs alt text." });
    expect(problem?.fix).toContain('decorative=true');
    expect(rest).toEqual([]);
    expect(found(page('{% media src="./a.jpg" alt="  " /%}\n'))).toEqual([`${bodyStarts}: 'media' needs alt text.`]);
  });

  test('or decorative=true', () => {
    expect(found(page('{% media src="./a.jpg" decorative=true /%}\n'))).toEqual([]);
    expect(found(page('{% media src="./a.jpg" alt="A red door" /%}\n'))).toEqual([]);
    expect(found(page('{% media src="./a.jpg" decorative=false /%}\n'))).toEqual([`${bodyStarts}: 'media' needs alt text.`]);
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

  test('a class or an id on a block is refused', () => {
    expect(found(page('{% card .big %}\nText.\n{% /card %}\n'))).toEqual([`${bodyStarts}: A class can't be set on 'card'.`]);
    expect(found(page('{% card #first %}\nText.\n{% /card %}\n'))).toEqual([`${bodyStarts}: An id can't be set on 'card'.`]);
    expect(found(page('{% card class="big" %}\nText.\n{% /card %}\n'))).toEqual([`${bodyStarts}: A class can't be set on 'card'.`]);
  });

  test('a class or an id on Markdown is refused', () => {
    const refused = [`${bodyStarts}: A class or an id can't be set on Markdown.`];
    expect(found(page('## Prices {% .big %}\n'))).toEqual(refused);
    expect(found(page('## Prices {% #prices %}\n'))).toEqual(refused);
    expect(found(page('A paragraph. {% id="first" %}\n'))).toEqual(refused);
    expect(found(page('A paragraph. {% class="big" %}\n'))).toEqual(refused);
  });

  test('a tag outside the registry gets the nearest name', () => {
    const [problem] = problemsIn(page('{% callot %}\nText.\n{% /callot %}\n'));
    expect(problem?.message).toBe("'callot' is not a tag in the registry.");
    expect(problem?.fix).toBe(
      "Did you mean 'callout'? Use one of: section, grid, stack, card, media, callout, icon, form, figure, details, aside, table. Or write it as plain Markdown.",
    );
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
    expect(found(page('```markdoc {% process=false %}\n{% gallery %}\nText.\n{% /gallery %}\n```\n'))).toEqual([]);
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
    expect(found(page('{% media src="./a.jpg" alt="A door" %}\n\nMore text.\n'))).toEqual([`${bodyStarts}: 'media' is not closed.`]);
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
    expect(problem?.fix).toBe('Use a site path (/about/), a relative path (./photo.jpg) or an http(s) address.');
    expect(rest).toEqual([]);
  });

  test('a required attribute left out', () => {
    const [problem] = problemsIn(page('{% figure %}\nText.\n{% /figure %}\n'));
    expect(problem?.message).toBe("'figure' needs the attribute 'caption'.");
    expect(problem?.fix).toContain('Add caption="..." to the opening tag.');
  });
});

describe('the embed list', () => {
  const embed = (src: string): string => page(`{% media type="embed" src="${src}" alt="A tour of the workshop" /%}\n`);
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
        "in astro.config.mjs: carapace({ embeds: ['...'] }).",
    });
  });

  test.each([
    // An entry is an exact host. It never covers a subdomain.
    'https://evil.player.vimeo.com/video/1',
    'https://youtube-nocookie.com/embed/M7lc1UVf-VE',
    'http://player.vimeo.com/video/1',
    '/embed/1',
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

  test('an image or a video from another host is not an embed, and passes', () => {
    expect(found(page('{% media src="https://images.example.com/a.jpg" alt="A bicycle" /%}\n'))).toEqual([]);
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
    const result = await carapace('check', '--root', fixture('embeds'));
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
  test('the basic fixture, which uses every block, has no problems', () => {
    expect(check(fixture('basic'))).toEqual({ pages: 5, problems: [] });
  });
});
