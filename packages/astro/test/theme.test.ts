import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { colourOf, contrast, coverShare, fontFiles, leastContrast, namesOnlyProblems, ownTokens, pairs, themeProblems, themeProblemsIn, tokensOf, motionProblemsIn } from '../src/theme.js';

const repo = path.join(import.meta.dirname, '../../..');

describe('reading the theme from a stylesheet, with no browser', () => {
  const css = `/* a comment with --accent: red; in it */
:root {
  --accent: #b00020; /* the button */
  --font-heading: 'Manrope', sans-serif;
}
.card { --accent: blue; }
@media (prefers-color-scheme: dark) {
  :root {
    --accent: #ff8a9b;
  }
}
@media (min-width: 40rem) {
  :root { --gap-lg: 3rem; }
}
`;

  test('finds each name set on :root with its value, its line, and whether it is for dark', () => {
    expect(tokensOf(css)).toEqual([
      { name: '--accent', value: '#b00020', line: 3, dark: false },
      { name: '--font-heading', value: "'Manrope', sans-serif", line: 4, dark: false },
      { name: '--accent', value: '#ff8a9b', line: 9, dark: true },
    ]);
  });

  test('reads a colour written as hex, rgb(), hsl(), white or black', () => {
    expect(colourOf('#fff')).toEqual([255, 255, 255]);
    expect(colourOf('#2F5BD3')).toEqual([47, 91, 211]);
    expect(colourOf('rgb(47 91 211)')).toEqual([47, 91, 211]);
    expect(colourOf('rgba(47, 91, 211, 1)')).toEqual([47, 91, 211]);
    expect(colourOf('hsl(0 100% 50%)')?.map(Math.round)).toEqual([255, 0, 0]);
    expect(colourOf('black')).toEqual([0, 0, 0]);
  });

  test('says it can’t work out a see-through colour, a mix, or a colour space it doesn’t read', () => {
    for (const value of ['#2f5bd380', 'rgb(0 0 0 / 50%)', 'color-mix(in srgb, red 50%, blue)', 'oklch(60% 0.2 250)', 'rebeccapurple']) expect(colourOf(value), value).toBeUndefined();
  });

  test('a light band with the code colours left alone is a warning, and a code colour the site set is an error', () => {
    const light = themeProblemsIn(':root {\n  --band: #ffffff;\n  --on-ink: #000000;\n  --on-ink-soft: #000000;\n  --on-ink-muted: #000000;\n  --on-ink-faint: #000000;\n  --code-text: #000000;\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --band: #ffffff;\n  }\n}\n');
    expect(light.filter(({ message }) => message.includes('--code-')).map(({ level }) => level)).toEqual(Array.from({ length: 14 }, () => 'warn'));
    expect(light.filter(({ level }) => level === 'error')).toEqual([]);
    const own = themeProblemsIn(':root {\n  --code-string: #1b2b3c;\n}\n');
    expect(own.map(({ level }) => level)).toEqual(['error', 'error']);
  });

  test('counts contrast as WCAG does', () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrast([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 2);
  });

  test('counts the font files of the @font-face rules, each once', () => {
    const fonts = `@font-face { font-family: A; src: url('../assets/fonts/a.woff2') format('woff2'); }\n@font-face { font-family: A; font-style: italic; src: url(../assets/fonts/a.woff2), url("../assets/fonts/b.woff2"); }`;
    expect(fontFiles(fonts)).toEqual([
      { file: '../assets/fonts/a.woff2', line: 1 },
      { file: '../assets/fonts/b.woff2', line: 2 },
    ]);
  });
});

