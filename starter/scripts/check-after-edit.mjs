// Runs after Claude Code edits a file (see .claude/settings.json). When the file is in
// content/, it checks the pages straight away, so a wrong block comes back before the next
// page is written. Content only: it takes under a second. `npm run check` is the full check.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

let file = '';
try {
  file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path ?? '';
} catch {
  // No input to read: nothing to check.
}
const path = file ? relative(root, resolve(root, file)) : '';
const bin = resolve(root, 'node_modules/.bin/carapace');
if (!path.startsWith('content/') || !existsSync(bin)) process.exit(0);

const run = spawnSync(bin, ['check', '--no-build'], { cwd: root, encoding: 'utf8' });
if (run.status === 0) process.exit(0);

// Exit code 2 is how a hook hands its message to Claude.
process.stderr.write(`${run.stdout}${run.stderr}\nFix these before you write another page. Then run: npm run check\n`);
process.exit(2);
