import type { Post } from '../lib/posts.ts';
import { escapeHtml } from './html.ts';
import { loadAdopterConfig } from './resolve-override.ts';

const { SITE_URL, SITE_NAME, SITE_DESCRIPTION, AI_CRAWLER_USER_AGENTS } = await loadAdopterConfig();

// Pure functions — string/XML in, no filesystem access, same discipline as
// the existing templates (site/templates/*.ts).

const REFERENCE_PAGE_SLUGS = ['tools', 'style-guide', 'config', 'changelog'];

/**
 * One registered "post"-shaped collection's worth of entries
 * (schema-registry.ts) — generalized 2026-07-26 so a new collection
 * (e.g. `comparisons`) gets a sitemap/llms.txt/RSS entry automatically,
 * the same way blog always has, rather than needing its own hardcoded
 * case in every one of these functions.
 */
export interface PostGroup {
  urlPrefix: string;
  displayName: string;
  posts: Post[];
}

export function generateSitemap(postGroups: PostGroup[], docs: Post[] = []): string {
  const urls = [
    `  <url><loc>${SITE_URL}/</loc></url>`,
    `  <url><loc>${SITE_URL}/about/</loc></url>`,
    ...postGroups.flatMap((group) => [
      `  <url><loc>${SITE_URL}/${group.urlPrefix}/</loc></url>`,
      ...group.posts.map(
        (p) => `  <url><loc>${SITE_URL}/${group.urlPrefix}/${p.slug}/</loc><lastmod>${escapeHtml(p.date)}</lastmod></url>`,
      ),
    ]),
    `  <url><loc>${SITE_URL}/docs/</loc></url>`,
    ...docs.map(
      (d) => `  <url><loc>${SITE_URL}/docs/${d.slug}/</loc><lastmod>${escapeHtml(d.date)}</lastmod></url>`,
    ),
    // Reference pages are generated from code, not docs-collection content,
    // so they exist regardless of whether any docs entry does.
    ...REFERENCE_PAGE_SLUGS.map((slug) => `  <url><loc>${SITE_URL}/docs/reference/${slug}/</loc></url>`),
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

// Explicit Allow, not a block list — this project courts AI agents as
// first-class consumers (llms.txt, MCP resources), so the deliberate choice
// here is welcoming crawlers, not the adversarial "block AI scrapers"
// stance some publishers take.
export function generateRobotsTxt(): string {
  const aiBlocks = AI_CRAWLER_USER_AGENTS.map((ua) => `User-agent: ${ua}\nAllow: /`).join('\n\n');
  return `User-agent: *\nAllow: /\n\n${aiBlocks}\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
}

export function generateLlmsTxt(postGroups: PostGroup[], docs: Post[] = []): string {
  const postSections = postGroups
    .filter((group) => group.posts.length > 0)
    .map(
      (group) =>
        `\n\n## ${group.displayName}\n\n${group.posts.map((p) => `- [${p.title}](${SITE_URL}/${group.urlPrefix}/${p.slug}/index.md) — ${p.date}`).join('\n')}`,
    )
    .join('');

  // Docs entries have no markdown sibling (unlike posts) — link the
  // rendered page directly rather than a nonexistent .md file.
  const docsSection =
    docs.length > 0
      ? `\n\n## Docs\n\n${docs.map((d) => `- [${d.title}](${SITE_URL}/docs/${d.slug}/) — ${d.date}`).join('\n')}`
      : '';

  return `# ${SITE_NAME}\n\n> ${SITE_DESCRIPTION}\n\nMarkdown versions of every post are linked below — fetch those directly rather than parsing the rendered HTML.${postSections}${docsSection}\n`;
}

export function generateRssFeed(postGroups: PostGroup[]): string {
  const allPosts = postGroups
    .flatMap((group) => group.posts.map((post) => ({ urlPrefix: group.urlPrefix, post })))
    .sort((a, b) => (a.post.date < b.post.date ? 1 : -1));

  const items = allPosts
    .map(
      ({ urlPrefix, post: p }) => `  <item>
    <title>${escapeHtml(p.title)}</title>
    <link>${SITE_URL}/${urlPrefix}/${p.slug}/</link>
    <guid>${SITE_URL}/${urlPrefix}/${p.slug}/</guid>
    <pubDate>${new Date(p.date).toUTCString()}</pubDate>
  </item>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>${escapeHtml(SITE_NAME)}</title>
  <link>${SITE_URL}</link>
  <description>${escapeHtml(SITE_DESCRIPTION)}</description>
${items}
</channel>
</rss>
`;
}
