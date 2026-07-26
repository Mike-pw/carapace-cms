import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

/**
 * Ported from carapace's own scripts/provision-cloudflare.ts (spec item
 * 19 step 4, live-verified there 2026-07-23 — wrangler login's OAuth
 * flow, KV/R2 creation, GitHub App secrets reused across Workers instead
 * of a separate GITHUB_TOKEN PAT, Pages project creation with graceful
 * 8000012 handling). Same logic, reshaped to run against an explicit
 * `repoDir` (the freshly cloned app repo) instead of `process.cwd()`,
 * since `bin.ts` calls this as one step among several in a longer
 * sequence rather than as its own standalone script run from inside an
 * already-cloned repo.
 *
 * Secrets are passed in explicitly (from create-github-app.ts's return
 * value, already collected in memory by the time this runs) rather than
 * read from `.env.local` — see this package's own bin.ts for why: the
 * local clone (and its .env.local) doesn't exist until right before this
 * step runs.
 */

const SCOPES = ['account:read', 'user:read', 'workers:write', 'workers_kv:write', 'workers_scripts:write', 'pages:write'];

export interface GitHubAppSecrets {
  appId: string;
  privateKeyPem: string;
  installationId: string;
}

export interface ProvisionCloudflareOptions {
  repoDir: string;
  projectName: string;
  owner: string;
  githubApp: GitHubAppSecrets;
  cloudflareApiToken: string;
  cloudflareDeployHookUrl?: string;
  bucketName?: string;
  deploy?: boolean;
  onProgress?: (message: string) => void;
}

export interface ProvisionCloudflareResult {
  pagesUrl: string | null;
  pagesCreationBlocked: boolean;
}

// -y on every npx invocation, no exceptions — a freshly-cloned adopter
// repo has no node_modules yet, so npx needs to fetch wrangler on first
// use and, without -y, prints an interactive install-confirmation prompt
// first. Confirmed live as a real bug, not theoretical: isLoggedInViaOAuth
// pipes stdout (to inspect the whoami output programmatically), so that
// prompt was completely invisible — the whole flow just hung forever,
// silently waiting on a confirmation nobody could see was being asked.
function wrangler(args: string[], cwd: string): string {
  return execFileSync('npx', ['-y', 'wrangler', ...args], { encoding: 'utf8', cwd, stdio: ['inherit', 'pipe', 'inherit'] });
}

function isLoggedInViaOAuth(cwd: string): boolean {
  try {
    const output = execFileSync('npx', ['-y', 'wrangler', 'whoami'], { encoding: 'utf8', cwd, stdio: ['inherit', 'pipe', 'pipe'] });
    return output.includes('OAuth Token');
  } catch {
    return false;
  }
}

function ensureLogin(cwd: string, onProgress: (message: string) => void): void {
  if (isLoggedInViaOAuth(cwd)) {
    onProgress('Already logged in via OAuth — skipping wrangler login.');
    return;
  }
  onProgress(`Logging in via OAuth, scoped to exactly what this needs (${SCOPES.join(', ')})...`);
  execFileSync('npx', ['-y', 'wrangler', 'login', '--scopes', ...SCOPES], { cwd, stdio: 'inherit' });
}

/** See the original script's own comment for why this is anchored, not a bare substring match — "preview_id" contains the literal text "id = ...". */
function parseNamespaceId(createOutput: string, preview: boolean): string {
  const pattern = preview ? /^preview_id = "([a-f0-9]+)"$/m : /^id = "([a-f0-9]+)"$/m;
  const match = createOutput.match(pattern);
  if (!match) throw new Error(`Could not find a namespace id in wrangler's output:\n${createOutput}`);
  return match[1];
}

/**
 * Real, live-verified output shape (`npx wrangler kv namespace list`,
 * checked directly against this repo's own account): a plain JSON array,
 * no extra flag needed.
 *
 * The namespace *title* passed to `create`/searched for here is prefixed
 * with `projectName` (`<projectName>-OAUTH_KV`), never just the bare
 * binding name — found as a real, serious near-miss 2026-07-23:
 * `wrangler kv namespace create <name>` titles the namespace with exactly
 * whatever string it's given, with no automatic per-project scoping at
 * all. A bare "OAUTH_KV" search against an account that already has
 * Carapace's own real production namespace (same title, same account —
 * exactly the case when testing create-carapace from the account that
 * also runs Carapace itself) matched *that* namespace, not one specific
 * to the project being provisioned. Undetected, that would have pointed
 * a brand-new adopter's Worker at Carapace's own live OAuth token store.
 * The wrangler.toml `binding = "OAUTH_KV"` name is unaffected either way
 * — that's just the JS variable name the Worker code uses, unrelated to
 * the namespace's own title on Cloudflare's side.
 */
