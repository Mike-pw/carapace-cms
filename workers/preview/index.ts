import { createPreviewHandler, type Env } from '@carapace/core/workers/preview';
import { configureSiteInfo } from '@carapace/core/site/site-info';
// carapace-cms.com itself carries no site/templates/ override (spec item
// 18a's own "real proof" — this repo runs on @carapace/core's defaults,
// same as any other adopter would out of the box). An adopter who *does*
// override site/templates/post.ts or docs.ts swaps these two imports for
// their own local relative paths instead — that edit is the entire
// override surface for this Worker (see packages/core/workers/preview's
// own doc comment for why: Wrangler bundles imports statically, so there's
// no filesystem to check an override against here the way the Node build
// step can).
import { renderPost } from '@carapace/core/site/templates/post';
import { renderDocsPage } from '@carapace/core/site/templates/docs';
// A plain static import, safe for Wrangler to bundle (config.ts's own
// env() guard already makes it Worker-safe — it just falls back to
// defaults since Workers have no `process`). This is what layout.default.ts
// and structured-data.ts actually render with; see site-info.ts for why
// they can't resolve site/config.ts themselves the way build.ts does.
import { SITE_NAME, SITE_DESCRIPTION, SITE_URL } from '../../site/config.ts';

configureSiteInfo({ name: SITE_NAME, description: SITE_DESCRIPTION, url: SITE_URL });

export type { Env };
export default createPreviewHandler({ renderPost, renderDocsPage });
