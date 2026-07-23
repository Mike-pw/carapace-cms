import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeHtml } from '@carapace/core/lib/sanitize';

/**
 * Runs in the content repo's own CI (a separate repo from this one — see
 * carapace-spec.md §10 Phase 1 item 2), checked out as a sibling directory
 * alongside a fresh checkout of this repo so it can import the live
 * sanitizer directly rather than duplicating the allowlist. Fails the PR
 * check if sanitizing any changed .html file would change its content —
 * the same test lib/content-ops.ts applies at MCP write time, just run
 * again here so a bypass of MCP (a direct push, a manual PR) can't skip it.
 */

const [, , contentRepoDir, baseRef] = process.argv;

if (!contentRepoDir || !baseRef) {
  console.error('Usage: scan-content-allowlist.ts <content-repo-dir> <base-ref>');
  process.exit(1);
}

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: contentRepoDir, encoding: 'utf8' }).trim();
}

const changed = git(['diff', '--name-only', `${baseRef}...HEAD`, '--', '*.html'])
  .split('\n')
  .filter(Boolean);

if (changed.length === 0) {
  console.log('No changed .html files — nothing to scan.');
  process.exit(0);
}

let failed = false;

for (const relPath of changed) {
  const fullPath = path.join(contentRepoDir, relPath);
  if (!fs.existsSync(fullPath)) continue; // deleted in this PR, nothing to check

  const raw = fs.readFileSync(fullPath, 'utf8');
  const sanitized = sanitizeHtml(raw);

  if (sanitized === raw) {
    console.log(`ok    ${relPath}`);
  } else {
    failed = true;
    console.error(`FAIL  ${relPath} — contains HTML outside the allowlist`);
    console.error('      --- submitted ---');
    console.error(raw);
    console.error('      --- would become after sanitizing ---');
    console.error(sanitized);
  }
}

if (failed) {
  console.error('\nOne or more changed files contain disallowed HTML. See lib/sanitize.ts for the allowlist.');
  process.exit(1);
}

console.log('\nAll changed content files pass the allowlist.');
