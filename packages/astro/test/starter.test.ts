import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

test("the package's block list is what the registry says", () => {
  // Exits 1 and names the stale file when the registry changed and a file didn't.
  const out = execFileSync('node', ['scripts/starter-blocks.mjs', '--check'], { cwd: repo, encoding: 'utf8' });
  expect(out).toContain('up to date');
});

test("the starter's AGENTS.md is 60 lines or fewer", () => {
  expect(readFileSync(`${repo}starter/AGENTS.md`, 'utf8').trimEnd().split('\n').length).toBeLessThanOrEqual(60);
});

test('the starter says its content is at the version of the package it asks for', () => {
  const { dependencies } = JSON.parse(readFileSync(`${repo}starter/package.json`, 'utf8')) as { dependencies: Record<string, string> };
  expect(readFileSync(`${repo}starter/.carapace-version`, 'utf8').trim()).toBe((dependencies['@carapace-cms/astro'] ?? '').replace(/^[\^~]/, ''));
});

test('the starter is not in the pnpm workspace, and has npm\'s lock file', () => {
  expect(readFileSync(`${repo}pnpm-workspace.yaml`, 'utf8')).not.toContain('starter');
  expect(JSON.parse(readFileSync(`${repo}starter/package-lock.json`, 'utf8')).name).toBe('my-site');
});

// What an agent has to read stays small. A token is counted as four characters.
const tokens = (file: string): number => Math.ceil(readFileSync(`${repo}${file}`, 'utf8').length / 4);
const guides = 'packages/astro/agents';

test("the starter's AGENTS.md is 2,000 tokens or fewer", () => {
  expect(tokens('starter/AGENTS.md')).toBeLessThanOrEqual(2000);
});

test('a page change reads 5,000 tokens or fewer: AGENTS.md, the guide to a change, the block list and the three longest blocks', () => {
  const blocks = readdirSync(`${repo}${guides}/blocks`)
    .map((name) => tokens(`${guides}/blocks/${name}`))
    .sort((a, b) => b - a);
  const read = tokens('starter/AGENTS.md') + tokens(`${guides}/change-site.md`) + tokens(`${guides}/blocks.md`) + blocks.slice(0, 3).reduce((sum, each) => sum + each, 0);
  expect(read).toBeLessThanOrEqual(5000);
});

test('the block list is one line for each block, and each block has a file of its own', () => {
  const list = readFileSync(`${repo}${guides}/blocks.md`, 'utf8');
  const named = [...list.matchAll(/^- `([a-z-]+)`: /gm)].map(([, name]) => `${name}.md`);
  expect(named.sort()).toEqual(readdirSync(`${repo}${guides}/blocks`).sort());
  expect(list).not.toContain('```');
  // Under the groups, in the registry's order of them.
  expect([...list.matchAll(/^## (.+)$/gm)].map(([, title]) => title)).toEqual(['Layout', 'Input', 'Text', 'Media', 'Data', 'Social']);
});
