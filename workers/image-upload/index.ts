import { assertValidImageFilename, sniffImageFormat, ContentValidationError, MAX_IMAGE_BYTES } from '../../lib/content-validation.ts';

/**
 * A small, single-purpose Worker: paste/drop an image on the page this
 * Worker serves at `/`, get back a real URL, which content-ops-remote.ts's
 * addImageFromUrl (spec item 15) can then fetch like any other image URL.
 * Exists because there is currently no way for Claude itself to hand raw
 * pasted-image bytes to an MCP tool call — checked directly against the
 * MCP spec's own SEP-2631 discussion (still Draft) and Anthropic's Files
 * API docs (no externally-fetchable URL for anything uploaded/attached,
 * by deliberate design) before building this, not assumed. This Worker is
 * the practical stopgap: get the browser to do the upload directly,
 * entirely outside any Claude conversation, and just paste the resulting
 * plain URL into the chat afterward.
 *
 * Minimal local R2Bucket type, not @cloudflare/workers-types — same
 * "small local declaration for just what's used" precedent
 * workers/scheduler/index.ts already set for its ScheduledController,
 * rather than pulling in the full package (and the separate tsconfig
 * workers/mcp-remote needs for it) for four methods.
 */
interface R2Object {
  key: string;
  uploaded: Date;
  httpMetadata?: { contentType?: string };
}
interface R2ObjectBody extends R2Object {
  body: ReadableStream;
}
interface R2Bucket {
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<R2Object>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string }): Promise<{ objects: R2Object[] }>;
}

export interface Env {
  BUCKET: R2Bucket;
  UPLOAD_SECRET: string;
}

interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

const TMP_PREFIX = 'tmp/';
const TTL_MS = 48 * 60 * 60 * 1000; // 48h — generous enough that "pasted it, got distracted, came back tomorrow" still works; see the scheduled handler below for the actual sweep.

function extensionFor(format: 'png' | 'jpeg' | 'webp'): string {
  return format === 'jpeg' ? 'jpg' : format;
}

function contentTypeFor(format: 'png' | 'jpeg' | 'webp'): string {
  return format === 'jpeg' ? 'image/jpeg' : `image/${format}`;
}

/**
 * Static page, served by this same Worker — no separate hosting story
 * needed for something this small. The upload secret is never embedded
 * in this HTML; it's read from the page's own URL (?secret=...) at load
 * time and only ever used in the POST's Authorization header, matching
 * how scripts/create-github-app.ts's SETUP_SECRET is already handled
 * elsewhere in this project (bearer token, not a query param on the
 * actual write request).
 */
