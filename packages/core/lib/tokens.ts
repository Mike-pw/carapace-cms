import { ContentValidationError } from './content-validation.ts';

/**
 * Design tokens as data (spec §10 item 12, Style tier). Pure,
 * transport-agnostic — no git, no filesystem, no HTTP, same reasoning as
 * content-validation.ts: this needs to be importable by the Worker-hosted
 * remote MCP server unmodified.
 *
 * A fixed, enumerated set of token *names* — not an open namespace a
 * Designer can add arbitrary new custom properties to. A brand-new token
 * name is meaningless without CSS somewhere that already references
 * `var(--that-name)`, and adding that CSS is Engineer/template work
 * (site/templates/*.css), a write path the Designer tier structurally
 * doesn't have (spec §9). So this registry — matching exactly the custom
 * properties site/styles/globals.css already defines — *is* the
 * allowlist, the same "enumerated vocabulary, not arbitrary values"
 * posture as the HTML sanitizer and the image-format sniffing elsewhere
 * in this project. Growing it (a new color, a new length) is a
 * deliberate, reviewed code change here plus the matching CSS rule that
 * consumes it — same shape as growing the HTML tag allowlist.
 *
 * Fonts are deliberately NOT tokens here — site/config.ts's FONTS array
 * is a different, code-level mechanism (it drives which files
 * scripts/fetch-google-fonts.ts actually fetches and self-hosts), not
 * something safe to let a Designer point at an arbitrary family name.
 *
 * CSS transitions/keyframes are a real, named future extension (spec
 * item 12's own 2026-07-22 scope note) — not built here. The `kind`
 * union below is exactly the seam that extension would add a third case
 * to; deliberately not speculatively stubbed out ahead of a real design.
 */

export type ColorTokenName =
  | 'color-bg'
  | 'color-text'
  | 'color-heading'
  | 'color-accent'
  | 'callout-info'
  | 'callout-warning'
  | 'callout-danger'
  | 'callout-success';

export type LengthTokenName =
  | 'content-width'
  | 'wide-content-width'
  | 'gap-sm'
  | 'gap-md'
  | 'gap-lg'
  | 'heading-line-height-offset';

export interface TokenSet {
  colors: Record<ColorTokenName, { light: string; dark: string }>;
  lengths: Record<LengthTokenName, string>;
}

/**
 * Exactly the values site/styles/globals.css hardcoded before this item
 * — the effective set whenever a deployment has no tokens/tokens.json in
 * its content repo at all (a fresh install, or one that's never touched
 * the palette), and the base every stored override merges on top of.
 */
export const DEFAULT_TOKENS: TokenSet = {
  colors: {
    'color-bg': { light: '#ffffff', dark: '#111214' },
    'color-text': { light: '#1a1a1a', dark: '#eaeaea' },
    // One shade apart from color-text on the same scale, not a separate
    // palette — a real 2026-07-26 spec decision: headings sit one step
    // darker (light mode) / one step brighter (dark mode) than body copy,
    // "900" vs. color-text's "800". True black/white are the natural "900"
    // endpoint of that scale.
    'color-heading': { light: '#000000', dark: '#ffffff' },
    // #3355ff (the light-mode value) is only 3.47:1 against the dark
    // background — fails WCAG AA's 4.5:1 minimum for normal text.
    // #7c9aff is the same color already vetted for --callout-info's own
    // dark value (7.07:1) — reused rather than picking a third blue for
    // the same job, same reasoning globals.css's own history recorded.
    'color-accent': { light: '#3355ff', dark: '#7c9aff' },
    'callout-info': { light: '#3355ff', dark: '#7c9aff' },
    'callout-warning': { light: '#b45309', dark: '#f0a828' },
    'callout-danger': { light: '#dc2626', dark: '#f16565' },
    'callout-success': { light: '#16a34a', dark: '#4ade80' },
  },
  lengths: {
    'content-width': '42.5rem',
    // The docs 3-rail layout's own max-width (280px nav rail + 2.5rem gap +
    // content-width + 2.5rem gap + 280px TOC rail) and the site header's
    // width cap — made a real Designer-tunable token 2026-07-26 (previously
    // hardcoded in globals.css); real, accepted gotcha: docs.css's own
    // responsive breakpoint media query has to match this value as a
    // literal (CSS media conditions can't reference custom properties), so
    // changing this via edit_tokens needs a matching manual edit there too
    // — see that file's own comment.
    'wide-content-width': '1320px',
    // Backs the gap="sm"/"md"/"lg" prop on the stack/cluster/scroller
    // layout primitives (lib/sanitize.ts) — an author picks a size from
    // that fixed enumerated menu, a Designer tunes what each size
    // actually resolves to sitewide via edit_tokens, same split as every
    // other token here.
    'gap-sm': '0.5rem',
    'gap-md': '1.5rem',
    'gap-lg': '3rem',
    // The "+constant" in headings' line-height: font-size + this value,
    // always — not a ratio/multiplier, so the visual gap between lines
    // stays the same regardless of heading level (a real 2026-07-26 spec
    // decision). The token is just this plain offset; the actual
    // relative formula (calc(1em + this)) lives in globals.css as real
    // CSS, not stored here — a token's own value can't contain calc()/
    // var()/any computed expression (same security boundary as the HTML
    // allowlist: a token value must be an inert, validated literal).
    'heading-line-height-offset': '8px',
  },
};

