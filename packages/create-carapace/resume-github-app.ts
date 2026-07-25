#!/usr/bin/env node
/**
 * One-off resume script, same shape as resume-cloudflare.ts — for an app
 * repo that already existed before create-carapace ever ran (carapace-site,
 * hand-built earlier as a real adopter proof, never went through Step 1's
 * repo generation). Runs just Step 2 (GitHub App creation) and writes the
 * same .env.local shape bin.ts's Step 2 does, so resume-cloudflare.ts can
 * pick up Step 3 immediately after.
 *
 * Usage: node resume-github-app.ts <repoDir> <appRepoFullName> <contentRepoFullName>
 */
import fs from 'node:fs';
import path from 'node:path';
import { createGitHubApp } from './src/create-github-app.ts';

async function main(): Promise<void> {
  const [repoDir, appRepoFullName, contentRepoFullName] = process.argv.slice(2);
  if (!repoDir || !appRepoFullName || !contentRepoFullName) {
    console.error('Usage: node resume-github-app.ts <repoDir> <appRepoFullName> <contentRepoFullName>');
    process.exit(1);
  }

  console.log('Creating GitHub App (a browser tab will open)...');
  const githubApp = await createGitHubApp({
    appRepoFullName,
    contentRepoFullName,
    onProgress: (msg) => console.log(`  ${msg}`),
  });

  const envLocalLines = [
    `GITHUB_APP_ID=${githubApp.appId}`,
    `GITHUB_APP_CLIENT_ID=${githubApp.clientId}`,
    `GITHUB_APP_CLIENT_SECRET=${githubApp.clientSecret}`,
    `GITHUB_APP_PRIVATE_KEY=${Buffer.from(githubApp.privateKeyPem, 'utf8').toString('base64')}`,
    `GITHUB_APP_INSTALLATION_ID=${githubApp.installationId}`,
    `CONTENT_REPO=https://github.com/${contentRepoFullName}`,
  ];
  fs.writeFileSync(path.join(repoDir, '.env.local'), `${envLocalLines.join('\n')}\n`);
  console.log(`GitHub App credentials written to ${repoDir}/.env.local.`);
  const thisScriptDir = path.dirname(new URL(import.meta.url).pathname);
  console.log(
    `\nNext: node ${path.join(thisScriptDir, 'resume-cloudflare.ts')} ${repoDir} ${path.basename(repoDir)} ${appRepoFullName.split('/')[0]}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
