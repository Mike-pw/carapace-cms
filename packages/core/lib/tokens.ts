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
 * durations/easings/opacities/radii/shadows/fontSizes/lineHeights/
 * fontWeights/letterSpacing (2026-07-27) round out colors/lengths to
 * roughly the full Chakra/Tailwind core token taxonomy — deliberately
 * excludes breakpoints, container queries, blur/perspective/zoom/
 * drop-shadow, tab-size, z-index, asset tokens, and aspect-ratio (spec's
 * own earlier synthesis named these explicitly low-priority; a real,
 * separate reason is needed before adding any of them here).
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

/**
 * The 2026-07-27 vocabulary expansion (roadmap "Near-term") — durations/
 * easings/opacities/radii/shadows plus the font-size/line-height/
 * font-weight/letter-spacing gap, following the exact same four-touchpoint
 * pattern colors/lengths already established (enumerated name union +
 * DEFAULT_TOKENS entry + a validation pattern + tokensToCss emission + MCP
 * schema update). Theme-agnostic (no light/dark split) except shadows,
 * which need one for the same reason colors do — an elevation shadow tuned
 * for a white background reads wrong (often invisible) on a dark one.
 */
export type DurationTokenName = 'duration-fast' | 'duration-normal' | 'duration-slow';
export type EasingTokenName = 'ease-standard' | 'ease-emphasized';
export type OpacityTokenName = 'opacity-subtle' | 'opacity-muted' | 'opacity-disabled';
export type RadiusTokenName = 'radius-sm' | 'radius-md' | 'radius-lg' | 'radius-full';
export type ShadowTokenName = 'shadow-sm' | 'shadow-md' | 'shadow-lg';
export type FontSizeTokenName =
  | 'font-size-xs'
  | 'font-size-sm'
  | 'font-size-md'
  | 'font-size-lg'
  | 'font-size-xl'
  | 'font-size-2xl'
  | 'font-size-3xl';
export type LineHeightTokenName = 'line-height-tight' | 'line-height-normal' | 'line-height-relaxed';
export type FontWeightTokenName = 'font-weight-normal' | 'font-weight-medium' | 'font-weight-semibold' | 'font-weight-bold';
export type LetterSpacingTokenName = 'letter-spacing-tight' | 'letter-spacing-normal' | 'letter-spacing-wide';
// The one gap left after the 2026-07-27 vocabulary pass, closed the
// following day — surfaced while wiring radii/shadows onto `card`:
// its border was still a hardcoded `1px`/`2px`, the one Chakra/Tailwind
// taxonomy category the rest of that pass missed. Reuses length's own
// value shape/validation exactly like `radii` does.
export type BorderWidthTokenName = 'border-width-sm' | 'border-width-md' | 'border-width-lg';

