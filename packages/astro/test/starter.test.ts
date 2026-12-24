import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

test("the starter's block list is what the registry says", () => {
  // Exits 1 with "starter/docs/blocks.md is stale" when the registry changed and the file didn't.
  const out = execFileSync('node', ['scripts/starter-blocks.mjs', '--check'], { cwd: repo, encoding: 'utf8' });
  expect(out).toContain('up to date');
});

test("the starter's AGENTS.md is 60 lines or fewer", () => {
  expect(readFileSync(`${repo}starter/AGENTS.md`, 'utf8').trimEnd().split('\n').length).toBeLessThanOrEqual(60);
});

test('the starter is not in the pnpm workspace, and has npm\'s lock file', () => {
  expect(readFileSync(`${repo}pnpm-workspace.yaml`, 'utf8')).not.toContain('starter');
  expect(JSON.parse(readFileSync(`${repo}starter/package-lock.json`, 'utf8')).name).toBe('my-site');
});
