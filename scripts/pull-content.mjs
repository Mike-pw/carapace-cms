import { existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const APP_ROOT = process.cwd();
const CONTENT_DIR = path.join(APP_ROOT, 'content');
const RAW_SOURCE = process.env.CONTENT_REPO || path.join(APP_ROOT, '..', 'carapace-content');
const TOKEN = process.env.CONTENT_REPO_TOKEN;

// Cloudflare Pages' build container can't reach a local filesystem path, so
// a private GitHub content repo needs an authenticated HTTPS URL there.
// Local dev stays on the plain local path with no token involved.
const SOURCE =
  TOKEN && RAW_SOURCE.startsWith('https://')
    ? RAW_SOURCE.replace('https://', `https://${TOKEN}@`)
    : RAW_SOURCE;

function run(cmd, args, cwd) {
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

if (existsSync(path.join(CONTENT_DIR, '.git'))) {
  console.log(`Pulling content from ${RAW_SOURCE}...`);
  run('git', ['pull', '--ff-only'], CONTENT_DIR);
} else {
  if (existsSync(CONTENT_DIR)) {
    rmSync(CONTENT_DIR, { recursive: true, force: true });
  }
  console.log(`Cloning content from ${RAW_SOURCE}...`);
  run('git', ['clone', SOURCE, CONTENT_DIR]);
}
