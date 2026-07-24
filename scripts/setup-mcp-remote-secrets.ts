import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

/**
 * Pushes every secret workers/mcp-remote/ needs to the real Worker, in one
 * run — real automation for spec item 17's "human input needed" list, not
 * just documentation of the `wrangler secret put` commands to type by hand.
 *
 * Values that need no external service (STATE_SIGNING_KEY, SETUP_SECRET)
 * are generated once and persisted to .env.local, so re-running this
 * script later (e.g. after rotating the GitHub App) is idempotent — it
 * reuses what's already there rather than silently generating fresh
 * values.
 *
 * Deliberately does NOT generate an MCP_CLIENT_ID/SECRET pair — real bug
 * found and fixed (2026-07-22): @cloudflare/workers-oauth-provider's
 * createClient() always mints its own random clientId/clientSecret and
 * silently ignores any you pass in (confirmed against the library's
 * source, not the docs). The real, usable client credentials only exist
 * after POSTing to the deployed Worker's /setup-client route — see that
 * route's own comments in workers/mcp-remote/github-handler.ts for the
 * full story and why it's now idempotent by clientName.
 *
 * GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY / GITHUB_APP_INSTALLATION_ID /
 * GITHUB_APP_CLIENT_ID / GITHUB_APP_CLIENT_SECRET all come from
 * scripts/create-github-app.ts (manifest flow) — if those aren't set yet,
 * this exits with a precise error rather than guessing; nothing here can
 * help with that step interactively.
 *
 * No separate plain GitHub OAuth App anymore (spec item 19, 2026-07-23) —
 * github-handler.ts now uses the GitHub App's own client_id/secret as the
 * OAuth identity provider too (confirmed live this really works, the same
 * standard authorize/token endpoints either way), so
 * GITHUB_APP_CLIENT_ID/SECRET above are pushed as the Worker's
 * credentials directly. This used to be the one step with no automation
 * ceiling to raise — an entire second App, a three-field manual form,
 * every time. Not anymore.
 *
 * Usage:
 *   node --env-file-if-exists=.env.local scripts/setup-mcp-remote-secrets.ts [--dry-run]
 *
 * --dry-run resolves and validates every value (including decoding the
 * base64 private key back to PEM) without calling `wrangler secret put` —
 * safe to run before any of the external steps are done, to see exactly
 * what's still missing.
 */

const DRY_RUN = process.argv.includes('--dry-run');
const WRANGLER_CONFIG = 'workers/mcp-remote/wrangler.toml';
const ENV_LOCAL = path.join(process.cwd(), '.env.local');

function randomHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function getWorkerName(): string {
  const toml = fs.readFileSync(WRANGLER_CONFIG, 'utf8');
  const match = toml.match(/^name = "([^"]+)"/m);
  if (!match) throw new Error(`Could not find a 'name = "..."' line in ${WRANGLER_CONFIG}`);
  return match[1];
}

/**
 * Was hardcoded to Carapace's own real deployed Worker
 * (carapace-mcp-remote.mknoel88.workers.dev) — a real bug, found live
 * 2026-07-24 while testing create-carapace's generated my-blog project:
 * this script ships as part of the app template, so every generated
 * project printed a curl command pointing at Carapace's own production
 * Worker instead of its own. Reads wrangler's own stored OAuth session
 * (same trick provision-cloudflare.ts's getWranglerOAuthToken uses) to
 * ask Cloudflare directly for the account's real workers.dev subdomain,
 * rather than guessing or hardcoding it.
 */
function getWranglerOAuthToken(): string {
  const configPath = path.join(process.env.HOME ?? '', 'Library', 'Preferences', '.wrangler', 'config', 'default.toml');
  const toml = fs.readFileSync(configPath, 'utf8');
  const match = toml.match(/^oauth_token = "([^"]+)"/m);
  if (!match) throw new Error(`Could not find oauth_token in ${configPath} — run wrangler login first.`);
  return match[1];
}

