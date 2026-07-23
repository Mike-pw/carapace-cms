import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';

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
 * GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY / GITHUB_APP_INSTALLATION_ID come
 * from scripts/create-github-app.ts (manifest flow) — if those aren't set
 * yet, this exits with a precise error rather than guessing; nothing here
 * can help with that step interactively.
 *
 * GITHUB_OAUTH_CLIENT_ID / GITHUB_OAUTH_CLIENT_SECRET are the one piece
 * GitHub has no API for (no manifest flow for plain OAuth Apps, and no
 * documented URL pre-fill either — confirmed, not assumed). If those are
 * the only thing missing, this opens the GitHub OAuth App creation page
 * *and* a small local page to paste the two resulting values into, so the
 * only manual work left is the unavoidable GitHub form itself — no editing
 * .env.local by hand, and this script continues straight on to push
 * everything once submitted.
 *
 * Usage:
 *   node --env-file-if-exists=.env.local scripts/setup-mcp-remote-secrets.ts [--dry-run]
 *
 * --dry-run resolves and validates every value (including decoding the
 * base64 private key back to PEM) without calling `wrangler secret put` or
 * opening any browser tab — safe to run before any of the external steps
 * are done, to see exactly what's still missing.
 */

const DRY_RUN = process.argv.includes('--dry-run');
const WRANGLER_CONFIG = 'workers/mcp-remote/wrangler.toml';
const ENV_LOCAL = path.join(process.cwd(), '.env.local');
const PORT = Number(process.env.PORT) || 4010;
// Still hardcoded to Carapace's own deployed Worker, unlike the App
// name/homepage below — spec item 19 step 4 (Cloudflare provisioning via
// `wrangler login`) hasn't been built yet, and an adopter's own
// *.workers.dev subdomain only exists after that step runs. Generalizing
// this specific value means threading real Cloudflare account info in,
// not just deriving from git the way the two values below can — left for
// when step 4 actually gets built, not guessed at now.
const WORKER_URL = 'carapace-mcp-remote.mknoel88.workers.dev';

/** Same git-remote derivation as create-github-app.ts — see that file's comment for the full reasoning. */
function originOwnerRepo(): string {
  const url = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
  const match = url.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/);
  if (!match) {
    throw new Error(`Could not parse a GitHub owner/repo from git remote "origin" (${url}). Run this from a real clone of your generated app repo.`);
  }
  return `${match[1]}/${match[2]}`;
}

/** Same best-effort, never-fatal pattern as create-github-app.ts — see that file's comment for why the 'error' listener is load bearing, not decoration. */
function openInBrowser(url: string): void {
  try {
    const [cmd, args] =
      process.platform === 'darwin'
        ? ['open', [url]]
        : process.platform === 'win32'
          ? ['cmd', ['/c', 'start', '""', url]]
          : ['xdg-open', [url]];
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // Fall through silently — the printed URL is the real fallback.
  }
}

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

/**
 * Opens GitHub's OAuth App creation page (no pre-fill possible — confirmed
 * unsupported, unlike the GitHub App manifest flow) alongside a tiny local
 * page to paste the two resulting values into. Resolves once submitted;
 * writes both to .env.local along the way. Same closeAllConnections()
 * requirement as create-github-app.ts — server.close() alone leaves an
 * idle keep-alive socket open and the process hanging (found and fixed
 * there first; applying the same fix here from the start).
 */
