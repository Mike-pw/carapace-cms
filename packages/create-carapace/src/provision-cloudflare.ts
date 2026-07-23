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

function wrangler(args: string[], cwd: string): string {
  return execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', cwd, stdio: ['inherit', 'pipe', 'inherit'] });
}

function isLoggedInViaOAuth(cwd: string): boolean {
  try {
    const output = execFileSync('npx', ['wrangler', 'whoami'], { encoding: 'utf8', cwd, stdio: ['inherit', 'pipe', 'pipe'] });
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
  execFileSync('npx', ['wrangler', 'login', '--scopes', ...SCOPES], { cwd, stdio: 'inherit' });
}

/** See the original script's own comment for why this is anchored, not a bare substring match — "preview_id" contains the literal text "id = ...". */
function parseNamespaceId(createOutput: string, preview: boolean): string {
  const pattern = preview ? /^preview_id = "([a-f0-9]+)"$/m : /^id = "([a-f0-9]+)"$/m;
  const match = createOutput.match(pattern);
  if (!match) throw new Error(`Could not find a namespace id in wrangler's output:\n${createOutput}`);
  return match[1];
}

function createKvNamespace(mcpRemoteToml: string, cwd: string, binding: string, preview: boolean): string {
  const args = ['kv', 'namespace', 'create', binding, '--config', mcpRemoteToml];
  if (preview) args.push('--preview');
  return parseNamespaceId(wrangler(args, cwd), preview);
}

function writeKvIdsToWranglerToml(mcpRemoteToml: string, id: string, previewId: string): void {
  const original = fs.readFileSync(mcpRemoteToml, 'utf8');
  const updated = original.replace(/id = "[a-f0-9]+"\npreview_id = "[a-f0-9]+"/, `id = "${id}"\npreview_id = "${previewId}"`);
  if (updated === original) {
    throw new Error(`Could not find the existing OAUTH_KV id/preview_id lines in ${mcpRemoteToml} — has its shape changed?`);
  }
  fs.writeFileSync(mcpRemoteToml, updated);
}

function createR2Bucket(cwd: string, bucketName: string): void {
  wrangler(['r2', 'bucket', 'create', bucketName], cwd);
}

function writeR2BucketNameToWranglerToml(imageUploadToml: string, bucketName: string): void {
  const original = fs.readFileSync(imageUploadToml, 'utf8');
  const updated = original.replace(/bucket_name = "[^"]+"/, `bucket_name = "${bucketName}"`);
  if (updated === original) {
    throw new Error(`Could not find the existing bucket_name line in ${imageUploadToml} — has its shape changed?`);
  }
  fs.writeFileSync(imageUploadToml, updated);
}

function pushSecret(cwd: string, name: string, value: string, wranglerConfig: string): void {
  execFileSync('npx', ['wrangler', 'secret', 'put', name, '--config', wranglerConfig], {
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

const PAGES_REPO_NOT_GRANTED_ERROR_CODE = 8000012;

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
  if (body.success && body.result) return { created: true, url: `https://${body.result.subdomain}` };
  if (body.errors.some((e) => e.code === PAGES_REPO_NOT_GRANTED_ERROR_CODE)) return { created: false, reason: 'repo-not-granted' };
  throw new Error(`Pages project creation failed: ${JSON.stringify(body.errors)}`);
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
  const id = createKvNamespace(mcpRemoteToml, repoDir, 'OAUTH_KV', false);
  const previewId = createKvNamespace(mcpRemoteToml, repoDir, 'OAUTH_KV', true);
  writeKvIdsToWranglerToml(mcpRemoteToml, id, previewId);

  onProgress(`Creating R2 bucket "${bucketName}"...`);
  createR2Bucket(repoDir, bucketName);
  writeR2BucketNameToWranglerToml(imageUploadToml, bucketName);

  onProgress('Pushing GitHub App secrets to preview, scheduler, and mcp-remote...');
  pushGitHubAppSecrets(repoDir, githubApp, [previewToml, schedulerToml, mcpRemoteToml]);

  onProgress('Pushing scheduler-specific secrets...');
  pushSecret(repoDir, 'CLOUDFLARE_API_TOKEN', cloudflareApiToken, schedulerToml);
  if (cloudflareDeployHookUrl) {
    pushSecret(repoDir, 'CLOUDFLARE_DEPLOY_HOOK_URL', cloudflareDeployHookUrl, schedulerToml);
  }

  onProgress('Pushing image-upload secret...');
  pushSecret(repoDir, 'UPLOAD_SECRET', crypto.randomBytes(16).toString('hex'), imageUploadToml);

  onProgress(`Creating Pages project "${projectName}"...`);
  const oauthToken = getWranglerOAuthToken();
  const accountId = await getAccountId(oauthToken);
  const pagesResult = await createPagesProject(oauthToken, accountId, projectName, owner, projectName);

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
