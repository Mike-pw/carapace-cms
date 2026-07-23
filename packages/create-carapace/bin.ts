#!/usr/bin/env node
import readline from 'node:readline/promises';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { generateAdopterRepos } from './src/generate-repos.ts';
import { createGitHubApp } from './src/create-github-app.ts';
import { provisionCloudflare } from './src/provision-cloudflare.ts';

/**
 * Every prompt in this file is self-contained — create, ask, close —
 * rather than one long-lived `readline.Interface` shared across the
 * whole run. That's what lets `promptMasked` safely take over raw stdin
 * for the two secret prompts: as long as no `readline.Interface` is
 * currently attached to stdin when it runs, there's no conflict between
 * the two ways of reading input. A single shared interface for the
 * whole flow would fight with that.
 */
async function promptPlain(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/**
 * Masked prompt for the two real secrets this flow asks a human to paste
 * (see main()'s own comment for why those two, specifically, can't be
 * avoided). Raw-mode stdin read character by character, echoing `*`
 * instead of the real input — deliberately not readline's
 * `_writeToOutput` override, the common shortcut for this: that's an
 * undocumented internal, and a plain stdin/stdout loop does the same job
 * with only public Node APIs. Falls back to plain (unmasked) `readline`
 * if stdin isn't a real TTY (piped input, some CI contexts) — raw mode
 * only exists for interactive terminals.
 */
async function promptMasked(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return promptPlain(question);
  }

  const ENTER = new Set(['\r', '\n']);
  const CTRL_C = '\x03';
  const BACKSPACE = new Set(['\x7f', '\x08']);

  return new Promise((resolve) => {
    process.stdout.write(question);
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');

    const onData = (char: string) => {
      if (ENTER.has(char)) {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.off('data', onData);
        process.stdout.write('\n');
        resolve(value.trim());
        return;
      }
      if (char === CTRL_C) {
        // Restore the terminal before exiting, or the shell is left in raw mode.
        process.stdin.setRawMode(false);
        process.exit(130);
      }
      if (BACKSPACE.has(char)) {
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

/**
 * The real `create-carapace` orchestrator (spec item 19) — wires the
 * proven pieces (`src/generate-repos.ts`, `src/create-github-app.ts`,
 * `src/provision-cloudflare.ts`, each ported from carapace's own
 * scripts/, live-verified there) into one sequential CLI run instead of
 * five separate manual invocations.
 *
 * Two real, honest gaps, not glossed over — the "Triangle of Trust"
 * (spec item 19) covers what a user *authorizes*; these are two things
 * they still have to *paste*, and neither has a clean automation path
 * found yet:
 *
 * 1. **A classic GitHub PAT with `repo` scope**, to generate the two
 *    repos. Confirmed live (2026-07-22): neither a fine-grained PAT nor
 *    a GitHub App can create repositories at all — repo creation is an
 *    account-level action, not a repo-scoped permission a GitHub App can
 *    ever request. The clean fix is a proper OAuth device-flow using a
 *    Carapace-owned OAuth App (the same shape `gh auth login` uses) —
 *    not built here, since registering new Carapace-owned OAuth
 *    infrastructure is a real decision, not something to create silently
 *    on Mike's behalf.
 * 2. **A scoped Cloudflare API Token** (Account → Cloudflare Pages:Read),
 *    for the Scheduler Worker's *ongoing* deployment-status checks.
 *    Confirmed live (2026-07-23): the `wrangler login` OAuth session
 *    this whole flow otherwise rides on cannot create new API tokens —
 *    a real `GET /user/tokens/permission_groups` call with that session
 *    returned a clean 403 ("Unauthorized to access requested
 *    resource"), confirming token-management rights aren't something an
 *    OAuth-authorized CLI session can hold, by Cloudflare's own design
 *    (a sensible boundary — an authorized session shouldn't be able to
 *    mint itself broader, longer-lived credentials). This one is
 *    structural, not a missing scope to add.
 *
 * Both prompts mask their input (promptMasked, above) — real secrets
 * shouldn't sit in plaintext in terminal scrollback just because pasting
 * them was unavoidable.
 *
 * Everything else in the flow — both GitHub App authorize moments, the
 * Cloudflare account authorize, KV/R2/secrets/deploy/Pages creation —
 * needs zero manual credential entry, only clicks.
 */
async function main(): Promise<void> {
  console.log(`
create-carapace
Scaffold a new Carapace site: two GitHub repos, a GitHub App, and a
fully provisioned Cloudflare deployment.
`);

  const projectName = await promptPlain('Project name (used for both repos, e.g. "my-blog"): ');
  const owner = await promptPlain('Your GitHub username or org: ');

  console.log(
    '\nStep 1 of 4 needs a classic GitHub PAT with `repo` scope (fine-grained PATs and GitHub Apps structurally cannot create repos):\n' +
      '  github.com/settings/tokens/new -> check "repo" -> Generate token\n',
  );
  const githubGenerateToken = await promptMasked('Paste that token: ');

  console.log('\nStep 1 of 4: generating your two repos...');
  const { contentRepo, appRepo } = await generateAdopterRepos(githubGenerateToken, owner, projectName, false, (msg) =>
    console.log(`  ${msg}`),
  );
  console.log(`  Content: https://github.com/${contentRepo.fullName}`);
  console.log(`  App:     https://github.com/${appRepo.fullName}`);

  console.log('\nStep 2 of 4: creating your GitHub App (a browser tab will open)...');
  const githubApp = await createGitHubApp({
    appRepoFullName: appRepo.fullName,
    contentRepoFullName: contentRepo.fullName,
    onProgress: (msg) => console.log(`  ${msg}`),
  });

  console.log('\nStep 3 of 4: cloning your new repo locally...');
  const repoDir = path.join(process.cwd(), projectName);
  execFileSync('git', ['clone', `https://github.com/${appRepo.fullName}.git`, repoDir], { stdio: 'inherit' });

  const envLocalLines = [
    `GITHUB_APP_ID=${githubApp.appId}`,
    `GITHUB_APP_CLIENT_ID=${githubApp.clientId}`,
    `GITHUB_APP_CLIENT_SECRET=${githubApp.clientSecret}`,
    `GITHUB_APP_PRIVATE_KEY=${Buffer.from(githubApp.privateKeyPem, 'utf8').toString('base64')}`,
    `GITHUB_APP_INSTALLATION_ID=${githubApp.installationId}`,
    `CONTENT_REPO=https://github.com/${contentRepo.fullName}`,
  ];
  fs.writeFileSync(path.join(repoDir, '.env.local'), `${envLocalLines.join('\n')}\n`);
  console.log(`  Cloned to ${repoDir}, GitHub App credentials written to .env.local.`);

  console.log(
    '\nStep 4 of 4 needs a scoped Cloudflare API Token, for the Scheduler Worker\'s ongoing deployment-status checks\n' +
      '(this is separate from the account access you\'ll authorize next — that one provisions your infrastructure,\n' +
      'this one is what the scheduler keeps using afterward):\n' +
      '  dash.cloudflare.com -> My Profile -> API Tokens -> Create Token -> Custom Token\n' +
      '  Permissions: Account | Cloudflare Pages | Read\n',
  );
  const cloudflareApiToken = await promptMasked('Paste that token: ');

  console.log('\nProvisioning Cloudflare (a browser tab will open to authorize account access)...');
  const result = await provisionCloudflare({
    repoDir,
    projectName,
    owner,
    githubApp: { appId: githubApp.appId, privateKeyPem: githubApp.privateKeyPem, installationId: githubApp.installationId },
    cloudflareApiToken,
    // Unlike the standalone scripts/provision-cloudflare.ts (a re-runnable
    // dev tool that deliberately defaults to not touching already-live
    // Workers), this is a one-shot fresh-adopter run — nothing is live yet
    // to protect, and the spec's own "done when" bar is a *deployed*
    // instance, not just provisioned resources.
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
    `\nLast step: from inside ${projectName}/, run \`pnpm mcp-remote:setup-secrets\` then \`pnpm mcp-remote:deploy\`,\n` +
      'then follow the printed instructions to connect Claude.',
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
