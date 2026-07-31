import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js';
import type { ServerRequest, ServerNotification } from '@modelcontextprotocol/sdk/types.js';
import * as contentOps from '../lib/content-ops.ts';
import type { AuthorIdentity, PublishMode } from '../lib/content-ops.ts';
import type { NavItem } from '../lib/nav.ts';
import { InProcessLock, type Lock } from '../lib/lock.ts';
import { lintWritingStyle } from '../lib/style-lint.ts';
import { checkContactFormAccessKey } from '../lib/content-validation.ts';
import { describeCollections } from '../lib/schema-registry.ts';
import { describeComponents } from '../lib/components.ts';
import { searchIcons } from '../lib/icons.ts';

const lock: Lock = new InProcessLock();
const CONTENT_REPO_LOCK_KEY = 'content-repo';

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

function withLock<T>(fn: () => T): Promise<T> {
  return lock.acquire(CONTENT_REPO_LOCK_KEY, fn);
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema?: z.ZodRawShape;
  handler: (args: any, extra: Extra) => Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }>;
}

/**
 * Recursive — a nav item is either a leaf ({label, href}) or a group
 * ({label, items: [...more nav items]}), no depth cap (ROADMAP.md's "Nav
 * dropdown/grouping", lib/nav.ts::NavItem). z.lazy() is Zod's standard
 * pattern for a self-referential schema; the explicit z.ZodType<NavItem>
 * annotation is required for TS to resolve the recursive type at all
 * (inference alone can't, same reason lib/nav.ts's own NavItem needs an
 * explicit union type rather than an inferred one).
 */
const navItemSchema: z.ZodType<NavItem> = z.lazy(() =>
  z.union([
    z.object({ label: z.string(), href: z.string() }),
    z.object({ label: z.string(), items: z.array(navItemSchema) }),
  ]),
);

