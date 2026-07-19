/**
 * Spec §10 Phase 2 item 7: "a post dated tomorrow 9am is live tomorrow
 * 9am with no human action." lib/posts.ts hides future-dated entries from
 * production the same way it hides drafts — but a static site only
 * reflects that check at the moment it was last built, so something has
 * to notice when a previously-future date arrives and trigger a rebuild.
 *
 * Two already-proven primitives, no new state store: "last checked" comes
 * from Cloudflare's own deployment history (the same API call
 * lib/content-ops.ts::deployStatus() already makes — duplicated here in
 * miniature rather than imported, same "keep this Worker's dependency
 * surface minimal" reasoning as workers/preview/content.ts not importing
 * lib/content-ops-remote.ts wholesale), and "which posts exist" comes from
 * the same GitHub Contents API pattern workers/preview/content.ts already
 * established. If anything's newly due since the last real deployment,
 * this fires the same CLOUDFLARE_DEPLOY_HOOK_URL that revalidate()/
 * publish() already use — no new trigger mechanism, just a new caller.
 */

export interface DeployCheckConfig {
  githubToken: string;
  repoOwner: string;
  repoName: string;
  cloudflareApiToken: string;
  cloudflareAccountId: string;
  cloudflarePagesProject: string;
  deployHookUrl: string;
}

export interface PostDate {
  slug: string;
  date: string;
  draft?: boolean;
}

const GITHUB_API = 'https://api.github.com';

async function gh(config: DeployCheckConfig, path: string): Promise<Response> {
  return fetch(`${GITHUB_API}/repos/${config.repoOwner}/${config.repoName}${path}`, {
    headers: {
      Authorization: `Bearer ${config.githubToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      // Hard-required by GitHub's API, not just documentation caution —
      // confirmed directly building workers/preview/content.ts.
      'User-Agent': 'carapace-scheduler-worker',
    },
  });
}

function b64decodeText(base64: string): string {
  const binary = atob(base64.replace(/\n/g, ''));
  return new TextDecoder('utf-8').decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** Lists every blog post's date/draft status — one call to list blog/'s subdirectories, one more per entry for its index.json. Bounded and small at this project's own stated scale ceiling (a dozen deliberate authors, not hundreds) — nowhere near GitHub's 5,000/hr limit even checked hourly. */
export async function listBlogPostDates(config: DeployCheckConfig): Promise<PostDate[]> {
  const dirRes = await gh(config, '/contents/blog?ref=main');
  if (!dirRes.ok) {
    throw new Error(`GitHub API error listing blog/: HTTP ${dirRes.status} ${await dirRes.text()}`);
  }
  const entries = (await dirRes.json()) as Array<{ name: string; type: string }>;
  const slugs = entries.filter((e) => e.type === 'dir').map((e) => e.name);

  return Promise.all(
    slugs.map(async (slug) => {
      const res = await gh(config, `/contents/blog/${slug}/index.json?ref=main`);
      if (!res.ok) {
        throw new Error(`GitHub API error fetching blog/${slug}/index.json: HTTP ${res.status}`);
      }
      const body = (await res.json()) as { content: string };
      const frontmatter = JSON.parse(b64decodeText(body.content)) as { date: string; draft?: boolean };
      return { slug, date: frontmatter.date, draft: frontmatter.draft };
    }),
  );
}

/** Same Cloudflare Pages deployments API lib/content-ops.ts::deployStatus() already calls — the latest deployment's own timestamp is the authoritative answer to "when did production last actually rebuild," so nothing here needs a separate state store. */
export async function getLatestDeploymentTime(config: DeployCheckConfig): Promise<Date> {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${config.cloudflareAccountId}/pages/projects/${config.cloudflarePagesProject}/deployments?per_page=1`,
    { headers: { Authorization: `Bearer ${config.cloudflareApiToken}` } },
  );
  if (!res.ok) {
    throw new Error(`Cloudflare API error: HTTP ${res.status} ${await res.text()}`);
  }
  const body = (await res.json()) as { result: Array<{ created_on: string }> };
  const deployment = body.result[0];
  if (!deployment) throw new Error('No deployments found — nothing to compare against');
  return new Date(deployment.created_on);
}

/** Pure — a non-draft post whose date falls in (since, now]. Deliberately the exact boundary lib/posts.ts::isFutureDated uses (strictly in the past relative to "now"), so this Worker's notion of "due" never disagrees with what the next build would actually render. */
export function findNewlyDuePost(posts: PostDate[], since: Date, now: Date): string | null {
  const due = posts.find((p) => {
    if (p.draft) return false;
    const postDate = new Date(p.date).getTime();
    return postDate > since.getTime() && postDate <= now.getTime();
  });
  return due?.slug ?? null;
}

export interface CheckResult {
  triggered: boolean;
  reason: string;
}

export async function checkAndTriggerPublish(config: DeployCheckConfig): Promise<CheckResult> {
  const [posts, lastDeploy] = await Promise.all([listBlogPostDates(config), getLatestDeploymentTime(config)]);
  const due = findNewlyDuePost(posts, lastDeploy, new Date());

  if (!due) {
    return { triggered: false, reason: 'nothing newly due since the last deployment' };
  }

  const res = await fetch(config.deployHookUrl, { method: 'POST' });
  if (!res.ok) {
    throw new Error(`Deploy hook responded with ${res.status} ${res.statusText}`);
  }
  return { triggered: true, reason: `"${due}" became due` };
}
