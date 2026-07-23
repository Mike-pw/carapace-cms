import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { signAppJwt } from './github-app-auth.ts';

function generatePkcs1KeyPair(): { publicKey: string; privateKeyPkcs1: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    // GitHub App keys are PKCS#1 ("-----BEGIN RSA PRIVATE KEY-----"), not
    // PKCS#8 — matching that format is the entire point of this test.
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  return { publicKey, privateKeyPkcs1: privateKey };
}

function base64urlDecode(s: string): Buffer {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(s.length + ((4 - (s.length % 4)) % 4), '=');
  return Buffer.from(padded, 'base64');
}

describe('signAppJwt', () => {
  it('produces a JWT whose signature verifies against the original PKCS#1 key via an independent verifier', async () => {
    const { publicKey, privateKeyPkcs1 } = generatePkcs1KeyPair();

    const jwt = await signAppJwt('12345', privateKeyPkcs1);
    const parts = jwt.split('.');
    assert.equal(parts.length, 3);
    const [headerB64, payloadB64, signatureB64] = parts;

    const signingInput = `${headerB64}.${payloadB64}`;
    const signatureBytes = base64urlDecode(signatureB64);

    // Verifies with node:crypto against the public key derived from the
    // *original* PKCS#1 private key — this is the real proof the
    // PKCS#1-to-PKCS#8 DER conversion produced a working, correctly
    // corresponding key, not just that signing didn't throw.
    const valid = crypto.verify('RSA-SHA256', Buffer.from(signingInput), publicKey, signatureBytes);
    assert.equal(valid, true);
  });

  it('sets standard JWT claims: alg, typ, iss, and a ~9 minute exp window backdated 60s', async () => {
    const { privateKeyPkcs1 } = generatePkcs1KeyPair();
    const before = Math.floor(Date.now() / 1000);

    const jwt = await signAppJwt('app-42', privateKeyPkcs1);
    const [headerB64, payloadB64] = jwt.split('.');

    const header = JSON.parse(base64urlDecode(headerB64).toString('utf8'));
    const payload = JSON.parse(base64urlDecode(payloadB64).toString('utf8'));

    assert.deepEqual(header, { alg: 'RS256', typ: 'JWT' });
    assert.equal(payload.iss, 'app-42');
    assert.ok(payload.iat <= before - 59 && payload.iat >= before - 61);
    // exp is 9 minutes from "now", iat is 60s before "now" — the gap
    // between them is 9 minutes *plus* that same 60s backdate.
    const expectedDiff = 9 * 60 + 60;
    assert.ok(Math.abs(payload.exp - payload.iat - expectedDiff) <= 1);
  });
});
