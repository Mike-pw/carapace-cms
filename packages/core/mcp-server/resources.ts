import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { z } from 'zod';
import {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOWED_CODE_LANGUAGE_CLASSES,
  ALLOWED_CALLOUT_CLASSES,
  ALLOWED_BUTTON_CLASSES,
} from '../lib/sanitize.ts';
import { toolDefs } from './tools.ts';
import { parseEnvExample, getChangelogEntries } from '../site/docs-reference.ts';
import * as contentOps from '../lib/content-ops.ts';
import { describeComponents } from '../lib/components.ts';

/**
 * Surfaces the allowlist vocabulary to the calling LLM (spec §5.2 "Future
 * work") so it knows the grammar before writing, not after being rejected by
 * it. A resource, not a tool — this is data to read for context, not an
 * action to invoke.
 */
export function registerResources(server: McpServer): void {
  server.registerResource(
    'style-guide',
    'carapace://style-guide',
    {
      title: 'Carapace content style guide',
      description:
        'The allowlisted HTML vocabulary entries can use — tags, attributes, and known class values. Anything outside this is rejected at write time, not silently modified.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              tags: ALLOWED_TAGS,
              attributes: ALLOWED_ATTR,
              classes: {
                code_language: {
                  description:
                    'class on code/pre, from this exact list — marks the language for syntax highlighting.',
                  allowed: ALLOWED_CODE_LANGUAGE_CLASSES,
                  example: '<pre><code class="language-ts">const x = 1;</code></pre>',
                },
                callouts: {
                  description:
                    'class on blockquote, from this exact list — a styled callout/warning box instead of a plain quote.',
                  allowed: ALLOWED_CALLOUT_CLASSES,
                  example: '<blockquote class="callout-warning">Back up your data first.</blockquote>',
                },
                buttons: {
                  description:
                    'class on <a>, from this exact list — a link styled as a button. Link-mode only: there is no interactive <button>, since static content has no way to attach real behavior to one.',
                  allowed: ALLOWED_BUTTON_CLASSES,
                  example: '<a href="/docs/" class="button-primary">Get started</a>',
                },
              },
              rejected: [
                'script',
                'raw iframe (see the carapace://components resource / describe_components tool for the sanctioned video-embed alternative)',
                'inline style attribute',
                'any on* event handler',
                'form, input, select, textarea (see the carapace://components resource / describe_components tool for the sanctioned contact-form/form-field alternative)',
                'data-* attributes',
                'class on any tag other than code/pre/blockquote/a, or any class value not in that tag\'s allowed list',
              ],
            },
            null,
            2,
          ),
        },
      ],
    }),
  );

  // Same "no hand-editable source, so it can't drift" reasoning as the
  // site's auto-generated reference pages (site/docs-reference.ts) — these
  // three resources read the exact same live sources directly, so any
  // interactive authoring session (not just a build) can pull current
  // platform facts on demand while writing/updating docs, without a
  // separate CI pipeline keeping anything in sync.
  server.registerResource(
    'tool-reference',
    'carapace://tools',
    {
      title: 'Carapace MCP tool reference',
      description: 'Every MCP tool this server exposes, read live from mcp-server/tools.ts — name, description, and parameters.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            toolDefs.map((t) => ({
              name: t.name,
              description: t.description,
              params: t.inputSchema
                ? Object.fromEntries(
                    // Same ZodRawShape-vs-ZodType narrowing as
                    // site/docs-reference.ts::buildToolReference — the
                    // runtime objects genuinely have .isOptional().
                    Object.entries(t.inputSchema).map(([name, schema]) => [
                      name,
                      (schema as z.ZodType).isOptional() ? 'optional' : 'required',
                    ]),
                  )
                : {},
            })),
            null,
            2,
          ),
        },
      ],
    }),
  );

  server.registerResource(
    'components',
    'carapace://components',
    {
      title: 'Carapace component registry',
      description:
        'Purpose-built components beyond plain HTML (spec §10 item 14) — the tag to write, required attributes, and a usage example. Same source describe_components (the tool, on both servers) reads — this exact resource is also registered on the remote server (workers/mcp-remote/resources.ts).',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(describeComponents(), null, 2) }],
    }),
  );

  server.registerResource(
    'config-reference',
    'carapace://config',
    {
      title: 'Carapace configuration reference',
      description: 'Every configurable env var, parsed live from .env.example — name, description, default.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(parseEnvExample(), null, 2) }],
    }),
  );

  server.registerResource(
    'changelog',
    'carapace://changelog',
    {
      title: 'Carapace changelog',
      description: 'Recent commits on the app repo, read live from git log — not a hand-maintained CHANGELOG.md.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(getChangelogEntries(50), null, 2) }],
    }),
  );

  // A resource, not read_entry/list_entries again — spec §10 item 11's own
  // framing ("a read-only carapace://docs/* resource so any connected
  // agent reads current documentation") is about ambient context to pull
  // while authoring, the same "read for context" role as style-guide/tools
  // above, not a second way to do what the read_entry tool already does.
  // Goes through lib/content-ops.ts (not lib/posts.ts) deliberately: that's
  // the same primitive read_entry/list_entries already call, so this sees
  // exactly what an author sees — drafts included, no production-only
  // filtering — rather than the site build's reader-facing view.
  server.registerResource(
    'docs',
    new ResourceTemplate('carapace://docs/{slug}', {
      list: async () => {
        const docs = await contentOps.listPosts('docs');
        return {
          resources: docs.map((d) => ({
            uri: `carapace://docs/${d.slug}`,
            name: d.metadata.title,
            mimeType: 'application/json',
          })),
        };
      },
    }),
    {
      title: 'Carapace docs',
      description: "A docs page's metadata and content by slug — live from the content repo, drafts included.",
      mimeType: 'application/json',
    },
    async (uri, { slug }) => {
      const { html, metadata } = contentOps.readPost(String(slug), 'docs');
      return {
        contents: [
          { uri: uri.href, mimeType: 'application/json', text: JSON.stringify({ slug, metadata, html }, null, 2) },
        ],
      };
    },
  );
}
