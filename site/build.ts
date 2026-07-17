import fs from 'node:fs';
import path from 'node:path';
import { getAllPosts } from '../lib/posts.ts';
import { renderHome } from './templates/home.ts';
import { renderPost } from './templates/post.ts';
import { renderNotFound } from './templates/notfound.ts';
import { processPostImages } from './images.ts';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const STYLES_DIR = path.join(ROOT, 'site', 'styles');
const PUBLIC_DIR = path.join(ROOT, 'public');

function copyDir(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function write(relPath: string, contents: string): void {
  const full = path.join(DIST, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

export async function build(): Promise<void> {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  copyDir(STYLES_DIR, DIST);
  copyDir(PUBLIC_DIR, DIST);

  const posts = getAllPosts();
  write('index.html', renderHome(posts));
  for (const post of posts) {
    const distDir = path.join(DIST, 'blog', post.slug);
    const distUrlPrefix = `/blog/${post.slug}`;
    const html = await processPostImages(post.html, {
      collection: 'blog',
      slug: post.slug,
      distDir,
      distUrlPrefix,
    });
    write(`blog/${post.slug}/index.html`, renderPost({ ...post, html }));
  }
  write('404.html', renderNotFound());

  console.log(`Built ${posts.length} post(s) to dist/`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await build();
}