describe("Carapace's own theme", () => {
  test('names every colour a pair reads', () => {
    const names = new Set(ownTokens().map(({ name }) => name));
    for (const [text, on] of pairs) expect(names.has(text) && names.has(on), `${text} on ${on}`).toBe(true);
  });

  test.each(['light', 'dark'])('every pair of text and what it sits on reads in %s', (look) => {
    // The check with a stylesheet that sets every pair's name to what Carapace already has, so every pair is looked at.
    const held = new Map<string, string>();
    for (const token of ownTokens()) if (look === 'dark' || !token.dark) held.set(token.name, token.value);
    const again = `:root {\n${[...held].map(([name, value]) => `  ${name}: ${value};`).join('\n')}\n}\n`;
    const sheet = look === 'dark' ? `@media (prefers-color-scheme: dark) {\n${again}}\n:root { --paper: #0d1b2a; }` : again;
    expect(themeProblemsIn(sheet).filter(({ message }) => message.includes(`in ${look}`))).toEqual([]);
  });

  test("the starter's stylesheet and the fixtures' pass", () => {
    expect(namesOnlyProblems(readFileSync(path.join(repo, 'starter/src/styles/theme.css'), 'utf8'))).toEqual([]);
    for (const file of ['starter/src/styles/theme.css', 'starter/src/styles/custom.css', 'packages/astro/test/fixtures/own-styles/src/styles/custom.css']) {
      expect(themeProblemsIn(readFileSync(path.join(repo, file), 'utf8')), file).toEqual([]);
    }
  });
});

