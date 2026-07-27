import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ContentValidationError } from './content-validation.ts';
import {
  DEFAULT_TOKENS,
  assertValidColor,
  assertValidLength,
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

describe('assertValidTokenUpdate', () => {
  it('accepts a real partial update', () => {
    assert.doesNotThrow(() =>
      assertValidTokenUpdate({ colors: { 'color-accent': { light: '#ff0000' } }, lengths: { 'content-width': '50rem' } }),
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
