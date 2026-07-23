import { ALLOWED_VIDEO_PROVIDERS, VIDEO_ID_PATTERN } from './sanitize.ts';

/**
 * The component registry (spec §10 item 14): "one artifact, three
 * consumers" (§9) — Engineer produces the contract via code review
 * (lib/sanitize.ts's own allowlist entries + site/embeds.ts's build-time
 * transform ARE that reviewed contract), Designer would edit within it
 * once a params/tokens surface exists for a component (none do yet — no
 * component here has Designer-editable parameters), Writer reads it to
 * discover what's available without prior knowledge — this function is
 * that read path, exposed as an MCP tool (describe_components, both
 * servers) since the remote server has no MCP *resource* infrastructure
 * at all yet (a real, separate gap — see mcp-server/resources.ts's own
 * `components` resource for the local-only equivalent).
 *
 * Only one component exists today (video-embed) — matches the "a few
 * basics will go a long way" scope discipline already applied to tokens
 * (colors/lengths shipped, transitions/keyframes named but not built)
 * rather than building out the full spec item 14 candidate list
 * (scroll-reveal, counter, countdown, copy-to-clipboard, image-compare,
 * parallax, marquee, lightbox) speculatively.
 */
export interface ComponentDescription {
  tag: string;
  description: string;
  attributes: { name: string; required: boolean; description: string }[];
  example: string;
}

export function describeComponents(): Record<string, ComponentDescription> {
  return {
    'video-embed': {
      tag: 'video-embed',
      description:
        'An embedded video. Write this inert tag directly in post HTML — it is transformed into a real, safe <iframe> at build time (site/embeds.ts). Writing a raw <iframe> yourself is rejected.',
      attributes: [
        { name: 'provider', required: true, description: `One of: ${ALLOWED_VIDEO_PROVIDERS.join(', ')}` },
        { name: 'id', required: true, description: `The video ID, matching ${VIDEO_ID_PATTERN.source}` },
        { name: 'title', required: true, description: "A real, non-empty title — becomes the embedded iframe's accessible name." },
      ],
      example: '<video-embed provider="youtube" id="dQw4w9WgXcQ" title="Never Gonna Give You Up"></video-embed>',
    },
  };
}
