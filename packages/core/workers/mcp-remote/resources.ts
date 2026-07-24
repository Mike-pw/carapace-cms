import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describeComponents } from '../../lib/components.ts';

/**
 * Closes spec item 14's own named gap: describe_components (the tool) has
 * always existed on both servers, but the equivalent *resource* — ambient
 * context a client can read without an explicit tool call — only existed
 * locally (mcp-server/resources.ts), since nobody had wired up
 * server.registerResource() here yet. Nothing about that was structural:
 * describeComponents() is a pure function (lib/components.ts, itself only
 * importing from lib/sanitize.ts) with no fs/Node-only dependency, so it
 * bundles into this Worker exactly as cleanly as the describe_components
 * tool handler that already calls it. Deliberately just this one resource,
 * not full parity with every local resource (style-guide/tools/config/
 * changelog) — those weren't the gap Mike named, and config/changelog
 * read local files via site/docs-reference.ts in ways that don't apply to
 * a Worker the same way; scope this to the actual named gap, not
 * speculative completeness.
 */
export function registerResources(server: McpServer): void {
  server.registerResource(
    'components',
    'carapace://components',
    {
      title: 'Carapace component registry',
      description:
        'Purpose-built components beyond plain HTML (spec §10 item 14) — the tag to write, required attributes, and a usage example. Same source describe_components (the tool) reads.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(describeComponents(), null, 2),
        },
      ],
    }),
  );
}
