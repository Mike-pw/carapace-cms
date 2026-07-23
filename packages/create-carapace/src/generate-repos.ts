/**
 * Ported from carapace's own scripts/generate-adopter-repos.ts (spec item
 * 19 step 1, live-verified there 2026-07-22) — same logic, reshaped into
 * a plain importable function instead of its own CLI entry point, since
 * `bin.ts` here sequences this alongside the App-creation and Cloudflare
 * steps in one continuous run rather than three separate script
 * invocations. Behavior is unchanged; only `main()`'s env/argv reading
 * and `process.exit` calls are gone, replaced by explicit parameters and
 * thrown errors `bin.ts` catches itself.
 *
 * Generates a content repo and an app repo from Carapace's own template
 * repos (`POST /repos/{owner}/{repo}/generate`), then writes the new
 * content repo's identity into the new app repo's three `wrangler.toml`
 * files via the Contents API. Naming is enforced, not asked for twice:
 * the app repo is `<projectName>`, the content repo is
 * `<projectName>-content`.
 */

const API = 'https://api.github.com';
const TEMPLATE_OWNER = 'Mike-pw';
const CONTENT_TEMPLATE = 'carapace-content';
const APP_TEMPLATE = 'carapace';

// Every wrangler.toml in the app repo carrying its own copy of
// CONTENT_REPO_OWNER/CONTENT_REPO_NAME — one per Worker. A template file
// renamed or a new Worker added without updating this list should fail
// loudly (see updateContentRepoVars's own check below), not silently.
const WRANGLER_TOML_PATHS = ['wrangler.toml', 'workers/scheduler/wrangler.toml', 'workers/mcp-remote/wrangler.toml'];

export interface GeneratedRepo {
  fullName: string;
  owner: string;
  name: string;
  defaultBranch: string;
}

export interface GeneratedRepoPair {
  contentRepo: GeneratedRepo;
  appRepo: GeneratedRepo;
}

async function gh(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'create-carapace',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
}

async function generateFromTemplate(
  token: string,
  templateOwner: string,
  templateRepo: string,
  newOwner: string,
  newName: string,
  isPrivate: boolean,
): Promise<GeneratedRepo> {
  const res = await gh(token, `/repos/${templateOwner}/${templateRepo}/generate`, {
    method: 'POST',
    body: JSON.stringify({ owner: newOwner, name: newName, private: isPrivate, include_all_branches: false }),
  });
  if (!res.ok) {
    throw new Error(
      `generate ${templateOwner}/${templateRepo} -> ${newOwner}/${newName} failed: HTTP ${res.status} ${JSON.stringify(await res.json().catch(() => ({})))}`,
    );
  }
  const body = (await res.json()) as { full_name: string; owner: { login: string }; name: string; default_branch: string };
  return { fullName: body.full_name, owner: body.owner.login, name: body.name, defaultBranch: body.default_branch };
}

/**
 * GitHub populates a generated repo's contents asynchronously — the
 * `generate` call can return before the default branch actually has
 * files in it. Polls a real file rather than a fixed sleep, so this only
 * waits as long as GitHub actually needs.
 */
async function waitUntilReady(token: string, owner: string, name: string, probePath: string, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await gh(token, `/repos/${owner}/${name}/contents/${probePath}`);
    if (res.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`timed out waiting for ${owner}/${name} to be ready (checked ${probePath})`);
}

async function updateContentRepoVars(token: string, appRepo: GeneratedRepo, contentRepo: GeneratedRepo): Promise<void> {
  for (const path of WRANGLER_TOML_PATHS) {
    const getRes = await gh(token, `/repos/${appRepo.owner}/${appRepo.name}/contents/${path}?ref=${appRepo.defaultBranch}`);
    if (!getRes.ok) {
      throw new Error(`fetching ${path} from the generated app repo failed: HTTP ${getRes.status}`);
    }
    const file = (await getRes.json()) as { content: string; sha: string };
    const original = Buffer.from(file.content, 'base64').toString('utf8');
    const updated = original
      .replace(/CONTENT_REPO_OWNER = ".*"/, `CONTENT_REPO_OWNER = "${contentRepo.owner}"`)
      .replace(/CONTENT_REPO_NAME = ".*"/, `CONTENT_REPO_NAME = "${contentRepo.name}"`);
    if (updated === original) {
      throw new Error(`${path}: CONTENT_REPO_OWNER/CONTENT_REPO_NAME pattern not found — has the template file's shape changed?`);
    }

    const putRes = await gh(token, `/repos/${appRepo.owner}/${appRepo.name}/contents/${path}`, {
      method: 'PUT',
      body: JSON.stringify({
        message: `Point at generated content repo ${contentRepo.fullName}`,
        content: Buffer.from(updated, 'utf8').toString('base64'),
        sha: file.sha,
        branch: appRepo.defaultBranch,
      }),
    });
    if (!putRes.ok) {
      throw new Error(`updating ${path} failed: HTTP ${putRes.status} ${JSON.stringify(await putRes.json().catch(() => ({})))}`);
    }
  }
}

export async function generateAdopterRepos(
  token: string,
  owner: string,
  projectName: string,
  isPrivate: boolean,
  onProgress: (message: string) => void = () => {},
): Promise<GeneratedRepoPair> {
  const contentRepoName = `${projectName}-content`;
  const appRepoName = projectName;

  onProgress(`Generating content repo ${owner}/${contentRepoName}...`);
  const contentRepo = await generateFromTemplate(token, TEMPLATE_OWNER, CONTENT_TEMPLATE, owner, contentRepoName, isPrivate);

  onProgress(`Generating app repo ${owner}/${appRepoName}...`);
  const appRepo = await generateFromTemplate(token, TEMPLATE_OWNER, APP_TEMPLATE, owner, appRepoName, isPrivate);

  onProgress('Waiting for the generated app repo to be ready...');
  await waitUntilReady(token, appRepo.owner, appRepo.name, WRANGLER_TOML_PATHS[0]);

  onProgress("Wiring the app repo's config to the generated content repo...");
  await updateContentRepoVars(token, appRepo, contentRepo);

  return { contentRepo, appRepo };
}
