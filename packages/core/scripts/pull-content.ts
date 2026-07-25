import { existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * `carapace pull-content` — clones or pulls the content repo into the
 * consuming project's `content/` directory. Runs relative to
 * `process.cwd()` (never this package's own location), same as every
 * other CLI subcommand — this is generic across every adopter, no
 * adopter-specific code, which is why it moved into the package rather
 * than staying a copied file in every adopter's own `scripts/`.
 */

const APP_ROOT = process.cwd();
const CONTENT_DIR = path.join(APP_ROOT, 'content');
const RAW_SOURCE = process.env.CONTENT_REPO || path.join(APP_ROOT, '..', 'content');
const TOKEN = process.env.CONTENT_REPO_TOKEN;

// Cloudflare Pages' build container can't reach a local filesystem path, so
// a private GitHub content repo needs an authenticated HTTPS URL there.
// Local dev stays on the plain local path with no token involved.
const SOURCE =
  TOKEN && RAW_SOURCE.startsWith('https://')
    ? RAW_SOURCE.replace('https://', `https://${TOKEN}@`)
    : RAW_SOURCE;

function run(cmd: string, args: string[], cwd?: string): void {
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

if (existsSync(path.join(CONTENT_DIR, '.git'))) {
  console.log(`Pulling content from ${RAW_SOURCE}...`);
  // git pull has to run from inside the target dir — unlike clone below,
  // which takes its destination as an explicit argument instead.
  run('git', ['pull', '--ff-only'], CONTENT_DIR);
} else {
  if (existsSync(CONTENT_DIR)) {
    rmSync(CONTENT_DIR, { recursive: true, force: true });
  }
  console.log(`Cloning content from ${RAW_SOURCE}...`);
  run('git', ['clone', SOURCE, CONTENT_DIR]);
}
