import fs from 'node:fs';
import path from 'node:path';

/**
 * Persists site/images.ts's local `.image-cache/` (gitignored, keyed on
 * source-byte hash + width + format) across Cloudflare Pages builds, which
 * otherwise start from a fresh checkout every time and re-encode every
 * image from scratch — the largest single build cost (spec §10 item 4).
 * Content-addressed keys mean push/pull only ever needs to transfer what's
 * actually new, never re-upload or re-download unchanged variants.
 *
 * Uses Cloudflare's native R2 API (api.cloudflare.com, simple Bearer
 * token) rather than the S3-compatible endpoint — avoids hand-rolling AWS
 * SigV4 request signing for what's otherwise a two-verb (GET/PUT object)
 * need, consistent with how deploy_status talks to Cloudflare's API too.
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
  token: string;
}

function r2Config(): R2Config | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const bucket = process.env.CLOUDFLARE_BUCKET_NAME;
  const token = process.env.CLOUDFLARE_R2_TOKEN;
  if (!accountId || !bucket || !token) return null;
  return { accountId, bucket, token };
}

function objectUrl(config: R2Config, key: string): string {
  return `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/r2/buckets/${config.bucket}/objects/${key}`;
}

async function listRemoteKeys(config: R2Config): Promise<Set<string>> {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/r2/buckets/${config.bucket}/objects`,
    { headers: { Authorization: `Bearer ${config.token}` } },
  );
  if (!res.ok) throw new Error(`R2 list failed: HTTP ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { result: Array<{ key: string }> };
  return new Set(body.result.map((o) => o.key));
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
    const res = await fetch(objectUrl(config, key), { headers: { Authorization: `Bearer ${config.token}` } });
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
    const res = await fetch(objectUrl(config, key), {
      method: 'PUT',
      headers: { Authorization: `Bearer ${config.token}` },
      body: data,
    });
    if (!res.ok) {
      console.warn(`pushImageCache: failed to upload "${key}" to R2: HTTP ${res.status} — skipping`);
      continue;
    }
    pushed++;
  }
  console.log(`Image cache: pushed ${pushed} variant(s) to R2`);
}
