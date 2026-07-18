import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Persists site/images.ts's local `.image-cache/` (gitignored, keyed on
 * source-byte hash + width + format) across Cloudflare Pages builds, which
 * otherwise start from a fresh checkout every time and re-encode every
 * image from scratch — the largest single build cost (spec §10 item 4).
 * Content-addressed keys mean push/pull only ever needs to transfer what's
 * actually new, never re-upload or re-download unchanged variants.
 *
 * Talks to R2's S3-compatible API (AWS SigV4-signed requests, hand-rolled
 * via Node's built-in crypto — no new dependency, same "small enough that
 * a library doesn't earn its keep" call as lib/github-app-auth.ts's JWT
 * signing) rather than Cloudflare's native REST API. Confirmed directly,
 * not assumed, and costly to learn: Cloudflare's native API does not
 * support R2 object-level operations (get/put/list individual files) at
 * all — verified against both R2's own "Manage R2 API Tokens" credentials
 * *and* a properly-scoped general Account API Token with full R2 Storage
 * permissions; both get a flat 403 on every object endpoint regardless of
 * permission level. The native API only covers R2 bucket management. The
 * S3-compatible path here is the only one that actually works.
 */

// A function, not a frozen module-level constant — process.cwd() must be
// read fresh on every call (matches lib/content-paths.ts::contentRepoDir()'s
// same reasoning), not captured once at import time.
function cacheDir(): string {
  return path.join(process.cwd(), '.image-cache');
}

interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function r2Config(): R2Config | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const bucket = process.env.CLOUDFLARE_BUCKET_NAME;
  const accessKeyId = process.env.CLOUDFLARE_S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.CLOUDFLARE_S3_SECRET_ACCESS_KEY;
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) return null;
  return { accountId, bucket, accessKeyId, secretAccessKey };
}

// Cloudflare's documented value for R2 — confirmed directly this is
// correct (a "us-east-1" workaround was tried during initial debugging on
// a suspicion it was a signing bug; it wasn't — the real issue the whole
// time was a credential/token-type mismatch, see the module doc comment
// above. Isolated by testing "auto" again once the right credentials were
// in place, rather than leaving an unverified fix in place.
const REGION = 'auto';
const SERVICE = 's3';

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function amzDate(): { date: string; dateTime: string } {
  const iso = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { date: iso.slice(0, 8), dateTime: iso };
}

/**
 * Signs one request per AWS Signature Version 4 and returns the headers to
 * send (Authorization + the two amz headers the signature covers). `query`
 * is the exact query string to sign (empty string for object get/put,
 * "list-type=2" for the list operation) — must match what's actually sent
 * on the wire, since the signature covers it byte-for-byte.
 */
function signRequest(
  config: R2Config,
  method: string,
  objectKey: string,
  query: string,
  body: Buffer | null,
): { url: string; headers: Record<string, string> } {
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${config.bucket}${objectKey ? '/' + objectKey : ''}`;
  const { date, dateTime } = amzDate();
  const payloadHash = sha256Hex(body ?? Buffer.alloc(0));

  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${dateTime}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [method, canonicalUri, query, canonicalHeaders, signedHeaders, payloadHash].join('\n');

  const credentialScope = `${date}/${REGION}/${SERVICE}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', dateTime, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${config.secretAccessKey}`, date);
  const kRegion = hmac(kDate, REGION);
  const kService = hmac(kRegion, SERVICE);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `https://${host}${canonicalUri}${query ? '?' + query : ''}`,
    headers: {
      Authorization: authorization,
      'x-amz-date': dateTime,
      'x-amz-content-sha256': payloadHash,
    },
  };
}

/** ListObjectsV2 returns XML, not JSON — a plain regex over <Key> elements is enough, no parser dependency needed for one tag. */
function parseObjectKeys(xml: string): string[] {
  return [...xml.matchAll(/<Key>([^<]*)<\/Key>/g)].map((m) => m[1]);
}

async function listRemoteKeys(config: R2Config): Promise<Set<string>> {
  const { url, headers } = signRequest(config, 'GET', '', 'list-type=2', null);
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`R2 list failed: HTTP ${res.status} ${await res.text()}`);
  return new Set(parseObjectKeys(await res.text()));
}

/**
 * Lists every key currently in the R2 bucket — exported for one-off
 * inspection/cleanup (e.g. via a manual script), and the building block
 * an eventual "prune cache entries no longer referenced by any current
 * post" feature would need. Not currently wired into the build itself:
 * that needs site/images.ts to report back which keys a build actually
 * used, a real interface change, not built speculatively ahead of a
 * concrete need. Empty array if R2 isn't configured.
 */
export async function listImageCacheKeys(): Promise<string[]> {
  const config = r2Config();
  if (!config) return [];
  return [...(await listRemoteKeys(config))];
}

/**
 * Deletes one object from R2. No-ops (not an error) if R2 isn't
 * configured, and treats "already gone" (404) as success, not a failure —
 * deleting something that doesn't exist achieves the caller's actual goal.
 */
export async function deleteImageCacheKey(key: string): Promise<void> {
  const config = r2Config();
  if (!config) return;
  const { url, headers } = signRequest(config, 'DELETE', key, '', null);
  const res = await fetch(url, { method: 'DELETE', headers });
  if (!res.ok && res.status !== 404) {
    throw new Error(`R2 delete failed for "${key}": HTTP ${res.status} ${await res.text()}`);
  }
}

/**
 * Pulls whatever's in the R2 bucket that isn't already present locally —
 * run once, before any image processing starts. No-ops silently (not an
 * error) when R2 isn't configured; site/images.ts's local-only cache still
 * works fine without it, this is purely a persistence layer on top.
 */
export async function pullImageCache(): Promise<void> {
  const config = r2Config();
  if (!config) return;

  fs.mkdirSync(cacheDir(), { recursive: true });
  const localKeys = new Set(fs.readdirSync(cacheDir()));
  const remoteKeys = await listRemoteKeys(config);

  let pulled = 0;
  for (const key of remoteKeys) {
    if (localKeys.has(key)) continue;
    const { url, headers } = signRequest(config, 'GET', key, '', null);
    const res = await fetch(url, { headers });
    if (!res.ok) {
      console.warn(`pullImageCache: failed to fetch "${key}" from R2: HTTP ${res.status} — skipping`);
      continue;
    }
    fs.writeFileSync(path.join(cacheDir(), key), Buffer.from(await res.arrayBuffer()));
    pulled++;
  }
  console.log(`Image cache: pulled ${pulled} variant(s) from R2`);
}

/**
 * Pushes whatever's in the local cache that isn't already in R2 — run once,
 * after the build finishes, so anything freshly encoded this run (a new or
 * changed image) is available to every future build without re-encoding.
 */
export async function pushImageCache(): Promise<void> {
  const config = r2Config();
  if (!config) return;
  if (!fs.existsSync(cacheDir())) return;

  const localKeys = fs.readdirSync(cacheDir());
  const remoteKeys = await listRemoteKeys(config);

  let pushed = 0;
  for (const key of localKeys) {
    if (remoteKeys.has(key)) continue;
    const data = fs.readFileSync(path.join(cacheDir(), key));
    const { url, headers } = signRequest(config, 'PUT', key, '', data);
    const res = await fetch(url, { method: 'PUT', headers, body: data });
    if (!res.ok) {
      console.warn(`pushImageCache: failed to upload "${key}" to R2: HTTP ${res.status} — skipping`);
      continue;
    }
    pushed++;
  }
  console.log(`Image cache: pushed ${pushed} variant(s) to R2`);
}
