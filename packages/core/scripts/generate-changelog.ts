import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/**
 * Bakes carapace-cms's own real commit history into the published package
 * at publish time, so the Changelog reference page shows this package's
 * actual development history — not whatever git repo happens to be
 * checked out at an adopter's build (2026-07-27 correction; the earlier
 * fix in this same area deepened the *wrong* repo's history — an
 * adopter's own site repo, correct-by-design but never what this page was
 * meant to show).
 *
 * `git log -- .` run from this package's own directory scopes to commits
 * that actually touched files under packages/core specifically (this repo
 * is a monorepo; the rest of it — create-carapace, docs, spec — isn't
 * core's own history) — confirmed live: 33 core-scoped commits vs. 203 in
 * the whole monorepo at the time this was written.
 *
 * Runs as part of `npm run build`/`prepublishOnly`, so every published
 * version bakes in its own history up to that point — "auto-updates with
 * new versions" the way a real changelog should, with no adopter-side
 * git access required at all (an installed npm package has no .git
 * directory in the first place).
 */
const output = execFileSync('git', ['log', '--pretty=format:%h|%ad|%s', '--date=short', '--', '.'], {
  encoding: 'utf8',
  cwd: path.dirname(import.meta.dirname),
});

const entries = output
  .split('\n')
  .filter(Boolean)
  .map((line) => {
    const [hash, date, ...subjectParts] = line.split('|');
    return { hash, date, subject: subjectParts.join('|') };
  });

const distDir = path.join(import.meta.dirname, '..', 'dist');
fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(path.join(distDir, 'CHANGELOG.json'), JSON.stringify(entries, null, 2) + '\n');
console.log(`Generated dist/CHANGELOG.json with ${entries.length} core-scoped commit(s).`);
