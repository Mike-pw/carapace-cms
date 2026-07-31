import { getPublishedPost, DraftNotFoundError, EntryNotVisibleError } from './content.ts';
import { getInstallationToken } from '../../lib/github-app-auth.ts';
import type { DraftFetchConfig } from '../preview/content.ts';
import type { renderPost as RenderPost } from '../../site/templates/post.default.ts';
import type { renderDocsPage as RenderDocsPage } from '../../site/templates/docs.default.ts';

/**
 * First real build of the ISR design in carapace-spec.md §10 item 7's own
 * "First real design, 2026-07-24" note — hosted-flow-only, a production-
 * serving sibling of the Preview Worker rather than a rewrite of it.
 * Deliberately scoped to just the two entry-page route shapes
 * (/blog/<slug>/, /docs/<slug>/) for this first pass — NOT the full page
 * set site/build.ts generates (home, listings, category pages, reference
 * pages, RSS/sitemap/robots). Those stay served from Pages exactly as
 * today; proving the cache+invalidation mechanism on the pages that
 * actually need per-publish freshness is the goal here, not full parity
 * in one pass — the same "deliberately simpler subset" precedent the
 * Preview Worker itself already set for images/embeds.
 *
 * Cache: Cloudflare's built-in Cache API (`caches.default`), not KV — this
 * is exactly what it's for (HTTP response caching at the edge), free, and
 * needs no separate namespace to provision. Cache keys are constructed
 * against PRODUCTION_ORIGIN rather than the Worker's own invocation
 * origin, so the same key is computed identically by both the page-serving
 * path and the webhook purge path regardless of which real hostname
 * (custom domain vs *.workers.dev) actually received either request.
 *
 * Invalidation: a real GitHub webhook (push events on the content repo's
 * main), HMAC-verified against ISR_WEBHOOK_SECRET, purging only the
 * specific /<collection>/<slug>/ cache entries the push's changed files
 * actually touched — genuine per-path purge, not the "purge everything"
 * fallback the spec note flagged as an acceptable v1 shortcut. Turned out
 * not to need the shortcut: GitHub's own push payload already lists
 * changed file paths, and caches.default.delete() takes a single request
 * key directly — no KV-backed generation counter needed to fake a bulk
 * purge, and no per-request KV read added to the hot path either.
 *
 * Honest, real limitation, not silently glossed over: this Worker renders
 * with whatever nav the adopter's thin entry file statically configures
 * (or DEFAULT_NAV if it configures none) - it does not fetch nav/nav.json
 * from the content repo the way site/build.ts does, so a live nav edit
 * (spec item 12a) via update_single (name: "nav") won't be reflected here until that gap is
 * closed. Same class of gap the Preview Worker already has; worth closing
 * in both places together, not attempted in this pass.
 */

export interface Env {
  GITHUB_APP_ID: string;
  GITHUB_APP_PRIVATE_KEY: string;
  GITHUB_APP_INSTALLATION_ID: string;
  CONTENT_REPO_OWNER: string;
  CONTENT_REPO_NAME: string;
  /** Same role as the Preview Worker's own PRODUCTION_ORIGIN — also doubles as the stable basis for cache keys here (see module comment). */
  PRODUCTION_ORIGIN: string;
  /** Shared secret configured on the content repo's webhook (Settings → Webhooks) — GitHub signs every delivery with it (X-Hub-Signature-256), verified in verifyGitHubSignature below. */
  ISR_WEBHOOK_SECRET: string;
  /** How long a rendered page stays cached before falling back to a fresh render even without an explicit purge — a safety net, not the primary invalidation path. */
  ISR_CACHE_TTL_SECONDS?: string;
}

export interface IsrHandlerDeps {
  renderPost: typeof RenderPost;
  renderDocsPage: typeof RenderDocsPage;
}

const ROUTE_PATTERN = /^\/(blog|docs)\/([a-z0-9-]+)\/?$/;

// Minimal local declaration, not @cloudflare/workers-types — same
// "repo's tsconfig lib is plain esnext" reasoning as workers/scheduler's
// own ScheduledController and workers/image-upload's own R2Bucket type.
// @types/node's ambient `caches: CacheStorage` only covers the standard
// Cache API surface (open/has/delete/keys/match) — `.default` is a
// Workers-runtime-specific named cache with no ambient type of its own,
// hence the one cast here rather than at every call site.
interface WorkerCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
  delete(request: Request): Promise<boolean>;
}

