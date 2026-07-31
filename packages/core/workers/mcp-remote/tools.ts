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
  readSite,
  writeSite,
  readPermissions,
  writePermissions,
  readTaxonomies,
  writeTaxonomies,
  describeTaxonomies,
  revalidate,
  deployStatus,
  searchEntries,
  searchImages,
  listImages,
  type GitHubApiConfig,
} from '../../lib/content-ops-remote.ts';
import type { AuthorIdentity } from '../../lib/content-ops.ts';
import { lintWritingStyle } from '../../lib/style-lint.ts';
import { checkContactFormAccessKey } from '../../lib/content-validation.ts';
import { describeCollections } from '../../lib/schema-registry.ts';
import { describeComponents } from '../../lib/components.ts';
import { searchIcons } from '../../lib/icons.ts';
import type { PermissionSets } from '../../lib/permissions.ts';
import type { NavItem } from '../../lib/nav.ts';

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
 *   handling. One Worker-compatible substitute exists instead:
 *   `add_image` (either a URL, fetched server-side — no size ceiling
 *   beyond MAX_IMAGE_BYTES — or base64 data supplied directly in the
 *   tool call, for when a pasted chat image's bytes are already
 *   available via a code-execution/file-reading tool — real and working,
 *   confirmed 2026-07-22, just capped much smaller for the data path
 *   since it rides inside the tool call itself. Originally two separate
 *   tools, add_image_url/add_image_data, merged into this one 2026-07-30
 *   — a parameter-shape change, not new logic, since both already called
 *   the same underlying commitImageBytes helper). Strips EXIF/GPS
 *   metadata too (2026-07-26, commitImageBytes's own comment in
 *   content-ops-remote.ts) — a pure-JS, no-sharp, format-specific strip,
 *   closing what used to be a real, honestly-documented gap versus the
 *   sharp-backed local path.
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

/**
 * Recursive — a nav item is either a leaf ({label, href}) or a group
 * ({label, items: [...more nav items]}), no depth cap (ROADMAP.md's "Nav
 * dropdown/grouping", lib/nav.ts::NavItem). z.lazy() is Zod's standard
 * pattern for a self-referential schema; the explicit z.ZodType<NavItem>
 * annotation is required for TS to resolve the recursive type at all.
 * Duplicated from mcp-server/tools.ts's identical definition, same
 * existing precedent as every other schema shared between the two servers
 * (e.g. create_entry/update_entry) rather than a new shared-schema module.
 */
const navItemSchema: z.ZodType<NavItem> = z.lazy(() =>
  z.union([
    z.object({ label: z.string(), href: z.string() }),
    z.object({ label: z.string(), items: z.array(navItemSchema) }),
  ]),
);