// Exported so the MCP tool layer (mcp-server/tools.ts,
// workers/mcp-remote/tools.ts) can build its zod input schema directly
// from this registry rather than re-listing token names a second place
// that could silently drift from this one.
export const COLOR_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.colors) as ColorTokenName[];
export const LENGTH_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.lengths) as LengthTokenName[];

/**
 * Deliberately narrow: hex (#rgb/#rrggbb/#rrggbbaa) and functional
 * rgb()/rgba()/hsl()/hsla() with plain numeric/percentage arguments only.
 * No named colors (a hundred-plus-entry list not worth validating
 * against for real value), no `url()`, no `var()`/`calc()`, no CSS custom
 * properties or expressions of any kind — a color token's value must be
 * a plain, inert color, full stop.
 */
const COLOR_PATTERN =
  /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$|^rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$|^hsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/i;

/**
 * A plain number plus a fixed, safe unit — no `calc()`, no `var()`, no
 * negative-lookalike tricks. `ch`/`vw`/`vh`/`%` included since
 * --content-width and future length tokens plausibly want them; `pt`/`in`
 * etc. deliberately excluded as irrelevant to screen CSS.
 */
const LENGTH_PATTERN = /^-?\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|ch)$/;

export function assertValidColor(name: string, value: string): void {
  if (!COLOR_PATTERN.test(value)) {
    throw new ContentValidationError(
      `Invalid color for token "${name}": "${value}" — must be #hex, rgb()/rgba(), or hsl()/hsla() with plain numeric arguments`,
    );
  }
}

export function assertValidLength(name: string, value: string): void {
  if (!LENGTH_PATTERN.test(value)) {
    throw new ContentValidationError(
      `Invalid length for token "${name}": "${value}" — must be a plain number with a px/rem/em/%/vh/vw/ch unit`,
    );
  }
}

/** A deliberately deep-but-partial shape — every field optional at every level, since writeTokens only ever sends a delta, not the full set. */
export type PartialTokenSet = {
  colors?: Partial<Record<ColorTokenName, Partial<{ light: string; dark: string }>>>;
  lengths?: Partial<Record<LengthTokenName, string>>;
};

/**
 * Validates a partial token update — whatever fields are actually
 * present, checked against the fixed registry above. Throws on any key
 * (top-level, or a color/length name) that isn't in the registry — the
 * allowlist enforcement, same posture as assertValidMetadata/
 * assertValidHtml elsewhere in this project.
 */
