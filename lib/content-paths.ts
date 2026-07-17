import fs from 'node:fs';
import path from 'node:path';

export function contentRepoDir(): string {
  return path.join(process.cwd(), 'content');
}

export function collectionDir(collection: string): string {
  return path.join(contentRepoDir(), collection);
}

/** One self-contained directory per entry — text, frontmatter, and images all live here. */
export function entryDir(collection: string, slug: string): string {
  return path.join(collectionDir(collection), slug);
}

export function entryHtmlPath(collection: string, slug: string): string {
  return path.join(entryDir(collection, slug), 'index.html');
}

export function entryJsonPath(collection: string, slug: string): string {
  return path.join(entryDir(collection, slug), 'index.json');
}

/** Every slug in a collection — a subdirectory counts as an entry only if it has an index.html. */
export function listSlugs(collection: string): string[] {
  const dir = collectionDir(collection);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((slug) => fs.existsSync(entryHtmlPath(collection, slug)));
}
