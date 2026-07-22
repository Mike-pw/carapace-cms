import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

/**
 * One-time interactive GitHub App registration via the app-manifest flow
 * (spec §8/§10 item 17) — this is what makes App creation a single click
 * instead of manually filling out a settings form and copy-pasting a
 * generated private key. Talks to no live app code; writes credentials
 * straight to .env.local, same as every other token this session.
 *
 * Usage: node scripts/create-github-app.ts
 * Opens the confirmation URL in your default browser automatically; if
 * that fails (headless/SSH/unsupported platform), the URL is still
 * printed to open by hand. Either way: click GitHub's "Create GitHub App"
 * confirm.
 */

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
// Defaults to the real content repo this app instance is configured for
// (matches workers/mcp-remote/wrangler.toml's CONTENT_REPO_OWNER/NAME).
// Deliberately its own var, not GITHUB_SPIKE_REPO — that one's still live
// in .env.local from the original disposable-repo validation run and is
// still read by scripts/spike-github-api.ts and the *.realtest.ts files;
// reusing it here would have silently pointed a "real" run at the spike
// repo again. Set GITHUB_APP_TARGET_REPO to override for a one-off test.
const TARGET_REPO = process.env.GITHUB_APP_TARGET_REPO ?? 'Mike-pw/carapace-content';
const STATE = crypto.randomBytes(16).toString('hex');
const RUN_ID = Date.now().toString(36);

const manifest = {
  name: `Carapace ${RUN_ID}`, // App names are globally unique on GitHub — the suffix avoids a collision
  url: 'https://github.com/Mike-pw/carapace',
  redirect_url: `http://localhost:${PORT}/callback`,
  public: false,
  default_permissions: { contents: 'write' },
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  if (url.pathname === '/start') {
    const manifestJson = escapeAttr(JSON.stringify(manifest));
    res.writeHead(200, { 'Content-Type': 'text/html' });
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

      const installUrl = `https://github.com/apps/${app.slug}/installations/new`;

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html><html><body>
<h1>App "${app.slug}" created.</h1>
<p>Credentials written to .env.local.</p>
<p>Next: install it — <a href="${installUrl}">${installUrl}</a> — pick <strong>only</strong> ${TARGET_REPO}, not "all repositories."</p>
<p>Then run: node scripts/find-github-app-installation.ts</p>
</body></html>`);

      console.log(`\nApp created: ${app.slug} (id ${app.id})`);
      console.log('Credentials written to .env.local.');
      console.log(`\nOpening the install page — pick ONLY ${TARGET_REPO} (not "all repositories"):\n  ${installUrl}`);
      console.log('Then run: node scripts/find-github-app-installation.ts\n');
      openInBrowser(installUrl);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(`Conversion failed: ${e instanceof Error ? e.message : e}`);
      console.error('Conversion failed:', e);
    } finally {
      server.close();
    }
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
