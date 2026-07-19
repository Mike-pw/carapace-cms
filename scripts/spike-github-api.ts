/**
 * EXPLORATORY — not production code, not wired into anything. Validates
 * whether GitHub's REST API (Contents + Merges + Git refs) supports the
 * operations lib/content-ops.ts needs, before committing to a full
 * GitHub-API-backed rewrite for the remote/Worker-hosted MCP server
 * (spec Phase 4). See carapace-spec.md §12 for the questions this answers
 * and the plan file this came from.
 *
 * Runs ONLY against a disposable throwaway repo — never carapace or
 * carapace-content. Requires:
 *   GITHUB_SPIKE_TOKEN   fine-grained PAT, Contents: Read and write,
 *                        scoped to just the throwaway repo
 *   GITHUB_SPIKE_REPO    "owner/repo" of that throwaway repo
 *
 * Usage: GITHUB_SPIKE_TOKEN=... GITHUB_SPIKE_REPO=owner/repo node scripts/spike-github-api.ts
 */

const TOKEN = process.env.GITHUB_SPIKE_TOKEN;
const REPO = process.env.GITHUB_SPIKE_REPO;

if (!TOKEN || !REPO) {
  console.error('Usage: GITHUB_SPIKE_TOKEN=... GITHUB_SPIKE_REPO=owner/repo node scripts/spike-github-api.ts');
  process.exit(1);
}

const API = 'https://api.github.com';
// Unique per run so re-running against the same disposable repo (e.g. to
// add/iterate on a step) doesn't collide with a previous run's leftover
// files/branches — this script is meant to be re-run, not one-shot.
const RUN_ID = Date.now().toString(36);
const SLUG = `spike-post-${RUN_ID}`;
const BRANCH = `draft/blog/${SLUG}`;
const HTML_PATH = `blog/${SLUG}/index.html`;
const JSON_PATH = `blog/${SLUG}/index.json`;

interface StepResult {
  step: string;
  ok: boolean;
  note: string;
}
const results: StepResult[] = [];

