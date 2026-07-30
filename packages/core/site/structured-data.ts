import type { Post } from '../lib/posts.ts';
import { getSiteInfo } from './site-info.ts';
import type { BreadcrumbItem } from './breadcrumb.ts';

/**
 * Plain objects, not pre-serialized strings — keeps these testable as data
 * and lets the call site decide how to serialize/hash them. JSON-LD over
 * Microdata deliberately: a self-contained script block can't silently
 * drift the way itemprop attributes interleaved into template markup can
 * when a template gets refactored later.
 */
export type JsonLd = Record<string, unknown>;

export function articleJsonLd(post: Post, url: string, imageUrl?: string): JsonLd {
  const { name } = getSiteInfo();
  const description = post.seoMetadata?.description ?? post.excerpt;
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    ...(description ? { description } : {}),
    ...(imageUrl ? { image: imageUrl } : {}),
    datePublished: post.date,
    dateModified: post.date,
    url,
    author: { '@type': 'Organization', name },
    publisher: { '@type': 'Organization', name },
  };
}

/**
 * Takes the exact same BreadcrumbItem[] the page's visible
 * site/breadcrumb.ts::renderBreadcrumb() call rendered — see that file's
 * own comment for why (was two independently hand-maintained shapes that
 * had already drifted). The last item never carries an href (it's the
 * current page, not a link) — currentUrl fills that item's absolute URL;
 * every earlier item's href is site-relative and gets resolved against
 * siteUrl.
 */
export function breadcrumbJsonLd(items: BreadcrumbItem[], currentUrl: string): JsonLd {
  const { url: siteUrl } = getSiteInfo();
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.label,
      item: item.href ? `${siteUrl}${item.href}` : currentUrl,
    })),
  };
}

/**
 * schema.org FAQPage — the specific structured-data type Google's rich-
 * result docs require for FAQ rich snippets. Generic and reusable rather
 * than tied to any one page: any page with a real Q&A section (About,
 * a future dedicated FAQ page, a docs page) can attach this to its own
 * jsonLdContents the same way post/docs pages already do for Article.
 */
export function faqJsonLd(items: { question: string; answer: string }[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
}

/**
 * schema.org VideoObject for one `<video-embed>` found on a page
 * (site/embeds.ts::extractVideoEmbeds) — `uploadDate` is the entry's own
 * `date`, not the video's real upload date (not knowable without a
 * provider API call), an approximation the same way articleJsonLd's own
 * `dateModified` already is. `thumbnailUrl` omitted when the caller
 * doesn't have one (Loom) rather than guessed at.
 */
export function videoObjectJsonLd(embed: { title: string; embedUrl: string; thumbnailUrl?: string }, uploadDate: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: embed.title,
    embedUrl: embed.embedUrl,
    uploadDate,
    ...(embed.thumbnailUrl ? { thumbnailUrl: embed.thumbnailUrl } : {}),
  };
}

export function organizationJsonLd(): JsonLd {
  const { name, description, url, sameAs } = getSiteInfo();
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name,
    description,
    url,
    ...(sameAs && sameAs.length > 0 ? { sameAs } : {}),
  };
}
