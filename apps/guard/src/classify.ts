// The guard's rule. It is the line the spec draws, and on the free plan it is fixed.
//
// A change takes the highest level among the files it touches ("Levels of
// change" in the spec). Content passes by itself, and so does a file that
// can't run code (the theme's named values, a font, a picture, data, text): the site's own
// check reads those files and refuses what is wrong in one, and the rule on
// the branch requires that check (step L5, point 12, 2026-12-29). The site's
// own code is held for the owner's yes: one button. A change
// to Carapace's core is refused, with the reason and a better way, and there
// is no button.
//
// The table that gives a path its level lives in the package, so the guard,
// `carapace check` and the hook can never disagree.
//
// The guard sees only the list of changed paths. It reads no file. So it
// can't tell a link file (a symlink) from an ordinary one: GitHub lists both
// the same way (measured in step G1). `carapace check` refuses a link file
// under content/, and that is where one is caught.
import { kindOf, sort, type Sorted } from '../../../packages/astro/src/levels.js';
import type { Plan } from './plan.js';

/** One entry of GitHub's list of a pull request's changed files, cut down to what the rule reads. */
export interface ChangedFile {
  filename: string;
  /** Set when the file was renamed: where it was before. */
  previous?: string;
}

export type Verdict =
  /** `cantRun` is set when the change holds a file outside content that can't run code. */
  | { pass: true; cantRun?: true }
  | { pass: false; why: 'empty' | 'too-big'; held: string[] }
  /** Level 3: held for the owner's yes. Level 4: refused, and no yes can pass it. */
  | { pass: false; why: 'needs-ok' | 'not-allowed'; held: string[]; sorted: Sorted };

/**
 * Whether an owner's yes can pass this change. Nothing passes a change to
 * Carapace's core. Nothing passes a change too big to list either: a file of
 * the core could be among the ones GitHub left out.
 */
export const canBeApproved = (verdict: Verdict): boolean => verdict.pass || (verdict.why !== 'not-allowed' && verdict.why !== 'too-big');

/**
 * Whether the change touches what the site installs. The guard can't tell a
 * new package from a new build script, so such a change also needs the site's
 * own check job to have passed on the same commit (step L4).
 */
export const changesPackages = (verdict: Verdict): boolean => !verdict.pass && 'sorted' in verdict && verdict.sorted.all.some(({ id }) => id === 'packages');

/** The most files GitHub will list for one pull request. */
export const LISTED_AT_MOST = 3000;

/** Whether a path is a content file: an `.mdoc` file or an image, inside `content/`. */
export const isContent = (path: string): boolean => kindOf(path) === 'content';

/**
 * What can be said before listing anything, from the pull request's own count
 * of changed files. An empty change and one too big to list in full are held.
 */
export function verdictFromCount(changedFiles: number): Verdict | null {
  if (!Number.isInteger(changedFiles) || changedFiles <= 0) return { pass: false, why: 'empty', held: [] };
  if (changedFiles > LISTED_AT_MOST) return { pass: false, why: 'too-big', held: [] };
  return null;
}

/**
 * @param files what GitHub listed
 * @param changedFiles the pull request's own count, to catch a list that was cut short
 * @param _plan the installation's plan. The free plan's rule is fixed, so it isn't read yet.
 */
export function classify(files: readonly ChangedFile[], changedFiles: number, _plan: Plan): Verdict {
  const early = verdictFromCount(changedFiles);
  if (early) return early;
  if (files.length === 0) return { pass: false, why: 'empty', held: [] };
  if (files.length < changedFiles) return { pass: false, why: 'too-big', held: [] };

  // A renamed file counts under its old path as well as its new one.
  const paths = files.flatMap((file) => (file.previous === undefined ? [file.filename] : [file.filename, file.previous]));
  const sorted = sort(paths);
  if (sorted.level === 1) return { pass: true };
  // The guard reads no file. The site's own check does, and the branch's rule requires it.
  if (sorted.level === 2) return { pass: true, cantRun: true };
  return { pass: false, why: sorted.level === 4 ? 'not-allowed' : 'needs-ok', held: sorted.all.flatMap((group) => group.paths), sorted };
}

/** The check's one line of explanation. It names no file: the paths are shown on the yes page, after sign-in. */
export function explain(verdict: Verdict): string {
  if (verdict.pass)
    return verdict.cantRun
      ? 'Every changed file is content or a file that can’t run code, such as the theme, a font, a picture or data. The site’s own check reads those.'
      : 'Every changed file is a page or an image inside content/.';
  if (verdict.why === 'empty') return 'This change has no files in it, so there is nothing to pass.';
  if (!('sorted' in verdict))
    return `This change touches more files than GitHub will list (${LISTED_AT_MOST.toLocaleString('en')}), so the guard can’t see all of it. Split it into smaller changes.`;
  const count = verdict.sorted.top.reduce((sum, { paths }) => sum + paths.length, 0);
  const files = `${count} changed ${count === 1 ? 'file' : 'files'}`;
  return verdict.why === 'not-allowed'
    ? `${files} would change Carapace’s core, which no change may do.`
    : `${files} ${count === 1 ? 'is' : 'are'} outside the site’s pages and images.`;
}

/** Where the owner is sent for what to look at. The same words for every site: the guard reads no file. */
export const LOOK_FIRST = 'The check’s comment on this pull request says what to look at first.';

/** The same for a change from a fork, which GitHub lets no check comment on: what it found is on the check itself. */
export const LOOK_FIRST_FORK = 'The check named “check” on this pull request says what to look at first.';

/**
 * The check's summary, as Markdown. It names the kinds of file and never a
 * file: for each, what it decides and where the change belongs instead.
 */
export function summarise(verdict: Verdict): string {
  if (verdict.pass || !('sorted' in verdict)) return explain(verdict);
  const kindLines = verdict.sorted.top.map(({ kind }) => `- **${kind.name}.** ${kind.decides} Instead: ${kind.instead}`);
  if (verdict.why === 'needs-ok') return [explain(verdict), '', ...kindLines].join('\n');
  return [
    explain(verdict),
    '',
    ...kindLines,
    '',
    `There is no button to approve this, on purpose. An approval nobody can judge is not protection. Take ${
      verdict.sorted.top.length === 1 && verdict.sorted.top[0]?.paths.length === 1 ? 'that file' : 'those files'
    } out of the change and the rest is looked at again.`,
    '',
    'The site’s owner can leave Carapace’s protection, if they mean to, by turning off the guard’s rule on the Rules page of the repository’s settings.',
  ].join('\n');
}
