import fs from 'node:fs';
import path from 'node:path';
import { listInstallations } from '@carapace/core/lib/github-app-auth';

/**
 * Run after installing the App created by create-github-app.ts on a real
 * repo (https://github.com/apps/<slug>/installations/new) — installing
 * and creating are two separate GitHub actions, so this is its own
 * one-time script, not folded into create-github-app.ts.
 *
 * Usually unnecessary — create-github-app.ts's setup_url captures the
 * installation id automatically now. This is the manual fallback for when
 * that redirect doesn't arrive (browser closed early, timeout, etc.), or
 * for finding an existing App's installation later.
 *
 * Usage: pnpm mcp-remote:find-installation
 */

const appId = process.env.GITHUB_APP_ID;
const privateKeyB64 = process.env.GITHUB_APP_PRIVATE_KEY;

if (!appId || !privateKeyB64) {
  console.error('GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY not set — run scripts/create-github-app.ts first.');
  process.exit(1);
}

const privateKeyPem = Buffer.from(privateKeyB64, 'base64').toString('utf8');

const installations = await listInstallations(appId, privateKeyPem);

if (installations.length === 0) {
  console.log('No installations found yet — install the App on a repo first, then re-run this script.');
} else if (installations.length === 1) {
  const [{ account, id }] = installations;
  const envLocalPath = path.join(process.cwd(), '.env.local');
  fs.appendFileSync(envLocalPath, `GITHUB_APP_INSTALLATION_ID=${id}\n`);
  console.log(`Installation found: ${account} (id ${id}) — appended GITHUB_APP_INSTALLATION_ID to .env.local.`);
} else {
  // Multiple installations means this App is installed on more than one
  // account/org — ambiguous which one this deployment should use, so this
  // stays a manual pick rather than guessing (e.g. the first).
  console.log('Multiple installations found — pick the right one and set GITHUB_APP_INSTALLATION_ID yourself:');
  for (const i of installations) {
    console.log(`  ${i.account} — installation id: ${i.id}`);
  }
}