function collectOAuthAppCredentials(): Promise<{ clientId: string; clientSecret: string }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

      if (url.pathname === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><body>
<h1>Paste your new GitHub OAuth App credentials</h1>
<p>From the GitHub tab that just opened, after clicking "Register application" and then "Generate a new client secret."</p>
<form method="post" action="/submit">
<p><label>Client ID <input name="clientId" size="40" required></label></p>
<p><label>Client Secret <input name="clientSecret" size="40" required></label></p>
<button type="submit">Continue</button>
</form>
</body></html>`);
        return;
      }

      if (url.pathname === '/submit' && req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
          const params = new URLSearchParams(body);
          const clientId = params.get('clientId')?.trim();
          const clientSecret = params.get('clientSecret')?.trim();
          if (!clientId || !clientSecret) {
            res.writeHead(400, { 'Content-Type': 'text/plain' });
            res.end('Both fields are required — go back and try again.');
            return;
          }

          appendEnvLocal('GITHUB_OAUTH_CLIENT_ID', clientId);
          appendEnvLocal('GITHUB_OAUTH_CLIENT_SECRET', clientSecret);

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<!doctype html><html><body><h1>Got it.</h1><p>Written to .env.local — continuing in the terminal. You can close this tab.</p></body></html>');

          console.log('\nGITHUB_OAUTH_CLIENT_ID / GITHUB_OAUTH_CLIENT_SECRET written to .env.local. Continuing...\n');
          server.close();
          server.closeAllConnections();
          resolve({ clientId, clientSecret });
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    server.listen(PORT, () => {
      const localUrl = `http://localhost:${PORT}/`;
      const githubUrl = 'https://github.com/settings/applications/new';
      console.log('Opening GitHub to create the OAuth App, and a local page to collect the result:\n');
      const appRepo = originOwnerRepo();
      console.log(`  GitHub (fill these in):`);
      console.log(`    Application name:  ${appRepo.split('/')[1]}`);
      console.log(`    Homepage URL:      https://github.com/${appRepo}`);
      console.log(`    Callback URL:      https://${WORKER_URL}/callback`);
      console.log(`    ${githubUrl}\n`);
      console.log(`  Then paste the client ID/secret here: ${localUrl}\n`);
      openInBrowser(githubUrl);
      openInBrowser(localUrl);
    });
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
  if (appMissing.length > 0) {
    console.error(`Missing required value(s) — not pushing any secrets yet:\n${appMissing.join('\n')}`);
    process.exit(1);
  }

  // The one piece GitHub has no API for — interactive collection if
  // missing and this isn't a dry run; dry-run stays purely informational.
  let githubOAuthClientId = process.env.GITHUB_OAUTH_CLIENT_ID;
  let githubOAuthClientSecret = process.env.GITHUB_OAUTH_CLIENT_SECRET;
  if ((!githubOAuthClientId || !githubOAuthClientSecret) && DRY_RUN) {
    console.error(
      'Missing required value(s) — not pushing any secrets yet:\n' +
        '  GITHUB_OAUTH_CLIENT_ID / GITHUB_OAUTH_CLIENT_SECRET — create a GitHub OAuth App at github.com/settings/developers (re-run without --dry-run to be walked through it)',
    );
    process.exit(1);
  }
  if (!githubOAuthClientId || !githubOAuthClientSecret) {
    const collected = await collectOAuthAppCredentials();
    githubOAuthClientId = collected.clientId;
    githubOAuthClientSecret = collected.clientSecret;
  }

  pushSecret('STATE_SIGNING_KEY', stateSigningKey);
  pushSecret('SETUP_SECRET', setupSecret);
  pushSecret('GITHUB_APP_ID', githubAppId!);
  // The Worker needs the raw PEM, not the base64 .env.local stores it as
  // (a multi-line PEM doesn't fit cleanly in a KEY=VALUE dotenv line, same
  // reasoning find-github-app-installation.ts already documents).
  pushSecret('GITHUB_APP_PRIVATE_KEY', Buffer.from(githubAppPrivateKeyB64!, 'base64').toString('utf8'));
  pushSecret('GITHUB_APP_INSTALLATION_ID', githubAppInstallationId!);
  pushSecret('GITHUB_OAUTH_CLIENT_ID', githubOAuthClientId);
  pushSecret('GITHUB_OAUTH_CLIENT_SECRET', githubOAuthClientSecret);
  // Optional — publish() still works without it (just reports
  // revalidated: false rather than actually triggering a Pages rebuild),
  // so this doesn't block on it being present the way the required
  // secrets above do.
  if (process.env.CLOUDFLARE_DEPLOY_HOOK_URL) {
    pushSecret('CLOUDFLARE_DEPLOY_HOOK_URL', process.env.CLOUDFLARE_DEPLOY_HOOK_URL);
  } else {
    console.log('CLOUDFLARE_DEPLOY_HOOK_URL not set in .env.local — skipping (publish() will work, just won\'t trigger a rebuild).');
  }

  console.log(DRY_RUN ? '\n[dry-run] Nothing was actually pushed.' : '\nAll secrets pushed to the carapace-mcp-remote Worker.');
  if (!DRY_RUN) {
    // The exact resolved value, not a $VAR placeholder someone might
    // paste literally — that exact mistake already happened once with an
    // earlier hand-written version of this instruction.
    console.log('\nNext: POST to /setup-client to get the real, one-time client credentials for Claude:\n');
    console.log(
      `  curl -X POST https://${WORKER_URL}/setup-client -H "Authorization: Bearer ${setupSecret}" -d "https://claude.ai/api/mcp/auth_callback"\n`,
    );
    console.log('Re-running this is safe (returns the existing client instead of creating a duplicate) — see that route\'s own comments for why.');
  }
}

await main();
