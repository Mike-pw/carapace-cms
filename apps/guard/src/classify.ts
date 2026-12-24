// The guard's rule. It is the line the spec draws, and on the free plan it is fixed.
//
// A change passes by itself when every file it touches is a content file
// inside content/. Anything else is held for the owner's yes. Held, not refused.
//
// The guard sees only the list of changed paths. It reads no file. So it
// can't tell a link file (a symlink) from an ordinary one: GitHub lists both
// the same way (measured in step G1). `carapace check` refuses a link file
// under content/, and that is where one is caught.
import type { Plan } from './plan.js';

/** One entry of GitHub's list of a pull request's changed files, cut down to what the rule reads. */
export interface ChangedFile {
  filename: string;
  /** Set when the file was renamed: where it was before. */
  previous?: string;
}

export type Verdict =
  | { pass: true }
  | { pass: false; why: 'empty' | 'too-big' | 'outside-content'; held: string[] };

/** The most files GitHub will list for one pull request. */
export const LISTED_AT_MOST = 3000;

const FOLDER = 'content/';
/** An .svg can hold a script, so it is held until `check` reads SVG files. */
const IMAGE = /\.(png|jpe?g|webp|avif|gif)$/i;

/** Whether a path is a content file: an `.mdoc` file or an image, inside `content/`. */
export function isContent(path: string): boolean {
  if (!path.startsWith(FOLDER)) return false;
  const parts = path.split('/');
  // Git never stores these, so one in a path means the list isn't what it seems.
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return false;
  // A file whose name starts with a dot is a setting, not a page.
  if (parts.some((part) => part.startsWith('.'))) return false;
  return path.endsWith('.mdoc') || IMAGE.test(path);
}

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

  const held = new Set<string>();
  for (const file of files) {
    if (!isContent(file.filename)) held.add(file.filename);
    // A renamed file counts under its old path as well as its new one.
    if (file.previous !== undefined && !isContent(file.previous)) held.add(file.previous);
  }
  return held.size === 0 ? { pass: true } : { pass: false, why: 'outside-content', held: [...held] };
}

/** The check's one line of explanation. It names no file: the paths are shown on the yes page, after sign-in. */
export function explain(verdict: Verdict): string {
  if (verdict.pass) return 'Every changed file is a page or an image inside content/.';
  if (verdict.why === 'empty') return 'This change has no files in it, so there is nothing to pass.';
  if (verdict.why === 'too-big') return `This change touches more than ${LISTED_AT_MOST.toLocaleString('en')} files, which is more than GitHub will list.`;
  const count = verdict.held.length;
  return `${count} changed ${count === 1 ? 'file is' : 'files are'} outside the site's content.`;
}
