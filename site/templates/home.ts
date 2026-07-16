import type { Post } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.ts';

export function renderHome(posts: Post[], basePath: string): string {
  const items = posts
    .map(
      (post) =>
        `<li><a href="${basePath}/blog/${post.slug}/">${escapeHtml(post.title)}</a> <time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time></li>`,
    )
    .join('\n');

  const body = `<main class="home">
<h1>Carapace</h1>
<ul>
${items}
</ul>
</main>`;

  return layout('Carapace', body, basePath, ['/home.css']);
}