export interface TokenSet {
  colors: Record<ColorTokenName, { light: string; dark: string }>;
  lengths: Record<LengthTokenName, string>;
  durations: Record<DurationTokenName, string>;
  easings: Record<EasingTokenName, string>;
  opacities: Record<OpacityTokenName, string>;
  radii: Record<RadiusTokenName, string>;
  borderWidths: Record<BorderWidthTokenName, string>;
  shadows: Record<ShadowTokenName, { light: string; dark: string }>;
  fontSizes: Record<FontSizeTokenName, string>;
  lineHeights: Record<LineHeightTokenName, string>;
  fontWeights: Record<FontWeightTokenName, string>;
  letterSpacing: Record<LetterSpacingTokenName, string>;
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
    // changing this via update_single (name: "tokens") needs a matching manual edit there too
    // — see that file's own comment.
    'wide-content-width': '1320px',
    // Backs the gap="sm"/"md"/"lg" prop on the stack/cluster/scroller
    // layout primitives (lib/sanitize.ts) — an author picks a size from
    // that fixed enumerated menu, a Designer tunes what each size
    // actually resolves to sitewide via update_single (name: "tokens"), same split as every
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
  // Material's own standard/emphasized curves (the site owner's cited
  // reference point) — theme-agnostic, time/motion isn't a color.
  durations: {
    'duration-fast': '150ms',
    'duration-normal': '300ms',
    'duration-slow': '600ms',
  },
  easings: {
    'ease-standard': 'cubic-bezier(0.4, 0, 0.2, 1)',
    'ease-emphasized': 'cubic-bezier(0.2, 0, 0, 1)',
  },
  opacities: {
    'opacity-subtle': '0.08',
    'opacity-muted': '0.6',
    'opacity-disabled': '0.4',
  },
  // radius-full reuses length's own px unit (9999px) rather than a special
  // "pill" keyword — one grammar, no second concept.
  radii: {
    'radius-sm': '0.25rem',
    'radius-md': '0.5rem',
    'radius-lg': '1rem',
    'radius-full': '9999px',
  },
  // border-width-sm matches `card`'s own existing hairline border (`1px`,
  // unchanged); border-width-md matches `card-featured`'s existing
  // emphasis border (`2px`, unchanged, wired below). border-width-lg
  // (`4px`) fills out the same three-step scale every other token
  // category here has — no current consumer, same as radius-full had
  // none until a real need for it shows up.
  borderWidths: {
    'border-width-sm': '1px',
    'border-width-md': '2px',
    'border-width-lg': '4px',
  },
  // Tailwind's own sm/md/lg elevation reference point, dark values roughly
  // doubled in alpha (a light shadow all but disappears against a dark
  // background at the same opacity — same reasoning color-accent's
  // dark value got picked for real contrast, not just "reuse the light
  // one").
  shadows: {
    'shadow-sm': { light: '0 1px 2px rgba(0, 0, 0, 0.08)', dark: '0 1px 2px rgba(0, 0, 0, 0.4)' },
    'shadow-md': { light: '0 4px 6px rgba(0, 0, 0, 0.1)', dark: '0 4px 6px rgba(0, 0, 0, 0.5)' },
    'shadow-lg': { light: '0 10px 15px rgba(0, 0, 0, 0.12)', dark: '0 10px 15px rgba(0, 0, 0, 0.6)' },
  },
  // Body copy stays hard-coded at 18px in globals.css (font-size-md
  // intentionally is not wired there — see that file's own comment on why
  // that pixel value is load-bearing for the docs grid's column math); this
  // scale exists for content/components that do want a real, Designer-
  // tunable size, not to replace that rule.
  fontSizes: {
    'font-size-xs': '0.8rem',
    'font-size-sm': '0.9rem',
    'font-size-md': '1rem',
    'font-size-lg': '1.25rem',
    'font-size-xl': '1.5rem',
    'font-size-2xl': '2rem',
    'font-size-3xl': '2.5rem',
  },
  lineHeights: {
    'line-height-tight': '1.2',
    'line-height-normal': '1.5',
    'line-height-relaxed': '1.75',
  },
  fontWeights: {
    'font-weight-normal': '400',
    'font-weight-medium': '500',
    'font-weight-semibold': '600',
    'font-weight-bold': '700',
  },
  // letter-spacing-wide (0.03em) matches docs.css's existing hand-written
  // eyebrow-label value — not a new number invented here.
  letterSpacing: {
    'letter-spacing-tight': '-0.02em',
    'letter-spacing-normal': '0',
    'letter-spacing-wide': '0.03em',
  },
};

// Exported so the MCP tool layer (mcp-server/tools.ts,
// workers/mcp-remote/tools.ts) can build its zod input schema directly
// from this registry rather than re-listing token names a second place
// that could silently drift from this one.
export const COLOR_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.colors) as ColorTokenName[];
export const LENGTH_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.lengths) as LengthTokenName[];
export const DURATION_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.durations) as DurationTokenName[];
export const EASING_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.easings) as EasingTokenName[];
export const OPACITY_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.opacities) as OpacityTokenName[];
export const RADIUS_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.radii) as RadiusTokenName[];
export const BORDER_WIDTH_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.borderWidths) as BorderWidthTokenName[];
export const SHADOW_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.shadows) as ShadowTokenName[];
export const FONT_SIZE_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.fontSizes) as FontSizeTokenName[];
export const LINE_HEIGHT_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.lineHeights) as LineHeightTokenName[];
export const FONT_WEIGHT_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.fontWeights) as FontWeightTokenName[];
export const LETTER_SPACING_TOKEN_NAMES = Object.keys(DEFAULT_TOKENS.letterSpacing) as LetterSpacingTokenName[];

