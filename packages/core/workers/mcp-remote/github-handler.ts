import type { OAuthHelpers, AuthRequest } from '@cloudflare/workers-oauth-provider';
import { getInstallationToken } from '../../lib/github-app-auth.ts';
import { getCollaboratorPermission } from '../../lib/content-ops-remote.ts';
import { roleFromGitHubPermission } from '../../lib/roles.ts';

/**
 * GitHub as the upstream identity provider (spec §7) — an author signs in
 * with the same GitHub account that already governs the content repo.
 *
 * Uses the *same* GitHub App that governs actual content-repo writes
 * (lib/github-app-auth.ts) as the OAuth identity provider too — not a
 * separate plain OAuth App, as earlier versions of this file did. GitHub
 * Apps support the identical `github.com/login/oauth/authorize` +
 * `github.com/login/oauth/access_token` flow a plain OAuth App uses, via
 * the App's own client_id/client_secret (confirmed live 2026-07-23, not
 * assumed from docs alone — a real end-to-end test against this
 * project's own App). This eliminates an entire manual setup step (spec
 * item 19 used to call plain-OAuth-App creation "the one step with no
 * automation ceiling to raise" — that's no longer true). Reusing the
 * credential doesn't widen what this flow can do: the resulting user
 * access token is still only ever used for identity (the `GET /user`
 * call below), never for repo access — that's still exclusively the
 * App's separate *installation* token (lib/github-app-auth.ts), a
 * structurally different credential from the one this file obtains.
 * Requires the App to have a Callback URL configured (GitHub Apps
 * validate this strictly, unlike the manifest's one-time redirect_url) —
 * scripts/create-github-app.ts sets this automatically via the
 * manifest's `callback_urls` field when the Worker's URL is known ahead
 * of time, falls back to a one-time manual dashboard step otherwise.
 *
 * State handling: rather than a cookie (which needs its own domain/
 * SameSite reasoning across the redirect chain through github.com and
 * back), the entire parsed AuthRequest is HMAC-signed and round-tripped
 * as GitHub's own `state` parameter — GitHub returns it verbatim on
 * callback, so there's nothing to store server-side between the two
 * requests, matching the rest of this project's stateless-Worker design.
 *
 * Spec item 18, shipped 2026-07-22: /callback now rejects a real
 * non-collaborator (or anyone below write access) with a clean 403,
 * right here — the fix the comment above used to describe as "not yet
 * built." The check needs the GitHub App's *installation* token, not the
 * `read:user`-scoped user access token this file itself obtains (that
 * token can't answer "is this person a collaborator on the content
 * repo" — a different credential, a different question, even though
 * both now come from the same App), which is exactly why this was
 * deliberately deferred until role-derivation itself (lib/roles.ts) was
 * designed properly rather than bolted on with the wrong token. This is
 * the fail-fast half; index.ts::mcpApiHandler does the same resolution
 * again, independently, on every actual tool-call request — the one that
 * really governs what tools get registered, since a role could
 * theoretically change between sign-in and a later call.
 */

export interface Env {
  OAUTH_PROVIDER: OAuthHelpers;
  GITHUB_APP_CLIENT_ID: string;
  GITHUB_APP_CLIENT_SECRET: string;
  /** HMAC key for signing the round-tripped state blob — a Worker secret, not the GitHub App's own key. */
  STATE_SIGNING_KEY: string;
  /** Gates the one-time /setup-client bootstrap route below — set as a Worker secret, safe to rotate/remove once the pre-registered client has been created. */
  SETUP_SECRET?: string;
  GITHUB_APP_ID: string;
  GITHUB_APP_PRIVATE_KEY: string;
  GITHUB_APP_INSTALLATION_ID: string;
  CONTENT_REPO_OWNER: string;
  CONTENT_REPO_NAME: string;
}