function defaultCache(): WorkerCache {
  return (caches as unknown as { default: WorkerCache }).default;
}

function cacheKeyFor(env: Env, pathname: string): Request {
  return new Request(`${env.PRODUCTION_ORIGIN}${pathname}`);
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Plain loop, not a `===` string compare — a signature check is exactly the kind of comparison that shouldn't leak timing information about how many leading bytes matched. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyGitHubSignature(secret: string, body: string, signatureHeader: string | null): Promise<boolean> {
  if (!signatureHeader?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return timingSafeEqual(`sha256=${hex(mac)}`, signatureHeader);
}

interface GitHubPushPayload {
  commits?: { added?: string[]; modified?: string[]; removed?: string[] }[];
}

const CHANGED_ENTRY_FILE = /^(blog|docs)\/([a-z0-9-]+)\/index\.(html|json)$/;

/** Pure, easily testable without a real webhook: every /<collection>/<slug>/ path a push's changed files imply, deduped. */
export function pathsToPurge(payload: GitHubPushPayload): string[] {
  const paths = new Set<string>();
  for (const commit of payload.commits ?? []) {
    for (const file of [...(commit.added ?? []), ...(commit.modified ?? []), ...(commit.removed ?? [])]) {
      const match = CHANGED_ENTRY_FILE.exec(file);
      if (match) paths.add(`/${match[1]}/${match[2]}/`);
    }
  }
  return [...paths];
}

async function handlePurgeWebhook(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const signature = request.headers.get('X-Hub-Signature-256');
  if (!(await verifyGitHubSignature(env.ISR_WEBHOOK_SECRET, body, signature))) {
    return new Response('Invalid signature', { status: 401 });
  }

  let payload: GitHubPushPayload;
  try {
    payload = JSON.parse(body) as GitHubPushPayload;
  } catch {
    return new Response('Invalid JSON payload', { status: 400 });
  }

  const purged = pathsToPurge(payload);
  await Promise.all(purged.map((path) => defaultCache().delete(cacheKeyFor(env, path))));

  return new Response(JSON.stringify({ purged }), { headers: { 'Content-Type': 'application/json' } });
}

export function createIsrHandler(deps: IsrHandlerDeps) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const url = new URL(request.url);

      if (request.method === 'POST' && url.pathname === '/_purge') {
        return handlePurgeWebhook(request, env);
      }

      const match = ROUTE_PATTERN.exec(url.pathname);
      if (request.method !== 'GET' || !match) {
        return new Response('Not found', { status: 404 });
      }
      const [, collection, slug] = match;

      const cacheKey = cacheKeyFor(env, url.pathname);
      const cached = await defaultCache().match(cacheKey);
      if (cached) return cached;

      try {
        const { token } = await getInstallationToken(
          env.GITHUB_APP_ID,
          env.GITHUB_APP_PRIVATE_KEY,
          Number(env.GITHUB_APP_INSTALLATION_ID),
        );
        const config: DraftFetchConfig = { owner: env.CONTENT_REPO_OWNER, repo: env.CONTENT_REPO_NAME, token };
        const post = await getPublishedPost(config, collection, slug);
        const canonicalUrl = `${env.PRODUCTION_ORIGIN}${url.pathname}`;
        const renderOpts = { canonicalUrl, assetBaseUrl: env.PRODUCTION_ORIGIN };

        const rendered =
          collection === 'docs'
            ? deps.renderDocsPage(post, renderOpts)
            : deps.renderPost(post, { ...renderOpts, ogImageUrl: '', markdownUrl: '', related: [], urlPrefix: collection });

        const ttl = Number(env.ISR_CACHE_TTL_SECONDS ?? 3600);
        const response = new Response(rendered.html, {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': `public, max-age=${ttl}` },
        });
        // Cache a clone — the original Response body can only be read once,
        // and this handler still needs to return it after caching.
        await defaultCache().put(cacheKey, response.clone());
        return response;
      } catch (e) {
        if (e instanceof DraftNotFoundError || e instanceof EntryNotVisibleError) {
          return new Response('Not found', { status: 404 });
        }
        console.error(e);
        return new Response('Internal error rendering page', { status: 500 });
      }
    },
  };
}
