import type { Post } from '../lib/posts.ts';
import { SITE_NAME, SITE_URL, SITE_DESCRIPTION } from './config.ts';

/**
 * Plain objects, not pre-serialized strings — keeps these testable as data
 * and lets the call site decide how to serialize/hash them. JSON-LD over
 * Microdata deliberately: a self-contained script block can't silently
 * drift the way itemprop attributes interleaved into template markup can
 * when a template gets refactored later.
 */
export type JsonLd = Record<string, unknown>;

export function articleJsonLd(post: Post, url: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    datePublished: post.date,
    dateModified: post.date,
    url,
    author: { '@type': 'Organization', name: SITE_NAME },
    publisher: { '@type': 'Organization', name: SITE_NAME },
  };
}

// Home -> Post only for now — the pillar-based hierarchy the marketing plan
// eventually wants needs the `pillar` frontmatter field, which doesn't
// exist yet (spec §10 Phase 3, the docs collection item).
export function breadcrumbJsonLd(post: Post, url: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: post.title, item: url },
    ],
  };
}

export function organizationJsonLd(): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
  };
}
