// Makes a GitHub app by the app manifest flow, the way v1's
// scripts/create-github-app.ts did, with a reviewer's permissions.
//
//   node create-app.mjs --dry-run            print the manifest and stop
//   node create-app.mjs                      an app of your own (private)
//   node create-app.mjs --shared             an app anyone could install (public)
//
// It opens the browser. You click "Create GitHub App", then "Install" and
// pick one repository. The credentials land in a gitignored file here.
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { parseArgs, writeCreds, credsPath } from './lib.mjs';

const { flags } = parseArgs(process.argv.slice(2));
const shared = Boolean(flags.shared);
const kind = shared ? 'shared' : 'own';
const port = Number(flags.port) || 4000;
const state = crypto.randomBytes(16).toString('hex');
const runId = Date.now().toString(36);

const manifest = {
  // App names are unique across GitHub, so each run gets a suffix.
  name: `${shared ? 'Carapace Guard' : 'My site guard'} ${runId}`,
  url: 'https://carapace-cms.com',
  description: 'Spike. Reads what a pull request changes and posts one check. Cannot read or write code.',
  redirect_url: `http://localhost:${port}/callback`,
  setup_url: `http://localhost:${port}/installed`,
  public: shared,
  // Everything the reviewer needs. "checks: write" posts its verdict.
  // "pull_requests: read" lists a pull request's changed files.
  // No "contents", so it cannot read or write the repository's code.
  default_permissions: { checks: 'write', pull_requests: 'read' },
  // The spike is run by hand, so it takes no webhooks.
  default_events: [],
};

if (flags['dry-run']) {
  console.log(JSON.stringify(manifest, null, 2));
  console.log(`\nCredentials would go to ${credsPath(kind)}`);
  process.exit(0);
}

function openInBrowser(url) {
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]]
    : ['xdg-open', [url]];
  // Without the 'error' listener a missing opener crashes the script (found in v1).
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

const escapeAttr = (value) => value.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function shutdown() {
  server.close();
  server.closeAllConnections(); // close() alone leaves keep-alive sockets open (found in v1)
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);

  if (url.pathname === '/start') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><body><p>Going to GitHub…</p>
<form id="f" method="post" action="https://github.com/settings/apps/new?state=${state}">
<input type="hidden" name="manifest" value='${escapeAttr(JSON.stringify(manifest))}'></form>
<script>document.getElementById('f').submit();</script></body></html>`);
    return;
  }

  if (url.pathname === '/callback') {
    if (url.searchParams.get('state') !== state) { res.writeHead(400); res.end('State mismatch. Run the script again.'); return; }
    const code = url.searchParams.get('code');
    if (!code) { res.writeHead(400); res.end('No code in the callback.'); return; }
    const conversion = await fetch(`https://api.github.com/app-manifests/${code}/conversions`, {
      method: 'POST',
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'carapace-guard-spike' },
    });
    if (!conversion.ok) {
      res.writeHead(500); res.end(`Conversion failed: HTTP ${conversion.status}`);
      console.error(`Conversion failed: HTTP ${conversion.status} ${await conversion.text()}`);
      shutdown();
      return;
    }
    const app = await conversion.json();
    const file = writeCreds(kind, {
      id: app.id, slug: app.slug, client_id: app.client_id, client_secret: app.client_secret, pem: app.pem,
      permissions: app.permissions, html_url: app.html_url,
    });
    const installUrl = `https://github.com/apps/${app.slug}/installations/new?state=${state}`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><body><h1>App "${app.slug}" created.</h1>
<p>Next, install it on one repository: <a href="${installUrl}">${installUrl}</a></p>
<p>Choose "Only select repositories". This tab finishes itself afterwards.</p></body></html>`);
    console.log(`\nApp created: ${app.slug} (id ${app.id}). Credentials written to ${file}`);
    console.log(`Permissions GitHub gave it: ${JSON.stringify(app.permissions)}`);
    console.log(`\nOpening the install page. Choose "Only select repositories" and one repository:\n  ${installUrl}\n`);
    openInBrowser(installUrl);
    return;
  }

  if (url.pathname === '/installed') {
    if (url.searchParams.get('state') !== state) { res.writeHead(400); res.end('State mismatch.'); return; }
    const installationId = url.searchParams.get('installation_id');
    if (!installationId) { res.writeHead(400); res.end('No installation_id in the callback.'); shutdown(); return; }
    writeCreds(kind, { installation_id: Number(installationId) });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body><h1>Installed.</h1><p>You can close this tab.</p></body></html>');
    console.log(`Installed. installation_id ${installationId} written.\n`);
    shutdown();
    return;
  }

  res.writeHead(404); res.end();
});

server.listen(port, () => {
  const start = `http://localhost:${port}/start`;
  console.log(`\nOpening the browser to create the ${shared ? 'shared' : 'per-owner'} app:\n  ${start}\n`);
  openInBrowser(start);
});

setTimeout(() => {
  console.log('\nTimed out after 10 minutes waiting for the install step.');
  shutdown();
}, 10 * 60 * 1000).unref();
