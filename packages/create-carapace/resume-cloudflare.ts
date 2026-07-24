#!/usr/bin/env node
/**
 * One-off resume script — not part of the normal create-carapace flow.
 * Exists because bin.ts has no way to resume from Step 3 alone: if
 * provisionCloudflare() dies partway (as it did here, on the pre-fix npx
 * hang), re-running bin.ts from scratch would try to recreate repos that
 * already exist and spin up a second, unnecessary GitHub App. This picks
 * up exactly where that run left off, using the repoDir's own already-
 * written .env.local (from bin.ts's Step 2) plus the fixed
 * provisionCloudflare() — nothing here is new logic, just a way to call
 * it directly instead of through the full bin.ts sequence.
 *
 * Usage: node resume-cloudflare.ts <repoDir> <projectName> <owner>
 * Prompts for the Cloudflare API token the same way bin.ts did.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { provisionCloudflare } from './src/provision-cloudflare.ts';

async function promptMasked(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(question);
    rl.close();
    return answer.trim();
  }
  return new Promise((resolve) => {
    process.stdout.write(question);
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onData = (char: string) => {
      if (char === '\r' || char === '\n') {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.off('data', onData);
        process.stdout.write('\n');
        resolve(value.trim());
        return;
      }
      if (char === '\x03') {
        process.stdin.setRawMode(false);
        process.exit(130);
      }
      if (char === '\x7f' || char === '\x08') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          process.stdout.write('\b \b');
        }
        return;
      }
      value += char;
      process.stdout.write('*');
    };
    process.stdin.on('data', onData);
  });
}

function parseEnvLocal(repoDir: string): Record<string, string> {
  const raw = fs.readFileSync(path.join(repoDir, '.env.local'), 'utf8');
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    out[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return out;
}

async function main(): Promise<void> {
  const [repoDir, projectName, owner] = process.argv.slice(2);
  if (!repoDir || !projectName || !owner) {
    console.error('Usage: node resume-cloudflare.ts <repoDir> <projectName> <owner>');
    process.exit(1);
  }

  const env = parseEnvLocal(repoDir);
  const githubApp = {
    appId: env.GITHUB_APP_ID,
    privateKeyPem: Buffer.from(env.GITHUB_APP_PRIVATE_KEY, 'base64').toString('utf8'),
    installationId: env.GITHUB_APP_INSTALLATION_ID,
  };
  if (!githubApp.appId || !env.GITHUB_APP_PRIVATE_KEY || !githubApp.installationId) {
    console.error(`Missing GitHub App credentials in ${repoDir}/.env.local — was Step 2 actually completed?`);
    process.exit(1);
  }

  const cloudflareApiToken = await promptMasked('Paste your Cloudflare API token: ');

  console.log('\nProvisioning Cloudflare (a browser tab will open to authorize account access)...');
  const result = await provisionCloudflare({
    repoDir,
    projectName,
    owner,
    githubApp,
    cloudflareApiToken,
    deploy: true,
    onProgress: (msg) => console.log(`  ${msg}`),
  });

  console.log('\nDone.');
  if (result.pagesUrl) {
    console.log(`Site: ${result.pagesUrl}`);
  } else if (result.pagesCreationBlocked) {
    console.log(
      `Couldn't create the Pages project yet — ${owner}/${projectName} hasn't been granted to Cloudflare's "Workers & Pages"\n` +
        'GitHub App. Fix: dash.cloudflare.com -> Workers & Pages -> Settings -> Connections -> manage the GitHub connection,\n' +
        `add ${projectName} (or switch to "All repositories" so future sites skip this), then create the Pages project by hand\n` +
        'pointing at your new app repo.',
    );
  }
  console.log(
    `\nLast step: from inside ${projectName}/, run \`npm run mcp-remote:setup-secrets\` then \`npm run mcp-remote:deploy\`,\n` +
      'then follow the printed instructions to connect Claude.',
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