function record(step: string, ok: boolean, note: string): void {
  results.push({ step, ok, note });
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${step} — ${note}`);
}

async function gh(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
}

function b64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}

async function main() {
  // --- 1. Create ---
  const createRes = await gh(`/repos/${REPO}/contents/${HTML_PATH}`, {
    method: 'PUT',
    body: JSON.stringify({ message: 'spike: create post', content: b64('<p>spike</p>'), branch: 'main' }),
  });
  const createBody = await createRes.json();
  if (!createRes.ok) {
    record('1. create', false, `HTTP ${createRes.status}: ${JSON.stringify(createBody)}`);
    return report();
  }
  const fileSha = createBody.content?.sha;
  const commitSha = createBody.commit?.sha;
  record('1. create', true, `file sha=${fileSha}, commit sha=${commitSha}`);

  const createJsonRes = await gh(`/repos/${REPO}/contents/${JSON_PATH}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'spike: create post json',
      content: b64(JSON.stringify({ title: 'Spike', date: '2026-07-17' })),
      branch: 'main',
    }),
  });
  if (!createJsonRes.ok) {
    record('1b. create json', false, `HTTP ${createJsonRes.status}`);
    return report();
  }
  record('1b. create json', true, 'ok');

  // --- 2. Branch ---
  const mainRefRes = await gh(`/repos/${REPO}/git/ref/heads/main`);
  const mainRef = await mainRefRes.json();
  const mainSha = mainRef.object?.sha;

  const branchRes = await gh(`/repos/${REPO}/git/refs`, {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha: mainSha }),
  });
  const branchBody = await branchRes.json();
  if (!branchRes.ok) {
    record('2. branch', false, `HTTP ${branchRes.status}: ${JSON.stringify(branchBody)}`);
    return report();
  }
  record('2. branch', true, `created ${BRANCH} at ${mainSha}`);

  // --- 3. Edit on the branch, using the current file SHA ---
  const editRes = await gh(`/repos/${REPO}/contents/${HTML_PATH}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'spike: edit on branch',
      content: b64('<p>spike edited</p>'),
      sha: fileSha,
      branch: BRANCH,
    }),
  });
  const editBody = await editRes.json();
  if (!editRes.ok) {
    record('3. edit-with-correct-sha', false, `HTTP ${editRes.status}: ${JSON.stringify(editBody)}`);
    return report();
  }
  const newFileSha = editBody.content?.sha;
  record('3. edit-with-correct-sha', true, `accepted, new sha=${newFileSha}`);

  // --- 4. Conflict behavior: edit again with the STALE (pre-edit) sha ---
  const staleEditRes = await gh(`/repos/${REPO}/contents/${HTML_PATH}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'spike: should-fail stale edit',
      content: b64('<p>this should not land</p>'),
      sha: fileSha, // deliberately stale — newFileSha is the real current one
      branch: BRANCH,
    }),
  });
  if (staleEditRes.ok) {
    record('4. stale-sha-rejected', false, 'STALE EDIT WAS ACCEPTED — no real CAS guarantee, re-think the no-lock design');
  } else {
    record('4. stale-sha-rejected', true, `correctly rejected, HTTP ${staleEditRes.status}`);
  }

  // --- 5. Publish (merge) ---
  const mergeRes = await gh(`/repos/${REPO}/merges`, {
    method: 'POST',
    body: JSON.stringify({ base: 'main', head: BRANCH, commit_message: 'spike: publish' }),
  });
  const mergeBody = await mergeRes.json();
  if (!mergeRes.ok) {
    record('5. merge', false, `HTTP ${mergeRes.status}: ${JSON.stringify(mergeBody)}`);
  } else {
    record('5. merge', true, `merge commit sha=${mergeBody.sha}, message="${mergeBody.commit?.message}"`);
  }

  // --- 6. Delete branch ---
  const deleteBranchRes = await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: 'DELETE' });
  record('6. delete-branch', deleteBranchRes.ok, `HTTP ${deleteBranchRes.status}`);

  // --- 7. Read ---
  const readRes = await gh(`/repos/${REPO}/contents/${HTML_PATH}`);
  const readBody = await readRes.json();
  if (!readRes.ok) {
    record('7. read', false, `HTTP ${readRes.status}`);
  } else {
    const decoded = Buffer.from(readBody.content, 'base64').toString('utf8');
    record('7. read', true, `decoded content: "${decoded.trim()}"`);
  }

  // --- 8. A REAL conflict: both main and a draft branch edit the same file
  // differently, then attempt to merge. Step 5 above was a clean merge (the
  // draft was strictly ahead) — this is the actually-risky case: what does
  // the Merges API return/do when it can't auto-resolve?
  const conflictPath = `blog/${SLUG}-conflict/index.html`;
  const createConflictRes = await gh(`/repos/${REPO}/contents/${conflictPath}`, {
    method: 'PUT',
    body: JSON.stringify({ message: 'spike: create conflict-test post', content: b64('<p>base</p>'), branch: 'main' }),
  });
  const createConflictBody = await createConflictRes.json();
  const conflictFileSha = createConflictBody.content?.sha;

  const conflictBranch = `draft/blog/${SLUG}-conflict`;
  const mainRef2Res = await gh(`/repos/${REPO}/git/ref/heads/main`);
  const mainRef2 = await mainRef2Res.json();
  await gh(`/repos/${REPO}/git/refs`, {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${conflictBranch}`, sha: mainRef2.object?.sha }),
  });

  // Edit on the draft branch first...
  await gh(`/repos/${REPO}/contents/${conflictPath}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'spike: edit on draft branch',
      content: b64('<p>changed on draft</p>'),
      sha: conflictFileSha,
      branch: conflictBranch,
    }),
  });
  // ...then edit the SAME file on main directly, to a DIFFERENT value, so
  // the two branches now genuinely disagree on this file's content.
  await gh(`/repos/${REPO}/contents/${conflictPath}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'spike: edit on main directly (simulates a second publish landing first)',
      content: b64('<p>changed on main</p>'),
      sha: conflictFileSha,
      branch: 'main',
    }),
  });

  const conflictMergeRes = await gh(`/repos/${REPO}/merges`, {
    method: 'POST',
    body: JSON.stringify({ base: 'main', head: conflictBranch, commit_message: 'spike: publish into conflicted main' }),
  });
  const conflictMergeBody = await conflictMergeRes.json();
  record(
    '8. real-conflict-merge',
    true, // recording the *behavior*, not asserting success/fail — either shape is useful data
    `HTTP ${conflictMergeRes.status}: ${JSON.stringify(conflictMergeBody).slice(0, 500)}`,
  );

  // Cleanup
  await gh(`/repos/${REPO}/git/refs/heads/${conflictBranch}`, { method: 'DELETE' });

  report();
}

function report() {
  console.log('\n--- summary ---');
  for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.step}: ${r.note}`);
  const allOk = results.every((r) => r.ok);
  console.log(allOk ? '\nAll steps passed.' : '\nSome steps failed — see above before designing the real rewrite around this.');
}

await main();

// Makes this file a module so TypeScript permits the top-level await above
// — it has no imports (deliberately standalone), so nothing else marks it
// as one. No runtime effect.
export {};
