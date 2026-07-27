import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js';
import type { ServerRequest, ServerNotification } from '@modelcontextprotocol/sdk/types.js';
import {
  listPosts,
  readPost,
  createPost,
  editPost,
  deletePost,
  createDraftBranch,
  abandonDraft,
  publish,
  submitForReview,
  preview,
  restorePost,
  rollbackContent,
  addImageFromUrl,
  addImageFromData,
  readTokens,
  writeTokens,
  readNav,
  writeNav,
  readCollections,
  writeCollections,
  revalidate,
  deployStatus,
  searchEntries,
  type GitHubApiConfig,
} from '../../lib/content-ops-remote.ts';
import type { AuthorIdentity } from '../../lib/content-ops.ts';
import { lintWritingStyle } from '../../lib/style-lint.ts';
import { describeCollections } from '../../lib/schema-registry.ts';
import { describeComponents } from '../../lib/components.ts';

/**
 * The remote twin of mcp-server/tools.ts, backed by lib/content-ops-remote.ts
 * (the GitHub-API implementation) instead of lib/content-ops.ts (local git
 * CLI) — Workers have no filesystem or git binary to shell out to. No
 * withLock() here unlike the local server: there's no single long-lived
 * process to hold an in-memory lock across, and none is needed — the
 * Contents/Merges API's own compare-and-swap semantics are the entire
 * concurrency story (see content-ops-remote.ts's own module docstring,
 * validated against a real repo before this was written).
 *
 * Named imports deliberately, not `import * as contentOps` — esbuild can
 * only tree-shake unused exports (and their transitive dependencies) when
 * imports are named. This matters concretely: `addImage` (deliberately
 * not imported here — see the upload_image gap below) lives in
 * lib/content-ops-remote-images.ts specifically because it needs
 * lib/image-validation.ts's `processImageUpload`, which imports `sharp`
 * (a native binary addon) — genuinely incompatible with a Worker's
 * runtime, not just heavy. Not importing addImage plus named-only
 * imports elsewhere is what keeps `sharp` (and, separately, jsdom — see
 * lib/sanitize.ts's own history) out of this Worker's bundle; verified
 * live via `wrangler dev`, which hard-fails the build if either sneaks
 * back in (caught exactly that way more than once while building this,
 * not by inspection — passing typecheck was never sufficient evidence).
 *
 * Deliberately a smaller tool surface than the local server, not a silent
 * gap:
 * - **upload_image (sharp-backed, dimension-aware) is omitted entirely**
 *   — sharp cannot run in a Worker under any configuration, same
 *   constraint the Preview Worker already documents for its own image
 *   handling. Two Worker-compatible substitutes exist instead:
 *   `add_image_url` (fetch server-side from a URL — no size ceiling
 *   beyond MAX_IMAGE_BYTES) and `add_image_data` (accept base64 directly
 *   in the tool call, for when a pasted chat image's bytes are already
 *   available via a code-execution/file-reading tool — real and working,
 *   confirmed 2026-07-22, just capped much smaller since this data rides
 *   inside the tool call itself). Both now strip EXIF/GPS metadata too
 *   (2026-07-26, commitImageBytes's own comment in content-ops-remote.ts)
 *   — a pure-JS, no-sharp, format-specific strip, closing what used to
 *   be a real, honestly-documented gap versus the sharp-backed local path.
 * - deployStatus isn't wired to this Worker's env yet (needs
 *   CLOUDFLARE_API_TOKEN/ACCOUNT_ID/PAGES_PROJECT added to Env — a pure
 *   fetch call, no git involved, could be added the same way revalidate
 *   was 2026-07-25). revalidate itself is wired — found live that a
 *   remote publish_content succeeding at the git level doesn't mean much
 *   if CLOUDFLARE_DEPLOY_HOOK_URL was never set on the Worker: the site
 *   just silently never rebuilds, with no error surfaced anywhere. Real
 *   content landed on main this way, invisible on the live site until
 *   someone (or the missing revalidate tool) triggered a rebuild by hand.
 * - diff/log aren't available — they need git history in a form beyond
 *   what rollback_content/restore_entry below already read.
 * - listPosts here doesn't return editorial status yet — the local
 *   version's git/PR-derived status logic (spec item 10) hasn't been
 *   ported to the remote implementation.
 *
 * Each is a real, named follow-up, not forgotten. (publish_content now
 * always goes through a real GitHub PR + merge — no more direct-vs-pr
 * mode split on this server, see content-ops-remote.ts::publish's own
 * comment.)
 */

