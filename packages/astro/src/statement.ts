import { contentFolder } from './folders.js';
import { kindOf, levelOf } from './levels.js';

/**
 * The statement: a few plain lines about one change, written by `check` from
 * what it measured, for the person who will click Merge. It names every
 * changed file outside the site's content, by what that file decides.
 * The agent that made the change doesn't write it.
 */

interface Place {
  /** What the files decide, in the owner's words. */
  name: string;
  /** One more sentence, when the name alone doesn't say why it matters. */
  why?: string;
  /** Set when nothing in this place can run code, so Carapace Guard lets it through by itself. */
  quiet?: true;
  holds: (file: string) => boolean;
}

const starts = (...folders: string[]) => (file: string): boolean => folders.some((folder) => file.startsWith(folder));
const named = (...names: (string | RegExp)[]) => (file: string): boolean =>
  names.some((name) => (typeof name === 'string' ? file === name : name.test(file)));

/** The places a change can touch outside content, most telling first. A file goes to the first one that holds it. */
const places: readonly Place[] = [
  {
    name: 'How changes are checked',
    why: 'These files run the checks on a change like this one.',
    holds: starts('.github/'),
  },
  {
    name: 'What the site installs',
    why: 'Code from a package runs every time the site is built.',
    holds: named('package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', '.npmrc'),
  },
  {
    name: 'The site’s settings',
    why: 'They decide which rules the content is held to.',
    holds: named(/^astro\.config\.[a-z]+$/, /^markdoc\.config\.[a-z]+$/, /^carapace\.config\.[a-z]+$/, 'carapace.settings.json', '.carapace-version', 'tokens.json'),
  },
  // Before the site's own code, and by the same table the guard reads: the comment said "the site's own code"
  // of a colour change the guard had let through (third review, 2026-12-30).
  {
    name: 'The site’s look',
    why: 'The theme’s named values, fonts and pictures. None of these can run code, so they pass by themselves.',
    quiet: true,
    holds: (file) => file.startsWith('src/') && levelOf(file) === 2,
  },
  {
    name: 'CSS rules',
    why: 'A rule can hide or cover anything on a page.',
    holds: (file) => kindOf(file) === 'styles',
  },
  {
    name: 'The site’s own code',
    why: 'The layout, a block or a script. A script runs in every visitor’s browser.',
    holds: starts('src/', 'plugins/', 'behaviours/', 'scripts/'),
  },
  {
    name: 'How the site is hosted',
    holds: named(/^wrangler\.(jsonc?|toml)$/, 'netlify.toml', 'vercel.json', '.node-version', '.nvmrc', 'tsconfig.json'),
  },
  {
    name: 'Files served exactly as they are',
    why: 'Nothing checks or changes these on the way to a visitor, except an SVG image.',
    holds: starts('public/'),
  },
  {
    name: 'The instructions agents read',
    holds: (file) => starts('.claude/', '.cursor/', '.agents/', 'docs/agents/')(file) || named('AGENTS.md', 'CLAUDE.md', 'SITE.md')(file),
  },
  {
    name: 'The site’s name, address and menu',
    holds: named(`${contentFolder}/site.json`),
  },
];
const other = 'Other files';

