import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { findKeys, findSoftKeys } from '../secrets.js';
import { repoFiles } from './files.js';
import type { Problem } from './page.js';

/**
 * Secrets, in the check (step L5, point 4). The hook that runs after an edit says a key at once. This is
 * the backstop for an agent with no hook: the same list, over every file of the site before the build
 * and over every built file after it, at every level, content included.
 *
 * It never prints the key: a check's log on a public repository is public. It gives the kind, the file
 * and the line. A key in a known format and a secret file are refused (Mike, 2026-12-29). A test key and a Google key are warnings.
 */

/** A file larger than this was not written by hand, and reading it would slow every check. */
const READ_AT_MOST = 2_000_000;

/** A file that is a secret by its name: an `.env` (not the example one a site commits on purpose) and a key file. */
const SECRET_FILE = /(^|\/)(\.env(\.(?!example$|sample$|template$)[^/]*)?|\.dev\.vars|[^/]*\.(pem|key|p12|pfx)|id_(rsa|dsa|ecdsa|ed25519))$/i;

const warn = (file: string, line: number, message: string, fix: string): Problem => ({ level: 'warn', file, line, message, fix });
/** A finding that is wrong nearly every time it matches, so the change is refused (agreed by Mike on 2026-12-29). */
const refuse = (file: string, line: number, message: string, fix: string): Problem => ({ level: 'error', file, line, message, fix });

const replaceIt =
  'If this was ever committed or pushed, the key is already exposed, and deleting the line is not enough: the site’s owner has to replace the key at the service.';

/**
 * The files git is told to leave out, such as a local `.env`. They can't reach a pull request, so they
 * are not the check's to read. With no git, or outside a repository, nothing is left out.
 */
export function ignoredByGit(root: string, files: readonly string[]): Set<string> {
  if (files.length === 0) return new Set();
  try {
    const out = execFileSync('git', ['check-ignore', '--stdin', '-z'], { cwd: root, input: files.join('\0'), encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], timeout: 10_000 });
    return new Set(out.split('\0').filter(Boolean));
  } catch {
    // git answers 1 when no file is ignored, and fails outside a repository. Either way, none.
    return new Set();
  }
}

/** A file's text, or nothing for one that is too large, can't be read, or isn't text. */
export function textOf(at: string): string | undefined {
  try {
    if (statSync(at).size > READ_AT_MOST) return undefined;
    const text = readFileSync(at, 'utf8');
    return text.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
}

/** The keys in one text, as problems. `where` says what kind of file it is, for the two sentences that differ. */
export function keysIn(file: string, text: string, where: 'source' | 'built'): Problem[] {
  const hard = findKeys(text).map(({ kind, line }) =>
    where === 'source'
      ? refuse(file, line, `This line holds ${kind}.`, `Take it out, and keep it in a build secret at the host, which the site’s owner sets in the host’s dashboard. ${replaceIt}`)
      : refuse(
          file,
          line,
          `This built file holds ${kind}, so every visitor to the site can read it.`,
          `Find what puts it there (a page, a layout, a block or a setting) and take it out. The owner has to replace the key at the service: once a site with it went live, it is exposed.`,
        ),
  );
  const soft = findSoftKeys(text).map(({ kind, line }) =>
    kind.includes('Google')
      ? warn(file, line, `This line holds ${kind}.`, 'Some Google keys are meant to sit in a page, such as one for Maps. If this is one, the owner restricts it in Google’s console to this site’s address and to the one service. If it is not, take it out and replace it at Google.')
      : warn(file, line, `This line holds ${kind}.`, 'A test key opens nothing real, and still doesn’t belong in the repository. Take it out, and keep it in a build secret at the host.'),
  );
  return [...hard, ...soft];
}

/** Before the build: every file of the site that could reach a pull request. */
export function keyProblems(root: string): Problem[] {
  const all = repoFiles(root)
    .filter(({ link }) => !link)
    .map(({ file }) => file);
  const ignored = ignoredByGit(root, all);
  return all
    .filter((file) => !ignored.has(file))
    .flatMap((file) => {
      if (SECRET_FILE.test(file)) {
        return [
          refuse(
            file,
            1,
            'This file is a secret by its name: an .env file or a key file.',
            `Take it out of the repository, and add its name to .gitignore. What it holds belongs in a build secret at the host. ${replaceIt}`,
          ),
        ];
      }
      const text = textOf(path.join(root, file));
      return text === undefined ? [] : keysIn(file, text, 'source');
    });
}

/** After the build: every built file, since a key in a layout or a setting ends up in what visitors get. */
export function builtKeyProblems(dir: string): Problem[] {
  return repoFiles(dir)
    .filter(({ link }) => !link)
    .flatMap(({ file }) => {
      const text = textOf(path.join(dir, file));
      return text === undefined ? [] : keysIn(file, text, 'built');
    });
}
