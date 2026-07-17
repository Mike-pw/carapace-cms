import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export interface TempRepo {
  dir: string;
  contentDir: string;
}

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'pipe' });
}

/** Plain scratch content/ dir, no git — for the pure filesystem readers (posts.ts). */
export function setupTempContentDir(collections: string[] = ['blog']): TempRepo {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'carapace-test-'));
  const contentDir = path.join(dir, 'content');
  fs.mkdirSync(contentDir);
  for (const collection of collections) fs.mkdirSync(path.join(contentDir, collection));
  return { dir, contentDir };
}

/**
 * A real git repo at content/, with local (not global) author config so
 * tests don't depend on git being configured on whatever machine runs them.
 * One initial commit so branch/checkout operations behave normally from the
 * start, same as a real content repo always has at least one commit.
 */
export function setupTempContentRepo(collections: string[] = ['blog']): TempRepo {
  const repo = setupTempContentDir(collections);
  git(repo.contentDir, ['init', '-q', '-b', 'main']);
  git(repo.contentDir, ['config', 'user.email', 'test@example.com']);
  git(repo.contentDir, ['config', 'user.name', 'Test']);
  fs.writeFileSync(path.join(repo.contentDir, '.gitkeep'), '');
  git(repo.contentDir, ['add', '.']);
  git(repo.contentDir, ['commit', '-q', '-m', 'init']);
  return repo;
}

/**
 * publish() and preview() push unconditionally (unlike pushIfOnMain, they
 * don't check hasRemote first), so they need a real `origin` to push to. A
 * local bare repo is a fully functional git remote for this — no network.
 */
export function setupTempContentRepoWithRemote(collections: string[] = ['blog']): TempRepo {
  const repo = setupTempContentRepo(collections);
  // Nested inside repo.dir (not a separate mkdtempSync) so the single
  // teardownTempContentRepo(repo) call below cleans this up too.
  const bareDir = path.join(repo.dir, 'remote.git');
  fs.mkdirSync(bareDir);
  git(bareDir, ['init', '-q', '--bare']);
  git(repo.contentDir, ['remote', 'add', 'origin', bareDir]);
  git(repo.contentDir, ['push', '-q', '-u', 'origin', 'main']);
  return repo;
}

export function teardownTempContentRepo(repo: TempRepo): void {
  fs.rmSync(repo.dir, { recursive: true, force: true });
}

export function writePostFiles(
  contentDir: string,
  collection: string,
  slug: string,
  html: string,
  frontmatter: Record<string, unknown>,
): void {
  const dir = path.join(contentDir, collection, slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(frontmatter, null, 2) + '\n');
}
