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

/**
 * `-c credential.helper=` (empty) explicitly disables any credential
 * helper the build environment's global/system git config might already
 * have configured — found live: Cloudflare Pages' build container (at
 * least when the Pages project itself is GitHub-connected) appears to
 * carry some ambient git credential config for github.com, which this
 * otherwise-unrelated clone/pull inherited, causing git to attempt an
 * interactive credential prompt ("could not read Username for
 * 'https://github.com': No such device or address") even for a plain
 * public-repo clone with no token involved at all. `GIT_TERMINAL_PROMPT=0`
 * is belt-and-suspenders — makes any future prompt attempt fail fast with
 * a clear git-level error instead of that confusing OS-level one.
 */
function run(cmd: string, args: string[], cwd?: string): void {
  execFileSync(cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
}

if (existsSync(path.join(CONTENT_DIR, '.git'))) {
  console.log(`Pulling content from ${RAW_SOURCE}...`);
  // git pull has to run from inside the target dir — unlike clone below,
  // which takes its destination as an explicit argument instead.
  run('git', ['-c', 'credential.helper=', 'pull', '--ff-only'], CONTENT_DIR);
} else {
  if (existsSync(CONTENT_DIR)) {
    rmSync(CONTENT_DIR, { recursive: true, force: true });
  }
  console.log(`Cloning content from ${RAW_SOURCE}...`);
  run('git', ['-c', 'credential.helper=', 'clone', SOURCE, CONTENT_DIR]);
}
