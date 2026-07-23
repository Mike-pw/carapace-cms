/**
 * GitHub App authentication — App JWT signing + installation-token
 * exchange. Hand-rolled RS256 via the Web Crypto API rather than a JWT
 * library or Node's `node:crypto`: a GitHub App JWT is genuinely just two
 * base64url JSON blobs plus one RSA-SHA256 signature, small enough that a
 * dependency doesn't earn its keep here (same reasoning applied to
 * markdown serialization, OG image generation, etc. elsewhere in this
 * codebase). Web Crypto specifically (not `node:crypto`) because this
 * needs to run unmodified in both a Node script (`create-github-app.ts`)
 * and the Cloudflare Worker hosting the remote MCP server (spec §10 item
 * 17) — `crypto.subtle` is natively available in both runtimes with no
 * compatibility flag, unlike `node:crypto`, which Workers only gets
 * behind `nodejs_compat`.
 *
 * One real, non-obvious wrinkle, resolved here rather than left as a
 * silent assumption: GitHub generates App private keys as PKCS#1
 * (`-----BEGIN RSA PRIVATE KEY-----`), but Web Crypto's `importKey('pkcs8',
 * ...)` only accepts PKCS#8 — it has no PKCS#1 import path at all. Rather
 * than requiring whoever registers an App to manually convert the key
 * (`openssl pkcs8 -topk8 ...`) before it can be used as a Worker secret,
 * `pkcs1ToPkcs8` wraps the PKCS#1 DER bytes in the small, fixed PKCS#8
 * ASN.1 envelope (a `PrivateKeyInfo` SEQUENCE: version 0, the
 * `rsaEncryption` AlgorithmIdentifier, then the PKCS#1 bytes verbatim as
 * an OCTET STRING) — the exact PEM GitHub hands back from the
 * app-manifest flow works here unmodified.
 */

function textToBytes(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): Uint8Array {
  const base64 = pem
    .replace(/-----BEGIN [^-]+-----/, '')
    .replace(/-----END [^-]+-----/, '')
    .replace(/\s+/g, '');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** DER length octet(s) — short form under 128 bytes, long form (0x80 | byte-count, then the bytes) above it. RSA keys always need the long form. */
function derLength(len: number): number[] {
  if (len < 0x80) return [len];
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

/** Wraps a PKCS#1 RSA private key (GitHub's own format) in a PKCS#8 PrivateKeyInfo envelope, the only format Web Crypto's importKey accepts. */
function pkcs1ToPkcs8(pkcs1Der: Uint8Array): Uint8Array {
  const version = [0x02, 0x01, 0x00]; // INTEGER 0
  // SEQUENCE { OID 1.2.840.113549.1.1.1 (rsaEncryption), NULL } — fixed for RSA, never varies.
  const algorithmIdentifier = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const privateKeyOctetString = [0x04, ...derLength(pkcs1Der.length), ...pkcs1Der];
  const body = [...version, ...algorithmIdentifier, ...privateKeyOctetString];
  return new Uint8Array([0x30, ...derLength(body.length), ...body]);
}

async function importRsaPrivateKey(pkcs1Pem: string): Promise<CryptoKey> {
  const pkcs8Der = pkcs1ToPkcs8(pemToDer(pkcs1Pem));
  return crypto.subtle.importKey(
    'pkcs8',
    pkcs8Der as BufferSource,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

/**
 * A GitHub App JWT, valid ~9 minutes (GitHub's hard max is 10) — used only
 * to authenticate as the App itself when requesting an installation token.
 * `iat` is backdated 60s per GitHub's own guidance, to tolerate clock drift
 * between this machine and GitHub's servers.
 */
export async function signAppJwt(appId: string, privateKeyPem: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = { iat: now - 60, exp: now + 9 * 60, iss: appId };

  const signingInput = `${base64url(textToBytes(JSON.stringify(header)))}.${base64url(textToBytes(JSON.stringify(payload)))}`;

  const key = await importRsaPrivateKey(privateKeyPem);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, textToBytes(signingInput) as BufferSource);
  return `${signingInput}.${base64url(new Uint8Array(signature))}`;
}

async function githubApi(path: string, jwt: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      // GitHub's REST API hard-requires this — Node's fetch supplies a
      // default one (masking the requirement everywhere this ran
      // locally), Workers' fetch does not. Same class of bug already
      // found and fixed in workers/preview/content.ts; missed here until
      // a real deployed connection attempt hit it live (HTTP 403
      // "Request forbidden by administrative rules... make sure your
      // request has a User-Agent header"), confirmed via wrangler tail
      // against the actual exception, not guessed.
      'User-Agent': 'carapace-mcp-remote',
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
  const jwt = await signAppJwt(appId, privateKeyPem);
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
  const jwt = await signAppJwt(appId, privateKeyPem);
  const res = await githubApi(`/app/installations/${installationId}/access_tokens`, jwt, { method: 'POST' });
  if (!res.ok) throw new Error(`Could not get installation token: HTTP ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { token: string; expires_at: string };
  return { token: body.token, expiresAt: body.expires_at };
}
