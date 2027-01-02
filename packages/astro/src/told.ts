import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { kindOf, kinds, sort, type Kind } from './levels.js';
import { reachLines } from './reach.js';
import { findKeys, keyAdvice } from './secrets.js';

/**
 * What an agent is told before it pushes: the level of each file it changed,
 * from the same table the guard reads, with where the change belongs instead.
 */

const levelWords: Record<number, string> = {
  3: 'Level 3, needs the owner’s OK',
  4: 'Level 4, not allowed',
};

const shown = 5;
const named = (paths: readonly string[]): string => paths.slice(0, shown).join(', ') + (paths.length > shown ? ` and ${paths.length - shown} more` : '');

/** The lines `carapace check` prints for the changed files at level 3 or 4. Empty when there are none. */
export function levelLines(changed: readonly string[]): string[] {
  const groups = sort(changed).all.filter(({ kind }) => kind.level >= 3);
  if (groups.length === 0) return [];
  const lines = ['What this change touches outside content, and what Carapace Guard does with it:', ''];
  // The refused ones first: they are what has to change.
  for (const { kind, paths } of [...groups].sort((a, b) => b.kind.level - a.kind.level)) {
    lines.push(`${named(paths)}  ${levelWords[kind.level]}  ${kind.name}. ${kind.decides}`, `  fix: ${fixFor(kind)}`, '');
  }
  const top = Math.max(...groups.map(({ kind }) => kind.level));
  lines.push(
    top === 4
      ? 'A pull request with a level 4 file in it is refused whole. Take those files out, and put the change where the fix line says.'
      : 'A pull request with a level 3 file in it needs the owner’s OK. The site’s first build is one pull request whatever it holds. After that, keep it apart from content changes that don’t need it, which pass by themselves.',
  );
  return lines;
}

/**
 * The same lines, in full the first time and as one line while nothing about them has changed: every
 * check of a site's first build printed the whole text again (fifth review, 2027-01-01). What was said
 * last is kept in `node_modules/.cache`, which git ignores, so CI and a fresh clone get the full text.
 * A refused file is always said in full, since it has to change.
 */
export function levelLinesOnce(root: string, changed: readonly string[]): string[] {
  const lines = levelLines(changed);
  const groups = sort(changed).all.filter(({ kind }) => kind.level >= 3);
  if (lines.length === 0 || groups.some(({ kind }) => kind.level === 4)) return lines;
  try {
    const folder = path.join(root, 'node_modules', '.cache');
    if (!existsSync(path.join(root, 'node_modules'))) return lines;
    const file = path.join(folder, 'carapace-levels');
    const said = createHash('sha256').update(lines.join('\n')).digest('hex');
    if (existsSync(file) && readFileSync(file, 'utf8') === said) {
      const paths = groups.flatMap(({ paths: each }) => each);
      return [`As the last check said: ${named(paths)} still ${paths.length === 1 ? 'needs' : 'need'} the owner’s OK.`];
    }
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, said);
  } catch {
    // These lines are help. A folder that can't be written to gets the full text each time.
  }
  return lines;
}

// Where the change belongs instead is said only when there is somewhere: "Nothing." after what to look at read as a broken sentence.
const fixFor = (kind: Kind): string =>
  kind.level === 4
    ? `Undo this change. ${kind.instead}`
    : `Tell the person this needs their OK, and what to look at: ${kind.look ?? ''}${kind.instead.startsWith('Nothing.') ? '' : ` ${kind.instead}`}`.trim();

/**
 * The files this branch changes, compared with the main branch, from git. With
 * no git, no main branch or any other trouble it is an empty list: these lines
 * are help, and never a reason for `check` to fail.
 */
export function changedAgainstMain(root: string): string[] {
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
  try {
    // A level is read from a path that starts at the repository's top, as the guard reads it.
    // A site in a folder of a bigger repository has no such paths, so it gets no lines.
    if (git('rev-parse', '--show-prefix').trim() !== '') return [];
    const base = ['origin/main', 'main', 'origin/master', 'master'].find((ref) => {
      try {
        git('rev-parse', '--verify', '--quiet', ref);
        return true;
      } catch {
        return false;
      }
    });
    if (!base) return [];
    const committed = git('diff', '--name-only', '-z', `${base}...HEAD`);
    const working = git('status', '--porcelain', '-z', '--untracked-files=all');
    const fromStatus = working
      .split('\0')
      .filter(Boolean)
      // A renamed entry is followed by its old path, which has no two-letter state in front.
      .map((entry) => (/^.. /.test(entry) ? entry.slice(3) : entry));
    return [...new Set([...committed.split('\0').filter(Boolean), ...fromStatus])].sort();
  } catch {
    return [];
  }
}

export interface AfterEdit {
  /** What to tell the agent. Empty when there is nothing to say. */
  lines: string[];
  /** Whether the content should be checked now: a page was edited, or a command named the folder. */
  content: boolean;
}

/** The most a file may weigh for the hook to read it for keys. A bigger one is no page and no source file. */
const READ_AT_MOST = 1024 * 1024;

/**
 * What the hook says at once about one edit, before anything is committed.
 * `input` is what the agent's tool was given: a file's path, or a shell command.
 */
export function afterEdit(root: string, input: { file_path?: unknown; command?: unknown; old_string?: unknown; new_string?: unknown; content?: unknown }): AfterEdit {
  const file = typeof input.file_path === 'string' ? input.file_path : '';
  const command = typeof input.command === 'string' ? input.command : '';
  const relative = file ? path.relative(root, path.resolve(root, file)).split(path.sep).join('/') : '';
  const inside = relative !== '' && !relative.startsWith('../') && !path.isAbsolute(relative);
  const lines: string[] = [];

  if (inside) {
    const kind: Kind = kinds[kindOf(relative)];
    if (kind.level === 4) {
      lines.push(
        `${relative}  ${levelWords[4]}  ${kind.name}. ${kind.decides}`,
        `  Carapace Guard refuses a pull request that changes this file, and there is no button to approve it.`,
        `  fix: ${fixFor(kind)}`,
        '',
      );
    }
    const at = path.resolve(root, relative);
    try {
      if (existsSync(at) && statSync(at).isFile() && statSync(at).size <= READ_AT_MOST) {
        for (const key of findKeys(readFileSync(at, 'utf8'))) {
          lines.push(`${relative}:${key.line}  This line holds ${key.kind}. It must not be committed.`, `  fix: ${keyAdvice}`, '');
        }
      }
    } catch {
      // A file that can't be read has nothing to say.
    }
    // How far the edit reaches, while the agent can still change course. Help, and never a problem.
    try {
      const written = [input.old_string, input.new_string, input.content].filter((each): each is string => typeof each === 'string').join('\n');
      lines.push(...reachLines(root, relative, written));
    } catch {
      // A site whose pages can't be read gets no such lines.
    }
  }
  // A shell command that names the folder may have written a page. Reading one costs a check and no more.
  const content = (inside && relative.startsWith('content/')) || /(^|[\s"'=/])content\//.test(command);
  return { lines, content };
}
