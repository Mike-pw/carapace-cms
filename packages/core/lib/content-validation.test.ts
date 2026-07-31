import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidHtml,
  assertValidSlug,
  assertValidPath,
  assertValidMetadata,
  checkContactFormAccessKey,
  ContentValidationError,
  stripJpegMetadata,
  stripPngMetadata,
  stripWebpMetadata,
} from './content-validation.ts';

// Hand-built, deliberately minimal fixtures — the strippers never validate
// CRC/checksums (only length fields, to know where a chunk/segment ends),
// so these don't need real ones either, just correct structure.

function jpegWithApp1Exif(): Uint8Array {
  return Uint8Array.of(
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, // fake APP0/JFIF, segLen=4 (2 length + 2 payload bytes "JF")
    0xff, 0xe1, 0x00, 0x06, 0x45, 0x78, 0x69, 0x66, // fake APP1/EXIF, segLen=6 (2 length + 4 payload bytes "Exif")
    0xff, 0xda, 0x00, 0x02, 0x00, 0x01, // SOS + trivial "scan data"
    0xff, 0xd9, // EOI
  );
}

function pngWithTextChunk(): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const chunk = (type: string, data: number[]) => {
    const len = data.length;
    const typeBytes = [...type].map((c) => c.charCodeAt(0));
    return [
      (len >>> 24) & 0xff,
      (len >>> 16) & 0xff,
      (len >>> 8) & 0xff,
      len & 0xff,
      ...typeBytes,
      ...data,
      0, 0, 0, 0, // fake CRC — never checked
    ];
  };
  return Uint8Array.of(
    ...sig,
    ...chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
    ...chunk('tEXt', [0x43, 0x6f, 0x6d, 0x6d, 0x65, 0x6e, 0x74]), // "Comment"
    ...chunk('IDAT', [0x01, 0x02, 0x03]),
    ...chunk('IEND', []),
  );
}

function webpWithExifChunk(): Uint8Array {
  const chunk = (fourCC: string, data: number[]) => {
    const size = data.length;
    const padding = size % 2 === 0 ? [] : [0];
    return [
      ...[...fourCC].map((c) => c.charCodeAt(0)),
      size & 0xff,
      (size >>> 8) & 0xff,
      (size >>> 16) & 0xff,
      (size >>> 24) & 0xff,
      ...data,
      ...padding,
    ];
  };
  const body = [...chunk('VP8 ', [0x00, 0x01]), ...chunk('EXIF', [0x01, 0x02, 0x03, 0x04])];
  const totalSize = 4 + body.length; // "WEBP" + body, per the RIFF size field's own definition
  return Uint8Array.of(
    0x52, 0x49, 0x46, 0x46, // "RIFF"
    totalSize & 0xff,
    (totalSize >>> 8) & 0xff,
    (totalSize >>> 16) & 0xff,
    (totalSize >>> 24) & 0xff,
    0x57, 0x45, 0x42, 0x50, // "WEBP"
    ...body,
  );
}

function bytesToString(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => String.fromCharCode(b))
    .join('');
}