describe('what the check says about a site’s theme', () => {
  test('a name near one of Carapace’s is a typo, with the name it meant', () => {
    expect(themeProblemsIn(':root {\n  --acent: #b00020;\n}\n')).toEqual([
      {
        level: 'error',
        file: 'src/styles/custom.css',
        line: 2,
        message: "Carapace has no '--acent', so this line changes nothing.",
        fix: "Did you mean '--accent'? The names are at the top of node_modules/@carapace-cms/astro/styles/carapace.css.",
      },
    ]);
  });

  test('a name of the site’s own is left alone: near none of Carapace’s, or read by the file itself', () => {
    expect(themeProblemsIn(':root {\n  --brand-forest: #14532d;\n}\n')).toEqual([]);
    // One letter from --band, and the site's own, since a rule of the file reads it.
    expect(themeProblemsIn(':root {\n  --brand: #14532d;\n}\n.logo { color: var(--brand); }\n')).toEqual([]);
    expect(themeProblemsIn(':root {\n  --brand: #14532d;\n}\n')).toMatchObject([{ message: "Carapace has no '--brand', so this line changes nothing." }]);
  });

  test('text that can’t be read in light names the pair, the ratio and the block to change', () => {
    expect(themeProblemsIn(':root {\n  --accent-ink: #ffb199;\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --accent-ink: #ffb199;\n  }\n}\n')).toEqual([
      {
        level: 'error',
        file: 'src/styles/custom.css',
        line: 2,
        message: "'--accent-ink' on '--paper' is 1.7:1 in light. Text needs 4.5:1 to be read.",
        fix: "Change '--accent-ink' in the light block until it reads on '--paper'.",
      },
      expect.objectContaining({ line: 2, message: expect.stringContaining("'--accent-ink' on '--paper-2'") }),
      expect.objectContaining({ line: 2, message: expect.stringContaining("'--accent-ink' on '--accent-soft'") }),
    ]);
  });

  test('a colour with no dark value is used in dark too, and the fix says to set it there', () => {
    const [problem, ...rest] = themeProblemsIn(':root {\n  --accent: #b00020;\n}\n');
    expect(rest).toEqual([]);
    expect(problem).toEqual({
      level: 'error',
      file: 'src/styles/custom.css',
      line: 2,
      message: "'--on-accent' on '--accent' is 2.3:1 in dark. Text needs 4.5:1 to be read.",
      fix: "'--accent' has no dark value in this file, so a device set to dark gets the light one. Set it again inside @media (prefers-color-scheme: dark) { :root { } }, with a value that reads on '--on-accent' there.",
    });
  });

  test('a problem in dark points at the dark line', () => {
    const [problem] = themeProblemsIn(':root {\n  --text: #1c2733;\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --text: #33475b;\n  }\n}\n');
    expect(problem).toMatchObject({ line: 6, fix: "Change '--text' in the dark block until it reads on '--paper'." });
    expect(problem?.message).toMatch(/^'--text' on '--paper' is \d\.\d:1 in dark\./);
  });

  test('text that reads on the page and not on a surface the site left alone: the fix says to set the surface', () => {
    // A site that keeps its light colours on a dark device, and hasn't set the error callout's fill there.
    const light = '--paper: #ffffff;\n    --paper-2: #f6f8fa;\n    --text: #1c2733;\n    --accent-soft: #fff1ec;\n    --note-soft: #eef3ff;\n    --tip-soft: #ecfdf8;\n    --warn-soft: #fff8eb;';
    const found = themeProblemsIn(`@media (prefers-color-scheme: dark) {\n  :root {\n    ${light}\n  }\n}\n`);
    expect(found.find(({ message }) => message.startsWith("'--text' on '--error-soft'"))).toMatchObject({
      level: 'error',
      fix: "'--error-soft' is Carapace's own colour here, made for its own '--text'. Set '--error-soft' in the dark block of this file to a colour that '--text' reads on.",
    });
  });

  test('a colour the check can’t work out is a warning, said once, and no failure', () => {
    const found = themeProblemsIn(':root {\n  --accent: color-mix(in srgb, red 50%, blue);\n}\n');
    expect(found).toEqual([
      {
        level: 'warn',
        file: 'src/styles/custom.css',
        line: 2,
        message: "The check can't work out the colour of '--accent' (color-mix(in srgb, red 50%, blue)), so nobody has checked that text on it can be read.",
        fix: `Write it as a hex colour, rgb() or hsl(). Or check it yourself: '--on-accent' on '--accent' needs ${leastContrast}:1, in light and in dark.`,
      },
    ]);
  });

  test('a mix of two colours the check can read is worked out, shares and all', () => {
    // Carapace's own wash is such a mix, of the site's accent and its page, so a site's link is held to it.
    expect(themeProblemsIn(':root {\n  --accent-soft: color-mix(in srgb, var(--accent) 8%, var(--paper));\n}\n')).toEqual([]);
    const dark = themeProblemsIn(':root {\n  --accent-soft: color-mix(in srgb, #000000 60%, #ffffff);\n}\n');
    expect(dark.map(({ level, line, message }) => `${level} ${line} ${message.split(' is ')[0]}`)).toEqual([
      "error 2 '--ink' on '--accent-soft'",
      "error 2 '--text' on '--accent-soft'",
      "error 2 '--accent-ink' on '--accent-soft'",
      // And once more for dark, where the link is a paler blue.
      "error 2 '--accent-ink' on '--accent-soft'",
    ]);
    // The share may sit on either colour. 60% black on white is #666666, which the band's quieter text can't be read on.
    const band = themeProblemsIn(':root {\n  --band: color-mix(in srgb, #ffffff, #000000 60%);\n}\n').map(({ message }) => message);
    expect(band).toContain("'--on-ink-muted' on '--band' is 3.2:1 in light. Text needs 4.5:1 to be read.");
    expect(band.some((message) => message.startsWith("'--on-ink' on"))).toBe(false);
  });

  test('a form field’s fill is held to the text typed in it', () => {
    const [problem] = themeProblemsIn(':root {\n  --field: #0d1b2a;\n}\n');
    expect(problem).toMatchObject({ level: 'error', line: 2, fix: "Change '--field' in the light block until it reads on '--ink'." });
    expect(problem?.message).toMatch(/^'--ink' on '--field' is 1\.0:1 in light\./);
  });

  test('a colour that names another is followed to its value', () => {
    expect(themeProblemsIn(':root {\n  --brand: #ffffff;\n  --paper: var(--brand);\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --paper: #0d1b2a;\n  }\n}\n')).toEqual([]);
    expect(themeProblemsIn(':root {\n  --brand: #777777;\n  --muted: var(--brand);\n}\n')[0]?.message).toBe("'--muted' on '--paper' is 4.4:1 in light. Text needs 4.5:1 to be read.");
  });

  test('a third font file is a warning at its rule', () => {
    const face = (name: string): string => `@font-face { font-family: ${name}; src: url('../assets/fonts/${name}.woff2'); }`;
    expect(themeProblemsIn([face('a'), face('b')].join('\n'))).toEqual([]);
    expect(themeProblemsIn([face('a'), face('b'), face('c')].join('\n'))).toEqual([
      expect.objectContaining({ level: 'warn', line: 3, message: 'This stylesheet names 3 font files, and a page waits for each one it uses. 2 is the budget.' }),
    ]);
  });
});