function textToBytes(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlDecode(s: string): Uint8Array {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(s.length + ((4 - (s.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', textToBytes(secret) as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

async function signState(authRequest: AuthRequest, key: CryptoKey): Promise<string> {
  const payload = base64url(textToBytes(JSON.stringify(authRequest)));
  const signature = await crypto.subtle.sign('HMAC', key, textToBytes(payload) as BufferSource);
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}

async function verifyState(state: string, key: CryptoKey): Promise<AuthRequest> {
  const [payload, signature] = state.split('.');
  if (!payload || !signature) throw new Error('Malformed state parameter');
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    base64urlDecode(signature) as BufferSource,
    textToBytes(payload) as BufferSource,
  );
  if (!valid) throw new Error('State signature verification failed — possible tampering');
  return JSON.parse(new TextDecoder().decode(base64urlDecode(payload))) as AuthRequest;
}

interface GitHubUser {
  login: string;
  name: string | null;
  email: string | null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handle(request, env);
    } catch (error) {
      // Top-level safety net, same pattern as index.ts's mcpApiHandler —
      // an internet-facing OAuth endpoint should never surface a raw
      // Cloudflare error page for an unexpected exception (confirmed live:
      // the /authorize fix below was found exactly this way, via a real
      // uncaught exception, not by inspection). The specific /authorize
      // and /callback try/catches give better-than-generic error messages
      // for the failure modes already known to happen; this catches
      // anything else, e.g. completeAuthorization failing for a reason
      // not yet seen in practice.
      console.error('GitHub OAuth handler failed:', error);
      return new Response('Internal server error', { status: 500 });
    }
  },
};

async function handle(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // One-time bootstrap: registers the pre-registered client Claude's
    // workspace connector uses, so there's a real client to look up in the
    // /authorize check below. Not exposed publicly — requires SETUP_SECRET,
    // a Worker secret set once and safe to remove/rotate after the
    // client's been created.
    //
    // Idempotent by clientName, not by a caller-supplied clientId — real
    // bug found and fixed here (2026-07-22), not designed this way from
    // the start: @cloudflare/workers-oauth-provider's createClient()
    // always mints its own random clientId/clientSecret and *silently
    // ignores* any clientId/clientSecret passed in (confirmed directly
    // against the library's source, not the docs — ClientInfo's fields
    // are accepted by the type but the implementation never reads them).
    // The original version here passed MCP_CLIENT_ID/SECRET expecting
    // "pre-registered, stable, known ahead of time," but every call
    // silently created a *different* client instead, and running it twice
    // (which happened) left multiple stray real clients behind, not one
    // reused one. Checking listClients() by clientName first is what
    // actually makes this safe to re-run — a second call returns the
    // existing client's id rather than minting another. The client secret
    // itself is still only ever shown once, at creation, matching normal
    // OAuth practice (only a hash is stored) — if it's lost, delete the
    // KV key (`client:<id>`) and re-run this to get a fresh one.
    if (url.pathname === '/setup-client' && request.method === 'POST') {
      if (!env.SETUP_SECRET || request.headers.get('Authorization') !== `Bearer ${env.SETUP_SECRET}`) {
        return new Response('Not found', { status: 404 });
      }
      const redirectUris = (await request.text()).split(',').map((s) => s.trim()).filter(Boolean);
      if (redirectUris.length === 0) {
        return new Response('POST body must be a comma-separated list of allowed redirect URIs', { status: 400 });
      }

      const CLIENT_NAME = 'Carapace content connector';
      const { items: existingClients } = await env.OAUTH_PROVIDER.listClients();
      const already = existingClients.find((c) => c.clientName === CLIENT_NAME);
      if (already) {
        return new Response(
          JSON.stringify(
            {
              ...already,
              note: 'A client already exists (not creating a duplicate). Its secret was only shown once, at creation — if you no longer have it, delete this KV key and POST here again: client:' +
                already.clientId,
            },
            null,
            2,
          ),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }

      const client = await env.OAUTH_PROVIDER.createClient({ redirectUris, clientName: CLIENT_NAME });
      return new Response(JSON.stringify(client, null, 2), { headers: { 'Content-Type': 'application/json' } });
    }

    if (url.pathname === '/authorize') {
      // parseAuthRequest throws a plain Error on a missing/malformed
      // redirect_uri or other required param — confirmed live against the
      // real deployed Worker (a bare GET with no query params produced an
      // uncaught exception, Cloudflare error 1101 / a raw 500), not just
      // reasoned about. Same try/catch-to-clean-400 pattern /callback's
      // verifyState already uses below.
      let authRequest: AuthRequest;
      try {
        authRequest = await env.OAUTH_PROVIDER.parseAuthRequest(request);
      } catch (e) {
        return new Response(e instanceof Error ? e.message : 'Invalid authorization request', { status: 400 });
      }

      // No Dynamic Client Registration (spec §7) — the client must already
      // be pre-registered via OAuthHelpers.createClient(). Rejecting an
      // unknown clientId here is what actually enforces that, rather than
      // just not exposing a registration endpoint.
      const client = await env.OAUTH_PROVIDER.lookupClient(authRequest.clientId);
      if (!client) return new Response('Unknown client — this server does not support dynamic client registration', { status: 400 });

      const key = await hmacKey(env.STATE_SIGNING_KEY);
      const state = await signState(authRequest, key);

      const githubAuthorizeUrl = new URL('https://github.com/login/oauth/authorize');
      githubAuthorizeUrl.searchParams.set('client_id', env.GITHUB_APP_CLIENT_ID);
      githubAuthorizeUrl.searchParams.set('redirect_uri', `${url.origin}/callback`);
      githubAuthorizeUrl.searchParams.set('scope', 'read:user');
      githubAuthorizeUrl.searchParams.set('state', state);
      return Response.redirect(githubAuthorizeUrl.toString(), 302);
    }

    if (url.pathname === '/callback') {
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      if (!code || !state) return new Response('Missing code or state', { status: 400 });

      let authRequest: AuthRequest;
      try {
        authRequest = await verifyState(state, await hmacKey(env.STATE_SIGNING_KEY));
      } catch (e) {
        return new Response(e instanceof Error ? e.message : 'Invalid state', { status: 400 });
      }

      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'carapace-mcp-remote' },
        body: JSON.stringify({
          client_id: env.GITHUB_APP_CLIENT_ID,
          client_secret: env.GITHUB_APP_CLIENT_SECRET,
          code,
          redirect_uri: `${url.origin}/callback`,
        }),
      });
      if (!tokenRes.ok) return new Response('GitHub token exchange failed', { status: 502 });
      const tokenBody = (await tokenRes.json()) as { access_token?: string; error?: string };
      if (!tokenBody.access_token) return new Response(`GitHub OAuth error: ${tokenBody.error}`, { status: 401 });

      const userRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenBody.access_token}`,
          'User-Agent': 'carapace-mcp-remote',
          Accept: 'application/vnd.github+json',
        },
      });
      if (!userRes.ok) return new Response('Could not fetch GitHub user identity', { status: 502 });
      const user = (await userRes.json()) as GitHubUser;

      // Spec item 18 — reject a real non-collaborator (or read/triage-only
      // access) here, with a clear message, rather than letting OAuth
      // succeed and the person discover separately that every tool call
      // fails or the tool list is empty. Uses the GitHub App's
      // installation token, not the OAuth access token just obtained
      // above — that one only proves identity, it has no access to ask
      // GitHub anything about the content repo itself.
      const { token: installationToken } = await getInstallationToken(
        env.GITHUB_APP_ID,
        env.GITHUB_APP_PRIVATE_KEY,
        Number(env.GITHUB_APP_INSTALLATION_ID),
      );
      const permission = await getCollaboratorPermission(
        { owner: env.CONTENT_REPO_OWNER, repo: env.CONTENT_REPO_NAME, token: installationToken },
        user.login,
      );
      const role = permission ? roleFromGitHubPermission(permission) : null;
      if (!role) {
        return new Response(
          `${user.login} is not a collaborator with at least write access on ${env.CONTENT_REPO_OWNER}/${env.CONTENT_REPO_NAME} — this connector is restricted to real collaborators on the content repo.`,
          { status: 403 },
        );
      }

      const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
        request: authRequest,
        userId: user.login,
        metadata: { label: user.name ?? user.login },
        scope: authRequest.scope,
        props: {
          login: user.login,
          name: user.name ?? user.login,
          email: user.email ?? `${user.login}@users.noreply.github.com`,
        },
      });
      return Response.redirect(redirectTo, 302);
    }

    return new Response('Not found', { status: 404 });
}
