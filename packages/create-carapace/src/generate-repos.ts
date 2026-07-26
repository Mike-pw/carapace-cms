import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/**
 * Redesigned 2026-07-23 to need zero GitHub credential of any kind — the
 * original version (see git history) used a classic PAT, then briefly an
 * OAuth device-flow token, to call `POST /repos/{owner}/{repo}/generate`.
 * Real problem with both: that endpoint needs `public_repo` scope, which
 * grants read/write on *every* public repo the account can touch, plus
 * organization-level visibility — asked for by a brand-new, single-
 * developer-authored app ("Carapace Installer by Mike Noel", not a
 * trusted household name), to a CLI audience of developers who are
 * correctly trained to be suspicious of exactly that kind of consent
 * screen. The credential was only ever needed for one moment (creating
 * two repos) and never for anything ongoing — MCP's actual scoped write
 * access comes entirely from the separate per-adopter GitHub App
 * installed on just the content repo (create-github-app.ts), unaffected
 * by any of this.
 *
 * So: clone the two template repos directly (public, no auth needed to
 * read), strip their git history and start fresh (replicating what
 * `generate` did — a clean single commit, not the template's own commit
 * history), edit the app repo's wrangler.toml files as plain local file
 * writes instead of three API calls, then `gh repo create --source
 * --push` using the user's own already-authenticated `gh` session —
 * Carapace asks for nothing new at all.
 *
 * `gh` is a hard requirement, not an optional fast path with a manual
 * fallback — deliberately: it's the standard tool for exactly this in the
 * actual audience (developers scaffolding from a terminal), an earlier
 * "print manual git commands and wait" fallback was real complexity for a
 * genuinely rare case, and `bin.ts` fails fast with a clear install
 * pointer (isGhAvailable, below) rather than silently degrading to a
 * worse experience.
 */

const TEMPLATE_OWNER = 'Mike-pw';
const CONTENT_TEMPLATE = 'carapace-starter-content';
// Was 'carapace' (Carapace's own dev monorepo) — switched 2026-07-24 to a
// genuinely separate, slimmed, genericized template repo (carapace-starter),
// closing the last "template = whole monorepo" gap (see
// carapace_item19_seamless_install memory). Also depends on carapace-cms
// from the npm registry, not workspace:*, so pnpm is no longer required
// (see isPnpmAvailable's removal in this same change).
const APP_TEMPLATE = 'carapace-starter';

// Every wrangler.toml in the app repo carrying its own copy of
// CONTENT_REPO_OWNER/CONTENT_REPO_NAME — one per Worker. A template file
// renamed or a new Worker added without updating this list should fail
// loudly (see updateContentRepoVars's own check below), not silently.
const WRANGLER_TOML_PATHS = [
  'wrangler.toml',
  'workers/scheduler/wrangler.toml',
  'workers/mcp-remote/wrangler.toml',
  'workers/isr/wrangler.toml',
];

// All five Workers' configs — a superset of WRANGLER_TOML_PATHS, since
// image-upload doesn't need CONTENT_REPO_OWNER/NAME but does need its own
// name scoped like every other Worker.
const ALL_WRANGLER_TOML_PATHS = [...WRANGLER_TOML_PATHS, 'workers/image-upload/wrangler.toml'];

export interface GeneratedRepo {
  fullName: string;
  owner: string;
  name: string;
  localDir: string;
}

export interface GeneratedRepoPair {
  contentRepo: GeneratedRepo;
  appRepo: GeneratedRepo;
}

