// Makes a throwaway GitHub app by the app manifest flow, for step G1.
//
//   node create-app.mjs --worker https://NAME.ACCOUNT.workers.dev --dry-run
//   node create-app.mjs --worker https://NAME.ACCOUNT.workers.dev
//       App A, on your own account. It takes pull_request webhooks at the
//       Worker and asks for sign-in during installation.
//   node create-app.mjs --worker https://NAME.ACCOUNT.workers.dev --org ORG
//       App B, owned by an organisation. No webhook, and no sign-in during
//       installation. It exists to show that the flow works for an
//       organisation, and what the first sign-in looks like without it.
//
// It opens the browser. You click "Create GitHub App". The credentials land
// in a gitignored file here, and the script prints the Install link.
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { parseArgs, writeCreds, credsPath } from './lib.mjs';

const { flags } = parseArgs(process.argv.slice(2));
const org = typeof flags.org === 'string' ? flags.org : null;
const kind = org ? 'b' : 'a';
const worker = String(flags.worker ?? '').replace(/\/$/, '');
if (!/^https:\/\/[a-z0-9.-]+$/.test(worker)) {
  console.error('Give the Worker address: --worker https://NAME.ACCOUNT.workers.dev');
  process.exit(1);
}
const port = Number(flags.port) || 4000;
const state = crypto.randomBytes(16).toString('hex');
const runId = Date.now().toString(36);

const manifest = {
  // App names are unique across GitHub, so each run gets a suffix.
  name: `carapace-g1-${kind}-${runId}`,
  url: 'https://carapace-cms.com',
  description: 'A test. Reads what a pull request changes and posts one check. Cannot read or write code.',
  redirect_url: `http://localhost:${port}/callback`,
  callback_urls: [`${worker}/callback`],
  default_permissions: { checks: 'write', pull_requests: 'read' },
  ...(org
    ? { public: false, default_events: [], request_oauth_on_install: false }
    : {
        public: true,
        hook_attributes: { url: `${worker}/webhook`, active: true },
        default_events: ['pull_request'],
        request_oauth_on_install: true,
      }),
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
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

const escapeAttr = (value) => value.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const newAppUrl = org
  ? `https://github.com/organizations/${encodeURIComponent(org)}/settings/apps/new?state=${state}`
  : `https://github.com/settings/apps/new?state=${state}`;

function shutdown() {
  server.close();
  server.closeAllConnections();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);

  if (url.pathname === '/start') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><body><p>Going to GitHub…</p>
<form id="f" method="post" action="${newAppUrl}">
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
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'carapace-guard-g1' },
    });
    if (!conversion.ok) {
      res.writeHead(500); res.end(`Conversion failed: HTTP ${conversion.status}`);
      console.error(`Conversion failed: HTTP ${conversion.status} ${await conversion.text()}`);
      shutdown();
      return;
    }
    const app = await conversion.json();
    const file = writeCreds(kind, {
      id: app.id, slug: app.slug, owner: app.owner?.login, owner_type: app.owner?.type,
      client_id: app.client_id, client_secret: app.client_secret, pem: app.pem, webhook_secret: app.webhook_secret,
      permissions: app.permissions, events: app.events, html_url: app.html_url, worker,
    });
    const installUrl = `https://github.com/apps/${app.slug}/installations/new`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><body><h1>App "${app.slug}" created.</h1><p>You can close this tab. Don't install it yet.</p></body></html>`);
    console.log(`\nApp created: ${app.slug} (id ${app.id}), owned by ${app.owner?.login} (${app.owner?.type}).`);
    console.log(`Credentials written to ${file}`);
    console.log(`Permissions GitHub gave it: ${JSON.stringify(app.permissions)}`);
    console.log(`Events: ${JSON.stringify(app.events)}`);
    console.log(`Webhook secret returned: ${app.webhook_secret ? 'yes' : 'no'}`);
    console.log(`\nInstall link, for later:\n  ${installUrl}\n`);
    shutdown();
    return;
  }

  res.writeHead(404); res.end();
});

server.listen(port, () => {
  const start = `http://localhost:${port}/start`;
  console.log(`\nOpening the browser to create app ${kind.toUpperCase()}${org ? ` under ${org}` : ''}:\n  ${start}\n`);
  openInBrowser(start);
});

setTimeout(() => {
  console.log('\nTimed out after 10 minutes waiting for the Create click.');
  shutdown();
}, 10 * 60 * 1000).unref();
