import { createIsrHandler, type Env } from '@carapace/core/workers/isr';
import { configureSiteInfo } from '@carapace/core/site/site-info';
// Same override surface as workers/preview/index.ts (see that file's own
// comment for the full reasoning) — an adopter overriding site/templates/
// post.ts or docs.ts swaps these two imports for their own local relative
// paths instead. That edit is the entire override surface for this Worker.
import { renderPost } from '@carapace/core/site/templates/post';
import { renderDocsPage } from '@carapace/core/site/templates/docs';
import { SITE_NAME, SITE_DESCRIPTION, SITE_URL } from '../../site/config.ts';

configureSiteInfo({ name: SITE_NAME, description: SITE_DESCRIPTION, url: SITE_URL });

export type { Env };
export default createIsrHandler({ renderPost, renderDocsPage });
