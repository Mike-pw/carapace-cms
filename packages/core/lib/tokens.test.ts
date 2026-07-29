import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ContentValidationError } from './content-validation.ts';
import {
  DEFAULT_TOKENS,
  assertValidColor,
  assertValidLength,
  assertValidDuration,
  assertValidEasing,
  assertValidOpacity,
  assertValidFontWeight,
  assertValidLineHeight,
  assertValidLetterSpacing,
  assertValidShadow,
  assertValidTokenUpdate,
  resolveTokens,
  mergeTokenUpdate,
  tokensToCss,
} from './tokens.ts';

describe('assertValidColor', () => {
  it('accepts 3/4/6/8-digit hex', () => {
    for (const v of ['#fff', '#ffff', '#ffffff', '#ffffffff']) assert.doesNotThrow(() => assertValidColor('t', v));
  });

  it('accepts rgb()/rgba()/hsl()/hsla() with plain numeric arguments', () => {
    for (const v of ['rgb(0, 0, 0)', 'rgba(255, 0, 0, 0.5)', 'hsl(200, 50%, 50%)', 'hsla(200, 50%, 50%, 1)']) {
      assert.doesNotThrow(() => assertValidColor('t', v));
    }
  });

  it('rejects named colors, url(), var(), and calc()', () => {
    for (const v of ['red', 'url(x.png)', 'var(--x)', 'calc(1px + 1px)', 'blue !important']) {
      assert.throws(() => assertValidColor('t', v), ContentValidationError);
    }
  });
});

describe('assertValidLength', () => {
  it('accepts a number with an allowed unit', () => {
    for (const v of ['42rem', '1.5em', '100%', '0px', '-2ch']) assert.doesNotThrow(() => assertValidLength('t', v));
  });

  it('rejects units outside the allowlist and non-numeric values', () => {
    for (const v of ['42pt', '42in', 'calc(100% - 1rem)', 'auto', '42']) {
      assert.throws(() => assertValidLength('t', v), ContentValidationError);
    }
  });
});

describe('assertValidDuration', () => {
  it('accepts a plain number with ms/s', () => {
    for (const v of ['150ms', '0.3s', '2s']) assert.doesNotThrow(() => assertValidDuration('t', v));
  });

  it('rejects units outside ms/s and non-numeric values', () => {
    for (const v of ['150', '150px', 'calc(1s)', 'fast']) assert.throws(() => assertValidDuration('t', v), ContentValidationError);
  });
});

describe('assertValidEasing', () => {
  it('accepts standard keywords and cubic-bezier() with numeric args', () => {
    for (const v of ['linear', 'ease', 'ease-in-out', 'cubic-bezier(0.4, 0, 0.2, 1)', 'cubic-bezier(0.2,0,0,1)']) {
      assert.doesNotThrow(() => assertValidEasing('t', v));
    }
  });

  it('rejects unknown keywords and malformed cubic-bezier()', () => {
    for (const v of ['bounce', 'cubic-bezier(0.4, 0, 0.2)', 'var(--x)']) assert.throws(() => assertValidEasing('t', v), ContentValidationError);
  });
});

describe('assertValidOpacity', () => {
  it('accepts 0, 1, and plain decimals between them', () => {
    for (const v of ['0', '1', '0.08', '0.6']) assert.doesNotThrow(() => assertValidOpacity('t', v));
  });

  it('rejects out-of-range or non-numeric values', () => {
    for (const v of ['1.5', '-0.2', '50%', 'opaque']) assert.throws(() => assertValidOpacity('t', v), ContentValidationError);
  });
});

describe('assertValidFontWeight', () => {
  it('accepts 100-900 in steps of 100, and normal/bold', () => {
    for (const v of ['100', '400', '600', '900', 'normal', 'bold']) assert.doesNotThrow(() => assertValidFontWeight('t', v));
  });

  it('rejects non-multiples-of-100 and other keywords', () => {
    for (const v of ['450', '1000', 'lighter', 'bolder']) assert.throws(() => assertValidFontWeight('t', v), ContentValidationError);
  });
});

describe('assertValidLineHeight', () => {
  it('accepts a plain unitless multiplier or a real length', () => {
    for (const v of ['1.2', '1.5', '24px', '1.5rem']) assert.doesNotThrow(() => assertValidLineHeight('t', v));
  });

  it('rejects non-numeric junk', () => {
    for (const v of ['normal', 'calc(1em)', 'tall']) assert.throws(() => assertValidLineHeight('t', v), ContentValidationError);
  });
});

