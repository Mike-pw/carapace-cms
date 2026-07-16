import { getRelatedPosts, type Post } from '../../lib/posts.ts';
import { escapeHtml } from '../html.ts';
import { layout } from './layout.ts';

export function renderPost(post: Post, basePath: string): string {
  const related = getRelatedPosts(post.slug);
  const relatedHtml =
    related.length > 0
      ? `<nav class="related-posts" aria-label="Related posts">
<h2>Related posts</h2>
<ul>
${related
  .map(
    (r) =>
      `<li><a href="${basePath}/blog/${r.slug}/">${escapeHtml(r.title)}</a> <time datetime="${escapeHtml(r.date)}">${escapeHtml(r.date)}</time></li>`,
  )
  .join('\n')}
</ul>
</nav>`
      : '';

  // post.html is already sanitized by lib/posts.ts and injected raw — the
  // one place in this file that intentionally does NOT go through
  // escapeHtml(). Everything else here is plain text and must be escaped.
  const body = `<article class="post">
<h1>${escapeHtml(post.title)}</h1>
<time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time>
${post.html}
${relatedHtml}
</article>`;

  return layout(post.title, body, basePath, ['/post.css']);
}
