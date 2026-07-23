import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/**
 * Spec item 19, step 4 (Cloudflare provisioning) — real, not assumed from
 * the spec's original text (which only ever described the mechanism,
 * never tried it against this project's own Cloudflare account). This
 * script does OAuth login, the OAUTH_KV namespace `workers/mcp-remote/`
 * needs, and Pages project creation with graceful failure handling.
 * Secrets pushing for the other three Workers and deploying all four
 * Workers are still separate, not-yet-built pieces.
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
 * Usage: node scripts/provision-cloudflare.ts --project-name <name> --owner <owner> --repo <repo>
 */

const SCOPES = ['account:read', 'user:read', 'workers:write', 'workers_kv:write', 'workers_scripts:write', 'pages:write'];
const MCP_REMOTE_WRANGLER_TOML = path.join(process.cwd(), 'workers', 'mcp-remote', 'wrangler.toml');

function wrangler(args: string[]): string {
  return execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] });
}

function isLoggedInViaOAuth(): boolean {
  try {
    const output = execFileSync('npx', ['wrangler', 'whoami'], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] });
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
  execFileSync('npx', ['wrangler', 'login', '--scopes', ...SCOPES], { stdio: 'inherit' });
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
function writeKvIdsToWranglerToml(id: string, previewId: string): void {
  const original = fs.readFileSync(MCP_REMOTE_WRANGLER_TOML, 'utf8');
  const updated = original.replace(/id = "[a-f0-9]+"\npreview_id = "[a-f0-9]+"/, `id = "${id}"\npreview_id = "${previewId}"`);
  if (updated === original) {
    throw new Error(`Could not find the existing OAUTH_KV id/preview_id lines in ${MCP_REMOTE_WRANGLER_TOML} — has its shape changed?`);
  }
  fs.writeFileSync(MCP_REMOTE_WRANGLER_TOML, updated);
  console.log(`Updated ${MCP_REMOTE_WRANGLER_TOML} with the new OAUTH_KV id/preview_id.`);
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
  ensureLogin();

  console.log('\nCreating OAUTH_KV namespace (workers/mcp-remote needs this for @cloudflare/workers-oauth-provider)...');
  const id = createKvNamespace('OAUTH_KV', false);
  const previewId = createKvNamespace('OAUTH_KV', true);
  writeKvIdsToWranglerToml(id, previewId);

  const flags: Record<string, string> = {};
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i].startsWith('--')) flags[process.argv[i].slice(2)] = process.argv[i + 1];
  }
  const { 'project-name': projectName, owner, repo } = flags;
  if (projectName && owner && repo) {
    console.log(`\nCreating Pages project "${projectName}" for ${owner}/${repo}...`);
    const oauthToken = getWranglerOAuthToken();
    const accountId = await getAccountId(oauthToken);
    const result = await createPagesProject(oauthToken, accountId, projectName, owner, repo);
    if (result.created) {
      console.log(`Created: ${result.url}`);
    } else {
      console.log(
        `\nCouldn't create the Pages project — ${owner}/${repo} hasn't been granted to Cloudflare's "Workers & Pages" GitHub App yet.\n` +
          `Fix: dash.cloudflare.com → Workers & Pages → your account → Settings → Connections → manage the GitHub connection\n` +
          `and either add ${repo} to the selected repositories, or switch it to "All repositories" so every future\n` +
          `generated site works automatically without repeating this step.`,
      );
    }
  } else {
    console.log('\n--project-name/--owner/--repo not given — skipping Pages project creation for this run.');
  }

  console.log('\nStill needed, not built here: pushing secrets for the other three Workers and deploying all four.');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
