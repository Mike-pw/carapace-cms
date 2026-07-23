import { assertValidSlug, PostNotFoundError } from './content-validation.ts';
import { processImageUpload } from './image-validation.ts';
import {
  entryHtmlPath,
  getFile,
  gh,
  repoPath,
  authorParams,
  ghJson,
  assertSlugEditable,
  type GitHubApiConfig,
} from './content-ops-remote.ts';
import type { AuthorIdentity } from './content-ops.ts';

/**
 * `addImage` lives in its own file, deliberately separate from
 * content-ops-remote.ts, for one reason: `processImageUpload` (from
 * content-validation.ts) imports `sharp`, a native binary addon that
 * cannot run in a Cloudflare Worker under any configuration — not a
 * heaviness problem, a hard incompatibility. content-ops-remote.ts exists
 * specifically to be importable by the Worker-hosted remote MCP server
 * (spec item 17); keeping this file's only sharp-touching function
 * physically out of it means that Worker's tools.ts can import everything
 * else from content-ops-remote.ts directly, and this file simply never
 * enters its module graph. Confirmed necessary, not theoretical: an
 * earlier version had `addImage` inside content-ops-remote.ts, and a real
 * `wrangler dev` build still bundled sharp even though nothing in the
 * Worker's own code imported `addImage` — tree-shaking a same-file,
 * unreferenced export turned out not to be reliable enough to depend on
 * for something this consequential, so the export was moved out
 * entirely instead of trusted to be dropped.
 *
 * Binary-safe base64 by construction: content-ops-remote.ts's own
 * `putFile` only accepts a `string` (correct for the UTF-8 post text
 * every other write here is), so this builds its own PUT request rather
 * than reusing it — passing raw image bytes through a UTF-8-oriented
 * text encoder would corrupt any byte sequence that isn't valid UTF-8,
 * which most binary image data isn't. `Buffer` is fine here (unlike
 * content-ops-remote.ts itself) precisely because this file is never
 * part of the Worker's module graph — its only reason to exist is
 * keeping `sharp` out of that graph, not avoiding every Node API.
 */

export async function addImage(
  config: GitHubApiConfig,
  slug: string,
  filename: string,
  data: Buffer,
  author?: AuthorIdentity,
  collection = 'blog',
  branch = 'main',
): Promise<{ filename: string; width: number; height: number; bytes: number }> {
  assertValidSlug(slug);
  const existing = await getFile(config, entryHtmlPath(collection, slug), branch);
  if (!existing) throw new PostNotFoundError(`No post with slug "${slug}" to attach an image to`);
  await assertSlugEditable(config, collection, slug, branch);

  const { normalized, width, height } = await processImageUpload(filename, data);
  const imagePath = `${collection}/${slug}/${filename}`;
  const current = await getFile(config, imagePath, branch);

  const res = await gh(config, repoPath(config, `/contents/${imagePath}`), {
    method: 'PUT',
    body: JSON.stringify({
      message: `${current ? 'update' : 'add'} image: ${imagePath}`,
      content: normalized.toString('base64'),
      branch,
      ...(current ? { sha: current.sha } : {}),
      ...authorParams(author),
    }),
  });
  if (!res.ok) {
    throw new Error(`PUT ${imagePath} failed: HTTP ${res.status} ${JSON.stringify(await ghJson(res))}`);
  }

  return { filename, width, height, bytes: normalized.length };
}
