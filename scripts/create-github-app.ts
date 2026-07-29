import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { spawn } from 'node:child_process';

/**
 * One-time interactive GitHub App registration via the app-manifest flow
 * (spec §8/§10 item 17) — this is what makes App creation a single click
 * instead of manually filling out a settings form and copy-pasting a
 * generated private key. Talks to no live app code; writes credentials
 * straight to .env.local, same as every other token this session.
 *
 * Usage: pnpm mcp-remote:create-app
 * Opens the confirmation URL in your default browser automatically; if
 * that fails (headless/SSH/unsupported platform), the URL is still
 * printed to open by hand. Either way: click GitHub's "Create GitHub App"
 * confirm.
 *
 * Generalized 2026-07-22 (spec item 19, step 2) — this file itself is part
 * of the `carapace` template, so it's copied verbatim into every adopter's
 * generated app repo (spec item 19 step 1, `scripts/generate-adopter-repos.ts`).
 * What used to be hardcoded to Carapace's own repo is now derived from the
 * repo it's actually running in: the App's manifest `url` and `name` come
 * from `git remote get-url origin` (this really is the adopter's own repo
 * by the time they run this — they cloned their generated app repo to get
 * here), and the target content repo comes from
 * `workers/mcp-remote/wrangler.toml`'s own `CONTENT_REPO_OWNER`/
 * `CONTENT_REPO_NAME` — already correctly wired to the adopter's generated
 * content repo by step 1, so there's nothing left to ask for.
 */

/** Parses a GitHub remote URL (https or ssh form) into "owner/repo". */
function originOwnerRepo(): string {
  const url = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
  const match = url.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/);
  if (!match) {
    throw new Error(`Could not parse a GitHub owner/repo from git remote "origin" (${url}). Run this from a real clone of your generated app repo.`);
  }
  return `${match[1]}/${match[2]}`;
}

/**
 * Reads the content repo this app instance is actually wired to, straight
 * from the same file spec item 19 step 1 already wrote it into — one real
 * source of truth, not a second value that could drift from it.
 */
function targetRepoFromWranglerToml(): string {
  const tomlPath = path.join(process.cwd(), 'workers', 'mcp-remote', 'wrangler.toml');
  const toml = fs.readFileSync(tomlPath, 'utf8');
  const owner = toml.match(/CONTENT_REPO_OWNER = "(.*)"/)?.[1];
  const name = toml.match(/CONTENT_REPO_NAME = "(.*)"/)?.[1];
  if (!owner || !name) {
    throw new Error(`Could not find CONTENT_REPO_OWNER/CONTENT_REPO_NAME in ${tomlPath}.`);
  }
  return `${owner}/${name}`;
}

/**
 * Best-effort — a failure here just means falling back to the printed URL,
 * never fatal. Node's child_process emits 'error' asynchronously for a
 * missing executable (e.g. no xdg-open on a minimal Linux box); without a
 * listener that's an unhandled 'error' event, which crashes the whole
 * script — confirmed directly, not assumed, so the listener below is load
 * bearing, not defensive boilerplate.
 */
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

const PORT = Number(process.env.PORT) || 4000;
// The real content repo this app instance is configured for, read straight
// from workers/mcp-remote/wrangler.toml (see targetRepoFromWranglerToml's
// own comment) — correct for any adopter automatically, not just Carapace's
// own setup. Deliberately overridable, not replaced, by GITHUB_APP_TARGET_REPO
// (not GITHUB_SPIKE_REPO — that one's still live in .env.local from the
// original disposable-repo validation run (scripts/spike-github-api.ts,
// since deleted — its findings are recorded in carapace-spec.md §12) and
// is still read by the *.realtest.ts files; reusing it here would have
// silently pointed a "real" run at the spike repo again).
const TARGET_REPO = process.env.GITHUB_APP_TARGET_REPO ?? targetRepoFromWranglerToml();
const APP_REPO = originOwnerRepo();
const STATE = crypto.randomBytes(16).toString('hex');
const RUN_ID = Date.now().toString(36);

