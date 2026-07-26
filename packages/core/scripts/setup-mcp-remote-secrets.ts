import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

/**
 * `carapace setup-secrets` — pushes every secret workers/mcp-remote/ needs
 * to the real Worker, in one run — real automation for spec item 17's
 * "human input needed" list, not just documentation of the `wrangler secret
 * put` commands to type by hand. Generic across every adopter (same reason
 * pull-content.ts/fetch-google-fonts.ts/content-cli.ts moved into this
 * package rather than staying copied into every adopter's own scripts/):
 * runs relative to `process.cwd()`, never this package's own location.
 *
 * STATE_SIGNING_KEY is generated once and persisted to .env.local, so
 * re-running this script later (e.g. after rotating the GitHub App) is
 * idempotent — it reuses what's already there rather than silently
 * generating fresh values.
 *
 * No client credentials to generate or push here at all — the Worker uses
 * real OAuth Dynamic Client Registration (index.ts's clientRegistrationCallback),
 * so Claude's connector registers itself the normal way. Nothing to
 * bootstrap manually.
 *
 * GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY / GITHUB_APP_INSTALLATION_ID /
 * GITHUB_APP_CLIENT_ID / GITHUB_APP_CLIENT_SECRET all come from
 * scripts/create-github-app.ts (manifest flow) — if those aren't set yet,
 * this exits with a precise error rather than guessing; nothing here can
 * help with that step interactively.
 *
 * Usage:
 *   node --env-file-if-exists=.env.local node_modules/carapace-cms/bin/carapace.js setup-secrets [--dry-run]
 *
 * --dry-run resolves and validates every value (including decoding the
 * base64 private key back to PEM) without calling `wrangler secret put` —
 * safe to run before any of the external steps are done, to see exactly
 * what's still missing.
 */

const DRY_RUN = process.argv.includes('--dry-run');
const APP_ROOT = process.cwd();
const WRANGLER_CONFIG = path.join(APP_ROOT, 'workers', 'mcp-remote', 'wrangler.toml');
const ENV_LOCAL = path.join(APP_ROOT, '.env.local');

function randomHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function getWorkerName(): string {
  const toml = fs.readFileSync(WRANGLER_CONFIG, 'utf8');
  const match = toml.match(/^name = "([^"]+)"/m);
  if (!match) throw new Error(`Could not find a 'name = "..."' line in ${WRANGLER_CONFIG}`);
  return match[1];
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
  // Deliberately cwd'd into the Worker's own directory, config flag
  // dropped, rather than `--config WRANGLER_CONFIG` from the adopter's
  // repo root — found live (2026-07-26): wrangler auto-loads .env.local
  // from its cwd and, if it finds a var literally named
  // CLOUDFLARE_API_TOKEN there (which this very script writes, for
  // deploy_status), uses THAT to authenticate itself instead of the real
  // OAuth login — a Pages:Read token has nowhere near enough permission
  // to push a Worker secret, so the push fails with a confusing
  // "Authentication error" pointing at the wrong credential entirely.
  // Running from the Worker's own directory (no .env.local there)
  // sidesteps the collision outright.
  execFileSync('npx', ['wrangler', 'secret', 'put', name], {
    cwd: path.dirname(WRANGLER_CONFIG),
    input: value,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

async function main() {
  // Generated locally — no external action needed, safe to fabricate.
  const stateSigningKey = ensureGenerated('STATE_SIGNING_KEY', () => randomHex(32));

  // From the GitHub App flow — nothing interactive to offer here if these
  // are missing; create-github-app.ts is its own separate script/flow.
  const appMissing: string[] = [];
  const requireApp = (name: string, hint: string): string | undefined => {
    const value = process.env[name];
    if (!value) appMissing.push(`  ${name} — ${hint}`);
    return value;
  };
  const githubAppId = requireApp('GITHUB_APP_ID', 'run: npm run mcp-remote:create-app');
  const githubAppPrivateKeyB64 = requireApp('GITHUB_APP_PRIVATE_KEY', 'run: npm run mcp-remote:create-app');
  const githubAppInstallationId = requireApp(
    'GITHUB_APP_INSTALLATION_ID',
    'install the App, then run: npm run mcp-remote:find-installation',
  );
  // The same App's client_id/secret double as the OAuth identity
  // provider now (no separate plain OAuth App — see this file's own
  // header comment) — create-github-app.ts already captures both, so
  // there's nothing left to collect interactively here.
  const githubAppClientId = requireApp('GITHUB_APP_CLIENT_ID', 'run: npm run mcp-remote:create-app');
  const githubAppClientSecret = requireApp('GITHUB_APP_CLIENT_SECRET', 'run: npm run mcp-remote:create-app');
  if (appMissing.length > 0) {
    console.error(`Missing required value(s) — not pushing any secrets yet:\n${appMissing.join('\n')}`);
    process.exit(1);
  }

  pushSecret('STATE_SIGNING_KEY', stateSigningKey);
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
  // Also optional — deploy_status errors clearly without it rather than
  // blocking anything else. CLOUDFLARE_ACCOUNT_ID/PAGES_PROJECT aren't
  // secrets — they're plain [vars] in wrangler.toml, not pushed here.
  if (process.env.CLOUDFLARE_API_TOKEN) {
    pushSecret('CLOUDFLARE_API_TOKEN', process.env.CLOUDFLARE_API_TOKEN);
  } else {
    console.log('CLOUDFLARE_API_TOKEN not set in .env.local — skipping (deploy_status will error clearly until it\'s set).');
  }

  console.log(DRY_RUN ? '\n[dry-run] Nothing was actually pushed.' : `\nAll secrets pushed to the ${getWorkerName()} Worker.`);
  if (!DRY_RUN) {
    console.log(
      '\nNothing else to do — add the connector in Claude\'s settings with this Worker\'s URL, it registers itself via DCR.',
    );
  }
}

await main();