function findExistingKvNamespaceId(cwd: string, projectName: string, binding: string, preview: boolean): string | null {
  const output = wrangler(['kv', 'namespace', 'list'], cwd);
  const namespaces = JSON.parse(output) as Array<{ id: string; title: string }>;
  const wantTitle = preview ? `${projectName}-${binding}_preview` : `${projectName}-${binding}`;
  return namespaces.find((ns) => ns.title === wantTitle)?.id ?? null;
}

/**
 * Checks for an existing namespace before creating one — found as a real
 * bug 2026-07-23: a run that dies partway through Step 3 (the exact npx
 * -y bug this whole checkpointing effort started from) can leave a real
 * OAUTH_KV namespace already created on Cloudflare; re-running from
 * scratch then hits "A KV namespace with the title ... already exists"
 * and fails outright, unlike secret pushes or Pages creation, which are
 * already safe to retry directly.
 */
function createKvNamespace(mcpRemoteToml: string, cwd: string, projectName: string, binding: string, preview: boolean): string {
  const existing = findExistingKvNamespaceId(cwd, projectName, binding, preview);
  if (existing) return existing;
  const args = ['kv', 'namespace', 'create', `${projectName}-${binding}`, '--config', mcpRemoteToml];
  if (preview) args.push('--preview');
  return parseNamespaceId(wrangler(args, cwd), preview);
}

/**
 * Checks whether the pattern *matches* directly, not whether the output
 * *changed* — found as a real bug 2026-07-23, right after the KV lookup
 * became idempotent (findExistingKvNamespaceId, above): once the correct,
 * already-existing `<projectName>-OAUTH_KV` id is exactly what's already
 * sitting in the file (the normal, expected case on a resumed run), the
 * replace legitimately produces byte-identical output. "did the string
 * change" is the wrong signal for "did the pattern match" — it conflates
 * a real failure (the id/preview_id lines genuinely missing) with a
 * correct no-op (found the right id, it just happens to already be
 * there), throwing a false "has its shape changed?" on the second case.
 */
function writeKvIdsToWranglerToml(mcpRemoteToml: string, id: string, previewId: string): void {
  const original = fs.readFileSync(mcpRemoteToml, 'utf8');
  const pattern = /id = "[a-f0-9]+"\npreview_id = "[a-f0-9]+"/;
  if (!pattern.test(original)) {
    throw new Error(`Could not find the existing OAUTH_KV id/preview_id lines in ${mcpRemoteToml} — has its shape changed?`);
  }
  fs.writeFileSync(mcpRemoteToml, original.replace(pattern, `id = "${id}"\npreview_id = "${previewId}"`));
}

/**
 * `r2 bucket list` has no --json flag (checked directly — --help doesn't
 * list one, and passing it errors "Unknown argument"), unlike `kv
 * namespace list`. Human-readable text only, confirmed live: a `name:
 * <value>` line per bucket, mixed in with decorative header/rule lines
 * on the same stdout stream — a targeted per-line regex skips the
 * decoration cleanly without needing to separate streams.
 */
function bucketExists(cwd: string, bucketName: string): boolean {
  const output = wrangler(['r2', 'bucket', 'list'], cwd);
  const names = [...output.matchAll(/^name:\s+(\S+)/gm)].map((m) => m[1]);
  return names.includes(bucketName);
}

/** Same idempotency reasoning as createKvNamespace, same real trigger — a run dying partway through Step 3 can leave a real bucket already created. */
function createR2Bucket(cwd: string, bucketName: string): void {
  if (bucketExists(cwd, bucketName)) return;
  wrangler(['r2', 'bucket', 'create', bucketName], cwd);
}