/**
 * Deliberately narrow: hex (#rgb/#rrggbb/#rrggbbaa) and functional
 * rgb()/rgba()/hsl()/hsla() with plain numeric/percentage arguments only.
 * No named colors (a hundred-plus-entry list not worth validating
 * against for real value), no `url()`, no `var()`/`calc()`, no CSS custom
 * properties or expressions of any kind — a color token's value must be
 * a plain, inert color, full stop.
 */
// Unanchored so assertValidShadow's per-layer regex can embed it as the
// trailing color component of a box-shadow value — COLOR_PATTERN below
// anchors this same source for the standalone color-token case.
const COLOR_PATTERN_SOURCE =
  '#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\\(\\s*\\d{1,3}%?\\s*,\\s*\\d{1,3}%?\\s*,\\s*\\d{1,3}%?\\s*(?:,\\s*(?:0|1|0?\\.\\d+)\\s*)?\\)|hsla?\\(\\s*\\d{1,3}\\s*,\\s*\\d{1,3}%\\s*,\\s*\\d{1,3}%\\s*(?:,\\s*(?:0|1|0?\\.\\d+)\\s*)?\\)';

const COLOR_PATTERN = new RegExp(`^(?:${COLOR_PATTERN_SOURCE})$`, 'i');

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

const DURATION_PATTERN = /^\d+(?:\.\d+)?(?:ms|s)$/;

export function assertValidDuration(name: string, value: string): void {
  if (!DURATION_PATTERN.test(value)) {
    throw new ContentValidationError(`Invalid duration for token "${name}": "${value}" — must be a plain number with an ms/s unit`);
  }
}

/**
 * A fixed set of standard easing keywords, or a real cubic-bezier() with
 * plain numeric arguments — same "inert, no calc()/var()" posture as
 * every other token grammar here.
 */
const EASING_PATTERN = /^(?:linear|ease|ease-in|ease-out|ease-in-out)$|^cubic-bezier\(\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*\)$/;

export function assertValidEasing(name: string, value: string): void {
  if (!EASING_PATTERN.test(value)) {
    throw new ContentValidationError(
      `Invalid easing for token "${name}": "${value}" — must be a standard keyword (linear/ease/ease-in/ease-out/ease-in-out) or cubic-bezier() with plain numeric arguments`,
    );
  }
}

const OPACITY_PATTERN = /^(?:0|1|0?\.\d+)$/;

export function assertValidOpacity(name: string, value: string): void {
  if (!OPACITY_PATTERN.test(value)) {
    throw new ContentValidationError(`Invalid opacity for token "${name}": "${value}" — must be a plain number from 0 to 1`);
  }
}

const FONT_WEIGHT_PATTERN = /^(?:100|200|300|400|500|600|700|800|900|normal|bold)$/;

export function assertValidFontWeight(name: string, value: string): void {
  if (!FONT_WEIGHT_PATTERN.test(value)) {
    throw new ContentValidationError(
      `Invalid font weight for token "${name}": "${value}" — must be a multiple of 100 from 100-900, or "normal"/"bold"`,
    );
  }
}

/** Line-height accepts either a plain unitless multiplier (CSS's own recommended form — scales with the element's own font-size) or a real length. */
const LINE_HEIGHT_PATTERN = /^\d+(?:\.\d+)?$/;

export function assertValidLineHeight(name: string, value: string): void {
  if (!LINE_HEIGHT_PATTERN.test(value) && !LENGTH_PATTERN.test(value)) {
    throw new ContentValidationError(
      `Invalid line height for token "${name}": "${value}" — must be a plain unitless number or a length with a px/rem/em/%/vh/vw/ch unit`,
    );
  }
}

const LETTER_SPACING_PATTERN = /^normal$|^-?\d+(?:\.\d+)?(?:px|em|rem)$/;

