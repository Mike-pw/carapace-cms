// Checks the parts that need no GitHub: the token's signature and the rule.
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { appJwt, classify } from './lib.mjs';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }); // GitHub hands out PKCS#1
const jwt = appJwt(12345, pem, 1_800_000_000);
const [head, body, signature] = jwt.split('.');
assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { alg: 'RS256', typ: 'JWT' });
assert.deepEqual(JSON.parse(Buffer.from(body, 'base64url')), { iat: 1_800_000_000 - 60, exp: 1_800_000_000 + 540, iss: '12345' });
assert.ok(crypto.createVerify('RSA-SHA256').update(`${head}.${body}`).verify(publicKey, Buffer.from(signature, 'base64url')));

const open = ['content/'];
assert.deepEqual(classify(['content/index.mdoc', 'content/docs/a.mdoc'], open), { contentOnly: true, held: [] });
assert.deepEqual(classify(['content/index.mdoc', 'astro.config.mjs'], open), { contentOnly: false, held: ['astro.config.mjs'] });
assert.deepEqual(classify(['.github/workflows/x.yml'], open), { contentOnly: false, held: ['.github/workflows/x.yml'] });
assert.deepEqual(classify(['contentious/evil.js'], open), { contentOnly: false, held: ['contentious/evil.js'] });
assert.deepEqual(classify([], open), { contentOnly: false, held: [] }); // an empty change is not waved through

console.log('selftest: 9 assertions passed');
