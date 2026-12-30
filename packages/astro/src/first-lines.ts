import type { Problem, Row } from './check/page.js';

/**
 * The statement's first lines: what was looked for and what was found, one
 * short sentence for each row of the default checks (SPEC.md, "The default
 * checks", rule 2). Each sentence names only what a check really read, and
 * none of them gives a verdict on the change.
 */

export interface FirstLinesInput {
  /** Every problem of both runs, Carapace's own marked with their row. */
  problems: readonly Pick<Problem, 'file' | 'line' | 'message' | 'about'>[];
  /** Whether the built pages were read. They aren't when the content has an error or the site didn't build. */
  builtRead: boolean;
  /** How many lines the statement has on forms and other sites, or undefined when the settings weren't compared with main's. */
  settingsLines?: number;
  /** How the packages stand: unchanged, read before the install with this many new ones, or changed and not read here. */
  packages: 'same' | 'unread' | number;
  /** How many of the changed files are code that runs in the build, how many of those the statement names for what they reach, and whether the code could be read at all. */
  code: { changed: number; named: number; read: boolean };
  /** How many pages are gone, or undefined when the built pages weren't compared with main's. */
  gone?: number;
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const tick = (text: string): string => `\`${text.replaceAll('`', "'")}\``;
const shown = 3;

/** One row's sentence, and under it the first findings when there are any. `also` is said either way. */
function row(name: string, found: FirstLinesInput['problems'], clean: string, also = ''): string[] {
  if (found.length === 0) return [`- **${name}:** ${clean}${also}`];
  return [
    `- **${name}:** ${count(found.length, 'finding')}.${also}`,
    ...found.slice(0, shown).map(({ file, line, message }) => `  - ${tick(`${file}:${line}`)} ${message}`),
    ...(found.length > shown ? [`  - and ${found.length - shown} more, in the check’s own output`] : []),
  ];
}

export function firstLines({ problems, builtRead, settingsLines, packages, code, gone }: FirstLinesInput): string[] {
  const of = (about: Row): FirstLinesInput['problems'] => problems.filter((problem) => problem.about === about);
  const where = builtRead ? 'in the site’s files or the built pages' : 'in the site’s files. The built pages weren’t read';
  const settings =
    settingsLines === undefined ? '' : settingsLines === 0 ? ' The settings list no new one.' : ` The settings change which sites this one may reach, in ${count(settingsLines, 'line')} below.`;
  const pagesGone = gone === undefined ? '' : gone === 0 ? ' No page is gone.' : ` ${count(gone, 'page')} ${gone === 1 ? 'is' : 'are'} gone, named below.`;
  return [
    ...row('Secrets', of('secrets'), `No key in a known format and no secret file, ${where}.`),
    ...row('Outside sites', of('outside'), 'No stylesheet loads from another site, and no redirect leaves this one.', settings),
    `- **Packages:** ${
      packages === 'same'
        ? 'The change installs nothing new.'
        : packages === 'unread'
          ? 'What the site installs changed. It wasn’t read here.'
          : `What the site installs changed, and nothing in it was refused.${packages > 0 ? ' Each new package is under “What this change installs”.' : ''}`
    }`,
    `- **Code that runs in the build:** ${
      code.changed === 0
        ? 'The change has none.'
        : !code.read
          ? `${count(code.changed, 'file')} changed. ${code.changed === 1 ? 'It wasn’t' : 'They weren’t'} read, because Astro isn’t installed here.`
          : code.named === 0
            ? `${count(code.changed, 'file')} changed. As written, ${code.changed === 1 ? 'it reaches' : 'they reach'} no network, file, program or setting of the build.`
            : `${count(code.changed, 'file')} changed. What ${code.named === 1 && code.changed === 1 ? 'it' : `${code.named} of them`} can reach is below.`
    }`,
    ...row('Out of place', of('place'), `No link file, program, archive or hidden character${builtRead ? ', and no page asks for a password or a card number' : ''}.`),
    ...row('Harm you wouldn’t notice', of('harm'), 'Nothing hides the site from search, and no picture in `public/` is too heavy or says where it was taken.', pagesGone),
  ];
}