export function assertValidLetterSpacing(name: string, value: string): void {
  if (!LETTER_SPACING_PATTERN.test(value)) {
    throw new ContentValidationError(`Invalid letter spacing for token "${name}": "${value}" — must be "normal" or a px/em/rem length`);
  }
}

/**
 * box-shadow's real grammar, deliberately narrowed rather than accepted
 * as arbitrary CSS (same posture as every other token here): one or more
 * comma-separated layers, each `[inset] <offset-x> <offset-y> [<blur>]
 * [<spread>] <color>` — offsets/blur/spread as plain px/rem/em lengths
 * (including a bare "0"), color as the same grammar assertValidColor
 * enforces standalone.
 */
const SHADOW_LENGTH_SOURCE = '(?:-?\\d+(?:\\.\\d+)?(?:px|rem|em)|0)';
const SHADOW_LAYER_PATTERN = new RegExp(
  `^(?:inset\\s+)?${SHADOW_LENGTH_SOURCE}\\s+${SHADOW_LENGTH_SOURCE}(?:\\s+${SHADOW_LENGTH_SOURCE})?(?:\\s+${SHADOW_LENGTH_SOURCE})?\\s+(?:${COLOR_PATTERN_SOURCE})$`,
  'i',
);

/** Splits on top-level commas only — a comma inside rgba()/hsla() (a multi-layer shadow's own color argument) must not be treated as a layer separator. */
function splitShadowLayers(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      layers.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) layers.push(current.trim());
  return layers;
}

export function assertValidShadow(name: string, value: string): void {
  const layers = splitShadowLayers(value);
  if (layers.length === 0 || layers.some((layer) => !SHADOW_LAYER_PATTERN.test(layer))) {
    throw new ContentValidationError(
      `Invalid shadow for token "${name}": "${value}" — each layer must be "[inset] offset-x offset-y [blur] [spread] color" (px/rem/em lengths, comma-separated for multiple layers)`,
    );
  }
}

/** A deliberately deep-but-partial shape — every field optional at every level, since writeTokens only ever sends a delta, not the full set. */
export type PartialTokenSet = {
  colors?: Partial<Record<ColorTokenName, Partial<{ light: string; dark: string }>>>;
  lengths?: Partial<Record<LengthTokenName, string>>;
  durations?: Partial<Record<DurationTokenName, string>>;
  easings?: Partial<Record<EasingTokenName, string>>;
  opacities?: Partial<Record<OpacityTokenName, string>>;
  radii?: Partial<Record<RadiusTokenName, string>>;
  borderWidths?: Partial<Record<BorderWidthTokenName, string>>;
  shadows?: Partial<Record<ShadowTokenName, Partial<{ light: string; dark: string }>>>;
  fontSizes?: Partial<Record<FontSizeTokenName, string>>;
  lineHeights?: Partial<Record<LineHeightTokenName, string>>;
  fontWeights?: Partial<Record<FontWeightTokenName, string>>;
  letterSpacing?: Partial<Record<LetterSpacingTokenName, string>>;
};

/** Shared shape for every flat (non-light/dark) string category — durations/easings/opacities/radii/fontSizes/lineHeights/fontWeights/letterSpacing all validate, resolve, and merge identically. */
const FLAT_CATEGORIES: {
  key: keyof PartialTokenSet;
  names: readonly string[];
  label: string;
  assert: (name: string, value: string) => void;
}[] = [
  { key: 'lengths', names: LENGTH_TOKEN_NAMES, label: 'length', assert: assertValidLength },
  { key: 'durations', names: DURATION_TOKEN_NAMES, label: 'duration', assert: assertValidDuration },
  { key: 'easings', names: EASING_TOKEN_NAMES, label: 'easing', assert: assertValidEasing },
  { key: 'opacities', names: OPACITY_TOKEN_NAMES, label: 'opacity', assert: assertValidOpacity },
  { key: 'radii', names: RADIUS_TOKEN_NAMES, label: 'radius', assert: assertValidLength },
  { key: 'borderWidths', names: BORDER_WIDTH_TOKEN_NAMES, label: 'border width', assert: assertValidLength },
  { key: 'fontSizes', names: FONT_SIZE_TOKEN_NAMES, label: 'font size', assert: assertValidLength },
  { key: 'lineHeights', names: LINE_HEIGHT_TOKEN_NAMES, label: 'line height', assert: assertValidLineHeight },
  { key: 'fontWeights', names: FONT_WEIGHT_TOKEN_NAMES, label: 'font weight', assert: assertValidFontWeight },
  { key: 'letterSpacing', names: LETTER_SPACING_TOKEN_NAMES, label: 'letter spacing', assert: assertValidLetterSpacing },
];