export function assertValidTokenUpdate(update: unknown): asserts update is PartialTokenSet {
  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    throw new ContentValidationError('Token update must be an object');
  }
  const { colors, lengths, ...restTop } = update as Record<string, unknown>;
  const unknownTop = Object.keys(restTop);
  if (unknownTop.length > 0) {
    throw new ContentValidationError(`Unknown token category: ${unknownTop.join(', ')} — only "colors" and "lengths" exist`);
  }

  if (colors !== undefined) {
    if (typeof colors !== 'object' || colors === null || Array.isArray(colors)) {
      throw new ContentValidationError('"colors" must be an object');
    }
    for (const [name, value] of Object.entries(colors)) {
      if (!COLOR_TOKEN_NAMES.includes(name as ColorTokenName)) {
        throw new ContentValidationError(`Unknown color token "${name}" — known tokens: ${COLOR_TOKEN_NAMES.join(', ')}`);
      }
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new ContentValidationError(`Color token "${name}" must be an object with "light" and/or "dark"`);
      }
      const { light, dark, ...restColor } = value as Record<string, unknown>;
      if (Object.keys(restColor).length > 0) {
        throw new ContentValidationError(`Color token "${name}" has unknown field(s): ${Object.keys(restColor).join(', ')}`);
      }
      if (light !== undefined) {
        if (typeof light !== 'string') throw new ContentValidationError(`Color token "${name}".light must be a string`);
        assertValidColor(`${name}.light`, light);
      }
      if (dark !== undefined) {
        if (typeof dark !== 'string') throw new ContentValidationError(`Color token "${name}".dark must be a string`);
        assertValidColor(`${name}.dark`, dark);
      }
    }
  }

  if (lengths !== undefined) {
    if (typeof lengths !== 'object' || lengths === null || Array.isArray(lengths)) {
      throw new ContentValidationError('"lengths" must be an object');
    }
    for (const [name, value] of Object.entries(lengths)) {
      if (!LENGTH_TOKEN_NAMES.includes(name as LengthTokenName)) {
        throw new ContentValidationError(`Unknown length token "${name}" — known tokens: ${LENGTH_TOKEN_NAMES.join(', ')}`);
      }
      if (typeof value !== 'string') throw new ContentValidationError(`Length token "${name}" must be a string`);
      assertValidLength(name, value);
    }
  }
}

/**
 * Merges a stored partial (whatever's actually in tokens/tokens.json —
 * possibly nothing at all) over the code-defined defaults, producing the
 * full, effective set. Used both by readTokens (what an author sees) and
 * the build (what actually becomes CSS) — one merge, two consumers,
 * never allowed to compute this differently.
 */
export function resolveTokens(stored: PartialTokenSet | null): TokenSet {
  if (!stored) return DEFAULT_TOKENS;
  const colors = { ...DEFAULT_TOKENS.colors };
  for (const name of COLOR_TOKEN_NAMES) {
    const override = stored.colors?.[name];
    if (override) colors[name] = { ...colors[name], ...override };
  }
  const lengths = { ...DEFAULT_TOKENS.lengths, ...stored.lengths };
  return { colors, lengths };
}

/**
 * Deep-merges a validated update into the currently-stored partial,
 * producing the new partial to write back — deliberately keeps the
 * *stored* representation delta-only (not the full resolved set), so
 * tokens/tokens.json only ever contains what's actually been overridden
 * from the defaults. Small, readable PR diffs when only one color
 * changes; a future default-palette refresh in code also propagates to
 * every token a deployment never explicitly overrode.
 */
export function mergeTokenUpdate(stored: PartialTokenSet | null, update: PartialTokenSet): PartialTokenSet {
  const colors = { ...(stored?.colors ?? {}) };
  for (const [name, value] of Object.entries(update.colors ?? {})) {
    colors[name as ColorTokenName] = { ...colors[name as ColorTokenName], ...value };
  }
  const lengths = { ...(stored?.lengths ?? {}), ...(update.lengths ?? {}) };
  return {
    ...(Object.keys(colors).length > 0 ? { colors } : {}),
    ...(Object.keys(lengths).length > 0 ? { lengths } : {}),
  };
}

/**
 * Generates exactly the `:root { ... }` + dark-scheme override block
 * site/styles/globals.css used to hand-write — site/build.ts prepends
 * this to the rest of that file (the structural, non-token rules) at
 * build time. Property names match globals.css's existing
 * `--color-bg`/`--callout-info`/etc. convention exactly — the token
 * *name* here (`color-bg`) becomes `--color-bg` as a custom property,
 * not renamed in translation.
 */
export function tokensToCss(tokens: TokenSet): string {
  const lightColorLines = Object.entries(tokens.colors)
    .map(([name, value]) => `  --${name}: ${value.light};`)
    .join('\n');
  const lengthLines = Object.entries(tokens.lengths)
    .map(([name, value]) => `  --${name}: ${value};`)
    .join('\n');
  const darkColorLines = Object.entries(tokens.colors)
    .map(([name, value]) => `    --${name}: ${value.dark};`)
    .join('\n');

  return `:root {\n${lightColorLines}\n${lengthLines}\n}\n\n@media (prefers-color-scheme: dark) {\n  :root {\n${darkColorLines}\n  }\n}\n`;
}