describe('the theme of a site on disk', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-theme-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  test('a site with no stylesheet of its own has no problem', () => {
    expect(themeProblems(root)).toEqual([]);
  });

  test('a site’s stylesheet is read from src/styles/custom.css', () => {
    mkdirSync(path.join(root, 'src/styles'), { recursive: true });
    writeFileSync(path.join(root, 'src/styles/custom.css'), ':root {\n  --acent: red;\n}\n');
    expect(themeProblems(root)).toMatchObject([{ file: 'src/styles/custom.css', line: 2, level: 'error' }]);
  });
});

describe('motion a site writes for itself', () => {
  const said = (css: string) => motionProblemsIn(css).map(({ level, line, message }) => `${level} ${line} ${message.split(',')[0]?.split('.')[0]}`);

  test('motion at the theme’s speed, on colour, transform or opacity, says nothing', () => {
    expect(motionProblemsIn('.box {\n  transition: opacity var(--speed) var(--ease), transform var(--speed);\n}\n.box:hover { transform: scale(1.02); }\n')).toEqual([]);
  });

  test('a time written as a number, with no rule for less motion, is one warning', () => {
    const css = '.box {\n  transition: opacity 300ms ease;\n}\n.other { animation-duration: 2s; }\n';
    const problems = motionProblemsIn(css);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ level: 'warn', line: 2 });
    expect(problems[0]?.fix).toContain('var(--speed)');
  });

  test('the same time with a rule for less motion in the file says nothing', () => {
    expect(motionProblemsIn('.box { transition: opacity 300ms ease; }\n@media (prefers-reduced-motion: reduce) {\n  .box { transition: none; }\n}\n')).toEqual([]);
    expect(motionProblemsIn('@media (prefers-reduced-motion: no-preference) {\n  .box { transition: opacity 300ms ease; }\n}\n')).toEqual([]);
  });

  test('a transition on a size or a position is a warning, and so is one in keyframes', () => {
    expect(said('.box {\n  transition: height var(--speed), opacity var(--speed);\n}\n')).toEqual(['warn 2 This animates a size or a position']);
    expect(said('@keyframes grow {\n  from { margin-top: 0; }\n  to { margin-top: 2rem; }\n}\n')).toEqual(["warn 2 This animates 'margin-top'"]);
    expect(motionProblemsIn('.box { height: 4rem; padding: 1rem; }\n')).toEqual([]);
  });

  test('an animation that loops for ever is a warning, each one', () => {
    const css = '@media (prefers-reduced-motion: no-preference) {\n  .a { animation: spin var(--speed) linear infinite; }\n  .b { animation-iteration-count: infinite; }\n}\n';
    expect(motionProblemsIn(css).map(({ level, line, message }) => `${level} ${line} ${message.split('. ')[0]}`)).toEqual(["warn 2 This animation never stops ('.a')", "warn 3 This animation never stops ('.b')"]);
  });

  test('a time of 0, a delay, and a name that holds a time say nothing', () => {
    for (const value of ['transition: opacity 0s', 'transition: all 0s', 'transition-duration: 0s !important', 'transition: none', 'animation: none', 'transition: opacity var(--speed) 0.1s', 'animation: fade-2s var(--speed)', 'transition-delay: 0.2s', 'transition: opacity var(--speed) cubic-bezier(0.2, 0, 0, 1)']) {
      expect(motionProblemsIn(`.box { ${value}; }`).filter(({ message }) => message.startsWith('This motion')), value).toEqual([]);
    }
  });

  test('a speed of the site’s own, set as a name, is the same warning', () => {
    expect(said(':root {\n  --slow: 400ms;\n}\n.box { transition: opacity var(--slow); }\n')).toEqual(['warn 2 This motion runs for a visitor who has asked their device for less motion']);
    expect(motionProblemsIn(':root { --speed: 200ms; --gap: 4rem; }\n')).toEqual([]);
  });

  test('a rule that holds a rule of its own is read too', () => {
    const css = '@media (prefers-reduced-motion: no-preference) {\n  .card {\n    transition: width 1s;\n    animation: spin 1s infinite;\n    &:hover { width: 10px; }\n  }\n}\n';
    expect(motionProblemsIn(css).map(({ line }) => line)).toEqual([3, 4]);
  });

  test('all is a size and a position too, and a name is not a count', () => {
    expect(said('.box { transition: all var(--speed); }')).toEqual(["warn 1 This animates 'all'"]);
    expect(motionProblemsIn('@-webkit-keyframes grow { to { height: 10px; } }')).toHaveLength(1);
    expect(motionProblemsIn('.box { animation: infinite-scroll var(--speed) linear 1; }')).toEqual([]);
  });

  test('none of the three fails the check, and they come with the theme’s problems in line order', () => {
    const problems = themeProblemsIn(':root {\n  --acent: #b00020;\n}\n.box { transition: width 1s; }\n');
    expect(problems.map(({ level, line }) => `${level} ${line}`)).toEqual(['error 2', 'warn 4', 'warn 4']);
  });

  test('Carapace’s own stylesheet passes its own three warnings', () => {
    const own = readFileSync(path.join(import.meta.dirname, '../styles/carapace.css'), 'utf8');
    expect(motionProblemsIn(own).map(({ line, message }) => `${line} ${message}`)).toEqual([]);
  });
});

