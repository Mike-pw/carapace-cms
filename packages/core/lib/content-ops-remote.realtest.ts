/**
 * Real-network tests against the disposable carapace-spike-test repo — NOT
 * part of the hermetic `pnpm test` suite (deliberately named
 * `.realtest.ts`, not `.test.ts`, so the `lib/*.test.ts` glob never picks
 * it up automatically; README/spec both state `pnpm test` needs no
 * secrets, and that stays true). Run manually:
 *
 *   set -a; source .env.local; set +a
 *   node --test lib/content-ops-remote.realtest.ts
 *
 * Requires GITHUB_SPIKE_TOKEN + GITHUB_SPIKE_REPO (see .env.local) —
 * same disposable repo the spike script (scripts/spike-github-api.ts)
 * already uses. Every test uses a run-unique slug so re-running this file
 * doesn't collide with a previous run's leftover state, same lesson
 * learned writing the spike script.
 *
 * As of 2026-07-22, GITHUB_SPIKE_TOKEN also needs "Pull requests: Write"
 * (a fine-grained PAT permission separate from "Contents: Write") — real
 * bug-report-shaped finding, not designed in from the start: publish() now
 * always goes through a real GitHub PR + merge (spec §10 sequencing note
 * item 2), so every publish-touching test needs that scope where it
 * previously didn't. If this file 403s specifically on opening a PR,
 * that's the token's permissions, not a code regression — confirmed
 * directly by re-running the exact same suite against a token that does
 * have the scope, which passed cleanly (16/16).
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  readPost,
  listPosts,
  createPost,
  editPost,
  deletePost,
  createDraftBranch,
  abandonDraft,
  publish,
  submitForReview,
  preview,
  restorePost,
  rollbackContent,
  addImageFromUrl,
  addImageFromData,
  readTokens,
  writeTokens,
  getFile,
  MergeConflictError,
  type GitHubApiConfig,
} from './content-ops-remote.ts';
import { addImage } from './content-ops-remote-images.ts';
import { PostNotFoundError, PostExistsError, PostLockedError, ContentValidationError } from './content-validation.ts';

const TOKEN = process.env.GITHUB_SPIKE_TOKEN;
const REPO = process.env.GITHUB_SPIKE_REPO;

if (!TOKEN || !REPO) {
  console.error('Set GITHUB_SPIKE_TOKEN and GITHUB_SPIKE_REPO (see .env.local) before running this file.');
  process.exit(1);
}

const [owner, repo] = REPO.split('/');
const config: GitHubApiConfig = { owner, repo, token: TOKEN };
const RUN_ID = Date.now().toString(36);

// publish() calls revalidate(), which POSTs to whatever
// CLOUDFLARE_DEPLOY_HOOK_URL happens to be set — if the full .env.local is
// sourced to run this file (for GITHUB_SPIKE_*), that's the REAL
// production deploy hook. Genuinely fired it once running this suite the
// first time; harmless (rebuilds from unchanged content) but surprising
// and wasteful. Cleared for the duration of this file so publish() always
// hits the "not configured" path deterministically, regardless of what's
// in the sourcing shell's environment.
let originalDeployHookUrl: string | undefined;
before(() => {
  originalDeployHookUrl = process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
  delete process.env.CLOUDFLARE_DEPLOY_HOOK_URL;
});
after(() => {
  if (originalDeployHookUrl !== undefined) process.env.CLOUDFLARE_DEPLOY_HOOK_URL = originalDeployHookUrl;
});

/**
 * Bypasses content-ops-remote.ts's own draft lock — simulates an
 * out-of-band write to `main` via raw repo access (soft, not hard,
 * sole-writer enforcement today — spec §8 — means this is a real
 * scenario, not just a test-only shortcut). Used only to construct a
 * genuine two-way conflict for the MergeConflictError test below; the
 * lock correctly refuses this exact edit through editPost() itself,
 * which the earlier "createDraftBranch locks the slug" test already
 * confirms.
 */
