/**
 * Spec item 19, step 1: "Two repos need to exist and be wired together."
 * Generates a new content repo and a new app repo from Carapace's own
 * template repos (`POST /repos/{owner}/{repo}/generate` — the same API
 * Vercel's own "Deploy" button uses under the hood, not bespoke), then
 * writes the new content repo's identity into the new app repo's three
 * `wrangler.toml` files via the Contents API, so the generated instance
 * points at its own content repo, never Carapace's.
 *
 * Ordering matters and is deliberate (spec item 19's own note): the
 * content repo is generated first, and always before the GitHub App
 * install step that comes later in the full flow — GitHub gives no way
 * to pre-select a repo on that install page, so the target repo needs to
 * already exist and be findable by then.
 *
 * Out of scope here, on purpose (later steps in the same flow, not this
 * one): the per-adopter GitHub App, the OAuth App, Cloudflare
 * provisioning, and the Pages-side `CONTENT_REPO` build env var (a
 * Cloudflare API call, not a file in the repo).
 *
 * Requires a token with real repo-creation rights under the target
 * owner. Confirmed live, not assumed: a fine-grained PAT scoped to
 * *existing* repos (this project's own MCP_PUSH_TOKEN) structurally
 * cannot do this — a real 403 attempting exactly this call with that
 * token, the same class of gap as the earlier `is_template` PATCH. The
 * real hosted install flow (spec item 19's `carapace-app`) gets this the
 * correct way, via per-adopter OAuth `repo` scope at sign-in; for local/
 * manual use, a classic PAT with `repo` scope works — live-verified
 * 2026-07-22, generated a real content+app repo pair and confirmed both
 * populated correctly and wired together.
 *
 * `repo` scope is NOT enough to clean up a test run, worth knowing before
 * reaching for this again: deleting a repo needs the separate
 * `delete_repo` scope, which `repo` doesn't include — confirmed live via
 * a real 403 ("Must have admin rights to Repository") even though `repo`
 * was sufficient to create, read, and write the same repo seconds
 * earlier. GitHub deliberately splits these two rights, presumably
 * because delete is destructive and creation isn't.
 *
 * Naming is enforced, not asked for twice (2026-07-23) — an adopter picks
 * one project name, and everything else is a fixed convention built from
 * it: the app repo is `<project-name>`, the content repo is
 * `<project-name>-content`. One input instead of two means the rest of
 * the flow can always predict both repo names from that single project
 * name, rather than tracking two independently-chosen strings through
 * every later step.
 *
 * Usage:
 *   GITHUB_GENERATE_TOKEN=ghp_... node scripts/generate-adopter-repos.ts \
 *     --owner some-github-username --project-name my-blog [--private]
 */

const API = 'https://api.github.com';
const TEMPLATE_OWNER = 'Mike-pw';
const CONTENT_TEMPLATE = 'carapace-content-starter';
const APP_TEMPLATE = 'carapace';

// Every wrangler.toml in the app repo carrying its own copy of
// CONTENT_REPO_OWNER/CONTENT_REPO_NAME — one per Worker, spec §10 item 17
// onward. Kept as a plain list here rather than discovered by scanning,
// since a template file renamed or a new Worker added without updating
// this list is exactly the kind of silent drift worth a loud, explicit
// failure instead (see updateContentRepoVars's own check below).
const WRANGLER_TOML_PATHS = ['wrangler.toml', 'workers/scheduler/wrangler.toml', 'workers/mcp-remote/wrangler.toml'];

interface GeneratedRepo {
  fullName: string;
  owner: string;
  name: string;
  defaultBranch: string;
}

async function gh(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'carapace-generate-adopter-repos',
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
 * files in it. Polls a real file (rather than a fixed sleep) so this
 * only waits as long as GitHub actually needs, not a guessed constant.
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
    const ownerPattern = /CONTENT_REPO_OWNER = ".*"/;
    const namePattern = /CONTENT_REPO_NAME = ".*"/;
    if (!ownerPattern.test(original) || !namePattern.test(original)) {
      throw new Error(`${path}: CONTENT_REPO_OWNER/CONTENT_REPO_NAME pattern not found — has the template file's shape changed?`);
    }
    const updated = original
      .replace(ownerPattern, `CONTENT_REPO_OWNER = "${contentRepo.owner}"`)
      .replace(namePattern, `CONTENT_REPO_NAME = "${contentRepo.name}"`);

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
    console.log(`  updated ${path}`);
  }
}

function parseArgs(argv: string[]): { owner: string; projectName: string; isPrivate: boolean } {
  const flags: Record<string, string> = {};
  let isPrivate = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--private') {
      isPrivate = true;
      continue;
    }
    if (argv[i].startsWith('--')) {
      flags[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  const { owner, 'project-name': projectName } = flags;
  if (!owner || !projectName) {
    console.error('Usage: GITHUB_GENERATE_TOKEN=... node scripts/generate-adopter-repos.ts --owner <owner> --project-name <name> [--private]');
    process.exit(1);
  }
  return { owner, projectName, isPrivate };
}

async function main(): Promise<void> {
  const token = process.env.GITHUB_GENERATE_TOKEN;
  if (!token) {
    console.error(
      'GITHUB_GENERATE_TOKEN is required — a classic PAT with `repo` scope (fine-grained PATs cannot create repos; see this file\'s own header comment for why).',
    );
    process.exit(1);
  }
  const { owner, projectName, isPrivate } = parseArgs(process.argv.slice(2));
  const contentRepoName = `${projectName}-content`;
  const appRepoName = projectName;

  console.log(`Generating content repo ${owner}/${contentRepoName} from ${TEMPLATE_OWNER}/${CONTENT_TEMPLATE}...`);
  const contentRepo = await generateFromTemplate(token, TEMPLATE_OWNER, CONTENT_TEMPLATE, owner, contentRepoName, isPrivate);
  console.log(`  created ${contentRepo.fullName}`);

  console.log(`Generating app repo ${owner}/${appRepoName} from ${TEMPLATE_OWNER}/${APP_TEMPLATE}...`);
  const appRepo = await generateFromTemplate(token, TEMPLATE_OWNER, APP_TEMPLATE, owner, appRepoName, isPrivate);
  console.log(`  created ${appRepo.fullName}`);

  console.log('Waiting for the generated app repo to be ready...');
  await waitUntilReady(token, appRepo.owner, appRepo.name, WRANGLER_TOML_PATHS[0]);

  console.log("Wiring the app repo's config to the generated content repo...");
  await updateContentRepoVars(token, appRepo, contentRepo);

  console.log(`\nDone.\n  Content: https://github.com/${contentRepo.fullName}\n  App:     https://github.com/${appRepo.fullName}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