// Central, introspectable list of every MCP tool this server exposes — the
// single source consumed both by registerTools() below and by the
// build-time-generated MCP Tool Reference docs page (site/docs-reference.ts
// imports this export directly; each entry already carries the
// {name, description, inputSchema} triple that page needs).
export const toolDefs: ToolDef[] = [
  {
    name: 'describe_collections',
    description:
      "List every collection this server has (blog, docs, any user-registered ones, tokens, nav, collections, site, permissions, taxonomies) and its shape — extra metadata fields (with real current defaults) for entry-style collections, the known token names for tokens, an example items/cta shape for nav, an example shape for collections/site/permissions/taxonomies. Discover what a collection accepts before calling create_entry/update_entry/update_single (name: \"tokens\"/\"nav\"/\"site\"/\"taxonomies\"/\"collections\")/update_permissions against it. Call describe_taxonomies (not this tool) for live values currently in use per taxonomy.",
    handler: async () => {
      try {
        return ok(describeCollections(contentOps.readCollections().collections));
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
    handler: async ({ query, limit }) => {
      try {
        return ok(searchIcons(query, limit ?? 20));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'list_entries',
    description:
      'List entries from a collection, each with its editorial status (drafting / in review / changes requested / published / archived) derived from git/PR state',
    inputSchema: { collection: z.string().optional() },
    handler: async ({ collection }) => {
      try {
        return ok(await contentOps.listPosts(collection ?? 'blog'));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_entry',
    description: "Read an entry's content and metadata",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async ({ slug, collection }) => {
      try {
        return ok(contentOps.readPost(slug, collection ?? 'blog'));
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
      featuredImage: z.string().optional().describe('Filename of an image already attached to this entry via upload_image — the representative thumbnail for index pages and OG image generation.'),
      seoMetadata: z.object({
        description: z.string().optional().describe('Meta description / JSON-LD description override. Falls back to excerpt, then the sitewide default.'),
        ogImage: z.string().optional().describe('Filename of an image already attached via upload_image, used as the OG/social preview image instead of the generated title card.'),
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
    handler: async ({ slug, html, title, date, draft, tags, collection, excerpt, featuredImage, seoMetadata, category, pillar, taxonomyValues, order, section, path }, extra) => {
      try {
        await withLock(() =>
          contentOps.createPost(
            slug,
            html,
            { title, date, draft, tags, excerpt, featuredImage, seoMetadata, category: category ?? pillar, taxonomyValues, order, section, path },
            authorFrom(extra),
            collection ?? 'blog',
          ),
        );
        const warnings = [...lintWritingStyle(html), ...checkContactFormAccessKey(html, contentOps.readSite().web3formsAccessKey)];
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
      featuredImage: z.string().optional().describe('Filename of an image already attached to this entry via upload_image — the representative thumbnail for index pages and OG image generation.'),
      seoMetadata: z.object({
        description: z.string().optional().describe('Meta description / JSON-LD description override. Falls back to excerpt, then the sitewide default.'),
        ogImage: z.string().optional().describe('Filename of an image already attached via upload_image, used as the OG/social preview image instead of the generated title card.'),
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
    handler: async ({ slug, html, title, date, draft, tags, collection, excerpt, featuredImage, seoMetadata, category, pillar, taxonomyValues, order, section, path }, extra) => {
      try {
        await withLock(() =>
          contentOps.editPost(
            slug,
            { html, metadata: { title, date, draft, tags, excerpt, featuredImage, seoMetadata, category: category ?? pillar, taxonomyValues, order, section, path } },
            authorFrom(extra),
            collection ?? 'blog',
          ),
        );
        const warnings = html
          ? [...lintWritingStyle(html), ...checkContactFormAccessKey(html, contentOps.readSite().web3formsAccessKey)]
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
    handler: async ({ slug, collection }, extra) => {
      try {
        await withLock(() => contentOps.deletePost(slug, authorFrom(extra), collection ?? 'blog'));
        return ok({ deleted: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    // Unified generic MCP tool surface (2026-07-31, ROADMAP.md Long-term)
    // — read_tokens/read_nav/read_collections/read_site/read_taxonomies
    // merged into this one tool, name picking which. Entries
    // (create_entry/read_entry/update_entry/...) were already generic
    // across every collection; these five "singles" were the real
    // remaining per-shape pair. permissions is deliberately NOT folded
    // in here — see update_single's own comment for why it stays on its
    // own dedicated read_permissions/update_permissions pair instead.
    name: 'read_single',
    description:
      'Read one of the site\'s config singles — "tokens" (design tokens), "nav" (top nav), "site" (global identity), "taxonomies" (the taxonomy registry), or "collections" (user-registered collections beyond blog/docs). Each returns the exact shape describe_collections documents for it (colorTokens/navShape/siteShape/taxonomiesShape/collectionsShape). permissions has its own dedicated read_permissions tool instead, not this one.',
    inputSchema: { name: z.enum(['tokens', 'nav', 'site', 'taxonomies', 'collections']) },
    handler: async ({ name }) => {
      try {
        switch (name) {
          case 'tokens':
            return ok(contentOps.readTokens());
          case 'nav':
            return ok(contentOps.readNav());
          case 'site':
            return ok(contentOps.readSite());
          case 'taxonomies':
            return ok(contentOps.readTaxonomies());
          case 'collections':
            return ok(contentOps.readCollections());
          default:
            return toolError(new Error(`read_single: unknown name "${name}"`));
        }
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    // permissions stays split out from read_single/update_single on
    // purpose: it's the one tool that controls every other tool's
    // reach (workers/mcp-remote's STYLE_TIER_ONLY_TOOLS vs.
    // PERMISSIONS_TIER_ONLY_TOOLS are separately gated tiers — a
    // Designer gets every other single but never permissions). Folding
    // it into the same generic tool as tokens/nav/site/taxonomies/
    // collections would mean granting access to any one of those also
    // grants update_permissions, since role-gating filters by tool name
    // before a handler ever runs, not by argument. This local server
    // has no role tiers of its own (it stays full-access regardless —
    // see read_permissions' own description) but the tool surface is
    // shared code with the remote server, so the split has to hold here
    // too.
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
          ogImage: z.string().optional().describe('Absolute https:// URL of an already-hosted image — the sitewide OG image fallback. Unlike entry-level seoMetadata.ogImage, there\'s no per-entry directory a single\'s image can attach to via upload_image.'),
          aiCrawlerAllowlist: z.array(z.string()).optional().describe('User-agent substrings allowed past the AI-crawler block in robots.txt.'),
          web3formsAccessKey: z.string().optional().describe('Web3Forms access key backing every contact-form on the site — get one free at web3forms.com. Designed to be public/baked into static output, not a secret to keep out of content.'),
          turnstileSiteKey: z.string().optional().describe('Optional Cloudflare Turnstile public site key — adds real bot-verification to every contact-form on top of the always-on honeypot. Requires a paid Web3Forms plan (Turnstile is a Web3Forms Pro feature) with turnstile chosen as the captcha provider there; the secret key is configured in the Web3Forms dashboard, never here. Omit to stay on the free honeypot-only default.'),
          imageDescriptionApiKey: z.string().optional().describe('Optional Anthropic API key. When set, uploading an image (upload_image) auto-generates a searchable description + accessibility alt text for it (a small per-upload cost billed to this key). The description powers search_images/list_images; the alt text auto-fills any <img> you leave without alt. Unset = feature off, no calls, no cost. Unlike the Web3Forms key this is a real secret, stored in the git-tracked site config like the others.'),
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
    handler: async ({ name, tokens, nav, site, taxonomies, collections }, extra) => {
      try {
        switch (name) {
          case 'tokens': {
            if (!tokens) throw new Error('update_single: "tokens" data is required when name is "tokens"');
            await withLock(() => contentOps.writeTokens(tokens, authorFrom(extra)));
            return ok({ edited: 'tokens', tokens: contentOps.readTokens() });
          }
          case 'nav': {
            if (!nav) throw new Error('update_single: "nav" data is required when name is "nav"');
            await withLock(() => contentOps.writeNav(nav, authorFrom(extra)));
            return ok({ edited: 'nav', nav: contentOps.readNav() });
          }
          case 'site': {
            if (!site) throw new Error('update_single: "site" data is required when name is "site"');
            await withLock(() => contentOps.writeSite(site, authorFrom(extra)));
            return ok({ edited: 'site', site: contentOps.readSite() });
          }
          case 'taxonomies': {
            if (!taxonomies) throw new Error('update_single: "taxonomies" data is required when name is "taxonomies"');
            await withLock(() => contentOps.writeTaxonomies({ taxonomies }, authorFrom(extra)));
            return ok({ edited: 'taxonomies', taxonomies: contentOps.readTaxonomies() });
          }
          case 'collections': {
            if (!collections) throw new Error('update_single: "collections" data is required when name is "collections"');
            await withLock(() => contentOps.writeCollections({ collections }, authorFrom(extra)));
            return ok({ edited: 'collections', collections: contentOps.readCollections() });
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
    name: 'read_permissions',
    description:
      "Read who can do what on the remote MCP server (this local server stays full-access regardless — permissions only govern workers/mcp-remote). Two parts: \"roles\" (permission-set name -> the tool names it grants — writer/editor/designer/dev are the built-in defaults, listed here only where explicitly overridden) and \"assignments\" (GitHub username -> role name). A username with no explicit assignment falls back to GitHub's own collaborator permission level (admin/maintain -> designer, write -> writer).",
    handler: async () => {
      try {
        return ok(contentOps.readPermissions());
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'update_permissions',
    description:
      "Change who can do what on the remote MCP server. Grants access — use with real care, this is the one tool that controls every other tool's reach there. " +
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
    handler: async ({ roles, assignments }, extra) => {
      try {
        await withLock(() => contentOps.writePermissions({ roles, assignments }, authorFrom(extra)));
        return ok({ edited: 'permissions', permissions: contentOps.readPermissions() });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'describe_taxonomies',
    description:
      'List every registered taxonomy plus every distinct value currently in use for it, computed live across its applicable collections. Call this before writing taxonomyValues on an entry, so you reuse an existing value instead of accidentally minting a near-duplicate (e.g. "Guide" vs "guide").',
    handler: async () => {
      try {
        return ok(contentOps.describeTaxonomies());
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'upload_image',
    description:
      'Upload an image (base64-encoded) into an existing entry\'s image directory and commit it to the content repo. ' +
      'Reference it in the entry\'s HTML as <img src="<filename>" alt="...">, a bare filename — do not write ' +
      '<picture>/srcset/width/height, those are generated automatically at build time.',
    inputSchema: {
      slug: z.string(),
      filename: z.string(),
      data: z.string().describe('Base64-encoded image bytes (png, jpg/jpeg, or webp)'),
      collection: z.string().optional(),
    },
    handler: async ({ slug, filename, data, collection }, extra) => {
      try {
        const buffer = Buffer.from(data, 'base64');
        const result = await withLock(() =>
          contentOps.addImage(slug, filename, buffer, authorFrom(extra), collection ?? 'blog'),
        );
        return ok({ uploaded: filename, src: filename, ...result });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'create_draft',
    description:
      'Start (or resume) the draft branch for an entry. Fails if another draft is already checked out for this slug — see spec §5.4 "Per-entry draft locking".',
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async ({ slug, collection }) => {
      try {
        const branch = await withLock(() => contentOps.createDraftBranch(slug, collection ?? 'blog'));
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
    handler: async ({ slug, collection }) => {
      try {
        await withLock(() => contentOps.abandonDraft(slug, collection ?? 'blog'));
        return ok({ discarded: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'diff',
    description: "Show an entry's draft-branch changes against main (or another ref)",
    inputSchema: { slug: z.string(), against: z.string().optional(), collection: z.string().optional() },
    handler: async ({ slug, against, collection }) => {
      try {
        return ok({ diff: contentOps.diff(slug, against, collection ?? 'blog') });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    // Merged from the previous publish_content/submit_for_review pair
    // (2026-07-30, Mid-term tool-surface consolidation) — mirrors this
    // project's own PUBLISH_MODE config-switch philosophy at the
    // tool-surface level: `mode` overrides the env-var default per call
    // instead of needing a second tool for the one alternate path.
    // Confirmed safe to merge only on *this* server before doing it —
    // the remote server's submit_for_review is NOT just an alternate
    // mode of the same call (it opens a PR and deliberately stops there,
    // reused later by a real merge), so it stays two tools there; see
    // that file's own comment.
    name: 'publish_content',
    description:
      "Publish an entry's draft — makes it live. mode picks direct git merge vs. open+merge a real GitHub PR; omit it to use whatever PUBLISH_MODE defaults to server-wide. Pass mode: \"pr\" to open a PR and stop there without merging (needs MCP_PUSH_TOKEN with \"Pull requests: Write\" scope) — the old submit_for_review behavior, now this same tool. Batch-publishing several entries? Pass revalidateNow: false on every call but the last (or call revalidate standalone once afterward) — one rebuild for N publishes, not N rebuilds; revalidateNow is ignored for mode: \"pr\" (nothing goes live from opening a PR alone).",
    inputSchema: {
      slug: z.string(),
      collection: z.string().optional(),
      revalidateNow: z.boolean().optional(),
      mode: z.enum(['direct', 'pr']).optional().describe('Overrides the server-wide PUBLISH_MODE default for this one call. "pr" opens a GitHub PR and stops there (does not merge) — the old submit_for_review behavior.'),
    },
    handler: async ({ slug, collection, revalidateNow, mode: modeOverride }) => {
      try {
        const mode: PublishMode = modeOverride ?? (process.env.PUBLISH_MODE === 'pr' ? 'pr' : 'direct');
        const result = await withLock(() => contentOps.publish(slug, mode, collection ?? 'blog', revalidateNow ?? true));
        return ok({ published: slug, mode, ...result });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'preview',
    description:
      "Push an entry's draft branch to the content repo and get back a hosted preview URL a reviewer can open, if PREVIEW_WORKER_URL is configured — omitted otherwise (the branch still pushes either way).",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async ({ slug, collection }) => {
      try {
        const result = await withLock(() => contentOps.preview(slug, collection ?? 'blog'));
        return ok(result);
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'revalidate',
    description: 'Trigger a Cloudflare Pages rebuild via its deploy hook',
    handler: async () => {
      try {
        await contentOps.revalidate();
        return ok({ revalidated: true });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'deploy_status',
    description:
      "Read the most recent Cloudflare Pages deployment's real state — closes the loop publish/revalidate open, since a deploy hook accepting a POST doesn't prove the build actually succeeded",
    handler: async () => {
      try {
        return ok(await contentOps.deployStatus());
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'search_entries',
    description:
      "Grep-shaped full-text search across every entry in every collection, including drafts not yet merged to main — matches the query against title + raw HTML, case-insensitive substring, not a relevance-ranked search. Distinct from the site's own Pagefind search: that only sees the published live site, not drafts, and isn't a tool a model can call. Real use: hunting stale terminology after a rename, or leftover references to something already removed, across every entry at once instead of reading them one at a time.",
    inputSchema: { query: z.string(), collection: z.string().optional() },
    handler: async ({ query, collection }) => {
      try {
        return ok(contentOps.searchEntries(query, collection));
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
    handler: async ({ query, collection }) => {
      try {
        return ok(contentOps.searchImages(query, collection));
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
    handler: async ({ collection }) => {
      try {
        return ok(contentOps.listImages(collection));
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'rollback',
    description:
      'Revert to a previous commit — pass slug to revert just that entry, omit it to revert a whole commit repo-wide',
    inputSchema: { commitHash: z.string(), slug: z.string().optional(), collection: z.string().optional() },
    handler: async ({ commitHash, slug, collection }) => {
      try {
        await withLock(() =>
          slug ? contentOps.revertFile(slug, commitHash, collection ?? 'blog') : contentOps.revertCommit(commitHash),
        );
        return ok({ reverted: slug ?? 'commit', commitHash });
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
 * breaking outright. Deliberately NOT merged into the exported `toolDefs`
 * itself — that array is also site/docs-reference.ts's direct source for
 * the public Tool Reference page, and a page documenting deprecated
 * aliases alongside the real vocabulary would be actively confusing, not
 * helpful. Not a permanent doubling of the tool surface either way — the
 * fixed-tool-count principle (spec §2) is about the *real* vocabulary,
 * not a short-lived compatibility shim; delete this block (and the
 * matching allowlist entries) once enough time has passed that no
 * connected client plausibly still has the old names cached.
 */
const DEPRECATED_ALIASES: Record<string, string> = {
  list_posts: 'list_entries',
  read_post: 'read_entry',
  create_post: 'create_entry',
  edit_post: 'update_entry',
  delete_post: 'delete_entry',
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
 * cached.
 */
export const deprecatedSingleAliasDefs: ToolDef[] = [
  {
    name: 'read_tokens',
    description: 'Deprecated alias for `read_single` (name: "tokens") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    handler: async () => {
      try {
        return ok(contentOps.readTokens());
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
    handler: async (args, extra) => {
      try {
        await withLock(() => contentOps.writeTokens(args, authorFrom(extra)));
        return ok({ edited: 'tokens', tokens: contentOps.readTokens() });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_nav',
    description: 'Deprecated alias for `read_single` (name: "nav") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    handler: async () => {
      try {
        return ok(contentOps.readNav());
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
    handler: async ({ items, cta }, extra) => {
      try {
        await withLock(() => contentOps.writeNav({ items, cta }, authorFrom(extra)));
        return ok({ edited: 'nav', nav: contentOps.readNav() });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_site',
    description: 'Deprecated alias for `read_single` (name: "site") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    handler: async () => {
      try {
        return ok(contentOps.readSite());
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
    handler: async (args, extra) => {
      try {
        await withLock(() => contentOps.writeSite(args, authorFrom(extra)));
        return ok({ edited: 'site', site: contentOps.readSite() });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_collections',
    description: 'Deprecated alias for `read_single` (name: "collections") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    handler: async () => {
      try {
        return ok(contentOps.readCollections());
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
    handler: async ({ collections }, extra) => {
      try {
        await withLock(() => contentOps.writeCollections({ collections }, authorFrom(extra)));
        return ok({ edited: 'collections', collections: contentOps.readCollections() });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_taxonomies',
    description: 'Deprecated alias for `read_single` (name: "taxonomies") — use that instead. Temporary, for sessions with a tool list cached from before the 2026-07-31 rename.',
    handler: async () => {
      try {
        return ok(contentOps.readTaxonomies());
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
    handler: async ({ taxonomies }, extra) => {
      try {
        await withLock(() => contentOps.writeTaxonomies({ taxonomies }, authorFrom(extra)));
        return ok({ edited: 'taxonomies', taxonomies: contentOps.readTaxonomies() });
      } catch (e) {
        return toolError(e);
      }
    },
  },
];

/**
 * `allowedNames`, when given, registers only that subset — real defense in
 * depth for a caller that shouldn't have the full write surface (e.g. the
 * docs-refresh CI agent gets read_entry/list_entries/create_entry/update_entry/
 * create_draft/publish only; it structurally cannot call delete_entry or
 * rollback because they're never registered on its server instance at all,
 * not just discouraged by a prompt).
 */
export function registerTools(server: McpServer, allowedNames?: string[]): void {
  const allDefs = [...toolDefs, ...deprecatedAliasDefs, ...deprecatedSingleAliasDefs];
  const defs = allowedNames ? allDefs.filter((t) => allowedNames.includes(t.name)) : allDefs;
  for (const { name, description, inputSchema, handler } of defs) {
    if (inputSchema) {
      server.registerTool(name, { description, inputSchema }, handler);
    } else {
      // No inputSchema means the SDK calls the callback with just (extra),
      // not (args, extra) — the shared ToolDef.handler shape always takes
      // both, so bridge the arity gap here rather than special-casing the
      // type for the one schema-less tool (revalidate).
      server.registerTool(name, { description }, (extra) => handler(undefined, extra));
    }
  }
}