describe('the words on a cover', () => {
  test('the layer and the words are held on a picture that is all white and on one that is all black', () => {
    // Carapace's own: white on 60% black is 5.7:1 on white.
    expect(themeProblemsIn(':root {\n  --cover: #000000;\n  --on-cover: #ffffff;\n}\n')).toEqual([]);
    // A grey layer at 60% over a white picture is too pale for white words.
    expect(themeProblemsIn(':root {\n  --cover: #333333;\n}\n')).toMatchObject([{ level: 'error', message: "'--on-cover' on '--cover' is 3.7:1 in light. Text needs 4.5:1 to be read." }, { level: 'error' }]);
    // Dark words on a white layer read on a black picture too.
    expect(themeProblemsIn(':root {\n  --cover: #ffffff;\n  --on-cover: #000000;\n}\n')).toEqual([]);
  });

  test('the stylesheet draws the layer at the share the check counts with', () => {
    const css = readFileSync(path.join(repo, 'packages/astro/styles/carapace.css'), 'utf8');
    expect(css).toMatch(new RegExp(`\\.hero-cover::before \\{[^}]*background: var\\(--cover\\);\\s*opacity: ${coverShare};`));
  });
});

describe('the theme file holds named values and fonts, and nothing else', () => {
  const said = (source: string): string[] => namesOnlyProblems(source).map(({ level, line, message }) => `${level} ${line} ${message}`);
  const font = "@font-face {\n  font-family: 'Manrope';\n  font-weight: 200 800;\n  font-display: swap;\n  src: url('../assets/fonts/manrope.woff2') format('woff2');\n  unicode-range: U+0000-00FF;\n}\n";

  test('names on :root, the same in the dark block, a font and comments pass', () => {
    expect(said(`/* The site's theme; with a brace } and a "quote" in a comment. */\n${font}:root {\n  --accent: #ff7a59;\n  --font-heading: 'Manrope', ui-sans-serif, "Helvetica Neue";\n  --heading-scale: 1.2;\n  --shadow: 0 1px 2px rgb(0 0 0 / 6%), 0 8px 24px rgb(0 0 0 / 6%);\n  --brand-green: color-mix(in srgb, var(--accent) 8%, var(--paper));\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --accent: #ff7a59;\n  }\n}\n`)).toEqual([]);
    expect(said('')).toEqual([]);
  });

  test('a rule is refused, with where it goes', () => {
    const [problem, ...rest] = namesOnlyProblems(':root {\n  --accent: #ff7a59;\n}\nmain {\n  display: none;\n}\n');
    expect(rest).toEqual([]);
    expect(problem).toEqual({
      level: 'error',
      file: 'src/styles/theme.css',
      line: 4,
      message: "The theme file holds a rule, 'main'.",
      fix: 'The theme holds named values on :root, the same inside @media (prefers-color-scheme: dark), and @font-face. Move it to src/styles/custom.css. A change there waits for the owner, since a rule can hide or move anything on a page.',
    });
  });

  test.each([
    ['a rule beside :root', ':root, main { --accent: red; }', "error 1 The theme file holds a rule, ':root, main'."],
    ['a rule inside the dark block', '@media (prefers-color-scheme: dark) { p { color: red; } }', "error 1 The theme file holds a rule, '@media (prefers-color-scheme: dark) { p'."],
    ['names inside another at-rule', '@media (min-width: 1px) { :root { --accent: red; } }', "error 1 The theme file holds a rule, '@media (min-width: 1px) { :root'."],
    ['a property on the whole page', ':root {\n  --accent: red;\n  font-size: 0;\n}', "error 3 The theme file sets 'font-size' on the whole page, which is a rule and not a named value."],
    ['another stylesheet', "@import './more.css';\n:root { --accent: red; }", 'error 1 The theme file loads another stylesheet.'],
    ['a value that loads a file', ':root { --paper: url(/dot.png); }', "error 1 '--paper' loads a file."],
    ['headings drawn at no size', ':root { --heading-scale: 0; }', "error 1 '--heading-scale' is 0. It is a plain number from 0.5 to 3."],
    ['a heading size that is a sum', ':root { --heading-scale: calc(0 * 1); }', "error 1 '--heading-scale' is calc(0 * 1). It is a plain number from 0.5 to 3."],
    ['a font drawn at no size', "@font-face { font-family: 'X'; src: url('./x.woff2'); size-adjust: 0%; }", "error 1 A font in the theme file sets 'size-adjust'."],
    ['a backslash', ':root { --accent: r\\65 d; }', 'error 1 The theme file holds a backslash.'],
  ])('%s is refused', (_, source, line) => {
    expect(said(source)).toContain(line);
  });

  test('nothing in quotes or in a comment can hide a rule from the check', () => {
    // A comment mark inside quotes is no comment to a browser, so what follows it is still read.
    expect(said(':root { --x: "/*"; }\nmain { display: none; }\n:root { --y: "*/"; }')).toContain("error 2 The theme file holds a rule, 'main'.");
    expect(said(':root { --x: "/*"; }')).toContain('error 1 The theme file holds a brace, a semicolon or a comment mark inside quotes.');
    // A quote inside a comment is no quote, so it can't swallow the lines after it.
    expect(said("/* it's */\nmain { display: none; }\n/* it's */")).toEqual(["error 2 The theme file holds a rule, 'main'."]);
    expect(said(':root { --x: "}"; } main { display: none; }')).toContain('error 1 The theme file holds a brace, a semicolon or a comment mark inside quotes.');
  });
});

