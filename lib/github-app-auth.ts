import crypto from 'node:crypto';

/**
 * GitHub App authentication — App JWT signing + installation-token
 * exchange. Hand-rolled RS256 via Node's built-in crypto rather than a JWT
 * library: a GitHub App JWT is genuinely just two base64url JSON blobs plus
 * one RSA-SHA256 signature, small enough that a dependency doesn't earn
 * its keep here (same reasoning applied to markdown serialization, OG
 * image generation, etc. elsewhere in this codebase).
 *
 * Not wired into mcp-server/ yet — this is the credential-minting layer,
 * used directly (scripts, smoke tests) until the OAuth-provider piece
 * (spec §7, later work) gives the running server a reason to call it.
 */

function base64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input) : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * A GitHub App JWT, valid ~9 minutes (GitHub's hard max is 10) — used only
 * to authenticate as the App itself when requesting an installation token.
 * `iat` is backdated 60s per GitHub's own guidance, to tolerate clock drift
 * between this machine and GitHub's servers.
 */
export function signAppJwt(appId: string, privateKeyPem: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = { iat: now - 60, exp: now + 9 * 60, iss: appId };

  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKeyPem);
  return `${signingInput}.${base64url(signature)}`;
}

async function githubApi(path: string, jwt: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...init.headers,
    },
  });
}

export interface Installation {
  id: number;
  account: string;
}

/** Lists every repo/org this App is installed on — used once, manually, to find an installation ID. */
export async function listInstallations(appId: string, privateKeyPem: string): Promise<Installation[]> {
  const jwt = signAppJwt(appId, privateKeyPem);
  const res = await githubApi('/app/installations', jwt);
  if (!res.ok) throw new Error(`Could not list installations: HTTP ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { id: number; account: { login: string } }[];
  return body.map((i) => ({ id: i.id, account: i.account.login }));
}

/**
 * Exchanges the App's own JWT for a short-lived (1hr) installation access
 * token — this is the credential that actually authenticates content-ops
 * calls, same shape as the plain PAT content-ops-remote.ts already accepts
 * (GitHubApiConfig.token). No caching/refresh-before-expiry here — that's
 * a real thing to add once a long-running server is actually holding one,
 * not before.
 */
export async function getInstallationToken(
  appId: string,
  privateKeyPem: string,
  installationId: number,
): Promise<{ token: string; expiresAt: string }> {
  const jwt = signAppJwt(appId, privateKeyPem);
  const res = await githubApi(`/app/installations/${installationId}/access_tokens`, jwt, { method: 'POST' });
  if (!res.ok) throw new Error(`Could not get installation token: HTTP ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { token: string; expires_at: string };
  return { token: body.token, expiresAt: body.expires_at };
}
