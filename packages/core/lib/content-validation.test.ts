import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertValidHtml, assertValidSlug, assertValidMetadata, ContentValidationError } from './content-validation.ts';

describe('assertValidHtml — rejection diff specificity', () => {
  it('passes through content the sanitizer leaves unchanged', () => {
    assert.doesNotThrow(() => assertValidHtml('<p>hello world</p>'));
  });

  it('names &nbsp; normalization specifically, not just a generic rejection', () => {
    assert.throws(() => assertValidHtml('<p>hello&nbsp;world</p>'), (err: unknown) => {
      assert.ok(err instanceof ContentValidationError);
      assert.match(err.message, /Specifically: &nbsp; was normalized to a non-breaking space character\./);
      return true;
    });
  });

  it('names a raw > being escaped specifically', () => {
    assert.throws(() => assertValidHtml('<p>a > b</p>'), (err: unknown) => {
      assert.ok(err instanceof ContentValidationError);
      assert.match(err.message, /Specifically: a raw > was escaped to &gt;\./);
      return true;
    });
  });

  it('names a raw < being escaped specifically', () => {
    assert.throws(() => assertValidHtml('<p>a < b</p>'), (err: unknown) => {
      assert.ok(err instanceof ContentValidationError);
      assert.match(err.message, /Specifically: a raw < was escaped to &lt;\./);
      return true;
    });
  });

  it('names the disallowed tag when a whole tag gets stripped', () => {
    assert.throws(() => assertValidHtml('<p>x</p><script>alert(1)</script>'), (err: unknown) => {
      assert.ok(err instanceof ContentValidationError);
      assert.match(err.message, /Specifically: the <script> tag or one of its attributes was disallowed\./);
      return true;
    });
  });

  it('always includes a pinpointed first-difference location, not just the two full blobs', () => {
    assert.throws(() => assertValidHtml('<p>hello&nbsp;world</p>'), (err: unknown) => {
      assert.ok(err instanceof ContentValidationError);
      assert.match(err.message, /First difference at character \d+:/);
      assert.match(err.message, /--- full submitted ---/);
      assert.match(err.message, /--- full would become ---/);
      return true;
    });
  });

  it('still rejects images missing alt text with its own distinct message', () => {
    assert.throws(
      () => assertValidHtml('<img src="/x.png">'),
      /Image\(s\) missing alt text/,
    );
  });
});

describe('assertValidSlug / assertValidMetadata — unaffected by the diff-message change', () => {
  it('accepts a valid slug', () => {
    assert.doesNotThrow(() => assertValidSlug('a-valid-slug'));
  });

  it('rejects an invalid slug', () => {
    assert.throws(() => assertValidSlug('Not Valid'), ContentValidationError);
  });

  it('requires a title', () => {
    assert.throws(() => assertValidMetadata({ title: '', date: '2026-01-01' }), ContentValidationError);
  });

  it('requires an ISO 8601 date', () => {
    assert.throws(() => assertValidMetadata({ title: 'T', date: 'not-a-date' }), ContentValidationError);
  });
});