describe('a site with a theme file and a stylesheet of its own', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-theme-two-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'src/styles'), { recursive: true });
  const write = (name: string, text: string): void => writeFileSync(path.join(root, 'src/styles', name), text);

  test('each file is read, and a name set in one and read in the other is the site’s own', () => {
    write('theme.css', ':root {\n  --radius: 4px;\n  --acent: #ff7a59;\n}\n');
    write('custom.css', '.intro {\n  border-top: 4px solid var(--acent);\n}\n');
    expect(themeProblems(root)).toEqual([]);
    write('custom.css', '.intro {\n  border-top: 4px solid red;\n}\n');
    expect(themeProblems(root).map(({ file, message }) => `${file} ${message}`)).toEqual(["src/styles/theme.css Carapace has no '--acent', so this line changes nothing."]);
  });

  test('the stylesheet loads last, so a colour it sets is held against the theme’s', () => {
    write('theme.css', ':root {\n  --paper: #101010;\n  --paper-2: #181818;\n  --text: #f0f0f0;\n  --muted: #c0c0c0;\n  --ink: #ffffff;\n  --accent-ink: #9dbaff;\n  --field: #101010;\n  --note-soft: #181818;\n  --tip-soft: #181818;\n  --warn-soft: #181818;\n  --error-soft: #181818;\n}\n');
    write('custom.css', '');
    expect(themeProblems(root).filter(({ level }) => level === 'error')).toEqual([]);
    write('custom.css', ':root {\n  --text: #202020;\n}\n');
    const found = themeProblems(root).filter(({ level }) => level === 'error');
    expect(found.every(({ file }) => file === 'src/styles/custom.css')).toBe(true);
    expect(found[0]?.message).toMatch(/^'--text' on '--paper' is 1\.\d:1 in light\./);
  });

  test('a rule in the theme file is an error of the check', () => {
    write('theme.css', 'main { display: none; }\n');
    write('custom.css', '');
    expect(themeProblems(root).map(({ level, file, message }) => `${level} ${file} ${message}`)).toEqual(["error src/styles/theme.css The theme file holds a rule, 'main'."]);
  });
});
