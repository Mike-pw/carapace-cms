// Writes the Worker's secrets, from app A's credentials, to a gitignored
// file that `wrangler secret bulk` reads. Prints the names only.
//
//   node secrets.mjs
//   cd worker && npx wrangler@4 secret bulk ../.env.guard-g1.worker-secrets.json
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { here, readCreds, writeCreds } from './lib.mjs';

const creds = readCreds('a');
// GitHub hands out the key as PKCS#1. A Worker's crypto.subtle reads PKCS#8.
const pkcs8 = crypto.createPrivateKey(creds.pem).export({ type: 'pkcs8', format: 'pem' });
// The rig's own secret for the links and forms it signs. Made once and kept,
// so a second run doesn't break links already posted on checks.
const stateSecret = creds.state_secret ?? crypto.randomBytes(32).toString('hex');
if (!creds.state_secret) writeCreds('a', { state_secret: stateSecret });

const secrets = {
  APP_ID: String(creds.id),
  PRIVATE_KEY: pkcs8,
  WEBHOOK_SECRET: creds.webhook_secret,
  CLIENT_ID: creds.client_id,
  CLIENT_SECRET: creds.client_secret,
  STATE_SECRET: stateSecret,
};
const missing = Object.entries(secrets).filter(([, value]) => !value).map(([name]) => name);
if (missing.length) {
  console.error(`Missing from app A's credentials: ${missing.join(', ')}`);
  process.exit(1);
}
const file = path.join(here, '.env.guard-g1.worker-secrets.json');
fs.writeFileSync(file, JSON.stringify(secrets, null, 2) + '\n', { mode: 0o600 });
console.log(`Wrote ${Object.keys(secrets).length} secrets to ${file}: ${Object.keys(secrets).join(', ')}`);
