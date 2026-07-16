import Link from 'next/link';
import { getAllPosts } from '@/lib/posts';

export const revalidate = 3600;

export default function HomePage() {
  const posts = getAllPosts();
  return (
    <main>
      <h1>NoBody</h1>
      <ul>
        {posts.map((post) => (
          <li key={post.slug}>
            <Link href={`/blog/${post.slug}`}>{post.title}</Link>{' '}
            <time dateTime={post.date}>{post.date}</time>
          </li>
        ))}
      </ul>
    </main>
  );
}