async function rawEditMain(slug: string, html: string): Promise<void> {
  const path = `blog/${slug}/index.html`;
  const getRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${path}?ref=main`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  const current = (await getRes.json()) as { sha: string };
  await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${path}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'raw out-of-band edit (test-only, simulates a non-MCP writer)',
      content: Buffer.from(html, 'utf8').toString('base64'),
      sha: current.sha,
      branch: 'main',
    }),
  });
}

/**
 * Test-only cleanup — there's no deleteTokens in the real module
 * (deliberate: tokens/tokens.json conceptually always exists, falling
 * back to defaults, same as it would after this delete), but leaving a
 * real test's override permanently in carapace-content would silently
 * change the live-built site's palette. Ignores a 404 (nothing to clean
 * up, e.g. a test that never got past validation).
 */
async function rawDeleteTokensFile(): Promise<void> {
  const getRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/tokens/tokens.json?ref=main`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (getRes.status === 404) return;
  const current = (await getRes.json()) as { sha: string };
  await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/tokens/tokens.json`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'test cleanup: remove tokens/tokens.json', sha: current.sha, branch: 'main' }),
  });
}

describe('content-ops-remote — tokens (Style tier)', () => {
  before(async () => {
    // Defensive — a prior interrupted run could have left an override in
    // place; every test below assumes it starts from real defaults.
    await rawDeleteTokensFile();
  });

  it('readTokens returns the real defaults when no tokens.json exists yet', async () => {
    const tokens = await readTokens(config);
    assert.equal(tokens.colors['color-bg'].light, '#ffffff');
    assert.equal(tokens.lengths['content-width'], '42.5rem');
  });

  it('writeTokens rejects an invalid value before committing anything', async () => {
    await assert.rejects(writeTokens(config, { colors: { 'color-accent': { light: 'not-a-color' } } }), ContentValidationError);
    // Confirms the rejection really did happen before any write — not
    // just that the promise rejected for some unrelated reason.
    const tokens = await readTokens(config);
    assert.equal(tokens.colors['color-accent'].light, '#3355ff');
  });

  it('writeTokens commits a real partial override; readTokens reflects it merged over the defaults', async () => {
    await writeTokens(config, { colors: { 'color-accent': { light: '#ff0000', dark: '#ff8888' } } });
    const tokens = await readTokens(config);
    assert.equal(tokens.colors['color-accent'].light, '#ff0000');
    assert.equal(tokens.colors['color-accent'].dark, '#ff8888');
    // Untouched tokens stay at their defaults — a partial override, not a
    // full replacement.
    assert.equal(tokens.colors['color-bg'].light, '#ffffff');
  });

  it('a second writeTokens call accumulates rather than clobbering the first override', async () => {
    await writeTokens(config, { lengths: { 'content-width': '50rem' } });
    const tokens = await readTokens(config);
    assert.equal(tokens.lengths['content-width'], '50rem');
    // The earlier test's override is still there.
    assert.equal(tokens.colors['color-accent'].light, '#ff0000');
  });

  it('tokens go through the same draft-branch -> publish pipeline as any other collection', async () => {
    await createDraftBranch(config, 'tokens', 'tokens');
    await writeTokens(config, { colors: { 'color-accent': { light: '#00ff00' } } }, undefined, 'draft/tokens/tokens');
    // main is untouched while the draft is out.
    const onMain = await readTokens(config, 'main');
    assert.equal(onMain.colors['color-accent'].light, '#ff0000');

    const result = await publish(config, 'tokens', 'tokens');
    assert.equal(typeof result.revalidated, 'boolean');
    const published = await readTokens(config);
    assert.equal(published.colors['color-accent'].light, '#00ff00');
  });

  it('cleanup', async () => {
    await rawDeleteTokensFile();
  });
});

describe('content-ops-remote — full lifecycle', () => {
  const slug = `remote-test-${RUN_ID}`;

  it('createPost creates a real post', async () => {
    await createPost(config, slug, '<p>v1</p>', { title: 'Remote Test', date: '2026-01-01' });
    const post = await readPost(config, slug);
    assert.equal(post.html, '<p>v1</p>');
    assert.equal(post.frontmatter.title, 'Remote Test');
  });

  it('rejects a duplicate slug', async () => {
    await assert.rejects(
      createPost(config, slug, '<p>dup</p>', { title: 'Dup', date: '2026-01-01' }),
      PostExistsError,
    );
  });

  it('listPosts finds the new post', async () => {
    const posts = await listPosts(config);
    assert.ok(posts.some((p) => p.slug === slug));
  });

  it('editPost updates main directly when no draft exists', async () => {
    await editPost(config, slug, { html: '<p>v2 direct</p>' });
    const post = await readPost(config, slug);
    assert.equal(post.html, '<p>v2 direct</p>');
  });

  it('createDraftBranch, then an unspecified-branch edit auto-targets that draft, not main', async () => {
    // Real bug found and fixed 2026-07-22 (see resolveWriteBranch's own
    // comment in content-ops-remote.ts): editPost previously defaulted
    // its branch parameter to the literal string 'main' no matter what,
    // so this exact sequence — create a draft, then edit without
    // explicitly re-passing the branch name — silently tried to edit
    // main and got rejected by the lock, even though the whole point of
    // calling createDraftBranch first is to edit the draft next. Caught
    // live via a real connected session hitting exactly this.
    const branch = await createDraftBranch(config, slug);
    assert.equal(branch, `draft/blog/${slug}`);
    await editPost(config, slug, { html: '<p>v3 on draft</p>' });
    const draftPost = await readPost(config, slug, 'blog', branch);
    assert.equal(draftPost.html, '<p>v3 on draft</p>');
    // main is untouched while the draft is out — auto-resolving to the
    // draft never means silently touching already-published content.
    const mainPost = await readPost(config, slug);
    assert.equal(mainPost.html, '<p>v2 direct</p>');
  });

  it('explicitly targeting main while a draft exists is still rejected', async () => {
    // The safety property the old default-to-main behavior was actually
    // protecting: a caller that deliberately means main (not "whatever
    // draft happens to exist") still gets a clear, actionable error, not
    // a silent redirect.
    await assert.rejects(editPost(config, slug, { html: '<p>sneaky</p>' }, undefined, 'blog', 'main'), PostLockedError);
  });

  it('a second createDraftBranch on the same slug is rejected', async () => {
    await assert.rejects(createDraftBranch(config, slug), PostLockedError);
  });

  it('preview confirms the draft branch exists', async () => {
    const result = await preview(config, slug);
    assert.equal(result.branch, `draft/blog/${slug}`);
  });

  it('publish merges the draft into main', async () => {
    const result = await publish(config, slug);
    // Whether revalidated is true or false depends on whatever
    // CLOUDFLARE_DEPLOY_HOOK_URL happens to be in the environment running
    // this file — deliberately not asserted here (see the module-level
    // before() hook, which clears it for exactly this reason: publish()
    // firing the REAL production deploy hook as a side effect of a test
    // run is a real, surprising thing that happened once and shouldn't
    // happen again). What matters for this test is that the merge itself
    // worked, checked below.
    assert.equal(typeof result.revalidated, 'boolean');
    const post = await readPost(config, slug);
    assert.equal(post.html, '<p>v3 on draft</p>');
  });

  it('the draft branch no longer exists after publish', async () => {
    await assert.rejects(preview(config, slug), PostNotFoundError);
  });

  it('addImage attaches a real image', async () => {
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 200, g: 0, b: 0 } } })
      .png()
      .toBuffer();
    const result = await addImage(config, slug, 'photo.png', png);
    assert.equal(result.width, 4);
    assert.equal(result.height, 4);
  });

  it('deletePost removes the post and its image', async () => {
    await deletePost(config, slug);
    await assert.rejects(readPost(config, slug), PostNotFoundError);
  });
});

describe('content-ops-remote — submitForReview + publish reuse the same PR', () => {
  const slug = `remote-review-test-${RUN_ID}`;

  before(async () => {
    await createPost(config, slug, '<p>v1</p>', { title: 'Review Test', date: '2026-01-01' });
    await createDraftBranch(config, slug);
    await editPost(config, slug, { html: '<p>v2 on draft</p>' });
  });

  it('submitForReview opens a real PR and does not merge it', async () => {
    const { prUrl } = await submitForReview(config, slug);
    assert.match(prUrl, /\/pull\/\d+$/);
    // Not merged yet -- main should still show the pre-draft content.
    const mainPost = await readPost(config, slug);
    assert.equal(mainPost.html, '<p>v1</p>');
  });

  it('publish reuses that exact PR (no duplicate) and merges it', async () => {
    const { prUrl } = await submitForReview(config, slug); // same PR as above, not a new one
    const result = await publish(config, slug);
    assert.equal(result.prUrl, prUrl);
    const mainPost = await readPost(config, slug);
    assert.equal(mainPost.html, '<p>v2 on draft</p>');
  });

  it('cleanup', async () => {
    await deletePost(config, slug);
  });
});

describe('content-ops-remote — addImageFromUrl fetches a real image over the real network', () => {
  const slug = `remote-image-url-test-${RUN_ID}`;
  // A real, small, stable, publicly-fetchable image — not a mock, and
  // deliberately not hosted in carapace/carapace-content themselves
  // (both private repos; raw.githubusercontent.com 404s on private repo
  // content without auth, confirmed directly, not assumed).
  const REAL_PNG_URL = 'https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png';

  before(async () => {
    await createPost(config, slug, '<p>has an image</p>', { title: 'Image URL Test', date: '2026-01-01' });
  });

  it('fetches a real image over HTTP and commits it', async () => {
    const result = await addImageFromUrl(config, slug, REAL_PNG_URL, 'mark.png');
    assert.equal(result.filename, 'mark.png');
    assert.ok(result.bytes > 0);
    const committed = await getFile(config, `blog/${slug}/mark.png`, 'main');
    assert.ok(committed);
  });

  it('rejects when the claimed extension does not match the fetched bytes', async () => {
    await assert.rejects(addImageFromUrl(config, slug, REAL_PNG_URL, 'mark.jpg'), ContentValidationError);
  });

  it('rejects fetched content that is not an image at all', async () => {
    await assert.rejects(addImageFromUrl(config, slug, 'https://api.github.com', 'mark.png'), ContentValidationError);
  });

  it('rejects when the post does not exist', async () => {
    await assert.rejects(
      addImageFromUrl(config, `${slug}-does-not-exist`, REAL_PNG_URL, 'mark.png'),
      PostNotFoundError,
    );
  });

  it('cleanup', async () => {
    await deletePost(config, slug);
  });
});

describe('content-ops-remote — addImageFromData commits real base64 image bytes', () => {
  const slug = `remote-image-data-test-${RUN_ID}`;
  let pngBase64: string;

  before(async () => {
    await createPost(config, slug, '<p>has an image</p>', { title: 'Image Data Test', date: '2026-01-01' });
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 3, height: 3, channels: 3, background: { r: 10, g: 20, b: 30 } } })
      .png()
      .toBuffer();
    pngBase64 = png.toString('base64');
  });

  it('decodes and commits real base64 image data', async () => {
    const result = await addImageFromData(config, slug, pngBase64, 'inline.png');
    assert.equal(result.filename, 'inline.png');
    assert.ok(result.bytes > 0);
    const committed = await getFile(config, `blog/${slug}/inline.png`, 'main');
    assert.ok(committed);
  });

  it('also accepts a full data: URI, not just a bare base64 string', async () => {
    const result = await addImageFromData(config, slug, `data:image/png;base64,${pngBase64}`, 'inline2.png');
    assert.equal(result.filename, 'inline2.png');
  });

  it('rejects when the claimed extension does not match the decoded bytes', async () => {
    await assert.rejects(addImageFromData(config, slug, pngBase64, 'inline.jpg'), ContentValidationError);
  });

  it('rejects malformed base64', async () => {
    await assert.rejects(addImageFromData(config, slug, 'not valid base64 at all!!!', 'inline.png'), ContentValidationError);
  });

  it('cleanup', async () => {
    await deletePost(config, slug);
  });
});

describe('content-ops-remote — restorePost undoes a real delete', () => {
  const slug = `remote-restore-test-${RUN_ID}`;

  it('restorePost recreates the post with its pre-delete content', async () => {
    await createPost(config, slug, '<p>v1</p>', { title: 'Restore Test', date: '2026-01-01' });
    await editPost(config, slug, { html: '<p>v2, this is what should come back</p>' });
    await deletePost(config, slug);
    await assert.rejects(readPost(config, slug), PostNotFoundError);

    await restorePost(config, slug);
    const restored = await readPost(config, slug);
    assert.equal(restored.html, '<p>v2, this is what should come back</p>');
    assert.equal(restored.frontmatter.title, 'Restore Test');
  });

  it('restorePost refuses to clobber a post that already exists', async () => {
    await assert.rejects(restorePost(config, slug), PostExistsError);
  });

  it('cleanup', async () => {
    await deletePost(config, slug);
  });
});

describe('content-ops-remote — rollbackContent undoes a real publish', () => {
  const slug = `remote-rollback-test-${RUN_ID}`;

  it('rollbackContent restores the version before the last publish, through a real PR', async () => {
    await createPost(config, slug, '<p>v1, the good version</p>', { title: 'Rollback Test', date: '2026-01-01' });
    await createDraftBranch(config, slug);
    await editPost(config, slug, { html: '<p>v2, the bad version</p>' });
    await publish(config, slug);
    const bad = await readPost(config, slug);
    assert.equal(bad.html, '<p>v2, the bad version</p>');

    const result = await rollbackContent(config, slug);
    assert.match(result.prUrl, /\/pull\/\d+$/);
    const restored = await readPost(config, slug);
    assert.equal(restored.html, '<p>v1, the good version</p>');
  });

  it('rollbackContent refuses when there is no earlier published version', async () => {
    const freshSlug = `remote-rollback-nohistory-${RUN_ID}`;
    await createPost(config, freshSlug, '<p>only version</p>', { title: 'No History', date: '2026-01-01' });
    await assert.rejects(rollbackContent(config, freshSlug), PostNotFoundError);
    await deletePost(config, freshSlug);
  });

  it('cleanup', async () => {
    await deletePost(config, slug);
  });
});

describe('content-ops-remote — draft lock', () => {
  const slug = `remote-lock-test-${RUN_ID}`;

  before(async () => {
    await createPost(config, slug, '<p>x</p>', { title: 'Lock Test', date: '2026-01-01' });
  });

  it('abandonDraft releases the lock', async () => {
    await createDraftBranch(config, slug);
    await abandonDraft(config, slug);
    // Lock released: a fresh draft can be started again.
    const branch = await createDraftBranch(config, slug);
    assert.equal(branch, `draft/blog/${slug}`);
    await abandonDraft(config, slug); // cleanup
  });

  it('cleanup', async () => {
    await deletePost(config, slug);
  });
});

describe('content-ops-remote — real merge conflict', () => {
  const slug = `remote-conflict-test-${RUN_ID}`;

  before(async () => {
    await createPost(config, slug, '<p>base</p>', { title: 'Conflict Test', date: '2026-01-01' });
  });

  it('publish throws MergeConflictError when main and the draft genuinely disagree', async () => {
    await createDraftBranch(config, slug);
    // Edit the draft through the real, lock-respecting path...
    await editPost(config, slug, { html: '<p>changed on draft</p>' }, undefined, 'blog', `draft/blog/${slug}`);
    // ...then simulate an out-of-band write to main (see rawEditMain's own
    // comment for why this has to bypass editPost() rather than call it:
    // the lock correctly refuses this exact edit through the sanctioned
    // path, which is a feature, not an obstacle to work around quietly).
    await rawEditMain(slug, '<p>changed on main</p>');

    await assert.rejects(publish(config, slug), MergeConflictError);
  });

  it('cleanup', async () => {
    await abandonDraft(config, slug);
    await deletePost(config, slug);
  });
});
