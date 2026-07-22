import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

/**
 * Pushes every secret workers/mcp-remote/ needs to the real Worker, in one
 * run — real automation for spec item 17's "human input needed" list, not
 * just documentation of the `wrangler secret put` commands to type by hand.
 *
 * Values that need no external service (STATE_SIGNING_KEY, SETUP_SECRET,
 * MCP_CLIENT_ID/SECRET) are generated once and persisted to .env.local, so
 * re-running this script later (e.g. after rotating the GitHub App) is
 * idempotent — it reuses what's already there rather than silently
 * generating fresh values that would invalidate whatever's already entered
 * into Claude's connector settings.
 *
 * Values that need a real external action first are read from .env.local
 * if present, or this exits with a precise, per-value error naming exactly
 * what's missing and how to get it — never silently skips a secret the
 * Worker needs to actually run:
 *   - GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY / GITHUB_APP_INSTALLATION_ID —
 *     scripts/create-github-app.ts (manifest flow, two browser clicks),
 *     then scripts/find-github-app-installation.ts after installing it.
 *   - GITHUB_OAUTH_CLIENT_ID / GITHUB_OAUTH_CLIENT_SECRET — GitHub has no
 *     API for creating a plain OAuth App (unlike the manifest flow for
 *     GitHub Apps above); this one genuinely needs a manual form fill at
 *     github.com/settings/developers. See workers/mcp-remote/wrangler.toml's
 *     comments for the exact name/callback-URL values to enter.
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

const missing: string[] = [];

function requireEnv(name: string, hint: string): string | undefined {
  const value = process.env[name];
  if (!value) {
    missing.push(`  ${name} — ${hint}`);
    return undefined;
  }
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

// Generated locally — no external action needed, safe to fabricate.
const stateSigningKey = ensureGenerated('STATE_SIGNING_KEY', () => randomHex(32));
const setupSecret = ensureGenerated('SETUP_SECRET', () => randomHex(16));
const mcpClientId = ensureGenerated('MCP_CLIENT_ID', () => `carapace-${randomHex(8)}`);
const mcpClientSecret = ensureGenerated('MCP_CLIENT_SECRET', () => randomHex(32));

// From the GitHub App flow.
const githubAppId = requireEnv('GITHUB_APP_ID', 'run: node scripts/create-github-app.ts');
const githubAppPrivateKeyB64 = requireEnv('GITHUB_APP_PRIVATE_KEY', 'run: node scripts/create-github-app.ts');
const githubAppInstallationId = requireEnv(
  'GITHUB_APP_INSTALLATION_ID',
  'install the App (URL printed by create-github-app.ts), then run: node scripts/find-github-app-installation.ts',
);

// From a manually-created plain GitHub OAuth App — see wrangler.toml's own comments for the exact values to enter.
const githubOAuthClientId = requireEnv(
  'GITHUB_OAUTH_CLIENT_ID',
  'create a GitHub OAuth App at github.com/settings/developers (see workers/mcp-remote/wrangler.toml comments)',
);
const githubOAuthClientSecret = requireEnv('GITHUB_OAUTH_CLIENT_SECRET', 'same OAuth App — its client secret');

if (missing.length > 0) {
  console.error(`Missing required value(s) — not pushing any secrets yet:\n${missing.join('\n')}`);
  process.exit(1);
}

pushSecret('STATE_SIGNING_KEY', stateSigningKey);
pushSecret('SETUP_SECRET', setupSecret);
pushSecret('MCP_CLIENT_ID', mcpClientId);
pushSecret('MCP_CLIENT_SECRET', mcpClientSecret);
pushSecret('GITHUB_APP_ID', githubAppId!);
// The Worker needs the raw PEM, not the base64 .env.local stores it as
// (a multi-line PEM doesn't fit cleanly in a KEY=VALUE dotenv line, same
// reasoning find-github-app-installation.ts already documents).
pushSecret('GITHUB_APP_PRIVATE_KEY', Buffer.from(githubAppPrivateKeyB64!, 'base64').toString('utf8'));
pushSecret('GITHUB_APP_INSTALLATION_ID', githubAppInstallationId!);
pushSecret('GITHUB_OAUTH_CLIENT_ID', githubOAuthClientId!);
pushSecret('GITHUB_OAUTH_CLIENT_SECRET', githubOAuthClientSecret!);

console.log(DRY_RUN ? '\n[dry-run] Nothing was actually pushed.' : '\nAll secrets pushed to the carapace-mcp-remote Worker.');
console.log(`\nMCP_CLIENT_ID=${mcpClientId}`);
console.log(`MCP_CLIENT_SECRET=${mcpClientSecret}`);
console.log("\nEnter this pair into Claude's workspace-connector settings once the Worker is deployed and POST /setup-client has been run.");
