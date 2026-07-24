import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

/**
 * Spec item 19, step 4 (Cloudflare provisioning) — real, not assumed from
 * the spec's original text (which only ever described the mechanism,
 * never tried it against this project's own Cloudflare account). Does
 * the full provisioning pass: OAuth login, OAUTH_KV for mcp-remote, an
 * R2 bucket for image-upload, GitHub App secrets pushed to preview/
 * scheduler/mcp-remote (same three values, minted into installation
 * tokens per request — no separate GITHUB_TOKEN PAT, spec item 19,
 * 2026-07-23), scheduler's own CLOUDFLARE_API_TOKEN/DEPLOY_HOOK_URL,
 * image-upload's generated UPLOAD_SECRET, and optional Pages project
 * creation. Deploying preview/scheduler/image-upload is opt-in via
 * `--deploy` — provisioning resources and pushing secrets is safe to
 * re-run, actually deploying live Workers isn't something this defaults
 * to. `mcp-remote` itself still deploys via its own existing
 * `pnpm mcp-remote:deploy` / `scripts/setup-mcp-remote-secrets.ts`, not
 * duplicated here.
 *
 * Two real things confirmed live before writing the login/KV half:
 *
 * 1. `wrangler login`'s OAuth flow really does work scriptably in a
 *    normal local interactive terminal — the known hangs/failures found
 *    researching this are specific to headless/CI/devcontainer contexts,
 *    not the real target here (an adopter running this on their own
 *    machine, with a real browser). Confirmed by actually running it:
 *    login completed, and a follow-up `wrangler kv namespace list` in
 *    the same session immediately returned real data, no re-auth needed.
 * 2. Wrangler's own OAuth default requests 28 scopes — everything from
 *    `ai:write` to `email_sending:write` to `containers:write`, most of
 *    it nothing this project touches. `wrangler login --scopes ...`
 *    accepts an explicit subset instead; the six below are exactly what
 *    creating KV namespaces, pushing Worker secrets, and deploying
 *    Workers/Pages actually need, confirmed against `wrangler login
 *    --scopes-list`'s own descriptions. Cloudflare's own consent screen
 *    then shows only those six, not a blanket "full account control"
 *    grant — a real, deliberate scoping-down, not the library's default.
 *
 * Pages project creation with a GitHub source is REST-API-only —
 * `wrangler pages project create` has no git-source flag at all
 * (confirmed via --help), so this reuses the exact OAuth session
 * `wrangler login` already established rather than requiring a second
 * credential: wrangler stores its access token in a real, if
 * undocumented, config file (~/Library/Preferences/.wrangler/config on
 * macOS), which this reads directly. If wrangler's own storage format
 * ever changes, this specific piece breaks first — noted here so it's
 * the first place to look.
 *
 * Cloudflare Pages' git-integration mode has a further real limitation,
 * confirmed live 2026-07-23, not just inferred: creating a Pages project
 * only succeeds for a repo already granted to Cloudflare's own "Workers &
 * Pages" GitHub App. Proven with a real control — the identical API call
 * succeeded instantly for `carapace` (already granted) and failed with
 * error 8000012 (misleadingly worded "repository that no longer exists")
 * for `carapace-content` (real, owned, just never explicitly granted).
 * There's no API to grant that access — dashboard only. The concrete,
 * actionable guidance: tell adopters to choose "All repositories" when
 * connecting Cloudflare to GitHub the first time, so every *future*
 * generated repo works automatically — "Only select repositories" means
 * revisiting this manually for every new site. This script detects
 * error 8000012 specifically and prints that guidance rather than a raw
 * API error.
 *
 * Usage: node --env-file-if-exists=.env.local scripts/provision-cloudflare.ts \
 *   [--bucket-name <name>] [--project-name <name> --owner <owner> [--pages-project-name <override>]] [--deploy]
 */

const SCOPES = ['account:read', 'user:read', 'workers:write', 'workers_kv:write', 'workers_scripts:write', 'pages:write'];
const MCP_REMOTE_WRANGLER_TOML = path.join(process.cwd(), 'workers', 'mcp-remote', 'wrangler.toml');
const PREVIEW_WRANGLER_TOML = path.join(process.cwd(), 'wrangler.toml');
const SCHEDULER_WRANGLER_TOML = path.join(process.cwd(), 'workers', 'scheduler', 'wrangler.toml');
const IMAGE_UPLOAD_WRANGLER_TOML = path.join(process.cwd(), 'workers', 'image-upload', 'wrangler.toml');
const ENV_LOCAL = path.join(process.cwd(), '.env.local');