describe('assertValidLetterSpacing', () => {
  it('accepts "normal" and px/em/rem lengths, including negative', () => {
    for (const v of ['normal', '0.03em', '-0.02em', '1px']) assert.doesNotThrow(() => assertValidLetterSpacing('t', v));
  });

  it('rejects other units and non-numeric values', () => {
    for (const v of ['3%', 'calc(1em)', 'wide']) assert.throws(() => assertValidLetterSpacing('t', v), ContentValidationError);
  });
});

describe('assertValidShadow', () => {
  it('accepts a single layer with hex or rgba color, with and without blur/spread/inset', () => {
    for (const v of [
      '0 1px 2px rgba(0, 0, 0, 0.08)',
      '0 4px 6px 0 #000000',
      'inset 0 1px 2px #fff',
      '0 1px rgba(0,0,0,0.5)',
    ]) {
      assert.doesNotThrow(() => assertValidShadow('t', v));
    }
  });

  it('accepts multiple comma-separated layers without splitting inside rgba()', () => {
    assert.doesNotThrow(() => assertValidShadow('t', '0 1px 2px rgba(0, 0, 0, 0.08), 0 4px 6px rgba(0, 0, 0, 0.1)'));
  });

  it('rejects a layer missing a color, or using calc()/var()', () => {
    for (const v of ['0 1px 2px', 'calc(1px) 1px #000', '0 1px var(--x)']) {
      assert.throws(() => assertValidShadow('t', v), ContentValidationError);
    }
  });
});

describe('assertValidTokenUpdate', () => {
  it('accepts a real partial update', () => {
    assert.doesNotThrow(() =>
      assertValidTokenUpdate({ colors: { 'color-accent': { light: '#ff0000' } }, lengths: { 'content-width': '50rem' } }),
    );
  });

  it('accepts a real partial update across every new category', () => {
    assert.doesNotThrow(() =>
      assertValidTokenUpdate({
        durations: { 'duration-fast': '100ms' },
        easings: { 'ease-standard': 'ease-in-out' },
        opacities: { 'opacity-muted': '0.5' },
        radii: { 'radius-md': '0.4rem' },
        borderWidths: { 'border-width-md': '3px' },
        shadows: { 'shadow-sm': { light: '0 1px 2px #000000' } },
        fontSizes: { 'font-size-lg': '1.3rem' },
        lineHeights: { 'line-height-normal': '1.6' },
        fontWeights: { 'font-weight-bold': '800' },
        letterSpacing: { 'letter-spacing-wide': '0.05em' },
      }),
    );
  });

  it('rejects an unknown top-level category', () => {
    assert.throws(() => assertValidTokenUpdate({ fonts: {} }), ContentValidationError);
  });

  it('rejects an unknown color token name', () => {
    assert.throws(() => assertValidTokenUpdate({ colors: { 'color-made-up': { light: '#fff' } } }), ContentValidationError);
  });

  it('rejects an unknown length token name', () => {
    assert.throws(() => assertValidTokenUpdate({ lengths: { 'made-up-width': '1rem' } }), ContentValidationError);
  });

  it('rejects an invalid color value on an otherwise-known token', () => {
    assert.throws(() => assertValidTokenUpdate({ colors: { 'color-accent': { light: 'not-a-color' } } }), ContentValidationError);
  });

  it('rejects an unknown token name in each new category', () => {
    for (const update of [
      { durations: { 'duration-made-up': '150ms' } },
      { easings: { 'ease-made-up': 'linear' } },
      { opacities: { 'opacity-made-up': '0.5' } },
      { radii: { 'radius-made-up': '1rem' } },
      { borderWidths: { 'border-width-made-up': '1px' } },
      { shadows: { 'shadow-made-up': { light: '0 1px 2px #000' } } },
      { fontSizes: { 'font-size-made-up': '1rem' } },
      { lineHeights: { 'line-height-made-up': '1.5' } },
      { fontWeights: { 'font-weight-made-up': '400' } },
      { letterSpacing: { 'letter-spacing-made-up': '0' } },
    ]) {
      assert.throws(() => assertValidTokenUpdate(update), ContentValidationError);
    }
  });

  it('rejects an invalid value on an otherwise-known token in each new category', () => {
    for (const update of [
      { durations: { 'duration-fast': 'fast' } },
      { easings: { 'ease-standard': 'bounce' } },
      { opacities: { 'opacity-muted': '2' } },
      { radii: { 'radius-md': 'auto' } },
      { borderWidths: { 'border-width-md': 'thick' } },
      { shadows: { 'shadow-sm': { light: 'none' } } },
      { fontSizes: { 'font-size-lg': 'huge' } },
      { lineHeights: { 'line-height-normal': 'normal' } },
      { fontWeights: { 'font-weight-bold': '450' } },
      { letterSpacing: { 'letter-spacing-wide': '3%' } },
    ]) {
      assert.throws(() => assertValidTokenUpdate(update), ContentValidationError);
    }
  });

  it('rejects a shadow token with an unknown field', () => {
    assert.throws(
      () => assertValidTokenUpdate({ shadows: { 'shadow-sm': { light: '0 1px 2px #000', blur: '2px' } } }),
      ContentValidationError,
    );
  });

  it('rejects a non-object update', () => {
    assert.throws(() => assertValidTokenUpdate('nope'), ContentValidationError);
    assert.throws(() => assertValidTokenUpdate(null), ContentValidationError);
  });
});

