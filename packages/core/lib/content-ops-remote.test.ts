import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { b64encode, b64decode } from './content-ops-remote.ts';

describe('b64encode / b64decode', () => {
  const cases = [
    'plain ascii text',
    '',
    'line one\nline two\ttabbed',
    // Non-ASCII — the entire reason this isn't just Buffer.from(s).toString('base64'):
    // a naive char-code-based approach (rather than UTF-8 byte encoding first)
    // corrupts anything outside the Latin-1 range.
    'café, naïve, 北京, emoji: 🚀🎉',
    'a'.repeat(10_000), // exercises the per-byte loop at a non-trivial size
  ];

  for (const text of cases) {
    it(`round-trips ${JSON.stringify(text.slice(0, 30))}${text.length > 30 ? '...' : ''}`, () => {
      assert.equal(b64decode(b64encode(text)), text);
    });
  }

  it('matches Buffer-based base64 encoding exactly, for real (not just self-consistent)', () => {
    for (const text of cases) {
      assert.equal(b64encode(text), Buffer.from(text, 'utf8').toString('base64'));
    }
  });

  it('decodes real GitHub-API-shaped base64 (produced independently, not by b64encode)', () => {
    const original = 'Some real post content — includes an em dash and a “curly quote”.';
    const githubStyleBase64 = Buffer.from(original, 'utf8').toString('base64');
    assert.equal(b64decode(githubStyleBase64), original);
  });

  it('round-trips random binary-ish unicode content matching Buffer for many samples', () => {
    for (let i = 0; i < 20; i++) {
      const text = crypto.randomBytes(64).toString('base64'); // arbitrary-ish printable text, not real binary
      assert.equal(b64decode(b64encode(text)), text);
      assert.equal(b64encode(text), Buffer.from(text, 'utf8').toString('base64'));
    }
  });
});