// -y on every npx invocation — found as a real bug 2026-07-23 in the
// ported copy of this file (packages/create-carapace/src/provision-
// cloudflare.ts), running against a freshly-cloned adopter repo with no
// node_modules yet: without -y, npx prints an interactive install-
// confirmation prompt before fetching wrangler, and isLoggedInViaOAuth's
// piped stdout makes that prompt invisible — the whole flow just hangs.
// Never triggered here specifically only because this script has always
// run against this repo, which already has wrangler installed locally —
// same latent bug, fixed here too for consistency.
function wrangler(args: string[]): string {
  return execFileSync('npx', ['-y', 'wrangler', ...args], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] });
}

function isLoggedInViaOAuth(): boolean {
  try {
    const output = execFileSync('npx', ['-y', 'wrangler', 'whoami'], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] });
    return output.includes('OAuth Token');
  } catch {
    return false;
  }
}

function ensureLogin(): void {
  if (isLoggedInViaOAuth()) {
    console.log('Already logged in via OAuth — skipping wrangler login.');
    return;
  }
  console.log(`Logging in via OAuth, scoped to exactly what this needs (${SCOPES.join(', ')})...`);
  execFileSync('npx', ['-y', 'wrangler', 'login', '--scopes', ...SCOPES], { stdio: 'inherit' });
}

/**
 * Extracts the id wrangler's plain-text create output always includes —
 * no --json flag exists for this subcommand, confirmed via --help.
 * `--preview` output uses `preview_id = "..."` instead of `id = "..."`;
 * matched with an explicit start-of-line anchor rather than a bare
 * substring search, since "preview_id" *contains* the literal text
 * "id = ..." and would otherwise match by accident, not by design —
 * confirmed this the hard way by testing the naive version against real
 * output before writing the anchored one.
 */
function parseNamespaceId(createOutput: string, preview: boolean): string {
  const pattern = preview ? /^preview_id = "([a-f0-9]+)"$/m : /^id = "([a-f0-9]+)"$/m;
  const match = createOutput.match(pattern);
  if (!match) {
    throw new Error(`Could not find a namespace id in wrangler's output:\n${createOutput}`);
  }
  return match[1];
}

function createKvNamespace(binding: string, preview: boolean): string {
  const args = ['kv', 'namespace', 'create', binding, '--config', MCP_REMOTE_WRANGLER_TOML];
  if (preview) args.push('--preview');
  const output = wrangler(args);
  console.log(output.trim());
  return parseNamespaceId(output, preview);
}

/**
 * Regex-edits the existing `[[kv_namespaces]]` block rather than using
 * wrangler's own `--update-config` (untested against a file this heavily
 * hand-commented — same caution as generate-adopter-repos.ts's own
 * CONTENT_REPO_OWNER replacement, which this mirrors).
 */
// Checks the pattern matches directly rather than inferring it from
// "did the output change" — fixed 2026-07-23 after the ported copy of
// this file (packages/create-carapace/src/provision-cloudflare.ts) hit
// this for real: when the found id already matches what's in the file
// (the normal case re-running this against an already-provisioned repo),
// the replace is legitimately a no-op, which the old check misread as
// "pattern not found."
function writeKvIdsToWranglerToml(id: string, previewId: string): void {
  const original = fs.readFileSync(MCP_REMOTE_WRANGLER_TOML, 'utf8');
  const pattern = /id = "[a-f0-9]+"\npreview_id = "[a-f0-9]+"/;
  if (!pattern.test(original)) {
    throw new Error(`Could not find the existing OAUTH_KV id/preview_id lines in ${MCP_REMOTE_WRANGLER_TOML} — has its shape changed?`);
  }
  fs.writeFileSync(MCP_REMOTE_WRANGLER_TOML, original.replace(pattern, `id = "${id}"\npreview_id = "${previewId}"`));
  console.log(`Updated ${MCP_REMOTE_WRANGLER_TOML} with the new OAUTH_KV id/preview_id.`);
}

/**
 * The image-upload Worker's R2 bucket, referenced by name (not an id, the
 * way KV namespaces are) — creating it and writing the name into its
 * wrangler.toml is the direct R2 equivalent of the KV functions above.
 * Bucket creation confirmed live 2026-07-23 to work through the exact
 * same six OAuth scopes above — no separate r2:write scope exists at
 * all (checked against `wrangler login --scopes-list`), and a real
 * throwaway bucket created and deleted cleanly to confirm.
 */
function createR2Bucket(bucketName: string): void {
  wrangler(['r2', 'bucket', 'create', bucketName]);
  console.log(`Created R2 bucket "${bucketName}".`);
}