const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Carapace image upload</title>
<style>
  body { font: 16px system-ui, sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1rem; color: #1a1a1a; }
  #drop { border: 2px dashed #999; border-radius: 8px; padding: 3rem 1rem; text-align: center; color: #666; }
  #drop.over { border-color: #3355ff; color: #3355ff; }
  #result { margin-top: 1rem; word-break: break-all; }
  #result a { font-family: monospace; }
  .error { color: #c0392b; }
  img#thumb { max-width: 100%; max-height: 12rem; margin-top: 1rem; border-radius: 4px; }
</style>
</head>
<body>
<h1>Paste or drop an image</h1>
<p>Ctrl/Cmd+V anywhere on this page, or drag a file onto the box below. You'll get back a plain URL to paste into a Claude chat.</p>
<div id="drop" tabindex="0">Drop an image here</div>
<div id="result"></div>
<img id="thumb" hidden>
<script>
const secret = new URLSearchParams(location.search).get('secret');
const dropEl = document.getElementById('drop');
const resultEl = document.getElementById('result');
const thumbEl = document.getElementById('thumb');

if (!secret) {
  resultEl.innerHTML = '<p class="error">No secret in the URL — use the bookmarked link, not this one directly.</p>';
}

async function upload(file) {
  resultEl.textContent = 'Uploading...';
  thumbEl.hidden = true;
  try {
    const res = await fetch('/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || ('HTTP ' + res.status));
    resultEl.innerHTML = '<a href="' + body.url + '" target="_blank">' + body.url + '</a> (copied to clipboard)';
    navigator.clipboard.writeText(body.url).catch(() => {});
    thumbEl.src = body.url;
    thumbEl.hidden = false;
  } catch (e) {
    resultEl.innerHTML = '<p class="error">' + e.message + '</p>';
  }
}

document.addEventListener('paste', (e) => {
  const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
  if (item) upload(item.getAsFile());
});
dropEl.addEventListener('dragover', (e) => { e.preventDefault(); dropEl.classList.add('over'); });
dropEl.addEventListener('dragleave', () => dropEl.classList.remove('over'));
dropEl.addEventListener('drop', (e) => {
  e.preventDefault();
  dropEl.classList.remove('over');
  const file = e.dataTransfer.files[0];
  if (file) upload(file);
});
</script>
</body>
</html>`;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

async function handleUpload(request: Request, env: Env): Promise<Response> {
  if (!env.UPLOAD_SECRET || request.headers.get('Authorization') !== `Bearer ${env.UPLOAD_SECRET}`) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const url = new URL(request.url);
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength === 0) return json({ error: 'Empty upload' }, 400);
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    return json({ error: `Image is ${buffer.byteLength} bytes, over the ${MAX_IMAGE_BYTES}-byte limit` }, 400);
  }

  const format = sniffImageFormat(new Uint8Array(buffer));
  if (!format) return json({ error: "Doesn't look like a PNG, JPEG, or WEBP image" }, 400);

  const ext = extensionFor(format);
  // Sanity-checks the synthetic name this Worker itself constructs from
  // the sniffed format (not user input) — cheap, and keeps this Worker
  // exercising the exact same shared validator addImageFromUrl uses
  // rather than silently trusting `ext` is well-formed.
  try {
    assertValidImageFilename(`upload.${ext}`);
  } catch (e) {
    return json({ error: e instanceof ContentValidationError ? e.message : String(e) }, 400);
  }

  // Random, not derived from any user-supplied filename — this is the entire security
  // model for the GET /tmp/:key route below (no auth there at all, by
  // design, since add_image_url needs to fetch it unauthenticated): an
  // unguessable key is what keeps a "public" URL from actually being
  // discoverable, the same property a presigned URL would have had.
  const key = `${TMP_PREFIX}${crypto.randomUUID()}.${ext}`;
  await env.BUCKET.put(key, buffer, { httpMetadata: { contentType: contentTypeFor(format) } });

  const publicUrl = new URL(`/${key}`, url.origin).toString();
  return json({ url: publicUrl, bytes: buffer.byteLength });
}

async function handleServe(key: string, env: Env): Promise<Response> {
  if (!key.startsWith(TMP_PREFIX)) return new Response('Not found', { status: 404 });
  const object = await env.BUCKET.get(key);
  if (!object) return new Response('Not found', { status: 404 });
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/' && request.method === 'GET') {
      return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (url.pathname === '/upload' && request.method === 'POST') {
      return handleUpload(request, env);
    }
    if (url.pathname.startsWith(`/${TMP_PREFIX}`) && request.method === 'GET') {
      return handleServe(url.pathname.slice(1), env);
    }
    return new Response('Not found', { status: 404 });
  },

  // The primary cleanup path, not a backstop for something else — there's
  // no "delete immediately after add_image_url ingests it" call anywhere
  // (that would mean coupling this Worker to content-ops-remote.ts's own
  // config just to know this Worker's own base URL, for an optimization
  // that only saves up to 48h of one small object sitting in R2, priced
  // as if it were consequential when it isn't at this project's real
  // scale). A daily sweep of anything past its TTL is simpler and
  // sufficient.
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const { objects } = await env.BUCKET.list({ prefix: TMP_PREFIX });
    const cutoff = Date.now() - TTL_MS;
    await Promise.all(
      objects.filter((o) => o.uploaded.getTime() < cutoff).map((o) => env.BUCKET.delete(o.key)),
    );
  },
};
