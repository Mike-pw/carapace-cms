import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * One-time interactive GitHub App registration via the app-manifest flow
 * (spec §8/§10 item 17) — this is what makes App creation a single click
 * instead of manually filling out a settings form and copy-pasting a
 * generated private key. Talks to no live app code; writes credentials
 * straight to .env.local, same as every other token this session.
 *
 * Usage: node scripts/create-github-app.ts
 * Then: open the printed URL, click GitHub's "Create GitHub App" confirm.
 */

const PORT = Number(process.env.PORT) || 4000;
const REPO_OWNER = process.env.GITHUB_SPIKE_REPO?.split('/')[0] ?? 'your-github-username';
const STATE = crypto.randomBytes(16).toString('hex');
const RUN_ID = Date.now().toString(36);

const manifest = {
  name: `Carapace Dev ${RUN_ID}`, // App names are globally unique on GitHub — the suffix avoids a collision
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
<p>Next: install it on your test repo — <a href="${installUrl}">${installUrl}</a> — pick ${REPO_OWNER}/carapace-spike-test.</p>
<p>Then run: node scripts/find-github-app-installation.ts</p>
</body></html>`);

      console.log(`\nApp created: ${app.slug} (id ${app.id})`);
      console.log('Credentials written to .env.local.');
      console.log(`\nNext: open ${installUrl} and install on ${REPO_OWNER}/carapace-spike-test`);
      console.log('Then run: node scripts/find-github-app-installation.ts\n');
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
  console.log(`\nOpen this URL to create the GitHub App:\n\n  http://localhost:${PORT}/start\n`);
});