export interface StatementInput {
  /** Every file the change touches, from the repository's root, with forward slashes. */
  changed: readonly string[];
  /** How many pages `check` read. */
  pages: number;
  errors: number;
  warnings: number;
  /** The first problems, as `check` prints them: `file:line  message`. */
  problems: readonly string[];
  /** Why the built pages weren't checked, when they weren't. */
  failure?: string;
  /** What to say in place of the count of errors, when the change was stopped before the pages were read. */
  stopped?: string;
  /** What was looked for and what was found, a sentence for each row of the default checks. Left out when the check stopped before it looked. */
  first?: readonly string[];
  /** Which built pages came out differently from main's, and what search engines will find differently: a few lines of help. Empty when nothing did, or when the two weren't compared. */
  look?: readonly string[];
  /** What the change does to where the forms send their answers, a line each. Empty when it does nothing to them. */
  forms?: readonly string[];
  /** What the change does to the other sites this one may reach (frames, analytics), a line each. Empty when it does nothing to them. */
  services?: readonly string[];
  /** What the code files the change touches can reach while the site is built, a line for each file. Empty when they reach nothing, or the change has no code. */
  reach?: readonly string[];
  /** What the change does to the site's collections, a line each. Empty when it does nothing to them. */
  lists?: readonly string[];
  /** axe-core's second opinion on accessibility, heading and all. Given only for a change to what draws every page. It never changes the verdict. */
  axe?: readonly string[];
  /** Set when the default branch has no rule that holds it. */
  unprotected?: { repo: string; branch: string };
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const code = (file: string): string => `\`${file.replaceAll('`', "'")}\``;
const shown = 8;

/** The files of a change, read from a list with one path on each line. */
export function changedFiles(text: string): string[] {
  return [...new Set(text.split('\n').map((line) => line.trim().replace(/^\.\//, '')).filter(Boolean))].sort();
}

/** The files outside content, grouped by what they decide, and how many files are content. */
export function touched(changed: readonly string[]): { content: number; groups: { name: string; why?: string; quiet?: true; files: string[] }[] } {
  const groups = new Map<string, { name: string; why?: string; quiet?: true; files: string[] }>();
  let content = 0;
  for (const file of changed) {
    const place = places.find(({ holds }) => holds(file));
    if (!place && file.startsWith(`${contentFolder}/`)) {
      content++;
      continue;
    }
    const name = place?.name ?? other;
    const group = groups.get(name) ?? { name, ...(place?.why ? { why: place.why } : {}), ...(place?.quiet ? { quiet: place.quiet } : {}), files: [] };
    group.files.push(file);
    groups.set(name, group);
  }
  const order = [...places.map(({ name }) => name), other];
  return { content, groups: [...groups.values()].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)) };
}

/** The statement, as Markdown, for a comment on the pull request and the run's summary. */
export function statement({ changed, pages, errors, warnings, problems, failure, stopped, first = [], look = [], forms = [], services = [], reach = [], lists = [], axe = [], unprotected }: StatementInput): string {
  const { content, groups } = touched(changed);
  const outside = groups.reduce((sum, { files }) => sum + files.length, 0);
  const lines = ['<!-- carapace-statement -->'];
  // What was looked for and what was found, before anything else. Never a verdict.
  if (first.length > 0) lines.push('### What was looked for, and what was found', '', ...first, '');
  lines.push('### What this change touches', '');

  if (changed.length === 0) {
    lines.push('No files.');
  } else if (outside === 0) {
    lines.push(`Only your content: ${count(content, 'file')} in \`${contentFolder}/\`.`);
  } else {
    const loud = groups.filter(({ quiet }) => !quiet).reduce((sum, { files }) => sum + files.length, 0);
    if (loud === 0) lines.push(`${count(outside, 'file')} outside your content, and ${outside === 1 ? 'it' : 'none of them'} can${outside === 1 ? '’t' : ''} run code.`, '');
    else lines.push(
      loud === outside
        ? `${count(outside, 'file')} outside your content. ${outside === 1 ? 'It decides' : 'They decide'} how the site is built, checked or run, so look at ${outside === 1 ? 'it' : 'them'} before you merge.`
        : `${count(outside, 'file')} outside your content. ${loud} of them ${loud === 1 ? 'decides' : 'decide'} how the site is built, checked or run, so look at ${loud === 1 ? 'that one' : 'those'} before you merge. The rest can’t run code.`,
      '',
    );
    for (const { name, why, files } of groups) {
      const more = files.length - shown;
      const list = files.slice(0, shown).map(code).join(', ') + (more > 0 ? ` and ${more} more` : '');
      lines.push(`- **${name}:** ${list}${why ? `. ${why}` : ''}`);
    }
    if (content > 0) lines.push('', `And ${count(content, 'file')} in \`${contentFolder}/\`.`);
  }

  // Help for the person about to approve: where to look. Never a verdict.
  if (look.length > 0) lines.push('', '### Where to look', '', ...look);

  // Pointing a form somewhere new is how customer details leak, so it is never just one file among others.
  if (forms.length > 0) lines.push('', '### Where the forms send what visitors type', '', ...forms);
  if (services.length > 0) lines.push('', '### Other sites this one may reach', '', ...services);
  // What a check can read of code, and no more: it catches a mistake and a plain attempt, not code written to hide what it does.
  if (reach.length > 0) lines.push('', '### What the changed code can reach while the site is built', '', ...reach, '', 'This is read from the code as it is written. It finds a mistake and a plain attempt, and can miss code written to hide what it does.');
  if (lists.length > 0) lines.push('', '### The site’s collections', '', ...lists);

  lines.push('', '### What the checks found', '');
  if (errors === 0 && !failure) {
    lines.push(`Every check passed, on ${count(pages, 'page')}${warnings > 0 ? `, with ${count(warnings, 'warning')}` : ''}.`);
  } else {
    lines.push(
      stopped
        ? `**${stopped}** This change isn’t ready to merge.`
        : errors > 0
        ? `**${count(errors, 'error')}.** This change isn’t ready to merge.`
        : '**The site didn’t build**, so the built pages weren’t checked. This change isn’t ready to merge.',
    );
  }
  if (problems.length > 0) {
    lines.push('', '```', ...problems.slice(0, shown));
    if (problems.length > shown) lines.push(`and ${problems.length - shown} more`);
    lines.push('```');
  }
  if (axe.length > 0) lines.push('', ...axe);
  if (unprotected) {
    lines.push(
      '',
      `**\`${unprotected.branch.replaceAll('`', "'")}\` isn’t protected.** Anyone with access, and any agent working as them, can change the live site without a pull request. The owner turns a rule on with \`npx carapace harden\` on their own computer, or by hand on the [Rules page](https://github.com/${unprotected.repo}/settings/rules).`,
    );
  }
  lines.push(
    '',
    'Written by `carapace check` from the files in this change, not by the agent that made it. The checks stop a mistake. They can’t stop a change to the checks themselves, which is why those files are named here.',
  );
  return `${lines.join('\n')}\n`;
}
