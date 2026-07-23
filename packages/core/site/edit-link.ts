/**
 * Parses CONTENT_REPO (a GitHub HTTPS URL, e.g. "https://github.com/owner/repo",
 * possibly with a token embedded by scripts/pull-content.mjs for the Pages
 * build) into an owner/repo pair for GitHub's own edit-in-place URL. Returns
 * undefined for a local path (the plain local dev default) — there's
 * nothing to link to until content lives on GitHub.
 */
function contentRepoOwnerAndName(): { owner: string; repo: string } | undefined {
  // `process` itself is undefined in a Cloudflare Worker without the
  // nodejs_compat flag (confirmed directly — see site/config.ts's env()
  // helper for the same guard and why). docs.ts calls editUrl()
  // unconditionally, so workers/preview/index.ts needs this to degrade to
  // "no edit link" rather than crash the whole render.
  const raw = typeof process === 'undefined' ? undefined : process.env.CONTENT_REPO;
  if (!raw) return undefined;
  const match = raw.match(/github\.com[:/]([^/@]+)\/([^/.]+)(?:\.git)?$/);
  if (!match) return undefined;
  return { owner: match[1], repo: match[2] };
}

/**
 * A per-page "Suggest an edit" link riding GitHub's own fork+PR UI entirely
 * — no new backend, no new credential. Only useful today for someone with
 * access to the content repo, which is private; making that work for random
 * public readers needs a repo-visibility decision that's a separate, real
 * call, not made here (same treatment as the open giscus/comments question).
 */
export function editUrl(collection: string, slug: string): string | undefined {
  const repo = contentRepoOwnerAndName();
  if (!repo) return undefined;
  return `https://github.com/${repo.owner}/${repo.repo}/edit/main/${collection}/${slug}/index.html`;
}
