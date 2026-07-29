import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ContentValidationError } from './content-validation.ts';
import { DEFAULT_SITE_CONFIG, assertValidSiteUpdate, resolveSite, mergeSiteUpdate } from './site.ts';

describe('assertValidSiteUpdate', () => {
  it('accepts a real partial update (siteName only)', () => {
    assert.doesNotThrow(() => assertValidSiteUpdate({ siteName: 'Carapace' }));
  });

  it('accepts every field set at once', () => {
    assert.doesNotThrow(() =>
      assertValidSiteUpdate({
        siteName: 'Carapace',
        siteUrl: 'https://carapace-cms.com',
        description: 'A git-native CMS',
        sameAs: ['https://github.com/example'],
        ogImage: 'https://carapace-cms.com/og.png',
        aiCrawlerAllowlist: ['GPTBot'],
        web3formsAccessKey: 'abc123-a-real-looking-key',
        turnstileSiteKey: '0x4AAAAAAA-a-real-looking-site-key',
      }),
    );
  });

  it('accepts an empty update', () => {
    assert.doesNotThrow(() => assertValidSiteUpdate({}));
  });

  it('rejects an unknown top-level field', () => {
    assert.throws(() => assertValidSiteUpdate({ name: 'Carapace' }), ContentValidationError);
  });

  it('rejects an empty siteName', () => {
    assert.throws(() => assertValidSiteUpdate({ siteName: '' }), ContentValidationError);
    assert.throws(() => assertValidSiteUpdate({ siteName: '   ' }), ContentValidationError);
  });

  it('rejects a non-https siteUrl', () => {
    for (const siteUrl of ['http://example.com', 'example.com', 'ftp://example.com']) {
      assert.throws(() => assertValidSiteUpdate({ siteUrl }), ContentValidationError, `expected "${siteUrl}" to be rejected`);
    }
  });

  it('rejects a non-string description', () => {
    assert.throws(() => assertValidSiteUpdate({ description: 123 }), ContentValidationError);
  });

  it('rejects a non-array sameAs, or a non-https entry within it', () => {
    assert.throws(() => assertValidSiteUpdate({ sameAs: 'https://example.com' }), ContentValidationError);
    assert.throws(() => assertValidSiteUpdate({ sameAs: ['http://example.com'] }), ContentValidationError);
  });

  it('rejects a non-https ogImage', () => {
    assert.throws(() => assertValidSiteUpdate({ ogImage: '/local/path.png' }), ContentValidationError);
  });

  it('rejects a non-array aiCrawlerAllowlist, or a non-string entry within it', () => {
    assert.throws(() => assertValidSiteUpdate({ aiCrawlerAllowlist: 'GPTBot' }), ContentValidationError);
    assert.throws(() => assertValidSiteUpdate({ aiCrawlerAllowlist: [123] }), ContentValidationError);
  });

  it('rejects an empty web3formsAccessKey', () => {
    assert.throws(() => assertValidSiteUpdate({ web3formsAccessKey: '' }), ContentValidationError);
    assert.throws(() => assertValidSiteUpdate({ web3formsAccessKey: '   ' }), ContentValidationError);
  });

  it('rejects a non-string web3formsAccessKey', () => {
    assert.throws(() => assertValidSiteUpdate({ web3formsAccessKey: 123 }), ContentValidationError);
  });

  it('rejects an empty or non-string turnstileSiteKey', () => {
    assert.throws(() => assertValidSiteUpdate({ turnstileSiteKey: '' }), ContentValidationError);
    assert.throws(() => assertValidSiteUpdate({ turnstileSiteKey: '   ' }), ContentValidationError);
    assert.throws(() => assertValidSiteUpdate({ turnstileSiteKey: 123 }), ContentValidationError);
  });

  it('rejects a non-object update', () => {
    assert.throws(() => assertValidSiteUpdate('nope'), ContentValidationError);
    assert.throws(() => assertValidSiteUpdate(null), ContentValidationError);
  });
});

describe('resolveSite', () => {
  it('returns exactly the defaults (empty) when nothing is stored', () => {
    assert.deepEqual(resolveSite(null), DEFAULT_SITE_CONFIG);
  });

  it('returns the stored partial as-is — every field optional, no per-field default to fall back to', () => {
    const stored = { siteName: 'Carapace' };
    assert.deepEqual(resolveSite(stored), stored);
  });
});

describe('mergeSiteUpdate', () => {
  it('starts fresh when nothing was stored yet', () => {
    const merged = mergeSiteUpdate(null, { siteName: 'Carapace' });
    assert.deepEqual(merged, { siteName: 'Carapace' });
  });

  it('accumulates a new field without dropping a previously stored one', () => {
    const stored = { siteName: 'Carapace' };
    const merged = mergeSiteUpdate(stored, { siteUrl: 'https://carapace-cms.com' });
    assert.deepEqual(merged, { siteName: 'Carapace', siteUrl: 'https://carapace-cms.com' });
  });

  it('overwrites a previously stored field with the same name', () => {
    const stored = { siteName: 'Old Name' };
    const merged = mergeSiteUpdate(stored, { siteName: 'New Name' });
    assert.deepEqual(merged, { siteName: 'New Name' });
  });

  it('an update with only undefined values leaves the stored config untouched', () => {
    const stored = { siteName: 'Carapace' };
    const merged = mergeSiteUpdate(stored, { siteUrl: undefined });
    assert.deepEqual(merged, stored);
  });
});
