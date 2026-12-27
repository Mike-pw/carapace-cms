// Runs after Claude Code edits a file or runs a shell command (see .claude/settings.json).
// Everything it does is one command in Carapace's package, so this file has no reason to change.
// The command answers at once, before anything is committed: a problem in a page, a key that
// must not be committed, or a file Carapace Guard would refuse, with where the change belongs.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const bin = resolve(root, 'node_modules/@carapace-cms/astro/bin/carapace.js');
// No packages yet: nothing to check with. `npm ci` brings them.
if (!existsSync(bin)) process.exit(0);

let input = '';
try {
  input = readFileSync(0, 'utf8');
} catch {
  // No input to read: nothing to check.
}
const run = spawnSync(process.execPath, [bin, 'after-edit'], { cwd: root, input, encoding: 'utf8' });
// Exit code 2 is how a hook hands its message to Claude.
process.stderr.write(run.stderr ?? '');
process.exit(run.status ?? 0);