const manifest = {
  // App names are globally unique on GitHub — the repo name plus the
  // run-id suffix avoids a collision both across adopters and across
  // repeated runs of your own.
  name: `${APP_REPO.split('/')[1]} ${RUN_ID}`,
  url: `https://github.com/${APP_REPO}`,
  redirect_url: `http://localhost:${PORT}/callback`,
  // GitHub redirects here after install/update with ?installation_id=&
  // setup_action=&state= — lets the script capture the installation id
  // directly instead of needing a separate find-github-app-installation.ts
  // run afterward. Real GitHub App manifest field, not a guess.
  setup_url: `http://localhost:${PORT}/installed`,
  // This App now also serves as the OAuth identity provider for the
  // deployed connector (github-handler.ts, spec item 19) — GitHub Apps
  // validate their OAuth callback URL strictly, unlike redirect_url
  // above (a one-time thing used only during this creation flow).
  // GITHUB_APP_CALLBACK_URL is the deployed Worker's own
  // `https://<worker>.<subdomain>.workers.dev/callback` — only knowable
  // once a Cloudflare *.workers.dev subdomain exists, so this is genuinely
  // optional here: set it when that's already known (this repo's own
  // real setup can, since its Worker's already deployed at a stable
  // name), omit it otherwise and add the Callback URL by hand once,
  // in the App's own settings — one manual step instead of an entire
  // second App, either way.
  ...(process.env.GITHUB_APP_CALLBACK_URL ? { callback_urls: [process.env.GITHUB_APP_CALLBACK_URL] } : {}),
  public: false,
  // pull_requests: write is required, not optional — content-ops-remote.ts's
  // publish()/submitForReview() open and merge real pull requests as the
  // sole publish mechanism on the remote server (spec §10 sequencing note
  // item 2). A real, live-verified bug on 2026-07-22: an App created with
  // only `contents: write` gets an installation token that can read/write
  // file contents but is rejected with a 403 the moment it tries to open a
  // PR, breaking all publishing through the deployed connector.
  default_permissions: { contents: 'write', pull_requests: 'write' },
  default_events: [], // this App is only ever called synchronously by content-ops-remote.ts, never receives webhooks
};

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function envLocalPath(): string {
  return path.join(process.cwd(), '.env.local');
}

function appendEnvLocal(values: Record<string, string>): void {
  const lines = Object.entries(values).map(([k, v]) => `${k}=${v}`);
  const block = `\n# scripts/create-github-app.ts — GitHub App credentials\n${lines.join('\n')}\n`;
  fs.appendFileSync(envLocalPath(), block);
}

/**
 * `server.close()` alone only stops accepting *new* connections — it
 * waits for existing ones (including idle keep-alive sockets a browser or
 * curl may still be holding open) to close on their own before the
 * process can actually exit. Confirmed directly, not assumed: a bare
 * `server.close()` after handling one request left the process running
 * indefinitely in testing. `closeAllConnections()` (Node 18.2+) forces
 * every socket shut immediately, which is exactly what's wanted here —
 * this script's entire point is finishing and handing control back to
 * the terminal, not lingering.
 */