// Same "check the pattern matches directly" fix as writeKvIdsToWranglerToml,
// same real trigger: the bucket found already matching what's in the file
// (the normal case on a resumed run) used to falsely read as "not found."
function writeR2BucketNameToWranglerToml(imageUploadToml: string, bucketName: string): void {
  const original = fs.readFileSync(imageUploadToml, 'utf8');
  const pattern = /bucket_name = "[^"]+"/;
  if (!pattern.test(original)) {
    throw new Error(`Could not find the existing bucket_name line in ${imageUploadToml} — has its shape changed?`);
  }
  fs.writeFileSync(imageUploadToml, original.replace(pattern, `bucket_name = "${bucketName}"`));
}

/**
 * Same class of bug as the Worker-name/KV-title fixes: PRODUCTION_ORIGIN
 * shipped in the app template hardcoded to Carapace's own real domain
 * (https://carapace-cms.com), used only to load preview-render assets
 * (CSS/JS/Pagefind index — see workers/preview/index.ts's assetBaseUrl),
 * so not a write/security risk, but every generated preview Worker would
 * load Carapace's own assets instead of its own. The real value isn't
 * knowable at repo-generation time — Cloudflare can suffix the slug
 * (confirmed live: requesting "my-blog" got "my-blog-72p.pages.dev", not
 * the guessable "my-blog.pages.dev") — so this writes the actual
 * subdomain the Pages API just returned, the same pattern as
 * writeKvIdsToWranglerToml/writeR2BucketNameToWranglerToml above.
 */
function writeProductionOriginToWranglerToml(previewToml: string, origin: string): void {
  const original = fs.readFileSync(previewToml, 'utf8');
  const pattern = /PRODUCTION_ORIGIN = "[^"]*"/;
  if (!pattern.test(original)) {
    throw new Error(`Could not find the existing PRODUCTION_ORIGIN line in ${previewToml} — has its shape changed?`);
  }
  fs.writeFileSync(previewToml, original.replace(pattern, `PRODUCTION_ORIGIN = "${origin}"`));
}

/**
 * Same class of bug as writeR2BucketNameToWranglerToml/updateWorkerNames:
 * the scheduler's CLOUDFLARE_ACCOUNT_ID shipped in the template as a
 * placeholder (never scoped per-adopter), used by deploy-check.ts to call
 * the Cloudflare API alongside the adopter's own CLOUDFLARE_API_TOKEN —
 * an unset/wrong account id fails that call outright regardless of the
 * token being correct. The real value is already resolved once per run
 * (getAccountId, called just below for Pages project creation), so this
 * just writes that same id into the file instead of leaving it as-is.
 *
 * Also patches mcp-remote's wrangler.toml — deploy_status needs the same
 * account id deploy-check.ts does (see generate-repos.ts's
 * updatePagesProjectVar for the matching CLOUDFLARE_PAGES_PROJECT fix,
 * same reasoning).
 */
function writeCloudflareAccountIdToWranglerToml(schedulerToml: string, mcpRemoteToml: string, accountId: string): void {
  const pattern = /CLOUDFLARE_ACCOUNT_ID = "[^"]*"/;
  for (const filePath of [schedulerToml, mcpRemoteToml]) {
    const original = fs.readFileSync(filePath, 'utf8');
    if (!pattern.test(original)) {
      throw new Error(`Could not find the existing CLOUDFLARE_ACCOUNT_ID line in ${filePath} — has its shape changed?`);
    }
    fs.writeFileSync(filePath, original.replace(pattern, `CLOUDFLARE_ACCOUNT_ID = "${accountId}"`));
  }
}

