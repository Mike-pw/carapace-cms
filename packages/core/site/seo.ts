import type { Post } from '../lib/posts.ts';
import { outputPath } from '../lib/posts.ts';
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
  /**
   * "page"-shaped collections (schema-registry.ts) — no group index page,
   * no category clustering, and not chronological content, so excluded
   * from the sitemap's group-index URL and from the RSS feed (a static
   * marketing page like Pricing showing up in someone's feed reader would
   * be actively wrong, unlike a blog/docs entry). Still gets its own
   * sitemap URL per entry and its own llms.txt section — those parts are
   * shape-agnostic.
   */
  flat?: boolean;
}

/**
 * Every field optional, defaulting to this module's own env-sourced
 * constants above — lets site/build.ts thread the site single's
 * (lib/site.ts) resolved overrides through without every caller (and
 * every existing test) needing to pass anything. Site name/description
 * were already independently overridable per-page via layout.default.ts's
 * `description` param and entry.seoMetadata; this is the same override
 * reaching the sitemap/robots/llms/RSS surface these functions build,
 * which otherwise silently kept using the raw env-var value even after
 * the site single overrode it everywhere else.
 */
export interface SeoOverrides {
  siteUrl?: string;
  siteName?: string;
  siteDescription?: string;
  aiCrawlerAllowlist?: string[];
}

/**
 * Emits one <image:image> child per absolute image URL found for a page's
 * <loc> in `imagesByPageUrl` — Google's image-sitemap extension, additive
 * to the plain <url> entry it's attached to, not a replacement for it.
 */
function imageTags(pageUrl: string, imagesByPageUrl?: Map<string, string[]>): string {
  const images = imagesByPageUrl?.get(pageUrl);
  if (!images || images.length === 0) return '';
  return images.map((src) => `<image:image><image:loc>${escapeHtml(src)}</image:loc></image:image>`).join('');
}

export function generateSitemap(
  postGroups: PostGroup[],
  docs: Post[] = [],
  overrides: SeoOverrides = {},
  imagesByPageUrl?: Map<string, string[]>,
): string {
  const siteUrl = overrides.siteUrl ?? SITE_URL;
  const urls = [
    `  <url><loc>${siteUrl}/</loc></url>`,
    `  <url><loc>${siteUrl}/about/</loc></url>`,
    ...postGroups.flatMap((group) => [
      ...(group.flat ? [] : [`  <url><loc>${siteUrl}/${group.urlPrefix}/</loc></url>`]),
      ...group.posts.map((p) => {
        const loc = `${siteUrl}/${group.urlPrefix}/${outputPath(p)}/`;
        return `  <url><loc>${loc}</loc><lastmod>${escapeHtml(p.date)}</lastmod>${imageTags(loc, imagesByPageUrl)}</url>`;
      }),
    ]),
    `  <url><loc>${siteUrl}/docs/</loc></url>`,
    ...docs.map((d) => {
      const loc = `${siteUrl}/docs/${outputPath(d)}/`;
      return `  <url><loc>${loc}</loc><lastmod>${escapeHtml(d.date)}</lastmod>${imageTags(loc, imagesByPageUrl)}</url>`;
    }),
    // Reference pages are generated from code, not docs-collection content,
    // so they exist regardless of whether any docs entry does.
    ...REFERENCE_PAGE_SLUGS.map((slug) => `  <url><loc>${siteUrl}/docs/reference/${slug}/</loc></url>`),
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls}\n</urlset>\n`;
}

// Explicit Allow, not a block list — this project courts AI agents as
// first-class consumers (llms.txt, MCP resources), so the deliberate choice
// here is welcoming crawlers, not the adversarial "block AI scrapers"
// stance some publishers take.
export function generateRobotsTxt(overrides: SeoOverrides = {}): string {
  const siteUrl = overrides.siteUrl ?? SITE_URL;
  const allowlist = overrides.aiCrawlerAllowlist ?? AI_CRAWLER_USER_AGENTS;
  const aiBlocks = allowlist.map((ua) => `User-agent: ${ua}\nAllow: /`).join('\n\n');
  return `User-agent: *\nAllow: /\n\n${aiBlocks}\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

export function generateLlmsTxt(postGroups: PostGroup[], docs: Post[] = [], overrides: SeoOverrides = {}): string {
  const siteUrl = overrides.siteUrl ?? SITE_URL;
  const siteName = overrides.siteName ?? SITE_NAME;
  const siteDescription = overrides.siteDescription ?? SITE_DESCRIPTION;
  const postSections = postGroups
    .filter((group) => group.posts.length > 0)
    .map(
      (group) =>
        `\n\n## ${group.displayName}\n\n${group.posts.map((p) => `- [${p.title}](${siteUrl}/${group.urlPrefix}/${outputPath(p)}/index.md) — ${p.date}`).join('\n')}`,
    )
    .join('');

  // Docs entries have no markdown sibling (unlike posts) — link the
  // rendered page directly rather than a nonexistent .md file.
  const docsSection =
    docs.length > 0
      ? `\n\n## Docs\n\n${docs.map((d) => `- [${d.title}](${siteUrl}/docs/${outputPath(d)}/) — ${d.date}`).join('\n')}`
      : '';

  return `# ${siteName}\n\n> ${siteDescription}\n\nMarkdown versions of every post are linked below — fetch those directly rather than parsing the rendered HTML.${postSections}${docsSection}\n`;
}

export function generateRssFeed(postGroups: PostGroup[], overrides: SeoOverrides = {}): string {
  const siteUrl = overrides.siteUrl ?? SITE_URL;
  const siteName = overrides.siteName ?? SITE_NAME;
  const siteDescription = overrides.siteDescription ?? SITE_DESCRIPTION;
  const allPosts = postGroups
    .filter((group) => !group.flat)
    .flatMap((group) => group.posts.map((post) => ({ urlPrefix: group.urlPrefix, post })))
    .sort((a, b) => (a.post.date < b.post.date ? 1 : -1));

  const items = allPosts
    .map(
      ({ urlPrefix, post: p }) => `  <item>
    <title>${escapeHtml(p.title)}</title>
    <link>${siteUrl}/${urlPrefix}/${outputPath(p)}/</link>
    <guid>${siteUrl}/${urlPrefix}/${outputPath(p)}/</guid>
    <pubDate>${new Date(p.date).toUTCString()}</pubDate>
  </item>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>${escapeHtml(siteName)}</title>
  <link>${siteUrl}</link>
  <description>${escapeHtml(siteDescription)}</description>
${items}
</channel>
</rss>
`;
}