function shutdown(): void {
  server.close();
  server.closeAllConnections();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  if (url.pathname === '/start') {
    const manifestJson = escapeAttr(JSON.stringify(manifest));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
<html><body>
<p>Redirecting to GitHub to confirm App creation…</p>
<form id="f" method="post" action="https://github.com/settings/apps/new?state=${STATE}">
<input type="hidden" name="manifest" value='${manifestJson}'>
</form>
<script>document.getElementById('f').submit();</script>
</body></html>`);
    return;
  }

  if (url.pathname === '/callback') {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    if (state !== STATE) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('State mismatch — possible CSRF, aborting. Re-run the script.');
      return;
    }
    if (!code) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('No code in callback.');
      return;
    }

    try {
      const conversionRes = await fetch(`https://api.github.com/app-manifests/${code}/conversions`, {
        method: 'POST',
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!conversionRes.ok) {
        throw new Error(`HTTP ${conversionRes.status}: ${await conversionRes.text()}`);
      }
      const app = (await conversionRes.json()) as {
        id: number;
        slug: string;
        client_id: string;
        client_secret: string;
        pem: string;
      };

      appendEnvLocal({
        GITHUB_APP_ID: String(app.id),
        GITHUB_APP_CLIENT_ID: app.client_id,
        GITHUB_APP_CLIENT_SECRET: app.client_secret,
        GITHUB_APP_PRIVATE_KEY: Buffer.from(app.pem, 'utf8').toString('base64'),
      });

      // state round-tripped through the install URL too — GitHub passes it
      // straight through to setup_url, same CSRF-defense pattern as /callback.
      const installUrl = `https://github.com/apps/${app.slug}/installations/new?state=${STATE}`;

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body>
<h1>App "${app.slug}" created.</h1>
<p>Credentials written to .env.local.</p>
<p>Next: install it — <a href="${installUrl}">${installUrl}</a> — pick <strong>only</strong> ${TARGET_REPO}, not "all repositories."</p>
<p>This tab will finish itself once you do.</p>
</body></html>`);

      console.log(`\nApp created: ${app.slug} (id ${app.id})`);
      console.log('Credentials written to .env.local.');
      console.log(`\nOpening the install page — pick ONLY ${TARGET_REPO} (not "all repositories"):\n  ${installUrl}`);
      console.log('Waiting for install to complete — this script finishes itself once it does.\n');
      openInBrowser(installUrl);
      // No shutdown() here on the success path — /installed below needs
      // this same server still listening for GitHub's post-install
      // redirect. The timeout below is the fallback if that never arrives.
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(`Conversion failed: ${e instanceof Error ? e.message : e}`);
      console.error('Conversion failed:', e);
      shutdown();
    }
    return;
  }

  if (url.pathname === '/installed') {
    const installationId = url.searchParams.get('installation_id');
    const state = url.searchParams.get('state');
    if (state !== STATE) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('State mismatch — possible CSRF, ignoring. Run `pnpm mcp-remote:find-installation` manually.');
      return;
    }
    if (!installationId) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('No installation_id in callback — run `pnpm mcp-remote:find-installation` manually.');
      shutdown();
      return;
    }

    appendEnvLocal({ GITHUB_APP_INSTALLATION_ID: installationId });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><body>
<h1>Installed.</h1>
<p>GITHUB_APP_INSTALLATION_ID=${installationId} written to .env.local.</p>
<p>You can close this tab and go back to the terminal.</p>
</body></html>`);

    console.log(`Installed — GITHUB_APP_INSTALLATION_ID=${installationId} written to .env.local.\n`);
    console.log('Next: pnpm mcp-remote:setup-secrets\n');
    shutdown();
    return;
  }

  res.writeHead(404);
  res.end();
});

server.listen(PORT, () => {
  const startUrl = `http://localhost:${PORT}/start`;
  console.log(`\nOpening the browser to create the GitHub App:\n\n  ${startUrl}\n`);
  openInBrowser(startUrl);
});

// Fallback if the setup_url redirect never arrives (browser closed early,
// network blip, etc.) — the script shouldn't hang forever waiting. 10
// minutes covers "went to make coffee mid-flow" without becoming a silent
// zombie process on a machine left running overnight.
const TIMEOUT_MS = 10 * 60 * 1000;
setTimeout(() => {
  console.log('\nTimed out waiting for the install step. If you completed it, run:');
  console.log('  pnpm mcp-remote:find-installation');
  shutdown();
}, TIMEOUT_MS).unref();
