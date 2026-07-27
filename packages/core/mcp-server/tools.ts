import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js';
import type { ServerRequest, ServerNotification } from '@modelcontextprotocol/sdk/types.js';
import * as contentOps from '../lib/content-ops.ts';
import type { AuthorIdentity, PublishMode } from '../lib/content-ops.ts';
import { InProcessLock, type Lock } from '../lib/lock.ts';
import { lintWritingStyle } from '../lib/style-lint.ts';
import { describeCollections } from '../lib/schema-registry.ts';
import { describeComponents } from '../lib/components.ts';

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

// Central, introspectable list of every MCP tool this server exposes — the
// single source consumed both by registerTools() below and by the
// build-time-generated MCP Tool Reference docs page (site/docs-reference.ts
// imports this export directly; each entry already carries the
// {name, description, inputSchema} triple that page needs).
export const toolDefs: ToolDef[] = [
  {
    name: 'describe_collections',
    description:
      "List every collection this server has (blog, docs, any user-registered ones, tokens, nav, collections) and its shape — extra metadata fields (with real current defaults) for entry-style collections, the known token names for tokens, an example items/cta shape for nav, an example shape for collections. Discover what a collection accepts before calling create_entry/edit_entry/edit_tokens/edit_nav/edit_collections against it.",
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
    handler: async ({ slug, html, title, date, draft, tags, collection, excerpt, featuredImage, pillar, order, section }, extra) => {
      try {
        await withLock(() =>
          contentOps.createPost(
            slug,
            html,
            { title, date, draft, tags, excerpt, featuredImage, pillar, order, section },
            authorFrom(extra),
            collection ?? 'blog',
          ),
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
    handler: async ({ slug, html, title, date, draft, tags, collection, excerpt, featuredImage, pillar, order, section }, extra) => {
      try {
        await withLock(() =>
          contentOps.editPost(
            slug,
            { html, metadata: { title, date, draft, tags, excerpt, featuredImage, pillar, order, section } },
            authorFrom(extra),
            collection ?? 'blog',
          ),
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
    name: 'read_tokens',
    description:
      'Read the site\'s current design tokens (colors, lengths) — the effective values, already merged over the built-in defaults for anything not explicitly overridden.',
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
    handler: async ({ colors, lengths }, extra) => {
      try {
        await withLock(() => contentOps.writeTokens({ colors, lengths }, authorFrom(extra)));
        return ok({ edited: 'tokens', tokens: contentOps.readTokens() });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'read_nav',
    description:
      "Read the site's current top nav — the plain text links (\"items\") plus the one filled-button call to action (\"cta\") — the effective values, already merged over the built-in defaults for anything not explicitly overridden.",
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
    name: 'read_collections',
    description:
      "List every user-registered collection beyond the built-in blog/docs — each entry's own \"name\" (its URL prefix, e.g. /resources/) and \"displayName\" (index page heading). Add a new one with edit_collections; it gets a real route (index page, entries, sitemap/RSS/llms.txt entries) at the next build with zero code changes, reusing create_entry/edit_entry exactly like blog/comparisons already do.",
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
    name: 'publish_content',
    description:
      "Publish an entry's draft — makes it live. Mode (direct git merge, or open+merge a real GitHub PR) is set by the PUBLISH_MODE env var, not per-call; either way this one call results in live content. Batch-publishing several entries? Pass revalidateNow: false on every call but the last (or call revalidate standalone once afterward) — one rebuild for N publishes, not N rebuilds.",
    inputSchema: { slug: z.string(), collection: z.string().optional(), revalidateNow: z.boolean().optional() },
    handler: async ({ slug, collection, revalidateNow }) => {
      try {
        const mode: PublishMode = process.env.PUBLISH_MODE === 'pr' ? 'pr' : 'direct';
        const result = await withLock(() => contentOps.publish(slug, mode, collection ?? 'blog', revalidateNow ?? true));
        return ok({ published: slug, mode, ...result });
      } catch (e) {
        return toolError(e);
      }
    },
  },
  {
    name: 'submit_for_review',
    description:
      "Open a real GitHub PR for an entry's draft and stop there — for when a human review before it goes live is actually wanted, regardless of what PUBLISH_MODE defaults to. Needs MCP_PUSH_TOKEN with \"Pull requests: Write\" scope.",
    inputSchema: { slug: z.string(), collection: z.string().optional() },
    handler: async ({ slug, collection }) => {
      try {
        const result = await withLock(() => contentOps.publish(slug, 'pr', collection ?? 'blog'));
        return ok({ submitted: slug, ...result });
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
  edit_post: 'edit_entry',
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
 * `allowedNames`, when given, registers only that subset — real defense in
 * depth for a caller that shouldn't have the full write surface (e.g. the
 * docs-refresh CI agent gets read_entry/list_entries/create_entry/edit_entry/
 * create_draft/publish only; it structurally cannot call delete_entry or
 * rollback because they're never registered on its server instance at all,
 * not just discouraged by a prompt).
 */
export function registerTools(server: McpServer, allowedNames?: string[]): void {
  const allDefs = [...toolDefs, ...deprecatedAliasDefs];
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
