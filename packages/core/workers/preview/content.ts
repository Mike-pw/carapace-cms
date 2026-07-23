import type { Post, PostFrontmatter } from '../../lib/posts.ts';

/**
 * The Worker-side equivalent of lib/posts.ts::getPostBySlug, for a draft
 * branch instead of a local git checkout — reads directly via the GitHub
 * Contents API (same fetch/auth pattern lib/content-ops-remote.ts already
 * uses), not by importing that module. Deliberately a small, self-
 * contained, read-only file rather than reusing content-ops-remote.ts
 * wholesale: that module also contains every write operation
 * (createPost/editPost/publish/...), and this Worker is exposed to the
 * internet (Access-gated, but still) — it should be structurally
 * incapable of writing anything, not just "not told to," the same
 * defense-in-depth reasoning behind mcp-server/tools.ts's
 * MCP_TOOL_ALLOWLIST.
 *
 * Trusting write-time sanitization is a deliberate decision, not an
 * oversight: content is already allowlist-validated the moment it's
 * written through MCP (assertValidHtml/sanitizeHtml run before any commit
 * happens), so a draft branch's HTML is already safe by construction. The
 * only bypass — a direct git push skipping MCP — requires already having
 * write access to the private content repo, at which point someone has
 * far more dangerous capabilities than an XSS in a preview page.
 * Production's own render-time re-sanitize (lib/posts.ts) is completely
 * unaffected either way; this is a preview-surface-only call. Originally
 * this was also the only option: lib/sanitize.ts's DOMPurify-via-jsdom
 * was Node-only and couldn't run in a Worker at all. That's no longer
 * true (sanitize.ts moved to sanitize-html, spec §10 item 17) — this
 * Worker *could* re-sanitize now if it ever needed to — but the original
 * reasoning above still holds on its own merits, so it deliberately still
 * doesn't.
 */

export interface DraftFetchConfig {
  owner: string;
  repo: string;
  token: string;
}

const API = 'https://api.github.com';

async function gh(config: DraftFetchConfig, path: string): Promise<Response> {
  return fetch(`${API}/repos/${config.owner}/${config.repo}${path}`, {
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      // GitHub's API hard-requires this on every request (confirmed
      // directly — a real 403 without it, not documentation caution).
      // Node's fetch apparently supplies a default User-Agent, masking
      // this; Workers' fetch does not, so it surfaced here first.
      'User-Agent': 'carapace-preview-worker',
    },
  });
}

// Web Platform APIs (atob/TextDecoder), not Node's Buffer — deliberately
// avoids depending on the nodejs_compat flag for something this small;
// these are natively available in every Workers runtime already.
function b64decodeText(base64: string): string {
  return new TextDecoder('utf-8').decode(b64decodeBytes(base64));
}

function b64decodeBytes(base64: string): Uint8Array {
  const binary = atob(base64.replace(/\n/g, ''));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export class DraftNotFoundError extends Error {}

/** GitHub's Contents API only inlines file content for files under ~1MB — real, honest limitation for this v1, not silently guessed at (raw.githubusercontent.com is an alternative but its auth-header behavior wasn't something to guess blind without being able to test it live). Typical web-optimized content images are well under this; a real 1MB+ source image simply won't preview until this is revisited. */
async function getFileContent(config: DraftFetchConfig, path: string, branch: string): Promise<string> {
  const res = await gh(config, `/contents/${path}?ref=${encodeURIComponent(branch)}`);
  if (res.status === 404) throw new DraftNotFoundError(`No file at "${path}" on branch "${branch}"`);
  if (!res.ok) throw new Error(`GitHub API error fetching ${path}: HTTP ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { content?: string };
  if (!body.content) {
    throw new Error(`"${path}" has no inline content (likely over the Contents API's ~1MB size limit)`);
  }
  return body.content;
}

export async function getDraftPost(
  config: DraftFetchConfig,
  branch: string,
  collection: string,
  slug: string,
): Promise<Post> {
  const [htmlB64, jsonB64] = await Promise.all([
    getFileContent(config, `${collection}/${slug}/index.html`, branch),
    getFileContent(config, `${collection}/${slug}/index.json`, branch),
  ]);

  const html = b64decodeText(htmlB64);
  const frontmatter = JSON.parse(b64decodeText(jsonB64)) as PostFrontmatter;

  return { slug, ...frontmatter, html };
}

/** For the image proxy route — no responsive-variant pipeline (that's sharp, a native binary addon, can't run in a Worker at all). Previews are a review surface, not the production visitor experience, so raw original bytes served as-is is a deliberate simplification. */
export async function getDraftImage(
  config: DraftFetchConfig,
  branch: string,
  collection: string,
  slug: string,
  filename: string,
): Promise<Uint8Array> {
  const b64 = await getFileContent(config, `${collection}/${slug}/${filename}`, branch);
  return b64decodeBytes(b64);
}
