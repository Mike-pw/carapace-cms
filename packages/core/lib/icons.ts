import iconNodes from 'lucide-static/icon-nodes.json' with { type: 'json' };
import iconTags from 'lucide-static/tags.json' with { type: 'json' };

/**
 * Icon primitive (ROADMAP.md Near-term, scoped 2026-07-29) — real new
 * primitive, video-embed's exact shape: `<icon name="arrow-right">` is
 * the inert, reserved tag the sanitizer allows; site/icons.ts expands it
 * into a real inline <svg> at build time. This module is the data layer
 * both sides share.
 *
 * Library choice (site owner, 2026-07-29): Lucide — MIT, ~1750 real
 * icons, dedicated maintaining org, wide adoption. Bundled as
 * `lucide-static`'s own `icon-nodes.json` (the structural SVG data lucide
 * itself renders from — path/circle/rect elements + attrs, no raw SVG
 * markup to parse) rather than its `icons/*.svg` files: reading the JSON
 * directly means rendering never touches the filesystem, so the exact
 * same code runs in Node (the real build) and a Cloudflare Worker (the
 * Preview Worker) with no Node-only dependency — unlike video-embed/
 * image-compare/contact-form, this primitive has NO Preview Worker gap
 * (see workers/preview/index.ts).
 *
 * Name vocabulary (site owner, 2026-07-29): freeform, not a hardcoded
 * enum — 1750+ names is impractical to hand-maintain as a literal union
 * the way callout/button classes are — but still validated against the
 * real bundled set (`isValidIconName`) at both write time
 * (lib/sanitize.ts) and render time (site/icons.ts), so "reject anything
 * not real" holds exactly as strictly as every other enumerated
 * vocabulary in this file, just checked against a live set instead of a
 * literal list.
 *
 * Discoverability (real site-owner concern, 2026-07-29: "will 1500 icons
 * be easy for an MCP agent to figure out?"): `lucide-static` ships its
 * own `tags.json` — real, maintained-upstream keyword metadata per icon
 * (e.g. "heart" tags as like/love/emotion/suit/playing/cards) — exactly
 * the category/description surface asked for, not invented here.
 * `searchIcons` is the read path over it, exposed as the `search_icons`
 * MCP tool (mcp-server/tools.ts, workers/mcp-remote/tools.ts) so a model
 * finds a real name by keyword instead of guessing or needing all 1750
 * names in its own context.
 */

export type IconNode = [string, Record<string, string>];

const ICON_NODES = iconNodes as unknown as Record<string, IconNode[]>;
const ICON_TAGS = iconTags as unknown as Record<string, string[]>;

export const ALL_ICON_NAMES: readonly string[] = Object.keys(ICON_NODES).sort();

export function isValidIconName(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(ICON_NODES, name);
}

// A style/timing-shaped choice like gap/counter-speed — an enumerated
// preset, not a raw pixel value an author picks.
export const ALLOWED_ICON_SIZES = ['sm', 'md', 'lg'] as const;
const ICON_SIZE_PX: Record<(typeof ALLOWED_ICON_SIZES)[number], number> = { sm: 16, md: 24, lg: 32 };

export interface RenderIconOptions {
  size?: string;
  label?: string;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Builds a real inline <svg> from lucide-static's own structural node
 * data — same stroke="currentColor" convention lucide's own renderers
 * use, so an icon inherits surrounding text color for free (including
 * this project's existing light/dark custom-property theming, no
 * icon-specific color handling needed). label present -> a real
 * accessible name (role="img"); label absent -> aria-hidden (decorative,
 * the common case when an icon sits next to its own visible text label).
 */
export function renderIconSvg(name: string, options: RenderIconOptions = {}): string {
  const nodes = ICON_NODES[name];
  if (!nodes) return '';

  const size = ICON_SIZE_PX[(options.size as (typeof ALLOWED_ICON_SIZES)[number]) ?? 'md'] ?? ICON_SIZE_PX.md;
  const label = options.label?.trim();
  const a11yAttrs = label ? `role="img" aria-label="${escapeAttr(label)}"` : 'aria-hidden="true" focusable="false"';

  const inner = nodes
    .map(([tag, attrs]) => {
      const attrString = Object.entries(attrs)
        .map(([key, value]) => `${key}="${escapeAttr(value)}"`)
        .join(' ');
      return `<${tag} ${attrString}/>`;
    })
    .join('');

  return (
    `<svg class="icon icon-${escapeAttr(name)}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" ` +
    `viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ` +
    `${a11yAttrs}>${inner}</svg>`
  );
}

export interface IconSearchResult {
  name: string;
  tags: string[];
}

/**
 * Keyword search over name + upstream tags, case-insensitive substring
 * match against either — same "grep-shaped, not relevance-ranked" posture
 * as search_entries. Query matching the name directly always sorts first
 * (an exact/near-exact name is a stronger signal than an incidental tag
 * hit), tag matches follow in registry order.
 */
export function searchIcons(query: string, limit = 20): IconSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const nameMatches: IconSearchResult[] = [];
  const tagMatches: IconSearchResult[] = [];

  for (const name of ALL_ICON_NAMES) {
    const tags = ICON_TAGS[name] ?? [];
    if (name.includes(q)) {
      nameMatches.push({ name, tags });
    } else if (tags.some((tag) => tag.toLowerCase().includes(q))) {
      tagMatches.push({ name, tags });
    }
    if (nameMatches.length + tagMatches.length >= limit * 4) break;
  }

  return [...nameMatches, ...tagMatches].slice(0, limit);
}
