import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lintWritingStyle } from './style-lint.ts';

describe('lintWritingStyle', () => {
  it('returns an empty array for clean text', () => {
    assert.deepEqual(lintWritingStyle('<p>We shipped a new feature today.</p>'), []);
  });

  it('flags a banned phrase inside HTML tags', () => {
    assert.deepEqual(lintWritingStyle('<p>Let us delve into the details.</p>'), ['delve into']);
  });

  it('is case-insensitive', () => {
    assert.deepEqual(lintWritingStyle('<p>This is a real GAME-CHANGER.</p>'), ['game-changer']);
  });

  it('returns every distinct match, in wordlist order, not just the first', () => {
    assert.deepEqual(
      lintWritingStyle('<p>A true game-changer. Also: cutting-edge tech.</p>'),
      ['game-changer', 'cutting-edge'],
    );
  });

  it('matches a phrase split across a tag boundary as two separate words, not a false positive', () => {
    // "delve" and "into" separated by a tag become "delve  into" (space-joined), not a real match risk here,
    // but this documents the stripHtml behavior rather than asserting it's perfect.
    assert.deepEqual(lintWritingStyle('<p>delve</p><p>into the weeds</p>'), []);
  });
});
