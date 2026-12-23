// The blog's RSS feed, at /rss.xml: every page in content/blog/ that has a date.
import rss from '@astrojs/rss';
import { address, listedPages, within } from '../lib/pages.js';

export async function GET(context) {
  const posts = (await listedPages())
    .filter((page) => within(page, '/blog/') && page.data.date)
    .sort((a, b) => b.data.date - a.data.date);

  return rss({
    title: 'Carapace blog',
    description: 'Notes on building Carapace, the AI-native CMS with no server, no database and no admin.',
    site: context.site,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.date,
      link: address(post),
    })),
    customData: '<language>en</language>',
  });
}
