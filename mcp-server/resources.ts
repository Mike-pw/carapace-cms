import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOWED_CODE_LANGUAGE_CLASSES,
  ALLOWED_CALLOUT_CLASSES,
} from '../lib/sanitize.ts';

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
        'The allowlisted HTML vocabulary posts can use — tags, attributes, and known class values. Anything outside this is rejected at write time, not silently modified.',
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
              },
              rejected: [
                'script',
                'iframe',
                'inline style attribute',
                'any on* event handler',
                'form',
                'data-* attributes',
                'class on any tag other than code/pre/blockquote, or any class value not in that tag\'s allowed list',
              ],
            },
            null,
            2,
          ),
        },
      ],
    }),
  );
}
