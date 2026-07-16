import { existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const APP_ROOT = process.cwd();
const CONTENT_DIR = path.join(APP_ROOT, 'content');
const SOURCE = process.env.CONTENT_REPO || path.join(APP_ROOT, '..', 'carapace-content');

function run(cmd, args, cwd) {
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

if (existsSync(path.join(CONTENT_DIR, '.git'))) {
  console.log(`Pulling content from ${SOURCE}...`);
  run('git', ['pull', '--ff-only'], CONTENT_DIR);
} else {
  if (existsSync(CONTENT_DIR)) {
    rmSync(CONTENT_DIR, { recursive: true, force: true });
  }
  console.log(`Cloning content from ${SOURCE}...`);
  run('git', ['clone', SOURCE, CONTENT_DIR]);
}