describe('assertValidHtml — rejection diff specificity', () => {
  it('passes through content the sanitizer leaves unchanged', () => {
    assert.doesNotThrow(() => assertValidHtml('<p>hello world</p>'));
  });

  it('accepts a bare boolean attribute the sanitizer re-serializes with ="" (hidden)', () => {
    assert.doesNotThrow(() => assertValidHtml('<card hidden>x</card>'));
  });

  it('accepts hidden="" written explicitly too — either serialization works', () => {
    assert.doesNotThrow(() => assertValidHtml('<card hidden="">x</card>'));
  });

  it('accepts a boolean attribute written with ="" that the sanitizer normalizes to bare (loop)', () => {
    assert.doesNotThrow(() => assertValidHtml('<counter loop="" target="100">x</counter>'));
  });

  it('accepts a custom boolean attribute (unknown to the sanitizer library) written either way (scroll)', () => {
    assert.doesNotThrow(() => assertValidHtml('<toggle scroll="">Back to top</toggle>'));
    assert.doesNotThrow(() => assertValidHtml('<toggle scroll>Back to top</toggle>'));
  });

  it('still rejects a genuinely disallowed tag even when a boolean attribute is also present', () => {
    assert.throws(() => assertValidHtml('<card hidden><script>alert(1)</script></card>'), ContentValidationError);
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

describe('checkContactFormAccessKey', () => {
  it('warns when the entry has a contact-form and no access key is configured', () => {
    const warnings = checkContactFormAccessKey('<contact-form></contact-form>', undefined);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /no Web3Forms access key is configured/);
  });

  it('warns when the access key is set but blank/whitespace-only', () => {
    const warnings = checkContactFormAccessKey('<contact-form></contact-form>', '   ');
    assert.equal(warnings.length, 1);
  });

  it('does not warn when a real access key is configured', () => {
    assert.deepEqual(checkContactFormAccessKey('<contact-form></contact-form>', 'real-key-123'), []);
  });

  it('does not warn when the entry has no contact-form at all', () => {
    assert.deepEqual(checkContactFormAccessKey('<p>no form here</p>', undefined), []);
  });

  it('does not warn when a per-instance access-key attribute is present, even with no sitewide default', () => {
    const html = '<contact-form access-key="abc-123"></contact-form>';
    assert.deepEqual(checkContactFormAccessKey(html, undefined), []);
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

  it('accepts a flat path', () => {
    assert.doesNotThrow(() => assertValidPath('getting-started'));
  });

  it('accepts a nested path', () => {
    assert.doesNotThrow(() => assertValidPath('guides/getting-started'));
  });

  it('rejects a path with uppercase or invalid characters', () => {
    assert.throws(() => assertValidPath('Not Valid'), ContentValidationError);
  });

  it('rejects a path with a leading, trailing, or doubled slash', () => {
    assert.throws(() => assertValidPath('/guides/getting-started'), ContentValidationError);
    assert.throws(() => assertValidPath('guides/getting-started/'), ContentValidationError);
    assert.throws(() => assertValidPath('guides//getting-started'), ContentValidationError);
  });

  it('assertValidMetadata accepts metadata with no path', () => {
    assert.doesNotThrow(() => assertValidMetadata({ title: 'T', date: '2026-01-01' }));
  });

  it('assertValidMetadata validates path when present', () => {
    assert.doesNotThrow(() => assertValidMetadata({ title: 'T', date: '2026-01-01', path: 'guides/intro' }));
    assert.throws(() => assertValidMetadata({ title: 'T', date: '2026-01-01', path: 'Not Valid' }), ContentValidationError);
  });
});

describe('stripJpegMetadata', () => {
  it('removes the APP1/EXIF segment entirely, preserving everything else byte-for-byte', () => {
    const input = jpegWithApp1Exif();
    const result = stripJpegMetadata(input);
    assert.ok(!bytesToString(result).includes('Exif'), 'EXIF payload should be gone');
    assert.ok(bytesToString(result).includes('JF'), 'the unrelated APP0 segment should survive');
    // SOI(2) + APP0(6) + SOS/scan/EOI(8) = 16; the 8-byte APP1 segment is gone.
    assert.equal(result.length, 16);
    assert.equal(result[0], 0xff);
    assert.equal(result[1], 0xd8);
  });

  it('leaves non-JPEG bytes untouched rather than corrupting them', () => {
    const notJpeg = Uint8Array.of(0x00, 0x01, 0x02, 0x03);
    assert.deepEqual(stripJpegMetadata(notJpeg), notJpeg);
  });
});

describe('stripPngMetadata', () => {
  it('removes tEXt (and other text/EXIF) chunks, preserving IHDR/IDAT/IEND', () => {
    const input = pngWithTextChunk();
    const result = stripPngMetadata(input);
    assert.ok(!bytesToString(result).includes('Comment'), 'tEXt payload should be gone');
    assert.ok(bytesToString(result).includes('IHDR'), 'IHDR should survive');
    assert.ok(bytesToString(result).includes('IDAT'), 'IDAT should survive');
    assert.ok(bytesToString(result).includes('IEND'), 'IEND should survive');
  });

  it('leaves too-short/non-PNG bytes untouched', () => {
    const tooShort = Uint8Array.of(0x89, 0x50);
    assert.deepEqual(stripPngMetadata(tooShort), tooShort);
  });
});

describe('stripWebpMetadata', () => {
  it('removes the EXIF chunk and rewrites the RIFF size field to match', () => {
    const input = webpWithExifChunk();
    const result = stripWebpMetadata(input);
    assert.ok(!bytesToString(result).includes('EXIF'), 'EXIF chunk should be gone');
    assert.ok(bytesToString(result).includes('VP8 '), 'the actual image chunk should survive');

    const declaredSize = result[4] | (result[5] << 8) | (result[6] << 16) | (result[7] << 24);
    assert.equal(declaredSize, result.length - 8, 'RIFF size field must match the file after stripping');
  });

  it('leaves too-short/non-WEBP bytes untouched', () => {
    const tooShort = Uint8Array.of(0x52, 0x49);
    assert.deepEqual(stripWebpMetadata(tooShort), tooShort);
  });
});
