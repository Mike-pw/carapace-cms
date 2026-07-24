import type { DraftFetchConfig } from '../preview/content.ts';
import { getDraftPost, DraftNotFoundError } from '../preview/content.ts';
import type { Post } from '../../lib/posts.ts';

/**
 * The ISR Worker's read path — deliberately thin, reusing preview/content.ts's
 * getDraftPost entirely unmodified rather than duplicating it: that function
 * already takes `branch` as a plain parameter, and "the published state" is
 * just `branch: 'main'` instead of `draft/<collection>/<slug>` — the exact
 * "same mechanism, different branch" claim carapace-spec.md §10 item 7's ISR
 * design makes, proven here rather than just asserted.
 *
 * What genuinely differs from the Preview Worker: production has real
 * visibility rules a draft preview deliberately doesn't (a reviewer should
 * see a draft's *actual* content, hidden fields and all). Replicated by hand
 * from lib/posts.ts's own getPostBySlug/isFutureDated — not imported, since
 * that module reads from a local git checkout (fs), structurally impossible
 * here, the same class of constraint as every other Worker in this project.
 * Any future change to that visibility rule needs updating both places; a
 * shared, dependency-free predicate (taking just the frontmatter fields it
 * needs) would be a real, worthwhile follow-up if it drifts.
 */
export class EntryNotVisibleError extends Error {}

function isFutureDated(dateStr: string): boolean {
  return new Date(dateStr).getTime() > Date.now();
}

export async function getPublishedPost(config: DraftFetchConfig, collection: string, slug: string): Promise<Post> {
  const post = await getDraftPost(config, 'main', collection, slug);
  if (post.draft || post.archived || isFutureDated(post.date)) {
    throw new EntryNotVisibleError(`"${collection}/${slug}" exists but isn't visible in production (draft, archived, or future-dated)`);
  }
  return post;
}

export { DraftNotFoundError };
