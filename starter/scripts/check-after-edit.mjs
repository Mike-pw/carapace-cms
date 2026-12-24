// Runs after Claude Code edits a file or runs a shell command (see .claude/settings.json).
// When the file is in content/, or the command names content/, it checks the pages straight
// away, so a wrong block comes back before the next page is written. A page written with a
// shell command counts too: the first real site was built that way, and this never ran.
// Content only: it takes under a second. `npm run check` is the full check.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

let file = '';
let command = '';
try {
  const input = JSON.parse(readFileSync(0, 'utf8')).tool_input ?? {};
  file = input.file_path ?? '';
  command = input.command ?? '';
} catch {
  // No input to read: nothing to check.
}
const path = file ? relative(root, resolve(root, file)) : '';
// A shell command that names the folder may have written a page. Reading one costs a check and no more.
const touched = path.startsWith('content/') || /(^|[\s"'=/])content\//.test(command);
const bin = resolve(root, 'node_modules/.bin/carapace');
if (!touched || !existsSync(bin)) process.exit(0);

const run = spawnSync(bin, ['check', '--no-build'], { cwd: root, encoding: 'utf8' });
if (run.status === 0) process.exit(0);

// Exit code 2 is how a hook hands its message to Claude.
process.stderr.write(`${run.stdout}${run.stderr}\nFix these before you write another page. Then run: npm run check\n`);
process.exit(2);