describe('resolveTokens', () => {
  it('returns exactly the defaults when nothing is stored', () => {
    assert.deepEqual(resolveTokens(null), DEFAULT_TOKENS);
  });

  it('overlays a partial color override on top of the defaults, leaving the rest untouched', () => {
    const resolved = resolveTokens({ colors: { 'color-accent': { light: '#ff0000' } } });
    assert.equal(resolved.colors['color-accent'].light, '#ff0000');
    assert.equal(resolved.colors['color-accent'].dark, DEFAULT_TOKENS.colors['color-accent'].dark);
    assert.deepEqual(resolved.colors['color-bg'], DEFAULT_TOKENS.colors['color-bg']);
  });

  it('overlays a length override', () => {
    const resolved = resolveTokens({ lengths: { 'content-width': '60rem' } });
    assert.equal(resolved.lengths['content-width'], '60rem');
  });

  it('overlays a gap override, leaving the other gap sizes at their defaults', () => {
    const resolved = resolveTokens({ lengths: { 'gap-md': '1rem' } });
    assert.equal(resolved.lengths['gap-md'], '1rem');
    assert.equal(resolved.lengths['gap-sm'], DEFAULT_TOKENS.lengths['gap-sm']);
    assert.equal(resolved.lengths['gap-lg'], DEFAULT_TOKENS.lengths['gap-lg']);
  });

  it('overlays a flat-category override (duration), leaving its siblings at their defaults', () => {
    const resolved = resolveTokens({ durations: { 'duration-fast': '100ms' } });
    assert.equal(resolved.durations['duration-fast'], '100ms');
    assert.equal(resolved.durations['duration-normal'], DEFAULT_TOKENS.durations['duration-normal']);
  });

  it('overlays a shadow light/dark override independently, like colors', () => {
    const resolved = resolveTokens({ shadows: { 'shadow-sm': { light: '0 1px 2px #000000' } } });
    assert.equal(resolved.shadows['shadow-sm'].light, '0 1px 2px #000000');
    assert.equal(resolved.shadows['shadow-sm'].dark, DEFAULT_TOKENS.shadows['shadow-sm'].dark);
    assert.deepEqual(resolved.shadows['shadow-md'], DEFAULT_TOKENS.shadows['shadow-md']);
  });
});

describe('mergeTokenUpdate', () => {
  it('accumulates a new field into an existing stored partial without dropping prior overrides', () => {
    const stored = { colors: { 'color-accent': { light: '#ff0000', dark: '#ff8888' } } } as const;
    const merged = mergeTokenUpdate(stored, { colors: { 'color-bg': { light: '#f0f0f0' } } });
    assert.deepEqual(merged.colors?.['color-accent'], { light: '#ff0000', dark: '#ff8888' });
    assert.deepEqual(merged.colors?.['color-bg'], { light: '#f0f0f0' });
  });

  it('merges light/dark independently within the same color token', () => {
    const stored = { colors: { 'color-accent': { light: '#ff0000' } } } as const;
    const merged = mergeTokenUpdate(stored, { colors: { 'color-accent': { dark: '#ff8888' } } });
    assert.deepEqual(merged.colors?.['color-accent'], { light: '#ff0000', dark: '#ff8888' });
  });

  it('starts fresh when nothing was stored yet', () => {
    const merged = mergeTokenUpdate(null, { lengths: { 'content-width': '50rem' } });
    assert.deepEqual(merged, { lengths: { 'content-width': '50rem' } });
  });

  it('omits empty categories from the result rather than writing empty objects', () => {
    const merged = mergeTokenUpdate(null, { colors: { 'color-accent': { light: '#ff0000' } } });
    assert.equal('lengths' in merged, false);
  });

  it('accumulates a flat-category (duration) override without dropping prior overrides', () => {
    const stored = { durations: { 'duration-fast': '100ms' } } as const;
    const merged = mergeTokenUpdate(stored, { durations: { 'duration-slow': '800ms' } });
    assert.deepEqual(merged.durations, { 'duration-fast': '100ms', 'duration-slow': '800ms' });
  });

  it('merges light/dark independently within the same shadow token, like colors', () => {
    const stored = { shadows: { 'shadow-sm': { light: '0 1px 2px #000000' } } } as const;
    const merged = mergeTokenUpdate(stored, { shadows: { 'shadow-sm': { dark: '0 1px 2px #ffffff' } } });
    assert.deepEqual(merged.shadows?.['shadow-sm'], { light: '0 1px 2px #000000', dark: '0 1px 2px #ffffff' });
  });
});