export const toolDefs: ToolDef[] = [
  {
    name: 'describe_collections',
    description:
      "List every collection this server has (blog, docs, any user-registered ones, tokens, nav, collections, site, permissions, taxonomies) and its shape — extra metadata fields (with real current defaults) for entry-style collections, the known token names for tokens, an example items/cta shape for nav, an example shape for collections/site/permissions/taxonomies. Discover what a collection accepts before calling create_entry/update_entry/update_single (name: \"tokens\"/\"nav\"/\"site\"/\"taxonomies\"/\"collections\")/update_permissions against it. Call describe_taxonomies (not this tool) for live values currently in use per taxonomy.",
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
    name: 'search_icons',
    description:
      "Find a real icon name to use with the icon component (see describe_components) — matches the query against ~1750 Lucide icon names and their upstream keyword tags (e.g. \"cart\" also finds shopping-cart via its own tags), case-insensitive substring, not relevance-ranked. Name matches sort before tag-only matches. Use this instead of guessing an icon name — an unrecognized name gets the whole <icon> element dropped at write time.",
    inputSchema: { query: z.string(), limit: z.number().int().positive().max(50).optional() },
    handler: async (_config, { query, limit }) => {
      try {
        return ok(searchIcons(query, limit ?? 20));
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
    description: 'Create a new entry (allowlist-validated), commit it to the content repo. Call describe_components first for the full HTML vocabulary — layout primitives (stack/wrap/card/carousel/column/section/grid), video-embed, and button classes — beyond plain text.',
    inputSchema: {
      slug: z.string(),
      html: z.string(),
      title: z.string(),
      date: z.string(),
      draft: z.boolean().optional(),
      tags: z.array(z.string()).optional(),
      collection: z.string().optional(),
      excerpt: z.string().optional().describe('Short-form summary distinct from the full body — shown on index/listing pages.'),
      featuredImage: z.string().optional().describe('Filename of an image already attached to this entry via add_image — the representative thumbnail for index pages and OG image generation.'),
      seoMetadata: z.object({
        description: z.string().optional().describe('Meta description / JSON-LD description override. Falls back to excerpt, then the sitewide default.'),
        ogImage: z.string().optional().describe('Filename of an image already attached via add_image, used as the OG/social preview image instead of the generated title card.'),
        canonical: z.string().optional().describe('Canonical URL override, for entries republished or mirrored elsewhere. Defaults to this entry\'s own URL.'),
      }).optional().describe('Per-entry SEO overrides. Omit any field to fall back to the computed default.'),
      category: z.string().optional().describe('Blog only — which content cluster this entry belongs to (spec §10 item 11). No default; a real editorial decision, not guessed.'),
      pillar: z.string().optional().describe('Deprecated alias for "category" (renamed 2026-07-26) — use that instead. Still accepted for sessions with a tool schema cached from before the rename.'),
      taxonomyValues: z
        .record(z.string(), z.union([z.string(), z.array(z.string())]))
        .optional()
        .describe('Values for any registered taxonomy (describe_taxonomies lists what exists and which values are already in use) — e.g. { "content-type": "guide" }. A taxonomy registered as "multi" cardinality takes a string array; "single" takes one string.'),
      order: z.number().optional().describe('Docs only — sidebar/next-previous position within its section.'),
      section: z.string().optional().describe('Docs only — sidebar grouping.'),
      path: z.string().optional().describe('Optional output URL path, independent from slug — e.g. "guides/getting-started" instead of the default flat "/<collection>/<slug>/". Kebab-case segments joined by /. slug stays the identifier for editing/lookups regardless.'),
    },
    handler: async (config, { slug, html, title, date, draft, tags, collection, excerpt, featuredImage, seoMetadata, category, pillar, taxonomyValues, order, section, path }, extra) => {
      try {
        await createPost(
          config,
          slug,
          html,
          { title, date, draft, tags, excerpt, featuredImage, seoMetadata, category: category ?? pillar, taxonomyValues, order, section, path },
          authorFrom(extra),
          collection ?? 'blog',
        );
        const warnings = [...lintWritingStyle(html), ...checkContactFormAccessKey(html, (await readSite(config)).web3formsAccessKey)];
        return ok(warnings.length > 0 ? { created: slug, warnings } : { created: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'update_entry',
    description: 'Update content/metadata of an existing entry (allowlist-validated), commit the change. Call describe_components first for the full HTML vocabulary — layout primitives (stack/wrap/card/carousel/column/section/grid), video-embed, and button classes — beyond plain text.',
    inputSchema: {
      slug: z.string(),
      html: z.string().optional(),
      title: z.string().optional(),
      date: z.string().optional(),
      draft: z.boolean().optional(),
      tags: z.array(z.string()).optional(),
      collection: z.string().optional(),
      excerpt: z.string().optional().describe('Short-form summary distinct from the full body — shown on index/listing pages.'),
      featuredImage: z.string().optional().describe('Filename of an image already attached to this entry via add_image — the representative thumbnail for index pages and OG image generation.'),
      seoMetadata: z.object({
        description: z.string().optional().describe('Meta description / JSON-LD description override. Falls back to excerpt, then the sitewide default.'),
        ogImage: z.string().optional().describe('Filename of an image already attached via add_image, used as the OG/social preview image instead of the generated title card.'),
        canonical: z.string().optional().describe('Canonical URL override, for entries republished or mirrored elsewhere. Defaults to this entry\'s own URL.'),
      }).optional().describe('Per-entry SEO overrides. Omit any field to fall back to the computed default.'),
      category: z.string().optional().describe('Blog only — which content cluster this entry belongs to (spec §10 item 11).'),
      pillar: z.string().optional().describe('Deprecated alias for "category" (renamed 2026-07-26) — use that instead. Still accepted for sessions with a tool schema cached from before the rename.'),
      taxonomyValues: z
        .record(z.string(), z.union([z.string(), z.array(z.string())]))
        .optional()
        .describe('Values for any registered taxonomy (describe_taxonomies lists what exists and which values are already in use) — e.g. { "content-type": "guide" }. A taxonomy registered as "multi" cardinality takes a string array; "single" takes one string.'),
      order: z.number().optional().describe('Docs only — sidebar/next-previous position within its section.'),
      section: z.string().optional().describe('Docs only — sidebar grouping.'),
      path: z.string().optional().describe('Optional output URL path, independent from slug — e.g. "guides/getting-started" instead of the default flat "/<collection>/<slug>/". Kebab-case segments joined by /. slug stays the identifier for editing/lookups regardless.'),
    },
    handler: async (config, { slug, html, title, date, draft, tags, collection, excerpt, featuredImage, seoMetadata, category, pillar, taxonomyValues, order, section, path }, extra) => {
      try {
        await editPost(
          config,
          slug,
          { html, metadata: { title, date, draft, tags, excerpt, featuredImage, seoMetadata, category: category ?? pillar, taxonomyValues, order, section, path } },
          authorFrom(extra),
          collection ?? 'blog',
        );
        const warnings = html
          ? [...lintWritingStyle(html), ...checkContactFormAccessKey(html, (await readSite(config)).web3formsAccessKey)]
          : [];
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
    // Unified generic MCP tool surface (2026-07-31, ROADMAP.md Long-term)
    // — read_tokens/read_nav/read_collections/read_site/read_taxonomies
    // merged into this one tool, name picking which. permissions is
    // deliberately NOT folded in — see update_single's own comment.
    name: 'read_single',
    description:
      'Read one of the site\'s config singles — "tokens" (design tokens), "nav" (top nav), "site" (global identity), "taxonomies" (the taxonomy registry), or "collections" (user-registered collections beyond blog/docs). Each returns the exact shape describe_collections documents for it (colorTokens/navShape/siteShape/taxonomiesShape/collectionsShape). permissions has its own dedicated read_permissions tool instead, not this one.',
    inputSchema: { name: z.enum(['tokens', 'nav', 'site', 'taxonomies', 'collections']) },
    handler: async (config, { name }) => {
      try {
        switch (name) {
          case 'tokens':
            return ok(await readTokens(config));
          case 'nav':
            return ok(await readNav(config));
          case 'site':
            return ok(await readSite(config));
          case 'taxonomies':
            return ok(await readTaxonomies(config));
          case 'collections':
            return ok(await readCollections(config));
          default:
            return toolError(new Error(`read_single: unknown name "${name}"`));
        }
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    // permissions stays split out from read_single/update_single: it's the
    // one tool that controls every other tool's reach
    // (STYLE_TIER_ONLY_TOOLS vs. PERMISSIONS_TIER_ONLY_TOOLS below are
    // separately gated tiers — a Designer gets every other single but
    // never permissions). Folding it in here would mean granting access
    // to any one of tokens/nav/site/taxonomies/collections also grants
    // update_permissions, since role-gating filters by tool name before a
    // handler ever runs, not by argument.
    name: 'update_single',
    description:
      'Change one of the site\'s config singles. Pass "name" plus the one matching data field ("tokens"/"nav"/"site"/"taxonomies"/"collections") for the fields you want to set — whichever sub-fields you omit within it keep their current stored value, same partial-update posture each of these had as its own tool. taxonomies/collections replace their full list wholesale (pass every item you want to keep, not just the one you\'re changing) — same posture they always had. Like any other collection, create_draft/publish_content/submit_for_review/discard_draft all work here too — pass slug/collection matching name, e.g. slug: "nav", collection: "nav". permissions has its own dedicated update_permissions tool instead, not this one.',
    inputSchema: {
      name: z.enum(['tokens', 'nav', 'site', 'taxonomies', 'collections']),
      tokens: z
        .object({
          colors: z
            .record(z.string(), z.object({ light: z.string().optional(), dark: z.string().optional() }))
            .optional()
            .describe('e.g. { "color-accent": { "light": "#3355ff", "dark": "#7c9aff" } }'),
          lengths: z.record(z.string(), z.string()).optional().describe('e.g. { "content-width": "42.5rem" }'),
          durations: z.record(z.string(), z.string()).optional().describe('e.g. { "duration-fast": "150ms" }'),
          easings: z.record(z.string(), z.string()).optional().describe('e.g. { "ease-standard": "cubic-bezier(0.4, 0, 0.2, 1)" }'),
          opacities: z.record(z.string(), z.string()).optional().describe('e.g. { "opacity-muted": "0.6" }'),
          radii: z.record(z.string(), z.string()).optional().describe('e.g. { "radius-md": "0.5rem" }'),
          borderWidths: z.record(z.string(), z.string()).optional().describe('e.g. { "border-width-md": "2px" }'),
          shadows: z
            .record(z.string(), z.object({ light: z.string().optional(), dark: z.string().optional() }))
            .optional()
            .describe('e.g. { "shadow-md": { "light": "0 4px 6px rgba(0, 0, 0, 0.1)", "dark": "0 4px 6px rgba(0, 0, 0, 0.5)" } }'),
          fontSizes: z.record(z.string(), z.string()).optional().describe('e.g. { "font-size-lg": "1.25rem" }'),
          lineHeights: z.record(z.string(), z.string()).optional().describe('e.g. { "line-height-normal": "1.5" }'),
          fontWeights: z.record(z.string(), z.string()).optional().describe('e.g. { "font-weight-bold": "700" }'),
          letterSpacing: z.record(z.string(), z.string()).optional().describe('e.g. { "letter-spacing-wide": "0.03em" }'),
        })
        .optional()
        .describe('Required when name is "tokens". Only known token names are accepted (see read_single with name: "tokens" for the current set); each color/shadow needs a "light" and/or "dark" value, every other category is a plain value.'),
      nav: z
        .object({
          items: z
            .array(navItemSchema)
            .optional()
            .describe(
              'e.g. [{ "label": "About", "href": "/about/" }, { "label": "Resources", "items": [{ "label": "Blog", "href": "/blog/" }, { "label": "Docs", "href": "/docs/" }] }]',
            ),
          cta: z.object({ label: z.string(), href: z.string() }).optional().describe('e.g. { "label": "Get Started", "href": "/docs/" } — always a single link, never a group'),
        })
        .optional()
        .describe('Required when name is "nav". "items" is the ordered list of links and dropdown groups; each item is either a link ("label" + a site-relative "href" starting with "/", or an https:// URL) or a dropdown group ("label" + nested "items", no depth limit). "cta" must always be a link, never a group.'),
      site: z
        .object({
          siteName: z.string().optional(),
          siteUrl: z.string().optional().describe('https:// URL, no trailing slash.'),
          description: z.string().optional().describe('Sitewide default meta description — the fallback when an entry has no seoMetadata.description or excerpt of its own.'),
          sameAs: z.array(z.string()).optional().describe('Social profile URLs (https://), e.g. ["https://github.com/...", "https://twitter.com/..."] — surfaced in Organization structured data.'),
          ogImage: z.string().optional().describe('Absolute https:// URL of an already-hosted image — the sitewide OG image fallback. Unlike entry-level seoMetadata.ogImage, there\'s no per-entry directory a single\'s image can attach to via add_image.'),
          aiCrawlerAllowlist: z.array(z.string()).optional().describe('User-agent substrings allowed past the AI-crawler block in robots.txt.'),
          web3formsAccessKey: z.string().optional().describe('Web3Forms access key backing every contact-form on the site — get one free at web3forms.com. Designed to be public/baked into static output, not a secret to keep out of content.'),
          turnstileSiteKey: z.string().optional().describe('Optional Cloudflare Turnstile public site key — adds real bot-verification to every contact-form on top of the always-on honeypot. Requires a paid Web3Forms plan (Turnstile is a Web3Forms Pro feature) with turnstile chosen as the captcha provider there; the secret key is configured in the Web3Forms dashboard, never here. Omit to stay on the free honeypot-only default.'),
          imageDescriptionApiKey: z.string().optional().describe('Optional Anthropic API key. When set, uploading an image (add_image) auto-generates a searchable description + accessibility alt text for it (a small per-upload cost billed to this key). The description powers search_images/list_images; the alt text auto-fills any <img> you leave without alt. Unset = feature off, no calls, no cost. Unlike the Web3Forms key this is a real secret, stored in the git-tracked site config like the others.'),
        })
        .optional()
        .describe('Required when name is "site". Pass only the fields you want to set; whichever you omit keeps its current stored value (or the env-var default, if never overridden).'),
      taxonomies: z
        .array(
          z.object({
            name: z.string(),
            displayName: z.string(),
            collections: z.array(z.string()).describe('e.g. ["blog", "comparisons"]'),
            cardinality: z.enum(['single', 'multi']),
            vocabulary: z.array(z.string()).optional().describe('Fixed allowed values. Omit for free-form.'),
          }),
        )
        .optional()
        .describe('Required when name is "taxonomies" — the complete desired list, e.g. [{ "name": "content-type", "displayName": "Content Type", "collections": ["blog"], "cardinality": "single", "vocabulary": ["guide", "reference", "comparison"] }]. Not enforced at write time yet (create_entry/update_entry accept any taxonomyValues shape) — this registry is the documentation/discoverability layer (describe_taxonomies), not a hard gate. A name can\'t collide with "tags" or "category".'),
      collections: z
        .array(z.object({ name: z.string(), displayName: z.string(), shape: z.enum(['post', 'page']).optional() }))
        .optional()
        .describe('Required when name is "collections" — the complete desired list, e.g. [{ "name": "resources", "displayName": "Resources" }, { "name": "pricing", "displayName": "Pricing", "shape": "page" }]. "shape": "post" (default) gets its own flat index page and category clustering; "page" gets neither (standalone marketing pages). A name can\'t collide with an existing collection or a reserved single name.'),
    },
    handler: async (config, { name, tokens, nav, site, taxonomies, collections }, extra) => {
      try {
        switch (name) {
          case 'tokens': {
            if (!tokens) throw new Error('update_single: "tokens" data is required when name is "tokens"');
            await writeTokens(config, tokens, authorFrom(extra));
            return ok({ edited: 'tokens', tokens: await readTokens(config) });
          }
          case 'nav': {
            if (!nav) throw new Error('update_single: "nav" data is required when name is "nav"');
            await writeNav(config, nav, authorFrom(extra));
            return ok({ edited: 'nav', nav: await readNav(config) });
          }
          case 'site': {
            if (!site) throw new Error('update_single: "site" data is required when name is "site"');
            await writeSite(config, site, authorFrom(extra));
            return ok({ edited: 'site', site: await readSite(config) });
          }
          case 'taxonomies': {
            if (!taxonomies) throw new Error('update_single: "taxonomies" data is required when name is "taxonomies"');
            await writeTaxonomies(config, { taxonomies }, authorFrom(extra));
            return ok({ edited: 'taxonomies', taxonomies: await readTaxonomies(config) });
          }
          case 'collections': {
            if (!collections) throw new Error('update_single: "collections" data is required when name is "collections"');
            await writeCollections(config, { collections }, authorFrom(extra));
            return ok({ edited: 'collections', collections: await readCollections(config) });
          }
          default:
            return toolError(new Error(`update_single: unknown name "${name}"`));
        }
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'describe_taxonomies',
    description:
      'List every registered taxonomy plus every distinct value currently in use for it, computed live across its applicable collections. Call this before writing taxonomyValues on an entry, so you reuse an existing value instead of accidentally minting a near-duplicate (e.g. "Guide" vs "guide").',
    handler: async (config) => {
      try {
        return ok(await describeTaxonomies(config));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_permissions',
    description:
      "Read who can do what on this remote server. Two parts: \"roles\" (permission-set name -> the tool names it grants — writer/editor/designer/dev are the built-in defaults, listed here only where explicitly overridden) and \"assignments\" (GitHub username -> role name). A username with no explicit assignment falls back to GitHub's own collaborator permission level (admin/maintain -> designer, write -> writer) — this only shows what's been overridden through content, same posture as read_site.",
    handler: async (config) => {
      try {
        return ok(await readPermissions(config));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'update_permissions',
    description:
      "Change who can do what. Grants access — use with real care, this is the one tool that controls every other tool's reach. " +
      '"roles" merges by name over the built-in writer/editor/designer/dev tool lists: defining "writer" replaces the built-in writer list; defining a new name (e.g. "marketing") adds a wholly new permission set. Pass the complete tool-name list for any role you set, not a delta. ' +
      '"assignments" merges by username: pass only the usernames you want to add or change, existing ones not mentioned keep their current assignment. Call describe_collections first to see every real tool name that exists. ' +
      'Like any other collection, create_draft/publish_content/submit_for_review/discard_draft all work here too — pass slug: "permissions", collection: "permissions".',
    inputSchema: {
      roles: z
        .record(z.string(), z.array(z.string()))
        .optional()
        .describe('e.g. { "editor": ["create_entry", "update_entry", "publish_content", ...] }'),
      assignments: z
        .record(z.string(), z.string())
        .optional()
        .describe('e.g. { "octocat": "editor" } — GitHub username -> role name (built-in or one defined in "roles").'),
    },
    handler: async (config, { roles, assignments }, extra) => {
      try {
        await writePermissions(config, { roles, assignments }, authorFrom(extra));
        return ok({ edited: 'permissions', permissions: await readPermissions(config) });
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
    // Deliberately NOT merged into publish_content the way the local
    // server's identical-named pair was (2026-07-30, Mid-term
    // tool-surface consolidation) — checked directly, not assumed to
    // match: on the local server, submit_for_review is genuinely just
    // publish(slug, 'pr', ...), an alternate *mode* of the exact same
    // single call. Here, this opens a PR and deliberately *stops*,
    // reused later by a real publish_content call that merges it — a
    // real two-phase workflow (open-and-wait-for-review vs.
    // open-or-reuse-and-merge), not two paths to the same outcome.
    // Collapsing that into one "mode" parameter would mean
    // publish_content sometimes merges and sometimes doesn't depending
    // on a flag, which is a real behavior change, not a parameter-shape
    // one — so it stays two tools here.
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
    // Merged from the previous add_image pair
    // (2026-07-30, Mid-term tool-surface consolidation) — a parameter-
    // shape change, not new logic: both already called the same
    // underlying commitImageBytes helper, differing only in how the
    // buffer gets sourced (fetch vs. base64-decode). Exactly one of
    // imageUrl/imageData is required; the handler picks the underlying
    // function to call based on which was actually provided, same
    // "explicit, not silently defaulted" posture as any other either/or
    // input in this codebase.
    name: 'add_image',
    description:
      "Attach an image to an entry, either by URL (fetched server-side) or from base64-encoded image data — exactly one of imageUrl/imageData required. imageUrl: fetches server-side and commits it into the entry's directory, same as a local upload, no practical size ceiling below the 10MB source limit — prefer this for anything that isn't tiny (including a typical phone photo). imageData: only for small images (icons, small screenshots, well under 1MB) — the base64 payload has to be generated as literal output text to make the tool call, not just referenced, and real testing found even a ~1MB payload (from a ~750KB photo) impractically slow to produce; use imageUrl instead (or the workers/image-upload paste page to get a URL first) for anything bigger. The site's existing build pipeline resizes either into responsive avif/webp/jpeg variants automatically. EXIF/GPS metadata is stripped from the committed source either way.",
    inputSchema: {
      slug: z.string(),
      imageUrl: z.string().optional().describe('URL to fetch the image from. Exactly one of imageUrl/imageData is required.'),
      imageData: z.string().optional().describe('Base64-encoded image bytes, or a full data: URI — only for small images, well under 1MB. Exactly one of imageUrl/imageData is required.'),
      filename: z.string().describe('Target filename — lowercase, ending in .png, .jpg, .jpeg, or .webp'),
      collection: z.string().optional(),
    },
    handler: async (config, { slug, imageUrl, imageData, filename, collection }, extra) => {
      if (Boolean(imageUrl) === Boolean(imageData)) {
        return toolError(new Error('Exactly one of imageUrl or imageData is required (not both, not neither).'));
      }
      try {
        const result = imageUrl
          ? await addImageFromUrl(config, slug, imageUrl, filename, authorFrom(extra), collection ?? 'blog')
          : await addImageFromData(config, slug, imageData!, filename, authorFrom(extra), collection ?? 'blog');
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
    name: 'search_images',
    description:
      "Grep-shaped substring search over every uploaded image's auto-generated description + alt text, across every entry in every collection (drafts included) — case-insensitive, not relevance-ranked, same posture as search_entries. Returns each match's collection/slug/filename/description/altText, enough to reference the image (<img src=\"<filename>\">) without a separate read. Use this to find an existing image by what's in it instead of remembering filenames. Only images uploaded while an image-description API key was configured (see edit_site) appear here.",
    inputSchema: { query: z.string(), collection: z.string().optional() },
    handler: async (config, { query, collection }) => {
      try {
        return ok(await searchImages(config, query, collection));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'list_images',
    description:
      "List every uploaded image with an auto-generated description across every entry (drafts included) — collection/slug/filename/description/altText for each, no query filter. The whole media library at once; use search_images to filter by what's in an image. Only images uploaded while an image-description API key was configured (see edit_site) appear here.",
    inputSchema: { collection: z.string().optional() },
    handler: async (config, { collection }) => {
      try {
        return ok(await listImages(config, collection));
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
  edit_post: 'update_entry',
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
 * Same "stale-cached client keeps working" reasoning as
 * deprecatedAliasDefs above, but hand-written rather than generic
 * delegation: the 2026-07-31 read_single/update_single unification
 * (ROADMAP.md Long-term, "unified generic MCP tool surface") changed
 * *argument shape*, not just the name, for these ten — a cached client
 * still calling edit_tokens({ colors: {...} }) can't be satisfied by
 * just re-pointing at update_single's handler, which expects
 * { name: "tokens", tokens: { colors: {...} } } instead. Each of these
 * bodies is the exact original tool logic, kept alive verbatim under
 * its old name/shape. Same removability posture as the block above —
 * delete once no connected client plausibly still has the old names
 * cached (and drop the ten matching entries from STYLE_TIER_ONLY_TOOLS
 * at the same time).
 */
export const deprecatedSingleAliasDefs: ToolDef[] = [
  {
    name: 'read_tokens',
    description: 'Deprecated alias for `read_single` (name: "tokens") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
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
    description: 'Deprecated alias for `update_single` (name: "tokens", tokens: {...}) — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    inputSchema: {
      colors: z.record(z.string(), z.object({ light: z.string().optional(), dark: z.string().optional() })).optional(),
      lengths: z.record(z.string(), z.string()).optional(),
      durations: z.record(z.string(), z.string()).optional(),
      easings: z.record(z.string(), z.string()).optional(),
      opacities: z.record(z.string(), z.string()).optional(),
      radii: z.record(z.string(), z.string()).optional(),
      borderWidths: z.record(z.string(), z.string()).optional(),
      shadows: z.record(z.string(), z.object({ light: z.string().optional(), dark: z.string().optional() })).optional(),
      fontSizes: z.record(z.string(), z.string()).optional(),
      lineHeights: z.record(z.string(), z.string()).optional(),
      fontWeights: z.record(z.string(), z.string()).optional(),
      letterSpacing: z.record(z.string(), z.string()).optional(),
    },
    handler: async (config, args, extra) => {
      try {
        await writeTokens(config, args, authorFrom(extra));
        return ok({ edited: 'tokens', tokens: await readTokens(config) });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_nav',
    description: 'Deprecated alias for `read_single` (name: "nav") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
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
    description: 'Deprecated alias for `update_single` (name: "nav", nav: {...}) — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    inputSchema: {
      items: z.array(navItemSchema).optional(),
      cta: z.object({ label: z.string(), href: z.string() }).optional(),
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
    name: 'read_site',
    description: 'Deprecated alias for `read_single` (name: "site") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    handler: async (config) => {
      try {
        return ok(await readSite(config));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'edit_site',
    description: 'Deprecated alias for `update_single` (name: "site", site: {...}) — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    inputSchema: {
      siteName: z.string().optional(),
      siteUrl: z.string().optional(),
      description: z.string().optional(),
      sameAs: z.array(z.string()).optional(),
      ogImage: z.string().optional(),
      aiCrawlerAllowlist: z.array(z.string()).optional(),
      web3formsAccessKey: z.string().optional(),
      turnstileSiteKey: z.string().optional(),
      imageDescriptionApiKey: z.string().optional(),
    },
    handler: async (config, args, extra) => {
      try {
        await writeSite(config, args, authorFrom(extra));
        return ok({ edited: 'site', site: await readSite(config) });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_collections',
    description: 'Deprecated alias for `read_single` (name: "collections") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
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
    description: 'Deprecated alias for `update_single` (name: "collections", collections: [...]) — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    inputSchema: {
      collections: z.array(z.object({ name: z.string(), displayName: z.string(), shape: z.enum(['post', 'page']).optional() })),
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
    name: 'read_taxonomies',
    description: 'Deprecated alias for `read_single` (name: "taxonomies") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    handler: async (config) => {
      try {
        return ok(await readTaxonomies(config));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'edit_taxonomies',
    description: 'Deprecated alias for `update_single` (name: "taxonomies", taxonomies: [...]) — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    inputSchema: {
      taxonomies: z.array(
        z.object({
          name: z.string(),
          displayName: z.string(),
          collections: z.array(z.string()),
          cardinality: z.enum(['single', 'multi']),
          vocabulary: z.array(z.string()).optional(),
        }),
      ),
    },
    handler: async (config, { taxonomies }, extra) => {
      try {
        await writeTaxonomies(config, { taxonomies }, authorFrom(extra));
        return ok({ edited: 'taxonomies', taxonomies: await readTaxonomies(config) });
      } catch (e) {
        return toolError(e);
      }
    },
  },
];

/**
 * Style-tier tools (theming/config, not content) — exclusive to
 * designer/dev in the built-in defaults below. Kept as a named export
 * since roles.test.ts and STYLE_TIER_ONLY_TOOLS' historical callers both
 * still reason about "the style-only tools" as a concept, even though the
 * writer/editor/designer/dev split (lib/permissions.ts, generalized
 * 2026-07-26 from the original fixed Content/Style split — spec §9) now
 * expresses it as an allowlist per role, not a single denylist.
 */
// The ten pre-2026-07-31 names are included too (deprecatedSingleAliasDefs
// below registers them for stale-cached clients) — they must stay on the
// exact same tier as read_single/update_single, the tools they alias,
// otherwise a writer/editor role would gain style-tier access through the
// back door of an old cached tool name that this list no longer mentions.
export const STYLE_TIER_ONLY_TOOLS = [
  'read_single',
  'update_single',
  'read_tokens',
  'edit_tokens',
  'read_nav',
  'edit_nav',
  'read_collections',
  'edit_collections',
  'read_site',
  'edit_site',
  'read_taxonomies',
  'edit_taxonomies',
];

/** Publish-lifecycle tools — exclusive to editor/designer/dev. A plain Writer can create/edit/draft/submit for review, but can't push anything live themselves; that's the entire distinguishing capability of Editor. */
export const PUBLISH_TIER_ONLY_TOOLS = ['publish_content', 'rollback_content', 'restore_entry', 'deploy_status', 'revalidate'];

/** The one tool that controls every other tool's reach — exclusive to designer/dev, never delegable to editor (an Editor who could self-grant Designer access wouldn't really be gated at all). */
export const PERMISSIONS_TIER_ONLY_TOOLS = ['read_permissions', 'update_permissions'];

/**
 * Spec item 18 (§9's tiers, generalized 2026-07-26 — see
 * lib/permissions.ts's own module docstring for the full "why") — the
 * built-in writer/editor/designer/dev tool lists, computed live from the
 * real tool registry rather than hardcoded (so a newly added tool
 * automatically lands in the right tiers by default). An adopter's own
 * permissions/permissions.json (lib/permissions.ts's `roles`) merges OVER
 * this by name: redefining "writer" replaces this list; a wholly new name
 * adds a new tier alongside these four.
 *
 * Each tier is additive over the last (editor ⊇ writer, designer ⊇
 * editor, dev ⊇ designer) — a deliberate reading of §9's own framing,
 * since GitHub's real collaborator-permission levels (lib/roles.ts)
 * naturally form a hierarchy (admin/maintain implies write), not a
 * partition. Only writer/designer are reachable via that GitHub-derived
 * auto-fallback (lib/roles.ts::roleFromGitHubPermission) — editor/dev are
 * opt-in only, via an explicit assignments entry, so nobody's default
 * access changes just from this generalization landing.
 */
export function builtinPermissionSets(): PermissionSets {
  const allNames = [...toolDefs, ...deprecatedAliasDefs, ...deprecatedSingleAliasDefs].map((t) => t.name);
  const excluding = (...tiers: string[][]) => allNames.filter((name) => !tiers.some((tier) => tier.includes(name)));
  return {
    writer: excluding(STYLE_TIER_ONLY_TOOLS, PUBLISH_TIER_ONLY_TOOLS, PERMISSIONS_TIER_ONLY_TOOLS),
    editor: excluding(STYLE_TIER_ONLY_TOOLS, PERMISSIONS_TIER_ONLY_TOOLS),
    designer: excluding(PERMISSIONS_TIER_ONLY_TOOLS),
    dev: allNames,
  };
}

/**
 * The role-based half of item 18's tool-tier filter — index.ts calls this
 * with the role NAME resolved live (an explicit lib/permissions.ts
 * assignment if one exists for this GitHub username, else the same
 * GitHub-collaborator-permission fallback as before), and the custom
 * `roles` map read from the same permissions single. The result gets
 * intersected with whatever MCP_TOOL_ALLOWLIST also allows, so the static
 * env var stays a real outer ceiling (delete_entry, deliberately never in
 * that list, stays excluded for every role) and role-gating is a narrower
 * restriction *within* it, not a replacement for it. `null` (not a real
 * collaborator, below write access, or an assigned role name nobody
 * defined) gets zero tools — the deployment default for someone who
 * completed GitHub OAuth but isn't actually trusted with this content
 * repo at all.
 */
export function toolNamesForRole(roleName: string | null, customSets: PermissionSets = {}): string[] {
  if (roleName === null) return [];
  const sets = { ...builtinPermissionSets(), ...customSets };
  return sets[roleName] ?? [];
}

/**
 * Mirrors mcp-server/tools.ts::registerTools's `allowedNames` filtering
 * exactly — same "never registered, not just discouraged" defense in depth.
 * `allowedNames` here is already the *combined* result (role tier
 * intersected with the deployment's static MCP_TOOL_ALLOWLIST) — this
 * function itself doesn't know or care which of those two produced it.
 */
export function registerTools(server: McpServer, config: GitHubApiConfig, allowedNames?: string[]): void {
  const allDefs = [...toolDefs, ...deprecatedAliasDefs, ...deprecatedSingleAliasDefs];
  const defs = allowedNames ? allDefs.filter((t) => allowedNames.includes(t.name)) : allDefs;
  for (const { name, description, inputSchema, handler } of defs) {
    if (inputSchema) {
      server.registerTool(name, { description, inputSchema }, (args, extra) => handler(config, args, extra));
    } else {
      server.registerTool(name, { description }, (extra) => handler(config, undefined, extra));
    }
  }
}