type Extra = RequestHandlerExtra<ServerRequest, ServerNotification>;

function authorFrom(extra: Extra): AuthorIdentity | undefined {
  const info = extra.authInfo?.extra;
  if (info && typeof info.name === 'string' && typeof info.email === 'string') {
    return { name: info.name, email: info.email };
  }
  return undefined;
}

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

function toolError(e: unknown) {
  return { content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }], isError: true };
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema?: z.ZodRawShape;
  handler: (config: GitHubApiConfig, args: any, extra: Extra) => Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }>;
}

export const toolDefs: ToolDef[] = [
  {
    name: 'describe_collections',
    description:
      "List every collection this server has (blog, docs, any user-registered ones, tokens, nav, collections) and its shape — extra metadata fields (with real current defaults) for entry-style collections, the known token names for tokens, an example items/cta shape for nav, an example shape for collections. Discover what a collection accepts before calling create_entry/edit_entry/edit_tokens/edit_nav/edit_collections against it.",
    handler: async (config) => {
      try {
        return ok(describeCollections((await readCollections(config)).collections));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'describe_components',
    description:
      'List purpose-built components available beyond plain HTML (e.g. video-embed) — the tag to write, its required attributes, and a real usage example. Discover these instead of guessing at a raw <iframe> or similar, which will be rejected.',
    handler: async () => {
      try {
        return ok(describeComponents());
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'list_entries',
    description: 'List entries from a collection',
    inputSchema: { collection: z.string().optional() },
    handler: async (config, { collection }) => {
      try {
        return ok(await listPosts(config, collection ?? 'blog'));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_entry',
    description: "Read an entry's content and metadata",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async (config, { slug, collection }) => {
      try {
        return ok(await readPost(config, slug, collection ?? 'blog'));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'create_entry',
    description: 'Create a new entry (allowlist-validated), commit it to the content repo. Call describe_components first for the full HTML vocabulary — layout primitives (stack/wrap/card/carousel/column/section), video-embed, and button classes — beyond plain text.',
    inputSchema: {
      slug: z.string(),
      html: z.string(),
      title: z.string(),
      date: z.string(),
      draft: z.boolean().optional(),
      tags: z.array(z.string()).optional(),
      collection: z.string().optional(),
      excerpt: z.string().optional().describe('Short-form summary distinct from the full body — shown on index/listing pages.'),
      featuredImage: z.string().optional().describe('Filename of an image already attached to this entry via add_image_url/add_image_data — the representative thumbnail for index pages and OG image generation.'),
      pillar: z.string().optional().describe('Blog only — which content cluster this entry belongs to (spec §10 item 11). No default; a real editorial decision, not guessed.'),
      order: z.number().optional().describe('Docs only — sidebar/next-previous position within its section.'),
      section: z.string().optional().describe('Docs only — sidebar grouping.'),
    },
    handler: async (config, { slug, html, title, date, draft, tags, collection, excerpt, featuredImage, pillar, order, section }, extra) => {
      try {
        await createPost(
          config,
          slug,
          html,
          { title, date, draft, tags, excerpt, featuredImage, pillar, order, section },
          authorFrom(extra),
          collection ?? 'blog',
        );
        const warnings = lintWritingStyle(html);
        return ok(warnings.length > 0 ? { created: slug, warnings } : { created: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'edit_entry',
    description: 'Update content/metadata of an existing entry (allowlist-validated), commit the change. Call describe_components first for the full HTML vocabulary — layout primitives (stack/wrap/card/carousel/column/section), video-embed, and button classes — beyond plain text.',
    inputSchema: {
      slug: z.string(),
      html: z.string().optional(),
      title: z.string().optional(),
      date: z.string().optional(),
      draft: z.boolean().optional(),
      tags: z.array(z.string()).optional(),
      collection: z.string().optional(),
      excerpt: z.string().optional().describe('Short-form summary distinct from the full body — shown on index/listing pages.'),
      featuredImage: z.string().optional().describe('Filename of an image already attached to this entry via add_image_url/add_image_data — the representative thumbnail for index pages and OG image generation.'),
      pillar: z.string().optional().describe('Blog only — which content cluster this entry belongs to (spec §10 item 11).'),
      order: z.number().optional().describe('Docs only — sidebar/next-previous position within its section.'),
      section: z.string().optional().describe('Docs only — sidebar grouping.'),
    },
    handler: async (config, { slug, html, title, date, draft, tags, collection, excerpt, featuredImage, pillar, order, section }, extra) => {
      try {
        await editPost(
          config,
          slug,
          { html, metadata: { title, date, draft, tags, excerpt, featuredImage, pillar, order, section } },
          authorFrom(extra),
          collection ?? 'blog',
        );
        const warnings = html ? lintWritingStyle(html) : [];
        return ok(warnings.length > 0 ? { edited: slug, warnings } : { edited: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'delete_entry',
    description: 'Remove an entry, commit the deletion',
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async (config, { slug, collection }, extra) => {
      try {
        await deletePost(config, slug, authorFrom(extra), collection ?? 'blog');
        return ok({ deleted: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_tokens',
    description:
      "Read the site's current design tokens (colors, lengths) — the effective values, already merged over the built-in defaults for anything not explicitly overridden.",
    handler: async (config) => {
      try {
        return ok(await readTokens(config));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'edit_tokens',
    description:
      'Change design tokens (the site palette + a few lengths) — no CSS file editing needed, generates site/styles/globals.css\'s custom properties at build time. ' +
      'Only known token names are accepted (see read_tokens for the current set); each color needs a "light" and/or "dark" value. ' +
      'Like any other collection, create_draft/publish_content/submit_for_review/discard_draft all work here too — pass slug: "tokens", collection: "tokens".',
    inputSchema: {
      colors: z
        .record(z.string(), z.object({ light: z.string().optional(), dark: z.string().optional() }))
        .optional()
        .describe('e.g. { "color-accent": { "light": "#3355ff", "dark": "#7c9aff" } }'),
      lengths: z.record(z.string(), z.string()).optional().describe('e.g. { "content-width": "42.5rem" }'),
    },
    handler: async (config, { colors, lengths }, extra) => {
      try {
        await writeTokens(config, { colors, lengths }, authorFrom(extra));
        return ok({ edited: 'tokens', tokens: await readTokens(config) });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_nav',
    description:
      "Read the site's current top nav — the plain text links (\"items\") plus the one filled-button call to action (\"cta\") — the effective values, already merged over the built-in defaults for anything not explicitly overridden.",
    handler: async (config) => {
      try {
        return ok(await readNav(config));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'edit_nav',
    description:
      'Change the site\'s top nav — no template editing needed. Pass "items" (the ordered list of plain text links) and/or "cta" (the one button) to replace that part wholesale; whichever you omit keeps its current stored value. ' +
      'Each item needs a "label" and a site-relative "href" (starting with "/") or an https:// URL. ' +
      'Like any other collection, create_draft/publish_content/submit_for_review/discard_draft all work here too — pass slug: "nav", collection: "nav".',
    inputSchema: {
      items: z
        .array(z.object({ label: z.string(), href: z.string() }))
        .optional()
        .describe('e.g. [{ "label": "About", "href": "/about/" }, { "label": "Blog", "href": "/blog/" }]'),
      cta: z.object({ label: z.string(), href: z.string() }).optional().describe('e.g. { "label": "Get Started", "href": "/docs/" }'),
    },
    handler: async (config, { items, cta }, extra) => {
      try {
        await writeNav(config, { items, cta }, authorFrom(extra));
        return ok({ edited: 'nav', nav: await readNav(config) });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_collections',
    description:
      "List every user-registered collection beyond the built-in blog/docs — each entry's own \"name\" (its URL prefix, e.g. /resources/) and \"displayName\" (index page heading). Add a new one with edit_collections; it gets a real route (index page, entries, sitemap/RSS/llms.txt entries) at the next build with zero code changes, reusing create_entry/edit_entry exactly like blog/comparisons already do.",
    handler: async (config) => {
      try {
        return ok(await readCollections(config));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'edit_collections',
    description:
      'Add, rename, or remove a user-registered collection — a whole new page type at a new path (e.g. "resources", "events"), no developer needed. Replaces the full list wholesale (same posture as edit_nav\'s "items"): pass every collection you want to keep, not just the one you\'re changing. ' +
      'Each needs a "name" (lowercase-kebab-case — becomes the real URL prefix, e.g. "resources" -> /resources/) and a "displayName" (the index page heading, e.g. "Resources"). ' +
      'Every registered collection is always "post"-shaped: prose + the existing component vocabulary (stack/wrap/card/carousel/column/section/video-embed), its own flat index page — no sidebar/TOC like docs has, and no extra metadata fields beyond title/date/excerpt/featuredImage/tags. A collection needing those is real, separate, Engineer-reviewed work (schema-registry.ts), not something this tool can do. ' +
      'A name can\'t collide with an existing collection (blog, docs, comparisons, or another registered one) or a reserved singleton name (tokens, nav, collections). Removing a name from this list stops it from being routed/built, but does not delete any entries already committed under it — nothing is ever destroyed.',
    inputSchema: {
      collections: z
        .array(z.object({ name: z.string(), displayName: z.string() }))
        .describe('The complete desired list, e.g. [{ "name": "resources", "displayName": "Resources" }]'),
    },
    handler: async (config, { collections }, extra) => {
      try {
        await writeCollections(config, { collections }, authorFrom(extra));
        return ok({ edited: 'collections', collections: await readCollections(config) });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'create_draft',
    description: "Start the draft branch for an entry. Fails if another draft is already checked out for this slug.",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async (config, { slug, collection }) => {
      try {
        const branch = await createDraftBranch(config, slug, collection ?? 'blog');
        return ok({ branch });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'discard_draft',
    description: "Discard an entry's draft without publishing, releasing the lock on it",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async (config, { slug, collection }) => {
      try {
        await abandonDraft(config, slug, collection ?? 'blog');
        return ok({ discarded: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'publish_content',
    description:
      "Publish an entry's draft — makes it live. Always goes through a real GitHub PR + merge under the hood (opens one if submit_for_review hasn't already), but this one call still does the whole thing and results in live content, same as before. Batch-publishing several entries? Pass revalidateNow: false on every call but the last (or call revalidate standalone once afterward) — one rebuild for N publishes, not N individual rebuilds.",
    inputSchema: { slug: z.string(), collection: z.string().optional(), revalidateNow: z.boolean().optional() },
    handler: async (config, { slug, collection, revalidateNow }) => {
      try {
        const result = await publish(config, slug, collection ?? 'blog', revalidateNow ?? true);
        // `merged: true` only ever means the PR landed on main — it does
        // NOT mean the change is visible on the live site. `live` is the
        // one field that actually answers that, and a failed revalidate
        // surfaces as a `warning`, not silently inside a still-`true`
        // top-level flag. Real friction found live (2026-07-25 field
        // feedback): the old `{ published: true, revalidated: false,
        // revalidateError }` shape read as unconditional success even
        // when the site never rebuilt — this is the same underlying bug
        // `deploy_status` (below) closes the loop on from the other side.
        // `revalidateSkipped` (a deliberate revalidateNow: false) gets a
        // neutral `note`, not the same alarmed `warning` a real failure
        // does — same `live: false` either way, different meaning.
        return ok({
          merged: slug,
          live: result.revalidated,
          prUrl: result.prUrl,
          ...(result.revalidateSkipped
            ? { note: 'Revalidate skipped as requested — call revalidate once after your batch of publishes.' }
            : result.revalidated
              ? {}
              : {
                  warning: `Merged to main, but the site has NOT rebuilt yet: ${result.revalidateError}. Call revalidate to retry, or deploy_status to check current build state.`,
                }),
        });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'submit_for_review',
    description:
      "Open a real GitHub PR for an entry's draft and stop there — for when a human review before it goes live is actually wanted. A later publish_content call reuses this same PR rather than opening a duplicate.",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async (config, { slug, collection }) => {
      try {
        const result = await submitForReview(config, slug, collection ?? 'blog');
        return ok({ submitted: slug, ...result });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'add_image_url',
    description:
      "Attach an image to an entry by URL — fetches it server-side and commits it into the entry's directory, same as a local upload. The site's existing build pipeline resizes it into responsive avif/webp/jpeg variants automatically, regardless of the source size, so this doesn't need to be pre-optimized. EXIF/GPS metadata is stripped from the committed source, same as a local upload. 10MB source size limit.",
    inputSchema: {
      slug: z.string(),
      imageUrl: z.string().describe('URL to fetch the image from'),
      filename: z.string().describe('Target filename — lowercase, ending in .png, .jpg, .jpeg, or .webp'),
      collection: z.string().optional(),
    },
    handler: async (config, { slug, imageUrl, filename, collection }, extra) => {
      try {
        const result = await addImageFromUrl(config, slug, imageUrl, filename, authorFrom(extra), collection ?? 'blog');
        return ok({ attached: slug, ...result });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'add_image_data',
    description:
      "Attach an image to an entry from base64-encoded image data (or a data: URI) — only for small images (icons, small screenshots, well under 1MB). This data has to be generated as literal output text to make the tool call, not just referenced — real testing found even a ~1MB base64 payload (from a ~750KB photo) impractically slow to produce. For anything that isn't small — including a typical phone photo — use add_image_url instead (fetch server-side from a URL, no such ceiling), or the workers/image-upload paste page to get a URL first. The 1MB hard limit exists as a backstop, not a target to aim for. EXIF/GPS metadata is stripped from the committed source, same as a local upload.",
    inputSchema: {
      slug: z.string(),
      imageData: z.string().describe('Base64-encoded image bytes, or a full data: URI'),
      filename: z.string().describe('Target filename — lowercase, ending in .png, .jpg, .jpeg, or .webp'),
      collection: z.string().optional(),
    },
    handler: async (config, { slug, imageData, filename, collection }, extra) => {
      try {
        const result = await addImageFromData(config, slug, imageData, filename, authorFrom(extra), collection ?? 'blog');
        return ok({ attached: slug, ...result });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'restore_entry',
    description:
      "Undo a delete — recreates an entry using its content from right before it was deleted, read straight from git history. Fails if an entry with that slug already exists (nothing to restore over).",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async (config, { slug, collection }, extra) => {
      try {
        await restorePost(config, slug, authorFrom(extra), collection ?? 'blog');
        return ok({ restored: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'rollback_content',
    description:
      "Undo the most recent publish for an entry — restores the version from right before it, through a real GitHub PR + merge just like any other publish (so it's reviewable and shows up in history, not a silent overwrite). Fails if there's no earlier published version.",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async (config, { slug, collection }, extra) => {
      try {
        const result = await rollbackContent(config, slug, authorFrom(extra), collection ?? 'blog');
        // Same shape fix as publish_content, same reason — see that
        // handler's comment.
        return ok({
          rolledBack: slug,
          rolledBackTo: result.rolledBackTo,
          live: result.revalidated,
          prUrl: result.prUrl,
          ...(result.revalidated
            ? {}
            : {
                warning: `Merged to main, but the site has NOT rebuilt yet: ${result.revalidateError}. Call revalidate to retry, or deploy_status to check current build state.`,
              }),
        });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'preview',
    description:
      "Get back a hosted preview URL a reviewer (or you) can open, if PREVIEW_WORKER_URL is configured — omitted otherwise (the branch still exists either way). Use this before publish_content on anything visual — a component composition, an embed, a layout — rather than trusting it renders as expected sight-unseen.",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async (config, { slug, collection }) => {
      try {
        return ok(await preview(config, slug, collection ?? 'blog'));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'revalidate',
    description:
      "Trigger a Cloudflare Pages rebuild via its deploy hook. publish_content already calls this automatically — only needed standalone for batch-publishing (several entries, one rebuild at the end) or recovering from a publish whose automatic revalidate failed.",
    handler: async (config) => {
      try {
        await revalidate(config.deployHookUrl);
        return ok({ revalidated: true });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'search_entries',
    description:
      "Grep-shaped full-text search across every entry in every collection, including draft-only entries (a branch exists, never merged to main) — matches the query against title + raw HTML, case-insensitive substring, not a relevance-ranked search. Distinct from the site's own Pagefind search: that only sees the published live site, not drafts, and isn't a tool a model can call. Real use: hunting stale terminology after a rename, or leftover references to something already removed, across every entry at once instead of reading them one at a time.",
    inputSchema: { query: z.string(), collection: z.string().optional() },
    handler: async (config, { query, collection }) => {
      try {
        return ok(await searchEntries(config, query, collection));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'deploy_status',
    description:
      "Read the most recent Cloudflare Pages deployment's real state — closes the loop publish_content/revalidate leave open, since a deploy hook accepting a POST doesn't prove the build actually succeeded. Real friction found live (2026-07-25 field feedback): without this, confirming a publish actually went live meant leaving the MCP conversation entirely to fetch the site directly.",
    handler: async (config) => {
      try {
        return ok(await deployStatus(config));
      } catch (e) {
        return toolError(e);
      }
    },
  },
];

/**
 * Temporary, deliberately removable — real friction found live 2026-07-22:
 * a connected session's own cached tool list (from before the same-day
 * create_post -> create_entry etc. rename) kept calling the old names and
 * got "tool not found" until it re-discovered the tool list fresh. These
 * aliases just delegate to the renamed tool's own handler, so a
 * stale-cached client keeps working during the transition instead of
 * breaking outright. Not a permanent doubling of the tool surface — the
 * fixed-tool-count principle (spec §2) is about the *real* vocabulary,
 * not a short-lived compatibility shim; delete this block (and the
 * matching allowlist entries in wrangler.toml) once enough time has
 * passed that no connected client plausibly still has the old names
 * cached.
 */
const DEPRECATED_ALIASES: Record<string, string> = {
  list_posts: 'list_entries',
  read_post: 'read_entry',
  create_post: 'create_entry',
  edit_post: 'edit_entry',
  delete_post: 'delete_entry',
  restore_post: 'restore_entry',
  // create_branch renamed 2026-07-27 — real inconsistency caught live:
  // discard_draft was already content-editor-friendly, but the tool that
  // starts the very same draft was still named after the git mechanism
  // underneath it, not the content concept it actually represents.
  create_branch: 'create_draft',
};
export const deprecatedAliasDefs: ToolDef[] = Object.entries(DEPRECATED_ALIASES).flatMap(([oldName, newName]) => {
  const target = toolDefs.find((t) => t.name === newName);
  if (!target) return [];
  return [{ ...target, name: oldName, description: `Deprecated alias for \`${newName}\` — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-22 rename.` }];
});

/**
 * Spec item 18 (§9's Content/Style tiers) — the ONLY tools a Writer
 * session doesn't get. Everything else (content CRUD, images, publish
 * lifecycle, introspection) is shared by both roles; Designer is a
 * strict superset of Writer, not a parallel, equally-restricted tier —
 * a deliberate reading of §9's own framing, since GitHub's real
 * collaborator-permission levels (lib/roles.ts) naturally form a
 * hierarchy (admin/maintain implies write), not a partition.
 */
export const STYLE_TIER_ONLY_TOOLS = ['read_tokens', 'edit_tokens', 'read_nav', 'edit_nav', 'read_collections', 'edit_collections'];

/**
 * The role-based half of item 18's tool-tier filter — index.ts calls
 * this with the role resolved live from GitHub's own collaborator
 * permission (lib/roles.ts::roleFromGitHubPermission), then intersects
 * the result with whatever MCP_TOOL_ALLOWLIST also allows, so the static
 * env var stays a real outer ceiling (delete_entry, deliberately never
 * in that list, stays excluded for every role) and role-gating is a
 * narrower restriction *within* it, not a replacement for it. `null`
 * (not a real collaborator, or below write access) gets zero tools —
 * the deployment default for someone who completed GitHub OAuth but
 * isn't actually trusted with this content repo at all.
 */
export function toolNamesForRole(role: 'writer' | 'designer' | null): string[] {
  const allNames = [...toolDefs, ...deprecatedAliasDefs].map((t) => t.name);
  if (role === 'designer') return allNames;
  if (role === 'writer') return allNames.filter((name) => !STYLE_TIER_ONLY_TOOLS.includes(name));
  return [];
}

/**
 * Mirrors mcp-server/tools.ts::registerTools's `allowedNames` filtering
 * exactly — same "never registered, not just discouraged" defense in depth.
 * `allowedNames` here is already the *combined* result (role tier
 * intersected with the deployment's static MCP_TOOL_ALLOWLIST) — this
 * function itself doesn't know or care which of those two produced it.
 */
export function registerTools(server: McpServer, config: GitHubApiConfig, allowedNames?: string[]): void {
  const allDefs = [...toolDefs, ...deprecatedAliasDefs];
  const defs = allowedNames ? allDefs.filter((t) => allowedNames.includes(t.name)) : allDefs;
  for (const { name, description, inputSchema, handler } of defs) {
    if (inputSchema) {
      server.registerTool(name, { description, inputSchema }, (args, extra) => handler(config, args, extra));
    } else {
      server.registerTool(name, { description }, (extra) => handler(config, undefined, extra));
    }
  }
}
