/**
 * Real-network test of publish(..., 'pr') against the disposable
 * carapace-spike-test repo — NOT part of the hermetic `pnpm test` suite
 * (deliberately named `.realtest.ts`, not `.test.ts`, same convention as
 * lib/content-ops-remote.realtest.ts). Run manually:
 *
 *   set -a; source .env.local; set +a
 *   node --test lib/content-ops.realtest.ts
 *
 * Requires GITHUB_SPIKE_TOKEN + GITHUB_SPIKE_REPO (see .env.local) — reused
 * here as MCP_PUSH_TOKEN for the duration of this file, since
 * content-ops.ts's publish() reads that variable, not GITHUB_SPIKE_TOKEN
 * directly.
 *
 * Known gap, confirmed directly (not assumed) at the time this was written:
 * GITHUB_SPIKE_TOKEN currently has repo push/admin access but lacks the
 * fine-grained PAT's separate "Pull requests: Write" permission — a direct
 * curl to POST /pulls with this token returns 403 "Resource not accessible
 * by personal access token". This test therefore currently fails at the PR
 * step until that scope is added in GitHub's PAT settings; it exists to
 * prove exactly where the chain breaks, and will start passing once the
 * scope is widened, with no code change needed.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createPost, createDraftBranch, publish } from './content-ops.ts';

const TOKEN = process.env.GITHUB_SPIKE_TOKEN;
const REPO = process.env.GITHUB_SPIKE_REPO;

if (!TOKEN || !REPO) {
  console.error('Set GITHUB_SPIKE_TOKEN and GITHUB_SPIKE_REPO (see .env.local) before running this file.');
  process.exit(1);
}

const RUN_ID = Date.now().toString(36);
const SLUG = `pr-mode-test-${RUN_ID}`;

let originalCwd: string;
let originalPushToken: string | undefined;
let tmpDir: string;

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

before(() => {
  originalCwd = process.cwd();
  originalPushToken = process.env.MCP_PUSH_TOKEN;
  process.env.MCP_PUSH_TOKEN = TOKEN;

  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'carapace-pr-realtest-'));
  // Clone with the token embedded (needed — the repo is private), then
  // reset origin to a clean URL immediately after. withPushAuth() (the same
  // mechanism the real MCP server relies on) injects MCP_PUSH_TOKEN into
  // origin only for the duration of each push; leaving the token embedded
  // permanently would double it up into a malformed URL at push time.
  git(tmpDir, ['clone', '-q', `https://${TOKEN}@github.com/${REPO}.git`, 'content']);
  const contentDir = path.join(tmpDir, 'content');
  git(contentDir, ['remote', 'set-url', 'origin', `https://github.com/${REPO}.git`]);
  git(contentDir, ['config', 'user.email', 'test@example.com']);
  git(contentDir, ['config', 'user.name', 'Test']);

  process.chdir(tmpDir);
});

after(async () => {
  process.chdir(originalCwd);
  // Best-effort cleanup: the branch may or may not still exist depending on
  // how far the test got (publish('pr') doesn't delete it — a PR needs its
  // source branch to stay). Delete both the local post and the remote
  // branch so re-running this file doesn't collide with leftover state.
  try {
    const contentDir = path.join(tmpDir, 'content');
    git(contentDir, ['push', `https://${TOKEN}@github.com/${REPO}.git`, '--delete', `draft/blog/${SLUG}`]);
  } catch {
    // Branch never got pushed (e.g. failed before that point) — fine.
  }
  if (originalPushToken === undefined) delete process.env.MCP_PUSH_TOKEN;
  else process.env.MCP_PUSH_TOKEN = originalPushToken;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('publish(..., "pr") against a real GitHub repo', () => {
  it('pushes the draft branch and opens a real PR', async () => {
    createPost(SLUG, '<p>PR mode test.</p>', { title: 'PR mode test', date: '2026-07-17' });
    createDraftBranch(SLUG);
    fs.writeFileSync(path.join(tmpDir, 'content', 'blog', SLUG, 'index.html'), '<p>Edited on draft.</p>');
    git(path.join(tmpDir, 'content'), ['add', '.']);
    git(path.join(tmpDir, 'content'), ['commit', '-m', 'edit for pr test']);

    const result = await publish(SLUG, 'pr');
    assert.ok(result.prUrl, 'expected a prUrl in the result');
    assert.match(result.prUrl!, /^https:\/\/github\.com\//);
    assert.equal(result.revalidated, false);
  });
});