describe('tokensToCss', () => {
  it('generates a :root block with every color/length token and a dark-scheme override', () => {
    const css = tokensToCss(DEFAULT_TOKENS);
    assert.match(css, /^:root \{/);
    assert.match(css, /--color-bg: #ffffff;/);
    assert.match(css, /--content-width: 42.5rem;/);
    assert.match(css, /--gap-sm: 0.5rem;/);
    assert.match(css, /--gap-md: 1.5rem;/);
    assert.match(css, /--gap-lg: 3rem;/);
    assert.match(css, /@media \(prefers-color-scheme: dark\) \{/);
    assert.match(css, /--color-bg: #111214;/);
  });

  it('reflects an overridden value in the generated CSS', () => {
    const resolved = resolveTokens({ colors: { 'color-accent': { light: '#ff0000', dark: '#ff8888' } } });
    const css = tokensToCss(resolved);
    assert.match(css, /--color-accent: #ff0000;/);
    assert.match(css, /--color-accent: #ff8888;/);
  });

  it('generates color-heading and wide-content-width, distinct from color-text/content-width', () => {
    const css = tokensToCss(DEFAULT_TOKENS);
    assert.match(css, /--color-heading: #000000;/);
    assert.match(css, /--color-text: #1a1a1a;/);
    assert.match(css, /--wide-content-width: 1320px;/);
  });

  it('generates every new flat category in :root, unversioned by theme', () => {
    const css = tokensToCss(DEFAULT_TOKENS);
    assert.match(css, /--duration-fast: 150ms;/);
    assert.match(css, /--ease-standard: cubic-bezier\(0\.4, 0, 0\.2, 1\);/);
    assert.match(css, /--opacity-subtle: 0\.08;/);
    assert.match(css, /--radius-md: 0\.5rem;/);
    assert.match(css, /--border-width-md: 2px;/);
    assert.match(css, /--font-size-lg: 1\.25rem;/);
    assert.match(css, /--line-height-normal: 1\.5;/);
    assert.match(css, /--font-weight-bold: 700;/);
    assert.match(css, /--letter-spacing-wide: 0\.03em;/);
  });

  it('generates shadow tokens with a light/dark pair like colors', () => {
    const css = tokensToCss(DEFAULT_TOKENS);
    assert.match(css, /--shadow-sm: 0 1px 2px rgba\(0, 0, 0, 0\.08\);/);
    const darkBlock = css.split('@media (prefers-color-scheme: dark)')[1];
    assert.match(darkBlock, /--shadow-sm: 0 1px 2px rgba\(0, 0, 0, 0\.4\);/);
  });
});

describe('color-heading / wide-content-width tokens (2026-07-26)', () => {
  it('are real, editable tokens — accepted by assertValidTokenUpdate, present in the name registries', () => {
    assert.doesNotThrow(() =>
      assertValidTokenUpdate({
        colors: { 'color-heading': { light: '#111111', dark: '#f5f5f5' } },
        lengths: { 'wide-content-width': '1200px' },
      }),
    );
  });

  it('color-heading is one shade apart from color-text on the same scale, not identical', () => {
    assert.notEqual(DEFAULT_TOKENS.colors['color-heading'].light, DEFAULT_TOKENS.colors['color-text'].light);
    assert.notEqual(DEFAULT_TOKENS.colors['color-heading'].dark, DEFAULT_TOKENS.colors['color-text'].dark);
  });

  it('resolveTokens overlays an override for either new token independently of the rest', () => {
    const resolved = resolveTokens({
      colors: { 'color-heading': { light: '#222222' } },
      lengths: { 'wide-content-width': '1100px' },
    });
    assert.equal(resolved.colors['color-heading'].light, '#222222');
    assert.equal(resolved.colors['color-heading'].dark, DEFAULT_TOKENS.colors['color-heading'].dark);
    assert.equal(resolved.lengths['wide-content-width'], '1100px');
    assert.equal(resolved.lengths['content-width'], DEFAULT_TOKENS.lengths['content-width']);
  });
});