/** True only if `gh` is both installed and authenticated — `gh auth status` exits non-zero for either failure, which is exactly the "fall back to manual" signal this needs. */
export function isGhAvailable(): boolean {
  try {
    execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function getGhUsername(): string {
  return execFileSync('gh', ['api', 'user', '--jq', '.login'], { encoding: 'utf8' }).trim();
}

/**
 * Clones a template repo and re-roots its history — a fresh `git init` +
 * one commit, not the template's own commit log, the same end result
 * `POST .../generate` produced. `--depth 1` since the template's history
 * is being discarded anyway, no reason to fetch it.
 */
function cloneTemplateFresh(templateRepo: string, destDir: string): void {
  execFileSync('git', ['clone', '--depth', '1', `https://github.com/${TEMPLATE_OWNER}/${templateRepo}.git`, destDir], {
    stdio: 'inherit',
  });
  fs.rmSync(path.join(destDir, '.git'), { recursive: true, force: true });
  execFileSync('git', ['init', '-b', 'main'], { cwd: destDir, stdio: 'inherit' });
}

function commitAll(dir: string, message: string): void {
  execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'inherit' });
  execFileSync('git', ['-c', 'user.email=create-carapace@localhost', '-c', 'user.name=create-carapace', 'commit', '-m', message], {
    cwd: dir,
    stdio: 'inherit',
  });
}

function updateContentRepoVars(appRepoDir: string, contentOwner: string, contentName: string): void {
  for (const relPath of WRANGLER_TOML_PATHS) {
    const filePath = path.join(appRepoDir, relPath);
    const original = fs.readFileSync(filePath, 'utf8');
    const ownerPattern = /CONTENT_REPO_OWNER = ".*"/;
    const namePattern = /CONTENT_REPO_NAME = ".*"/;
    if (!ownerPattern.test(original) || !namePattern.test(original)) {
      throw new Error(`${relPath}: CONTENT_REPO_OWNER/CONTENT_REPO_NAME pattern not found — has the template file's shape changed?`);
    }
    const updated = original
      .replace(ownerPattern, `CONTENT_REPO_OWNER = "${contentOwner}"`)
      .replace(namePattern, `CONTENT_REPO_NAME = "${contentName}"`);
    fs.writeFileSync(filePath, updated);
  }
}

/**
 * Rewrites every Worker's `name = "carapace-*"` to `name = "<projectName>-*"`
 * — found as a real, serious bug 2026-07-23: this was never done at all,
 * so every generated adopter repo's four Workers kept Carapace's own
 * literal names (carapace-preview, carapace-scheduler, carapace-mcp-remote,
 * carapace-image-upload). `wrangler secret put`/`wrangler deploy` target
 * whatever `name` is in the config — completely independent of which
 * GitHub repo or Cloudflare account is being worked from. On any account
 * that already has a real Carapace deployment (exactly the case testing
 * create-carapace from Carapace's own dev account), every Step 3 secret
 * push and deploy was silently overwriting Carapace's actual live
 * production Workers' secrets, not anything scoped to the new project.
 * Confirmed live: carapace-preview's real GitHub App credentials got
 * overwritten with a test project's during exactly this kind of run.
 */
function updateWorkerNames(appRepoDir: string, projectName: string): void {
  for (const relPath of ALL_WRANGLER_TOML_PATHS) {
    const filePath = path.join(appRepoDir, relPath);
    const original = fs.readFileSync(filePath, 'utf8');
    const pattern = /^name = "my-site-/m;
    if (!pattern.test(original)) {
      throw new Error(`${relPath}: no 'name = "my-site-..."' line found — has the template file's shape changed?`);
    }
    fs.writeFileSync(filePath, original.replace(pattern, `name = "${projectName}-`));
  }
}

/**
 * Same class of bug as updateWorkerNames, found right after fixing it
 * live 2026-07-23: the scheduler's CLOUDFLARE_PAGES_PROJECT was still
 * literally "carapace", pointing every generated project's hourly cron
 * at Carapace's own real Pages project (read-only deployStatus() calls,
 * so not destructive, but definitely wrong — every adopter's scheduler
 * would report on Carapace's deploys, never their own). The Pages
 * project this points at is always named exactly `projectName` — see
 * provision-cloudflare.ts's createPagesProject, which requests that name
 * — so this is knowable and safe to set here at generation time.
 *
 * Patches mcp-remote's wrangler.toml too, same placeholder shape — found
 * live 2026-07-26 right after adding deploy_status to mcp-remote: it
 * needs the exact same CLOUDFLARE_ACCOUNT_ID/PAGES_PROJECT pair the
 * scheduler already resolves, so this just applies the identical fix to
 * both files instead of leaving mcp-remote's as a second, easily-missed
 * placeholder.
 */
