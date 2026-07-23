import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

/**
 * Ported from carapace's own scripts/create-github-app.ts (spec item 19
 * step 2, proven there against a real App during item 17's original
 * setup, generalized 2026-07-22). Same manifest-flow mechanism — a real,
 * live-verified GitHub feature, not reinvented here — reshaped for a
 * context where no local clone exists yet: the original script derived
 * the app repo's identity from `git remote get-url origin` and the
 * target content repo from a local `wrangler.toml`, both real files on
 * disk by the time it ran (a human had already cloned their generated
 * repo). Here, `bin.ts` already has both directly from generate-repos.ts's
 * own return value — passed in explicitly instead of read from disk.
 *
 * Credentials are returned in memory, not appended to a local
 * `.env.local` the way the original script did — there's no local clone
 * yet at this point in the create-carapace flow (that happens after this
 * step, right before Cloudflare provisioning). `bin.ts` writes them to
 * the real `.env.local` once the clone exists.
 *
 * `callback_urls` (the App's own OAuth callback, spec item 19,
 * 2026-07-23's OAuth-App elimination) stays unset here — the Cloudflare
 * step that would produce a real Worker URL to pre-fill it with hasn't
 * run yet at this point in the sequence. Known, real limitation: v1 of
 * this flow means adding the Callback URL by hand once, in the App's own
 * settings, after Cloudflare provisioning finishes and the real Worker
 * URL exists — the same one-time manual step this project's own App
 * needed. A v2 could either reorder (learn the Cloudflare subdomain
 * before creating the App) or PATCH the App's settings after the fact —
 * neither attempted here, not verified live.
 */

export interface GitHubAppCredentials {
  appId: string;
  clientId: string;
  clientSecret: string;
  privateKeyPem: string;
  installationId: string;
}

/** Same best-effort, never-fatal pattern as the original — see that file's comment for why the 'error' listener is load bearing. */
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

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export interface CreateGitHubAppOptions {
  appRepoFullName: string;
  contentRepoFullName: string;
  port?: number;
  onProgress?: (message: string) => void;
}

export function createGitHubApp(options: CreateGitHubAppOptions): Promise<GitHubAppCredentials> {
  const { appRepoFullName, contentRepoFullName } = options;
  const port = options.port ?? 4000;
  const onProgress = options.onProgress ?? (() => {});
  const state = crypto.randomBytes(16).toString('hex');
  const runId = Date.now().toString(36);

  const manifest = {
    // App names are globally unique on GitHub — the run-id suffix avoids
    // a collision across adopters and repeated runs alike.
    name: `${appRepoFullName.split('/')[1]} ${runId}`,
    url: `https://github.com/${appRepoFullName}`,
    redirect_url: `http://localhost:${port}/callback`,
    setup_url: `http://localhost:${port}/installed`,
    public: false,
    // pull_requests: write is required, not optional — the sole publish
    // mechanism on the remote server opens and merges real PRs. An App
    // with only contents:write gets a 403 the moment it tries.
    default_permissions: { contents: 'write', pull_requests: 'write' },
    default_events: [],
  };

  return new Promise((resolve, reject) => {
    let settled = false;
    let pendingApp: Omit<GitHubAppCredentials, 'installationId'> | undefined;
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', `http://localhost:${port}`);

      if (url.pathname === '/start') {
        const manifestJson = escapeAttr(JSON.stringify(manifest));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html>
<html><body>
<p>Redirecting to GitHub to confirm App creation…</p>
<form id="f" method="post" action="https://github.com/settings/apps/new?state=${state}">
<input type="hidden" name="manifest" value='${manifestJson}'>
</form>
<script>document.getElementById('f').submit();</script>
</body></html>`);
        return;
      }

      if (url.pathname === '/callback') {
        const code = url.searchParams.get('code');
        const returnedState = url.searchParams.get('state');
        if (returnedState !== state || !code) {
          res.writeHead(400, { 'Content-Type': 'text/plain' });
          res.end('State mismatch or missing code — possible CSRF, aborting.');
          return;
        }

        try {
          const conversionRes = await fetch(`https://api.github.com/app-manifests/${code}/conversions`, {
            method: 'POST',
            headers: { Accept: 'application/vnd.github+json' },
          });
          if (!conversionRes.ok) throw new Error(`HTTP ${conversionRes.status}: ${await conversionRes.text()}`);
          const app = (await conversionRes.json()) as {
            id: number;
            slug: string;
            client_id: string;
            client_secret: string;
            pem: string;
          };

          const installUrl = `https://github.com/apps/${app.slug}/installations/new?state=${state}`;
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<!doctype html><html><body>
<h1>App "${app.slug}" created.</h1>
<p>Next: install it — <a href="${installUrl}">${installUrl}</a> — pick <strong>only</strong> ${contentRepoFullName}, not "all repositories."</p>
<p>This tab will finish itself once you do.</p>
</body></html>`);

          onProgress(`App created: ${app.slug} (id ${app.id})`);
          onProgress(`Opening the install page — pick ONLY ${contentRepoFullName} (not "all repositories"): ${installUrl}`);
          openInBrowser(installUrl);

          // Stashed on the request handler's closure via a mutable
          // outer binding — /installed below needs these once the
          // installation_id arrives; the server stays listening for it,
          // same as the original script.
          pendingApp = {
            appId: String(app.id),
            clientId: app.client_id,
            clientSecret: app.client_secret,
            privateKeyPem: app.pem,
          };
        } catch (e) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end(`Conversion failed: ${e instanceof Error ? e.message : e}`);
          if (!settled) {
            settled = true;
            reject(e instanceof Error ? e : new Error(String(e)));
          }
          server.close();
          server.closeAllConnections();
        }
        return;
      }

      if (url.pathname === '/installed') {
        const installationId = url.searchParams.get('installation_id');
        const returnedState = url.searchParams.get('state');
        if (returnedState !== state || !installationId || !pendingApp) {
          res.writeHead(400, { 'Content-Type': 'text/plain' });
          res.end('State mismatch or missing installation_id — possible CSRF, ignoring.');
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><body>
<h1>Installed.</h1>
<p>You can close this tab and go back to the terminal.</p>
</body></html>`);

        onProgress('Installed.');
        if (!settled) {
          settled = true;
          resolve({ ...pendingApp, installationId });
        }
        server.close();
        server.closeAllConnections();
        return;
      }

      res.writeHead(404);
      res.end();
    });

    server.listen(port, () => {
      const startUrl = `http://localhost:${port}/start`;
      onProgress(`Opening the browser to create the GitHub App: ${startUrl}`);
      openInBrowser(startUrl);
    });

    // Same 10-minute fallback as the original — "went to make coffee
    // mid-flow" shouldn't leave a silent zombie process.
    setTimeout(
      () => {
        if (!settled) {
          settled = true;
          server.close();
          server.closeAllConnections();
          reject(new Error('Timed out waiting for the GitHub App creation/install flow to complete.'));
        }
      },
      10 * 60 * 1000,
    ).unref();
  });
}
