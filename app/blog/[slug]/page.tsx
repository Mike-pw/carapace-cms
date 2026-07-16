import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getAllPosts, getPostBySlug, getRelatedPosts } from '@/lib/posts';
import './post.css';

export const runtime = 'nodejs'; // sanitize/posts pipeline needs Node, not Edge
export const revalidate = 3600; // Phase 1 placeholder; on-demand revalidation is Phase 4
export const dynamicParams = false; // only build-time-known slugs are servable

export async function generateStaticParams() {
  return getAllPosts().map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  return post ? { title: post.title } : {};
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) notFound();
  const related = getRelatedPosts(slug);

  return (
    <article className="post">
      <h1>{post.title}</h1>
      <time dateTime={post.date}>{post.date}</time>
      <div dangerouslySetInnerHTML={{ __html: post.html }} />
      {related.length > 0 && (
        <nav className="related-posts" aria-label="Related posts">
          <h2>Related posts</h2>
          <ul>
            {related.map((r) => (
              <li key={r.slug}>
                <Link href={`/blog/${r.slug}`}>{r.title}</Link>{' '}
                <time dateTime={r.date}>{r.date}</time>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </article>
  );
}