function pushSecret(cwd: string, name: string, value: string, wranglerConfig: string): void {
  execFileSync('npx', ['-y', 'wrangler', 'secret', 'put', name, '--config', wranglerConfig], {
    cwd,
    input: value,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

function pushGitHubAppSecrets(cwd: string, githubApp: GitHubAppSecrets, wranglerConfigs: string[]): void {
  for (const config of wranglerConfigs) {
    pushSecret(cwd, 'GITHUB_APP_ID', githubApp.appId, config);
    pushSecret(cwd, 'GITHUB_APP_PRIVATE_KEY', githubApp.privateKeyPem, config);
    pushSecret(cwd, 'GITHUB_APP_INSTALLATION_ID', githubApp.installationId, config);
  }
}

function deployWorker(cwd: string, wranglerConfig: string): void {
  wrangler(['deploy', '--config', wranglerConfig], cwd);
}

/**
 * Reads wrangler's own stored OAuth session directly — see this
 * package's original source (scripts/provision-cloudflare.ts) for why:
 * `wrangler pages project create` has no git-source flag at all, so
 * Pages-with-GitHub creation is REST-API-only, and this reuses the exact
 * session `wrangler login` already established rather than requiring a
 * second credential. macOS path only; Linux/Windows use different config
 * locations and haven't been tested.
 */
function getWranglerOAuthToken(): string {
  const configPath = path.join(process.env.HOME ?? '', 'Library', 'Preferences', '.wrangler', 'config', 'default.toml');
  const toml = fs.readFileSync(configPath, 'utf8');
  const match = toml.match(/^oauth_token = "([^"]+)"/m);
  if (!match) throw new Error(`Could not find oauth_token in ${configPath} — run wrangler login first.`);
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
  return body.result[0].id;
}

/**
 * The Preview Worker is always named `${projectName}-preview`
 * (updateWorkerNames, generate-repos.ts), but its reachable URL also
 * needs the account's own workers.dev subdomain — account-specific, not
 * derivable from projectName alone. Same class of "shipped as a
 * placeholder, never filled in" bug as CLOUDFLARE_ACCOUNT_ID/
 * PAGES_PROJECT (see writeCloudflareAccountIdToWranglerToml) — found
 * live 2026-07-26 fixing preview()'s own missing-URL bug on the real
 * carapace-cms site, where this had to be resolved and set by hand.
 */
async function getWorkersDevSubdomain(token: string, accountId: string): Promise<string> {
  const res = await cloudflareApi(token, `/accounts/${accountId}/workers/subdomain`);
  const body = (await res.json()) as { success: boolean; result: { subdomain: string } };
  if (!body.success || !body.result.subdomain) {
    throw new Error('Could not resolve this account\'s workers.dev subdomain.');
  }
  return body.result.subdomain;
}

function writePreviewWorkerUrlToWranglerToml(mcpRemoteToml: string, projectName: string, subdomain: string): void {
  const original = fs.readFileSync(mcpRemoteToml, 'utf8');
  const pattern = /PREVIEW_WORKER_URL = "[^"]*"/;
  if (!pattern.test(original)) {
    throw new Error(`Could not find the existing PREVIEW_WORKER_URL line in ${mcpRemoteToml} — has its shape changed?`);
  }
  const url = `https://${projectName}-preview.${subdomain}.workers.dev`;
  fs.writeFileSync(mcpRemoteToml, original.replace(pattern, `PREVIEW_WORKER_URL = "${url}"`));
}

const PAGES_REPO_NOT_GRANTED_ERROR_CODE = 8000012;

/**
 * Checked first, not caught after — Cloudflare's own API docs don't
 * enumerate an error code for "a Pages project with this name already
 * exists" (checked directly, not assumed), so matching a specific,
 * unverified code the way PAGES_REPO_NOT_GRANTED_ERROR_CODE does isn't
 * safe here. A plain existence check sidesteps needing to know it at
 * all — same real trigger as the KV/R2 fixes above: a run dying partway
 * through Step 3 can leave a real Pages project already created.
 */
async function getExistingPagesProject(token: string, accountId: string, projectName: string): Promise<string | null> {
  const res = await cloudflareApi(token, `/accounts/${accountId}/pages/projects/${projectName}`);
  if (!res.ok) return null;
  const body = (await res.json()) as { success: boolean; result: { subdomain: string } | null };
  return body.success && body.result ? `https://${body.result.subdomain}` : null;
}

/**
 * The build itself needs these to succeed at all, not just to be correct
 * — found live 2026-07-23, right after fixing the missing build_config
 * above: with that alone, the build ran but `pull-content.mjs` failed
 * outright (`git clone /opt/buildhome/carapace-content` — its local-dev
 * fallback path, since CONTENT_REPO was never set in the Pages build
 * environment; this is a build-time env var Cloudflare Pages reads
 * separately from wrangler.toml's `[vars]`, which only apply to Workers).
 * CONTENT_REPO_TOKEN stays empty — content repos are always created
 * public (generate-repos.ts's `gh repo create --public`), matching
 * Carapace's own real Pages project's config exactly. `${projectName}-content`
 * is the content repo naming convention generate-repos.ts already commits to.
 */
function buildEnvVars(owner: string, projectName: string): Record<string, { type: string; value: string }> {
  return {
    CONTENT_REPO: { type: 'plain_text', value: `https://github.com/${owner}/${projectName}-content.git` },
    CONTENT_REPO_TOKEN: { type: 'secret_text', value: '' },
    NODE_ENV: { type: 'plain_text', value: 'production' },
  };
}

/**
 * Found live 2026-07-24: an existing project (same name already on the
 * account — e.g. a leftover from a previous real deployment that was
 * never actually deleted) got silently adopted by getExistingPagesProject
 * below with its build_config/env_vars completely untouched — still
 * whatever a stale prior setup left there (`pnpm build`, in the real
 * case this was found against), which fails outright on a fresh repo
 * that doesn't have pnpm's lockfile shape. build_config/env_vars must be
 * just as correct on the "adopted existing project" path as the "created
 * new project" path below — this makes that PATCH explicit and always
 * run, not assumed from whatever was already there.
 */
async function reconcilePagesProjectConfig(token: string, accountId: string, projectName: string, owner: string): Promise<void> {
  await cloudflareApi(token, `/accounts/${accountId}/pages/projects/${projectName}`, {
    method: 'PATCH',
    body: JSON.stringify({
      build_config: { build_command: 'npm run build', destination_dir: 'dist', root_dir: '' },
      deployment_configs: { production: { env_vars: buildEnvVars(owner, projectName) } },
    }),
  });
}

async function createPagesProject(
  token: string,
  accountId: string,
  projectName: string,
  owner: string,
  repo: string,
): Promise<{ created: true; url: string } | { created: false; reason: 'repo-not-granted' }> {
  const existingUrl = await getExistingPagesProject(token, accountId, projectName);
  if (existingUrl) {
    await reconcilePagesProjectConfig(token, accountId, projectName, owner);
    return { created: true, url: existingUrl };
  }

  const res = await cloudflareApi(token, `/accounts/${accountId}/pages/projects`, {
    method: 'POST',
    body: JSON.stringify({
      name: projectName,
      production_branch: 'main',
      source: { type: 'github', config: { owner, repo_name: repo, production_branch: 'main' } },
      // Without this, Cloudflare has no idea how to build the site —
      // found live 2026-07-23: the project was created and connected to
      // GitHub fine, but never built at all (latest_deployment stayed
      // null through two real pushes, site 522'd indefinitely). Matches
      // Carapace's own real Pages project's build_config exactly — same
      // app template, same build.
      build_config: { build_command: 'npm run build', destination_dir: 'dist', root_dir: '' },
      deployment_configs: { production: { env_vars: buildEnvVars(owner, projectName) } },
    }),
  });
  const body = (await res.json()) as {
    success: boolean;
    result: { subdomain: string } | null;
    errors: { code: number; message: string }[];
  };
  if (body.success && body.result) return { created: true, url: `https://${body.result.subdomain}` };
  if (body.errors.some((e) => e.code === PAGES_REPO_NOT_GRANTED_ERROR_CODE)) return { created: false, reason: 'repo-not-granted' };
  throw new Error(`Pages project creation failed: ${JSON.stringify(body.errors)}`);
}

/**
 * SITE_URL isn't knowable until the project's actually created (same
 * "Cloudflare can suffix the slug" reasoning as PRODUCTION_ORIGIN above),
 * so it's set in a second call rather than the initial creation POST.
 * Not build-fatal if this were skipped (site/config.ts falls back to
 * localhost:3000), but the sitemap/canonical URLs would be wrong.
 */
async function setSiteUrlEnvVar(token: string, accountId: string, projectName: string, url: string): Promise<void> {
  await cloudflareApi(token, `/accounts/${accountId}/pages/projects/${projectName}`, {
    method: 'PATCH',
    body: JSON.stringify({ deployment_configs: { production: { env_vars: { SITE_URL: { type: 'plain_text', value: url } } } } }),
  });
}

/**
 * Cloudflare Pages only builds on a *push made after* the GitHub
 * connection exists — found live 2026-07-23: the app repo's initial
 * commit was pushed by generateAdopterRepos() before this project even
 * existed, so no webhook ever fired for it, and the site sat at
 * `latest_deployment: null` (a real 522) indefinitely with no further
 * action. This POST is the same thing a manual "Retry deployment" click
 * in the dashboard does — needed exactly once, here, to get the first
 * build running; every deploy after this happens automatically via the
 * GitHub webhook on the adopter's own future pushes.
 */
async function triggerPagesDeployment(token: string, accountId: string, projectName: string): Promise<void> {
  await cloudflareApi(token, `/accounts/${accountId}/pages/projects/${projectName}/deployments`, { method: 'POST' });
}

export async function provisionCloudflare(options: ProvisionCloudflareOptions): Promise<ProvisionCloudflareResult> {
  const { repoDir, projectName, owner, githubApp, cloudflareApiToken, cloudflareDeployHookUrl } = options;
  const onProgress = options.onProgress ?? (() => {});
  const bucketName = options.bucketName ?? projectName;

  const previewToml = path.join(repoDir, 'wrangler.toml');
  const schedulerToml = path.join(repoDir, 'workers', 'scheduler', 'wrangler.toml');
  const mcpRemoteToml = path.join(repoDir, 'workers', 'mcp-remote', 'wrangler.toml');
  const imageUploadToml = path.join(repoDir, 'workers', 'image-upload', 'wrangler.toml');

  ensureLogin(repoDir, onProgress);

  onProgress('Creating OAUTH_KV namespace...');
  const id = createKvNamespace(mcpRemoteToml, repoDir, projectName, 'OAUTH_KV', false);
  const previewId = createKvNamespace(mcpRemoteToml, repoDir, projectName, 'OAUTH_KV', true);
  writeKvIdsToWranglerToml(mcpRemoteToml, id, previewId);

  onProgress(`Creating R2 bucket "${bucketName}"...`);
  createR2Bucket(repoDir, bucketName);
  writeR2BucketNameToWranglerToml(imageUploadToml, bucketName);

  onProgress('Pushing GitHub App secrets to preview, scheduler, and mcp-remote...');
  pushGitHubAppSecrets(repoDir, githubApp, [previewToml, schedulerToml, mcpRemoteToml]);

  // CLOUDFLARE_API_TOKEN is the same Pages:Read token in both places, not
  // two separate ones — deploy_status (mcp-remote) and deploy-check.ts
  // (scheduler) both just read the latest deployment's state, so there's
  // no reason for an adopter to create or manage a second token. Real
  // friction found live (2026-07-26): mcp-remote had been left out of
  // this push entirely, so deploy_status errored "not configured" even
  // though the adopter had already gone through this exact prompt once.
  onProgress('Pushing scheduler + mcp-remote secrets...');
  pushSecret(repoDir, 'CLOUDFLARE_API_TOKEN', cloudflareApiToken, schedulerToml);
  pushSecret(repoDir, 'CLOUDFLARE_API_TOKEN', cloudflareApiToken, mcpRemoteToml);
  if (cloudflareDeployHookUrl) {
    pushSecret(repoDir, 'CLOUDFLARE_DEPLOY_HOOK_URL', cloudflareDeployHookUrl, schedulerToml);
  }

  onProgress('Pushing image-upload secret...');
  pushSecret(repoDir, 'UPLOAD_SECRET', crypto.randomBytes(16).toString('hex'), imageUploadToml);

  onProgress(`Creating Pages project "${projectName}"...`);
  const oauthToken = getWranglerOAuthToken();
  const accountId = await getAccountId(oauthToken);
  writeCloudflareAccountIdToWranglerToml(schedulerToml, mcpRemoteToml, accountId);
  const subdomain = await getWorkersDevSubdomain(oauthToken, accountId);
  writePreviewWorkerUrlToWranglerToml(mcpRemoteToml, projectName, subdomain);
  const pagesResult = await createPagesProject(oauthToken, accountId, projectName, owner, projectName);
  if (pagesResult.created) {
    writeProductionOriginToWranglerToml(previewToml, pagesResult.url);
    await setSiteUrlEnvVar(oauthToken, accountId, projectName, pagesResult.url);
    await triggerPagesDeployment(oauthToken, accountId, projectName);
  }

  if (options.deploy) {
    onProgress('Deploying preview, scheduler, and image-upload...');
    deployWorker(repoDir, previewToml);
    deployWorker(repoDir, schedulerToml);
    deployWorker(repoDir, imageUploadToml);
    onProgress('Deploying mcp-remote...');
    deployWorker(repoDir, mcpRemoteToml);
  }

  return {
    pagesUrl: pagesResult.created ? pagesResult.url : null,
    pagesCreationBlocked: !pagesResult.created,
  };
}
