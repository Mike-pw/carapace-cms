import path from 'node:path';

export function contentRepoDir(): string {
  return path.join(process.cwd(), 'content');
}

export function collectionDir(collection: string): string {
  return path.join(contentRepoDir(), collection);
}
