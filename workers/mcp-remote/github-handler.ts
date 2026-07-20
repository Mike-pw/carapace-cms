import type { OAuthHelpers, AuthRequest } from '@cloudflare/workers-oauth-provider';

/**
 * GitHub as the upstream identity provider (spec §7) — an author signs in
 * with the same GitHub account that already governs the content repo. This
 * is deliberately a *separate* credential from the GitHub App used for the
 * actual content-repo writes (lib/github-app-auth.ts): this one only ever
 * proves "who is this person," via a plain GitHub OAuth App with
 * `read:user` scope — it never touches repo contents.
 *
 * State handling: rather than a cookie (which needs its own domain/
 * SameSite reasoning across the redirect chain through github.com and
 * back), the entire parsed AuthRequest is HMAC-signed and round-tripped
 * as GitHub's own `state` parameter — GitHub returns it verbatim on
 * callback, so there's nothing to store server-side between the two
 * requests, matching the rest of this project's stateless-Worker design.
 *
 * NOT YET BUILT (spec item 18, role-gated tool exposure — a deliberate
 * follow-on, not an oversight): any GitHub account that completes this
 * flow is currently granted access. The "must be a collaborator on the
 * content repo" gate belongs there, once role-derivation is designed
 * properly, not bolted on here with a token that may not even have
 * permission to answer the question correctly.
 */

export interface Env {
  OAUTH_PROVIDER: OAuthHelpers;
  GITHUB_OAUTH_CLIENT_ID: string;
  GITHUB_OAUTH_CLIENT_SECRET: string;
  /** HMAC key for signing the round-tripped state blob — a Worker secret, not the GitHub App's own key. */
  STATE_SIGNING_KEY: string;
  /** Gates the one-time /setup-client bootstrap route below — set as a Worker secret, safe to rotate/remove once the pre-registered client has been created. */
  SETUP_SECRET?: string;
  MCP_CLIENT_ID?: string;
  MCP_CLIENT_SECRET?: string;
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
    const url = new URL(request.url);

    // One-time bootstrap: registers the pre-registered client Claude's
    // workspace connector uses (MCP_CLIENT_ID/SECRET), so there's a real
    // client to look up in the /authorize check below. Not exposed
    // publicly — requires SETUP_SECRET, a Worker secret set once and safe
    // to remove/rotate after the client's been created, since createClient
    // is idempotent-by-clientId-collision-risk otherwise (calling it twice
    // creates a second, different client with the same ID's worth of
    // config but a new random ID unless clientId is passed explicitly —
    // this passes it explicitly, so re-running just overwrites).
    if (url.pathname === '/setup-client' && request.method === 'POST') {
      if (!env.SETUP_SECRET || request.headers.get('Authorization') !== `Bearer ${env.SETUP_SECRET}`) {
        return new Response('Not found', { status: 404 });
      }
      if (!env.MCP_CLIENT_ID || !env.MCP_CLIENT_SECRET) {
        return new Response('MCP_CLIENT_ID and MCP_CLIENT_SECRET must be set as secrets first', { status: 400 });
      }
      const redirectUris = (await request.text()).split(',').map((s) => s.trim()).filter(Boolean);
      if (redirectUris.length === 0) {
        return new Response('POST body must be a comma-separated list of allowed redirect URIs', { status: 400 });
      }
      const client = await env.OAUTH_PROVIDER.createClient({
        clientId: env.MCP_CLIENT_ID,
        clientSecret: env.MCP_CLIENT_SECRET,
        redirectUris,
        clientName: 'Carapace content connector',
      });
      return new Response(JSON.stringify(client, null, 2), { headers: { 'Content-Type': 'application/json' } });
    }

    if (url.pathname === '/authorize') {
      const authRequest = await env.OAUTH_PROVIDER.parseAuthRequest(request);

      // No Dynamic Client Registration (spec §7) — the client must already
      // be pre-registered via OAuthHelpers.createClient(). Rejecting an
      // unknown clientId here is what actually enforces that, rather than
      // just not exposing a registration endpoint.
      const client = await env.OAUTH_PROVIDER.lookupClient(authRequest.clientId);
      if (!client) return new Response('Unknown client — this server does not support dynamic client registration', { status: 400 });

      const key = await hmacKey(env.STATE_SIGNING_KEY);
      const state = await signState(authRequest, key);

      const githubAuthorizeUrl = new URL('https://github.com/login/oauth/authorize');
      githubAuthorizeUrl.searchParams.set('client_id', env.GITHUB_OAUTH_CLIENT_ID);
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
          client_id: env.GITHUB_OAUTH_CLIENT_ID,
          client_secret: env.GITHUB_OAUTH_CLIENT_SECRET,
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
  },
};
