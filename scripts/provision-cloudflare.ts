import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/**
 * Spec item 19, step 4 (Cloudflare provisioning) — first real slice: OAuth
 * login + the OAUTH_KV namespace `workers/mcp-remote/` needs. Secrets
 * pushing for all four Workers, deploying them, and Pages project
 * creation are deliberately NOT in this script yet — real, separate
 * pieces of work, not stubbed out here.
 *
 * Two real things confirmed live before writing this, not assumed from
 * the spec's original text (which only ever described the mechanism,
 * never tried it against this project's own Cloudflare account):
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
 * Cloudflare Pages' git-integration mode has a further real limitation,
 * not solved by this script: creating a *new* Pages project connected to
 * a GitHub repo requires Cloudflare's own "Workers & Pages" GitHub App to
 * already be installed on the account/repo — confirmed against
 * Cloudflare's own docs, no API or deep-link found for that installation
 * step at all, the same shape of permanently-manual limitation as the
 * plain OAuth App in step 3. Left as a clearly-flagged manual step for
 * whatever eventually builds the Pages half of provisioning, not silently
 * assumed away.
 *
 * Usage: node scripts/provision-cloudflare.ts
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

async function main(): Promise<void> {
  ensureLogin();

  console.log('\nCreating OAUTH_KV namespace (workers/mcp-remote needs this for @cloudflare/workers-oauth-provider)...');
  const id = createKvNamespace('OAUTH_KV', false);
  const previewId = createKvNamespace('OAUTH_KV', true);
  writeKvIdsToWranglerToml(id, previewId);

  console.log('\nDone with this slice. Still needed, not built here: pushing secrets for all four Workers, deploying them, and creating the Pages project (the last one needs a one-time manual GitHub App connection first — see this file\'s own header comment).');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
