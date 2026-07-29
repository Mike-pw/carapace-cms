import { getDraftPost, getDraftImage, DraftNotFoundError, type DraftFetchConfig } from './content.ts';
import { getInstallationToken } from '../../lib/github-app-auth.ts';
import { processIcons } from '../../site/icons.ts';
import type { renderPost as RenderPost } from '../../site/templates/post.default.ts';
import type { renderDocsPage as RenderDocsPage } from '../../site/templates/docs.default.ts';

/**
 * Spec §10 Phase 2 item 6: "preview returns a URL a reviewer can open."
 * Renders draft/<collection>/<slug> on demand via the same pure template
 * functions the static build uses — content fetched live from the branch
 * via content.ts, never from a git checkout (this Worker has none). Gated
 * by Cloudflare Access at the platform level, configured on this Worker's
 * route in the dashboard — not something this code enforces itself.
 *
 * `renderPost`/`renderDocsPage` are injected rather than imported directly
 * (spec item 18a) — this is the Worker half of the core/adopter split:
 * Wrangler bundles a Worker's imports statically at deploy time, so there's
 * no filesystem to check an override against at request time the way the
 * Node build step can. The adopter's own thin `workers/preview/index.ts`
 * imports its own `site/templates/*.ts` and passes the render functions in
 * here — that's the entire override surface for this Worker.
 *
 * Duplicated, not imported, from lib/content-validation.ts: that module
 * also imports `sharp` (a native binary addon), which would get bundled
 * into this Worker transitively and fail to build. One small, stable
 * regex is worth duplicating to keep this Worker's dependency surface
 * genuinely minimal — the same reasoning content.ts documents for not
 * importing lib/content-ops-remote.ts wholesale.
 *
 * Same "deliberately simpler subset" gap as images (no processPostImages
 * equivalent here, raw <img src> served as-is) now applies to spec item
 * 14's video-embed component too: site/embeds.ts::processVideoEmbeds
 * needs jsdom, Node-only, same incompatibility as sharp — a previewed
 * draft renders a raw, un-transformed `<video-embed>` element (inert,
 * invisible — browsers don't know what to do with an unrecognized custom
 * element), not a working video. Real, not yet solved: a lightweight
 * regex-based transform (no jsdom) is the same shape of fix a
 * Worker-compatible image path would eventually need too.
 *
 * Same class of gap again for contact-form (ROADMAP.md, 2026-07-29):
 * site/contact-form.ts::processContactForm also needs jsdom. A previewed
 * draft renders a raw, un-transformed `<contact-form>` element — inert
 * and invisible, not a broken or non-functional form (a reviewer sees
 * nothing where the form will be, not something that looks live but
 * silently fails) — until the real build runs. Not new scope; the same
 * already-accepted gap this file's own video-embed note describes.
 *
 * The icon primitive (ROADMAP.md, 2026-07-29) is the one exception to
 * this whole gap class, not another instance of it: site/icons.ts's own
 * transform is deliberately regex-based (not jsdom) precisely because its
 * real work, lib/icons.ts::renderIconSvg, is dependency-free JSON lookup
 * + string templating — no Node-only library involved. `processIcons` is
 * called directly below, so a previewed draft renders real icons, not an
 * inert placeholder.
 *
 * Reads content via the GitHub App's own installation token (minted
 * fresh per request via lib/github-app-auth.ts), not a separate static
 * GITHUB_TOKEN PAT — spec item 19, 2026-07-23, same simplification as
 * github-handler.ts's OAuth-identity reuse: one fewer manually-created
 * GitHub credential, no change in what this Worker can actually do,
 * since it already only ever reads.
 */
const IMAGE_FILENAME_PATTERN = /^[a-z0-9][a-z0-9._-]*\.(png|jpe?g|webp)$/;

export interface Env {
  GITHUB_APP_ID: string;
  GITHUB_APP_PRIVATE_KEY: string;
  GITHUB_APP_INSTALLATION_ID: string;
  CONTENT_REPO_OWNER: string;
  CONTENT_REPO_NAME: string;
  /** Production origin, e.g. "https://carapace-cms.com" — see LayoutOptions.assetBaseUrl for why this Worker loads production's real assets instead of bundling its own copy. */
  PRODUCTION_ORIGIN: string;
}

export interface PreviewHandlerDeps {
  renderPost: typeof RenderPost;
  renderDocsPage: typeof RenderDocsPage;
}

function draftBranchName(collection: string, slug: string): string {
  return `draft/${collection}/${slug}`;
}

function contentTypeFor(filename: string): string {
  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export function createPreviewHandler(deps: PreviewHandlerDeps) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const url = new URL(request.url);
      // /draft/<collection>/<slug>[/<filename>]
      const parts = url.pathname.split('/').filter(Boolean);

      if (parts[0] !== 'draft' || parts.length < 3 || parts.length > 4) {
        return new Response('Not found', { status: 404 });
      }
      const [, collection, slug, filename] = parts;

      const branch = draftBranchName(collection, slug);

      try {
        const { token } = await getInstallationToken(
          env.GITHUB_APP_ID,
          env.GITHUB_APP_PRIVATE_KEY,
          Number(env.GITHUB_APP_INSTALLATION_ID),
        );
        const config: DraftFetchConfig = {
          owner: env.CONTENT_REPO_OWNER,
          repo: env.CONTENT_REPO_NAME,
          token,
        };
        if (filename) {
          if (!IMAGE_FILENAME_PATTERN.test(filename)) {
            return new Response('Not found', { status: 404 });
          }
          const bytes = await getDraftImage(config, branch, collection, slug, filename);
          // Copy into a fresh Uint8Array so .buffer is a plain ArrayBuffer —
          // satisfies BodyInit's typing without a cast (the repo's tsconfig
          // lib is esnext-only; Response types come from @types/node).
          return new Response(new Uint8Array(bytes).buffer, {
            headers: { 'Content-Type': contentTypeFor(filename), 'Cache-Control': 'no-store' },
          });
        }

        const draft = await getDraftPost(config, branch, collection, slug);
        const post = { ...draft, html: processIcons(draft.html) };
        const canonicalUrl = `${url.origin}${url.pathname}`;
        const renderOpts = { canonicalUrl, noindex: true, assetBaseUrl: env.PRODUCTION_ORIGIN };

        const rendered =
          collection === 'docs'
            ? deps.renderDocsPage(post, renderOpts)
            : deps.renderPost(post, { ...renderOpts, ogImageUrl: '', markdownUrl: '', related: [], urlPrefix: collection });

        return new Response(rendered.html, {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      } catch (e) {
        if (e instanceof DraftNotFoundError) {
          return new Response(e.message, { status: 404 });
        }
        console.error(e);
        return new Response('Internal error rendering preview', { status: 500 });
      }
    },
  };
}