function updatePagesProjectVar(appRepoDir: string, projectName: string): void {
  const pattern = /CLOUDFLARE_PAGES_PROJECT = "[^"]*"/;
  for (const relPath of ['workers/scheduler/wrangler.toml', 'workers/mcp-remote/wrangler.toml']) {
    const filePath = path.join(appRepoDir, relPath);
    const original = fs.readFileSync(filePath, 'utf8');
    if (!pattern.test(original)) {
      throw new Error(`${relPath}: no CLOUDFLARE_PAGES_PROJECT line found — has the template file's shape changed?`);
    }
    fs.writeFileSync(filePath, original.replace(pattern, `CLOUDFLARE_PAGES_PROJECT = "${projectName}"`));
  }
}

/**
 * Without this, node_modules never exists in the generated repo — found
 * live 2026-07-23 as the direct cause of `wrangler deploy` failing with
 * "Could not resolve carapace-cms/...": nothing in this flow ever
 * installed dependencies before deploy tried to bundle them. Plain `npm`
 * since carapace-cms is a real registry dependency in carapace-starter,
 * not workspace:* — no pnpm requirement anymore.
 */
function installDeps(appRepoDir: string): void {
  execFileSync('npm', ['install'], { cwd: appRepoDir, stdio: 'inherit' });
}

function createAndPushViaGh(owner: string, name: string, dir: string): void {
  execFileSync('gh', ['repo', 'create', `${owner}/${name}`, '--public', '--source', dir, '--remote', 'origin', '--push'], {
    cwd: dir,
    stdio: 'inherit',
  });
}

export async function generateAdopterRepos(
  owner: string,
  projectName: string,
  workDir: string,
  onProgress: (message: string) => void = () => {},
): Promise<GeneratedRepoPair> {
  const contentRepoName = `${projectName}-content`;
  const appRepoName = projectName;
  const contentRepoDir = path.join(workDir, contentRepoName);
  const appRepoDir = path.join(workDir, appRepoName);

  onProgress(`Cloning the content template into ${contentRepoDir}...`);
  cloneTemplateFresh(CONTENT_TEMPLATE, contentRepoDir);
  commitAll(contentRepoDir, 'Initial commit from the Carapace content template');

  onProgress(`Cloning the app template into ${appRepoDir}...`);
  cloneTemplateFresh(APP_TEMPLATE, appRepoDir);
  updateContentRepoVars(appRepoDir, owner, contentRepoName);
  updateWorkerNames(appRepoDir, projectName);
  updatePagesProjectVar(appRepoDir, projectName);

  onProgress('Installing dependencies (npm install)...');
  installDeps(appRepoDir);

  commitAll(appRepoDir, 'Initial commit from the Carapace template');

  onProgress(`Creating ${owner}/${contentRepoName} on GitHub and pushing (via gh, your existing session)...`);
  createAndPushViaGh(owner, contentRepoName, contentRepoDir);
  onProgress(`Creating ${owner}/${appRepoName} on GitHub and pushing (via gh, your existing session)...`);
  createAndPushViaGh(owner, appRepoName, appRepoDir);

  return {
    contentRepo: { fullName: `${owner}/${contentRepoName}`, owner, name: contentRepoName, localDir: contentRepoDir },
    appRepo: { fullName: `${owner}/${appRepoName}`, owner, name: appRepoName, localDir: appRepoDir },
  };
}
