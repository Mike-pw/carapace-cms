// The rig's rule and its webhook door, with no GitHub and no network.
//
//   node selftest.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { classify, isContent } from './worker/src/classify.js';
import worker from './worker/src/index.js';

// ---- the rule ----
assert.equal(isContent('content/index.mdoc'), true);
assert.equal(isContent('content/team/photo.JPG'), true);
assert.equal(isContent('content/logo.svg'), false);
assert.equal(isContent('content/site.json'), false);
assert.equal(isContent('content/../astro.config.mjs'), false);
assert.equal(isContent('astro.config.mjs'), false);
assert.equal(isContent('src/content/index.mdoc'), false);

assert.equal(classify([{ filename: 'content/a.mdoc' }], 1).contentOnly, true);
assert.equal(classify([], 0).contentOnly, false);
assert.equal(classify([{ filename: 'content/a.mdoc' }], 3001).contentOnly, false);
// A rename out of code into content is held under its old path.
assert.deepEqual(classify([{ filename: 'content/a.mdoc', status: 'renamed', previous: 'src/a.mdoc' }], 1).held, ['src/a.mdoc']);
assert.deepEqual(classify([{ filename: 'content/a.mdoc' }, { filename: 'package.json' }], 2).held, ['package.json']);

// ---- the webhook door ----
const secret = 'test-webhook-secret';
const env = { APP_ID: '1', PRIVATE_KEY: 'x', WEBHOOK_SECRET: secret, CLIENT_ID: 'x', CLIENT_SECRET: 'x', STATE_SECRET: 'state' };
const sign = (body) => 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
const post = (body, headers) => worker.fetch(new Request('https://rig.test/webhook', { method: 'POST', body, headers }), env);

const lines = [];
const realLog = console.log;
console.log = (line) => lines.push(line);
try {
  const ping = JSON.stringify({ zen: 'Keep it simple.', installation: { id: 7 } });
  assert.equal((await post(ping, { 'X-GitHub-Event': 'ping' })).status, 401, 'no signature');
  assert.equal((await post(ping, { 'X-GitHub-Event': 'ping', 'X-Hub-Signature-256': 'sha256=00' })).status, 401, 'wrong signature');
  assert.equal((await post(ping, { 'X-GitHub-Event': 'ping', 'X-Hub-Signature-256': sign(ping + ' ') })).status, 401, 'signature of another body');
  assert.equal((await post(ping, { 'X-GitHub-Event': 'ping', 'X-Hub-Signature-256': sign(ping) })).status, 204, 'good signature, an event the rig ignores');

  const closed = JSON.stringify({ action: 'closed', installation: { id: 7 }, pull_request: { title: 'A SECRET TITLE' } });
  assert.equal((await post(closed, { 'X-GitHub-Event': 'pull_request', 'X-Hub-Signature-256': sign(closed) })).status, 204, 'an action the rig ignores');

  // A link the rig didn't sign is refused.
  const yes = await worker.fetch(new Request('https://rig.test/yes?t=abc.def'), env);
  assert.equal(yes.status, 400);
  const noSecrets = await worker.fetch(new Request('https://rig.test/webhook', { method: 'POST', body: '{}' }), {});
  assert.equal(noSecrets.status, 503);
} finally {
  console.log = realLog;
}

// Every log line is the four fields and nothing else.
for (const line of lines) {
  const keys = Object.keys(JSON.parse(line)).sort().join(',');
  assert.equal(keys, 'installation,kind,ms,outcome', line);
  assert.ok(!line.includes('SECRET TITLE'));
}
console.log(`selftest passed: the rule, the webhook door, and ${lines.length} log lines with four fields each.`);