/** Shared shape for the two light/dark categories (colors, shadows). */
const LIGHT_DARK_CATEGORIES: {
  key: 'colors' | 'shadows';
  names: readonly string[];
  label: string;
  assert: (name: string, value: string) => void;
}[] = [
  { key: 'colors', names: COLOR_TOKEN_NAMES, label: 'color', assert: assertValidColor },
  { key: 'shadows', names: SHADOW_TOKEN_NAMES, label: 'shadow', assert: assertValidShadow },
];

const ALL_CATEGORY_KEYS: string[] = [...FLAT_CATEGORIES.map((c) => c.key), ...LIGHT_DARK_CATEGORIES.map((c) => c.key)];

/**
 * Validates a partial token update — whatever fields are actually
 * present, checked against the fixed registry above. Throws on any key
 * (top-level, or an individual token name) that isn't in the registry —
 * the allowlist enforcement, same posture as assertValidMetadata/
 * assertValidHtml elsewhere in this project.
 */
export function assertValidTokenUpdate(update: unknown): asserts update is PartialTokenSet {
  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    throw new ContentValidationError('Token update must be an object');
  }
  const record = update as Record<string, unknown>;
  const unknownTop = Object.keys(record).filter((k) => !ALL_CATEGORY_KEYS.includes(k));
  if (unknownTop.length > 0) {
    throw new ContentValidationError(`Unknown token category: ${unknownTop.join(', ')} — known categories: ${ALL_CATEGORY_KEYS.join(', ')}`);
  }

  for (const { key, names, label, assert } of LIGHT_DARK_CATEGORIES) {
    const category = record[key];
    if (category === undefined) continue;
    if (typeof category !== 'object' || category === null || Array.isArray(category)) {
      throw new ContentValidationError(`"${key}" must be an object`);
    }
    for (const [name, value] of Object.entries(category)) {
      if (!names.includes(name)) {
        throw new ContentValidationError(`Unknown ${label} token "${name}" — known tokens: ${names.join(', ')}`);
      }
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new ContentValidationError(`${label[0].toUpperCase()}${label.slice(1)} token "${name}" must be an object with "light" and/or "dark"`);
      }
      const { light, dark, ...rest } = value as Record<string, unknown>;
      if (Object.keys(rest).length > 0) {
        throw new ContentValidationError(`${label[0].toUpperCase()}${label.slice(1)} token "${name}" has unknown field(s): ${Object.keys(rest).join(', ')}`);
      }
      if (light !== undefined) {
        if (typeof light !== 'string') throw new ContentValidationError(`${label[0].toUpperCase()}${label.slice(1)} token "${name}".light must be a string`);
        assert(`${name}.light`, light);
      }
      if (dark !== undefined) {
        if (typeof dark !== 'string') throw new ContentValidationError(`${label[0].toUpperCase()}${label.slice(1)} token "${name}".dark must be a string`);
        assert(`${name}.dark`, dark);
      }
    }
  }

  for (const { key, names, label, assert } of FLAT_CATEGORIES) {
    const category = record[key];
    if (category === undefined) continue;
    if (typeof category !== 'object' || category === null || Array.isArray(category)) {
      throw new ContentValidationError(`"${key}" must be an object`);
    }
    for (const [name, value] of Object.entries(category)) {
      if (!names.includes(name)) {
        throw new ContentValidationError(`Unknown ${label} token "${name}" — known tokens: ${names.join(', ')}`);
      }
      if (typeof value !== 'string') throw new ContentValidationError(`${label[0].toUpperCase()}${label.slice(1)} token "${name}" must be a string`);
      assert(name, value);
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
  const shadows = { ...DEFAULT_TOKENS.shadows };
  for (const name of SHADOW_TOKEN_NAMES) {
    const override = stored.shadows?.[name];
    if (override) shadows[name] = { ...shadows[name], ...override };
  }

  return {
    colors,
    shadows,
    lengths: { ...DEFAULT_TOKENS.lengths, ...stored.lengths },
    durations: { ...DEFAULT_TOKENS.durations, ...stored.durations },
    easings: { ...DEFAULT_TOKENS.easings, ...stored.easings },
    opacities: { ...DEFAULT_TOKENS.opacities, ...stored.opacities },
    radii: { ...DEFAULT_TOKENS.radii, ...stored.radii },
    borderWidths: { ...DEFAULT_TOKENS.borderWidths, ...stored.borderWidths },
    fontSizes: { ...DEFAULT_TOKENS.fontSizes, ...stored.fontSizes },
    lineHeights: { ...DEFAULT_TOKENS.lineHeights, ...stored.lineHeights },
    fontWeights: { ...DEFAULT_TOKENS.fontWeights, ...stored.fontWeights },
    letterSpacing: { ...DEFAULT_TOKENS.letterSpacing, ...stored.letterSpacing },
  };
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
  const shadows = { ...(stored?.shadows ?? {}) };
  for (const [name, value] of Object.entries(update.shadows ?? {})) {
    shadows[name as ShadowTokenName] = { ...shadows[name as ShadowTokenName], ...value };
  }

  const result: PartialTokenSet = {};
  if (Object.keys(colors).length > 0) result.colors = colors;
  if (Object.keys(shadows).length > 0) result.shadows = shadows;

  for (const { key } of FLAT_CATEGORIES) {
    const merged = { ...(stored?.[key] ?? {}), ...(update[key] ?? {}) } as Record<string, string>;
    if (Object.keys(merged).length > 0) (result as Record<string, unknown>)[key] = merged;
  }

  return result;
}

/**
 * Generates exactly the `:root { ... }` + dark-scheme override block
 * site/styles/globals.css used to hand-write — site/build.ts prepends
 * this to the rest of that file (the structural, non-token rules) at
 * build time. Property names match globals.css's existing
 * `--color-bg`/`--callout-info`/etc. convention exactly — the token
 * *name* here (`color-bg`) becomes `--color-bg` as a custom property,
 * not renamed in translation. Theme-agnostic categories (durations/
 * easings/opacities/radii/fontSizes/lineHeights/fontWeights/
 * letterSpacing) emit once, into :root only — no dark variant, same as
 * lengths.
 */
export function tokensToCss(tokens: TokenSet): string {
  const flatLines = (category: Record<string, string>) =>
    Object.entries(category)
      .map(([name, value]) => `  --${name}: ${value};`)
      .join('\n');

  const lightLines = [
    Object.entries(tokens.colors)
      .map(([name, value]) => `  --${name}: ${value.light};`)
      .join('\n'),
    flatLines(tokens.lengths),
    flatLines(tokens.durations),
    flatLines(tokens.easings),
    flatLines(tokens.opacities),
    flatLines(tokens.radii),
    flatLines(tokens.borderWidths),
    Object.entries(tokens.shadows)
      .map(([name, value]) => `  --${name}: ${value.light};`)
      .join('\n'),
    flatLines(tokens.fontSizes),
    flatLines(tokens.lineHeights),
    flatLines(tokens.fontWeights),
    flatLines(tokens.letterSpacing),
  ].join('\n');

  const darkLines = [
    Object.entries(tokens.colors)
      .map(([name, value]) => `    --${name}: ${value.dark};`)
      .join('\n'),
    Object.entries(tokens.shadows)
      .map(([name, value]) => `    --${name}: ${value.dark};`)
      .join('\n'),
  ].join('\n');

  return `:root {\n${lightLines}\n}\n\n@media (prefers-color-scheme: dark) {\n  :root {\n${darkLines}\n  }\n}\n`;
}