async function cloudflareApi(token: string, apiPath: string): Promise<unknown> {
  const res = await fetch(`https://api.cloudflare.com/client/v4${apiPath}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = (await res.json()) as { success: boolean; result: unknown; errors: unknown };
  if (!body.success) throw new Error(`Cloudflare API error for ${apiPath}: ${JSON.stringify(body.errors)}`);
  return body.result;
}

async function getWorkerUrl(): Promise<string> {
  const token = getWranglerOAuthToken();
  const accounts = (await cloudflareApi(token, '/accounts')) as { id: string }[];
  const { subdomain } = (await cloudflareApi(token, `/accounts/${accounts[0].id}/workers/subdomain`)) as { subdomain: string };
  return `${getWorkerName()}.${subdomain}.workers.dev`;
}

function appendEnvLocal(name: string, value: string): void {
  fs.appendFileSync(ENV_LOCAL, `${name}=${value}\n`);
  process.env[name] = value;
}

/** Generates + persists a value on first run; reuses whatever's already there on every later run. */
function ensureGenerated(name: string, generate: () => string): string {
  const existing = process.env[name];
  if (existing) return existing;
  const value = generate();
  if (!DRY_RUN) appendEnvLocal(name, value);
  console.log(`${DRY_RUN ? '[dry-run] would generate' : 'Generated'} ${name}${DRY_RUN ? '' : ' (written to .env.local)'}.`);
  return value;
}

function pushSecret(name: string, value: string): void {
  if (DRY_RUN) {
    console.log(`[dry-run] would push ${name} (${value.length} chars)`);
    return;
  }
  execFileSync('npx', ['wrangler', 'secret', 'put', name, '--config', WRANGLER_CONFIG], {
    input: value,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

async function main() {
  // Generated locally — no external action needed, safe to fabricate.
  const stateSigningKey = ensureGenerated('STATE_SIGNING_KEY', () => randomHex(32));
  const setupSecret = ensureGenerated('SETUP_SECRET', () => randomHex(16));

  // From the GitHub App flow — nothing interactive to offer here if these
  // are missing; create-github-app.ts is its own separate script/flow.
  const appMissing: string[] = [];
  const requireApp = (name: string, hint: string): string | undefined => {
    const value = process.env[name];
    if (!value) appMissing.push(`  ${name} — ${hint}`);
    return value;
  };
  const githubAppId = requireApp('GITHUB_APP_ID', 'run: pnpm mcp-remote:create-app');
  const githubAppPrivateKeyB64 = requireApp('GITHUB_APP_PRIVATE_KEY', 'run: pnpm mcp-remote:create-app');
  const githubAppInstallationId = requireApp(
    'GITHUB_APP_INSTALLATION_ID',
    'install the App, then run: pnpm mcp-remote:find-installation',
  );
  // The same App's client_id/secret double as the OAuth identity
  // provider now (no separate plain OAuth App — see this file's own
  // header comment) — create-github-app.ts already captures both, so
  // there's nothing left to collect interactively here.
  const githubAppClientId = requireApp('GITHUB_APP_CLIENT_ID', 'run: pnpm mcp-remote:create-app');
  const githubAppClientSecret = requireApp('GITHUB_APP_CLIENT_SECRET', 'run: pnpm mcp-remote:create-app');
  if (appMissing.length > 0) {
    console.error(`Missing required value(s) — not pushing any secrets yet:\n${appMissing.join('\n')}`);
    process.exit(1);
  }

  pushSecret('STATE_SIGNING_KEY', stateSigningKey);
  pushSecret('SETUP_SECRET', setupSecret);
  pushSecret('GITHUB_APP_ID', githubAppId!);
  // The Worker needs the raw PEM, not the base64 .env.local stores it as
  // (a multi-line PEM doesn't fit cleanly in a KEY=VALUE dotenv line, same
  // reasoning find-github-app-installation.ts already documents).
  pushSecret('GITHUB_APP_PRIVATE_KEY', Buffer.from(githubAppPrivateKeyB64!, 'base64').toString('utf8'));
  pushSecret('GITHUB_APP_INSTALLATION_ID', githubAppInstallationId!);
  pushSecret('GITHUB_APP_CLIENT_ID', githubAppClientId!);
  pushSecret('GITHUB_APP_CLIENT_SECRET', githubAppClientSecret!);
  // Optional — publish() still works without it (just reports
  // revalidated: false rather than actually triggering a Pages rebuild),
  // so this doesn't block on it being present the way the required
  // secrets above do.
  if (process.env.CLOUDFLARE_DEPLOY_HOOK_URL) {
    pushSecret('CLOUDFLARE_DEPLOY_HOOK_URL', process.env.CLOUDFLARE_DEPLOY_HOOK_URL);
  } else {
    console.log('CLOUDFLARE_DEPLOY_HOOK_URL not set in .env.local — skipping (publish() will work, just won\'t trigger a rebuild).');
  }

  console.log(DRY_RUN ? '\n[dry-run] Nothing was actually pushed.' : `\nAll secrets pushed to the ${getWorkerName()} Worker.`);
  if (!DRY_RUN) {
    // The exact resolved value, not a $VAR placeholder someone might
    // paste literally — that exact mistake already happened once with an
    // earlier hand-written version of this instruction.
    const workerUrl = await getWorkerUrl();
    console.log('\nNext: POST to /setup-client to get the real, one-time client credentials for Claude:\n');
    console.log(
      `  curl -X POST https://${workerUrl}/setup-client -H "Authorization: Bearer ${setupSecret}" -d "https://claude.ai/api/mcp/auth_callback"\n`,
    );
    console.log('Re-running this is safe (returns the existing client instead of creating a duplicate) — see that route\'s own comments for why.');
  }
}

await main();
