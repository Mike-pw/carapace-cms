import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js';
import type { ServerRequest, ServerNotification } from '@modelcontextprotocol/sdk/types.js';
import * as contentOps from '../lib/content-ops.ts';
import type { AuthorIdentity, PublishMode } from '../lib/content-ops.ts';
import { InProcessLock, type Lock } from '../lib/lock.ts';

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

export function registerTools(server: McpServer): void {
  server.registerTool(
    'list_posts',
    {
      description: 'List posts (with draft/published status) from the content repo',
      inputSchema: { collection: z.string().optional() },
    },
    async ({ collection }) => {
      try {
        return ok(contentOps.listPosts(collection ?? 'blog'));
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'read_post',
    {
      description: "Read a post's content and frontmatter",
      inputSchema: { slug: z.string(), collection: z.string().optional() },
    },
    async ({ slug, collection }) => {
      try {
        return ok(contentOps.readPost(slug, collection ?? 'blog'));
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'create_post',
    {
      description: 'Create a new post (allowlist-validated), commit it to the content repo',
      inputSchema: {
        slug: z.string(),
        html: z.string(),
        title: z.string(),
        date: z.string(),
        draft: z.boolean().optional(),
        tags: z.array(z.string()).optional(),
        collection: z.string().optional(),
      },
    },
    async ({ slug, html, title, date, draft, tags, collection }, extra) => {
      try {
        await withLock(() =>
          contentOps.createPost(
            slug,
            html,
            { title, date, draft, tags },
            authorFrom(extra),
            collection ?? 'blog',
          ),
        );
        return ok({ created: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'edit_post',
    {
      description: 'Update content/frontmatter of an existing post (allowlist-validated), commit the change',
      inputSchema: {
        slug: z.string(),
        html: z.string().optional(),
        title: z.string().optional(),
        date: z.string().optional(),
        draft: z.boolean().optional(),
        tags: z.array(z.string()).optional(),
        collection: z.string().optional(),
      },
    },
    async ({ slug, html, title, date, draft, tags, collection }, extra) => {
      try {
        await withLock(() =>
          contentOps.editPost(
            slug,
            { html, frontmatter: { title, date, draft, tags } },
            authorFrom(extra),
            collection ?? 'blog',
          ),
        );
        return ok({ edited: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'delete_post',
    {
      description: 'Remove a post, commit the deletion',
      inputSchema: { slug: z.string(), collection: z.string().optional() },
    },
    async ({ slug, collection }, extra) => {
      try {
        await withLock(() => contentOps.deletePost(slug, authorFrom(extra), collection ?? 'blog'));
        return ok({ deleted: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'create_branch',
    {
      description:
        'Start (or resume) the draft branch for a post. Fails if another draft is already checked out for this slug — see spec §5.4 "Per-post draft locking".',
      inputSchema: { slug: z.string(), collection: z.string().optional() },
    },
    async ({ slug, collection }) => {
      try {
        const branch = await withLock(() => contentOps.createDraftBranch(slug, collection ?? 'blog'));
        return ok({ branch });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'abandon_draft',
    {
      description: "Discard a post's draft branch without publishing, releasing the lock on it",
      inputSchema: { slug: z.string(), collection: z.string().optional() },
    },
    async ({ slug, collection }) => {
      try {
        await withLock(() => contentOps.abandonDraft(slug, collection ?? 'blog'));
        return ok({ abandoned: slug });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'diff',
    {
      description: "Show a post's draft-branch changes against main (or another ref)",
      inputSchema: { slug: z.string(), against: z.string().optional(), collection: z.string().optional() },
    },
    async ({ slug, against, collection }) => {
      try {
        return ok({ diff: contentOps.diff(slug, against, collection ?? 'blog') });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'publish',
    {
      description:
        "Merge a post's draft branch into main, push, and trigger a rebuild. Mode (direct/pr) is set by the PUBLISH_MODE env var, not per-call.",
      inputSchema: { slug: z.string(), collection: z.string().optional() },
    },
    async ({ slug, collection }) => {
      try {
        const mode: PublishMode = process.env.PUBLISH_MODE === 'pr' ? 'pr' : 'direct';
        const result = await withLock(() => contentOps.publish(slug, mode, collection ?? 'blog'));
        return ok({ published: slug, mode, ...result });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'preview',
    {
      description: "Push a post's draft branch so a Vercel Preview build can pick it up by branch name",
      inputSchema: { slug: z.string(), collection: z.string().optional() },
    },
    async ({ slug, collection }) => {
      try {
        const result = await withLock(() => contentOps.preview(slug, collection ?? 'blog'));
        return ok(result);
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'revalidate',
    { description: 'Trigger a Vercel Deploy Hook to rebuild the site' },
    async () => {
      try {
        await contentOps.revalidate();
        return ok({ revalidated: true });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.registerTool(
    'rollback',
    {
      description:
        'Revert to a previous commit — pass slug to revert just that post, omit it to revert a whole commit repo-wide',
      inputSchema: { commitHash: z.string(), slug: z.string().optional(), collection: z.string().optional() },
    },
    async ({ commitHash, slug, collection }) => {
      try {
        await withLock(() =>
          slug ? contentOps.revertFile(slug, commitHash, collection ?? 'blog') : contentOps.revertCommit(commitHash),
        );
        return ok({ reverted: slug ?? 'commit', commitHash });
      } catch (e) {
        return toolError(e);
      }
    },
  );
}