// Same fix, same reasoning as writeKvIdsToWranglerToml above.
function writeR2BucketNameToWranglerToml(bucketName: string): void {
  const original = fs.readFileSync(IMAGE_UPLOAD_WRANGLER_TOML, 'utf8');
  const pattern = /bucket_name = "[^"]+"/;
  if (!pattern.test(original)) {
    throw new Error(`Could not find the existing bucket_name line in ${IMAGE_UPLOAD_WRANGLER_TOML} — has its shape changed?`);
  }
  fs.writeFileSync(IMAGE_UPLOAD_WRANGLER_TOML, original.replace(pattern, `bucket_name = "${bucketName}"`));
  console.log(`Updated ${IMAGE_UPLOAD_WRANGLER_TOML} with the new R2 bucket name.`);
}

function randomHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/** Same pattern as setup-mcp-remote-secrets.ts's own — generates once, persists to .env.local, reuses on every later run. */
function ensureGenerated(name: string): string {
  const existing = process.env[name];
  if (existing) return existing;
  const value = randomHex(16);
  fs.appendFileSync(ENV_LOCAL, `${name}=${value}\n`);
  process.env[name] = value;
  console.log(`Generated ${name} (written to .env.local).`);
  return value;
}

function pushSecret(name: string, value: string, wranglerConfig: string): void {
  execFileSync('npx', ['wrangler', 'secret', 'put', name, '--config', wranglerConfig], {
    input: value,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required in .env.local — run: pnpm mcp-remote:create-app`);
  return value;
}

/**
 * The GitHub App's own credentials — preview, scheduler, and mcp-remote
 * all need the same three to mint installation tokens (spec item 19,
 * 2026-07-23's GITHUB_TOKEN elimination). Pushed once here to whichever
 * Worker configs are given, rather than duplicated per-Worker.
 */
function pushGitHubAppSecrets(wranglerConfigs: string[]): void {
  const appId = requireEnv('GITHUB_APP_ID');
  const privateKeyPem = Buffer.from(requireEnv('GITHUB_APP_PRIVATE_KEY'), 'base64').toString('utf8');
  const installationId = requireEnv('GITHUB_APP_INSTALLATION_ID');
  for (const config of wranglerConfigs) {
    pushSecret('GITHUB_APP_ID', appId, config);
    pushSecret('GITHUB_APP_PRIVATE_KEY', privateKeyPem, config);
    pushSecret('GITHUB_APP_INSTALLATION_ID', installationId, config);
    console.log(`Pushed GitHub App secrets to ${config}.`);
  }
}

function deployWorker(wranglerConfig: string): void {
  wrangler(['deploy', '--config', wranglerConfig]);
}

/**
 * Reads wrangler's own stored OAuth session directly — see this file's
 * header comment for why (no CLI command exposes this, and Pages
 * project-with-git-source creation is REST-API-only). macOS path only;
 * Linux/Windows use different config locations and haven't been tested.
 */
function getWranglerOAuthToken(): string {
  const configPath = path.join(
    process.env.HOME ?? '',
    'Library',
    'Preferences',
    '.wrangler',
    'config',
    'default.toml',
  );
  const toml = fs.readFileSync(configPath, 'utf8');
  const match = toml.match(/^oauth_token = "([^"]+)"/m);
  if (!match) {
    throw new Error(`Could not find oauth_token in ${configPath} — run wrangler login first.`);
  }
  return match[1];
}

async function cloudflareApi(token: string, apiPath: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.cloudflare.com/client/v4${apiPath}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  });
}

async function getAccountId(token: string): Promise<string> {
  const res = await cloudflareApi(token, '/accounts');
  const body = (await res.json()) as { success: boolean; result: { id: string; name: string }[] };
  if (!body.success || body.result.length === 0) {
    throw new Error('Could not resolve a Cloudflare account id from the current OAuth session.');
  }
  // First account — this project has always run against a single personal
  // account; an adopter with multiple accounts would need to pick, not
  // handled here since nothing about this repo's own setup ever has.
  return body.result[0].id;
}

const PAGES_REPO_NOT_GRANTED_ERROR_CODE = 8000012;

/**
 * Attempts to create a Pages project wired to a GitHub repo via git
 * integration. Returns a clear, typed result rather than throwing for
 * the one failure mode known to be common and actionable (error 8000012
 * — see this file's header comment) — anything else still throws, since
 * only that one case has a real, specific fix to suggest.
 */
async function createPagesProject(
  token: string,
  accountId: string,
  projectName: string,
  owner: string,
  repo: string,
): Promise<{ created: true; url: string } | { created: false; reason: 'repo-not-granted' }> {
  const res = await cloudflareApi(token, `/accounts/${accountId}/pages/projects`, {
    method: 'POST',
    body: JSON.stringify({
      name: projectName,
      production_branch: 'main',
      source: { type: 'github', config: { owner, repo_name: repo, production_branch: 'main' } },
    }),
  });
  const body = (await res.json()) as {
    success: boolean;
    result: { subdomain: string } | null;
    errors: { code: number; message: string }[];
  };
  if (body.success && body.result) {
    return { created: true, url: `https://${body.result.subdomain}` };
  }
  if (body.errors.some((e) => e.code === PAGES_REPO_NOT_GRANTED_ERROR_CODE)) {
    return { created: false, reason: 'repo-not-granted' };
  }
  throw new Error(`Pages project creation failed: ${JSON.stringify(body.errors)}`);
}

async function main(): Promise<void> {
  const flags: Record<string, string> = {};
  const boolFlags = new Set<string>();
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i].startsWith('--')) {
      const name = process.argv[i].slice(2);
      const next = process.argv[i + 1];
      if (!next || next.startsWith('--')) boolFlags.add(name);
      else flags[name] = next;
    }
  }
  const shouldDeploy = boolFlags.has('deploy');

  ensureLogin();

  console.log('\nCreating OAUTH_KV namespace (workers/mcp-remote needs this for @cloudflare/workers-oauth-provider)...');
  const id = createKvNamespace('OAUTH_KV', false);
  const previewId = createKvNamespace('OAUTH_KV', true);
  writeKvIdsToWranglerToml(id, previewId);

  const bucketName = flags['bucket-name'] ?? 'carapace';
  console.log(`\nCreating R2 bucket "${bucketName}" (workers/image-upload needs this)...`);
  createR2Bucket(bucketName);
  writeR2BucketNameToWranglerToml(bucketName);

  console.log('\nPushing GitHub App secrets to preview, scheduler, and mcp-remote...');
  pushGitHubAppSecrets([PREVIEW_WRANGLER_TOML, SCHEDULER_WRANGLER_TOML, MCP_REMOTE_WRANGLER_TOML]);

  console.log('\nPushing scheduler-specific secrets...');
  pushSecret('CLOUDFLARE_API_TOKEN', requireEnv('CLOUDFLARE_API_TOKEN'), SCHEDULER_WRANGLER_TOML);
  if (process.env.CLOUDFLARE_DEPLOY_HOOK_URL) {
    pushSecret('CLOUDFLARE_DEPLOY_HOOK_URL', process.env.CLOUDFLARE_DEPLOY_HOOK_URL, SCHEDULER_WRANGLER_TOML);
  } else {
    console.log('CLOUDFLARE_DEPLOY_HOOK_URL not set — skipping (scheduler still works, just never triggers a rebuild).');
  }

  console.log('\nPushing image-upload secret...');
  pushSecret('UPLOAD_SECRET', ensureGenerated('UPLOAD_SECRET'), IMAGE_UPLOAD_WRANGLER_TOML);

  // Same enforced naming as generate-adopter-repos.ts (2026-07-23) — the
  // app repo is always just `--project-name`, so that's the Pages project
  // name and the repo to link by default too. --pages-project-name stays
  // available to override only if Cloudflare's own project-name rules
  // ever reject the plain repo name (e.g. a collision) — a different flag
  // from --project-name itself, not a synonym, so there's no ambiguity
  // between "the adopter's overall project name" and "what this one
  // Pages project happens to be called."
  const { 'project-name': projectName, owner } = flags;
  const pagesProjectName = flags['pages-project-name'] ?? projectName;
  if (projectName && owner) {
    console.log(`\nCreating Pages project "${pagesProjectName}" for ${owner}/${projectName}...`);
    const oauthToken = getWranglerOAuthToken();
    const accountId = await getAccountId(oauthToken);
    const result = await createPagesProject(oauthToken, accountId, pagesProjectName, owner, projectName);
    if (result.created) {
      console.log(`Created: ${result.url}`);
    } else {
      console.log(
        `\nCouldn't create the Pages project — ${owner}/${projectName} hasn't been granted to Cloudflare's "Workers & Pages" GitHub App yet.\n` +
          `Fix: dash.cloudflare.com → Workers & Pages → your account → Settings → Connections → manage the GitHub connection\n` +
          `and either add ${projectName} to the selected repositories, or switch it to "All repositories" so every future\n` +
          `generated site works automatically without repeating this step.`,
      );
    }
  } else {
    console.log('\n--project-name/--owner not given — skipping Pages project creation for this run.');
  }

  if (shouldDeploy) {
    console.log('\nDeploying preview, scheduler, and image-upload (mcp-remote deploys separately, pnpm mcp-remote:deploy)...');
    deployWorker(PREVIEW_WRANGLER_TOML);
    deployWorker(SCHEDULER_WRANGLER_TOML);
    deployWorker(IMAGE_UPLOAD_WRANGLER_TOML);
  } else {
    console.log('\nSecrets pushed, resources provisioned — not deployed (pass --deploy to also deploy preview/scheduler/image-upload).');
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
