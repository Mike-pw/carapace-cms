#!/usr/bin/env node
import readline from 'node:readline/promises';
import fs from 'node:fs';
import path from 'node:path';
import { styleText } from 'node:util';
import { generateAdopterRepos, isGhAvailable, isPnpmAvailable, getGhUsername, type GeneratedRepo } from './src/generate-repos.ts';
import { createGitHubApp, type GitHubAppCredentials } from './src/create-github-app.ts';
import { provisionCloudflare } from './src/provision-cloudflare.ts';
import { gray, green, orange, red, hyperlink } from './src/terminal-style.ts';
import { loadState, saveState, clearState } from './src/resume-state.ts';

// Zero-dependency terminal styling (node:util, built in since Node 20 for
// `bold`; terminal-style.ts's hand-rolled truecolor for every actual
// color) — bold for scannable step headers, a semantic color for
// success/warning/error specifically. Not a styling library on purpose:
// this is the entire surface this CLI needs.
//
// gray/green/orange/red all come from terminal-style.ts, not node:util's
// styleText named palette — styleText's named colors get remapped per
// terminal theme (confirmed: 'gray' rendered nearly unreadable in a real
// dark-mode terminal), and styleText has no "orange" at all. A semantic
// meaning, confirmed directly: green = success, keep moving; orange =
// completed, but something worth flagging; red = blocked, can't proceed
// until something's resolved.
//
// Standing convention: every printed URL gets terminal-style.ts's
// `hyperlink()`, no exceptions — confirmed directly. Auto-opening a
// browser tab (openInBrowser) stays limited to the moments that actually
// need one (an OAuth/consent screen mid-flow); the printed, clickable
// version is always there too, as the reference/fallback. Applies in
// create-github-app.ts and provision-cloudflare.ts as well, not just here.
//
// A URL always sits alone on its own line too — never inline with a
// leading label or trailing description — confirmed directly: a terminal
// double-click's word-selection boundaries aren't something printed text
// can control, so the one thing that's actually reliable is making sure
// nothing else shares the line a URL is on, whatever a given terminal's
// selection quirks turn out to be.
const heading = (text: string) => styleText(['bold', 'cyanBright'], text);
const step = (text: string) => styleText('bold', text);
const dim = gray;
const success = (text: string) => styleText('bold', green(text));
const warning = (text: string) => styleText('bold', orange(text));
const error = (text: string) => styleText('bold', red(text));

/**
 * Every prompt in this file is self-contained — create, ask, close —
 * rather than one long-lived `readline.Interface` shared across the
 * whole run. That's what lets `promptMasked` safely take over raw stdin
 * for the one secret prompt (the Cloudflare API token): as long as no
 * `readline.Interface` is currently attached to stdin when it runs,
 * there's no conflict between the two ways of reading input. A single
 * shared interface for the whole flow would fight with that.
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
 * Like promptPlain, but the default value is pre-typed into the line —
 * not just shown as a "[default]" hint — so pressing enter alone accepts
 * it. Cursor lands at the *end* of the pre-filled text, not the start —
 * confirmed live that terminal input has no "select all, type to
 * replace" mode; it's insert-only, so a leading cursor just inserts new
 * characters before the default instead of replacing it. Backspacing the
 * default out, then typing a real one, is the honest, simple mechanic
 * here — matches ordinary terminal editing, nothing exotic.
 *
 * `rl.question()` is called *before* `rl.write()`, not after — the
 * reverse order was tried first and put the cursor at the *start* of the
 * pre-filled text instead of the end, almost certainly because
 * `question()` re-renders/resets the prompt line internally when it
 * runs, undoing whatever `write()` set up before it. Calling `question()`
 * first (which returns its promise immediately, synchronously, before
 * waiting on input) and writing the default into the now-active line
 * right after avoids that reset.
 *
 * Falls back to plain default-on-empty-answer (the old promptWithDefault
 * shape) when stdin isn't a real TTY — `write()` simulating keystrokes
 * only means something for an interactive terminal.
 */
async function promptPrefilled(question: string, defaultValue: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const answer = await promptPlain(`${question} [${defaultValue}]: `);
    return answer === '' ? defaultValue : answer;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answerPromise = rl.question(question);
    rl.write(defaultValue);
    const answer = await answerPromise;
    return answer.trim() === '' ? defaultValue : answer.trim();
  } finally {
    rl.close();
  }
}

// GitHub repo names allow only letters, digits, '.', '-', '_' — this feeds
// both the app repo name and (with '-content' appended) the content repo
// name directly, with nothing downstream re-checking it. Catching a bad
// name here means failing before any cloning/pushing even starts, instead
// of after it, deep inside a `gh repo create` error.
const VALID_REPO_NAME = /^[a-zA-Z0-9._-]+$/;

// A real default, not just an example hint — pre-filled into the prompt
// itself (promptPrefilled), so pressing enter alone accepts it and typing
// overwrites it from the start.
const DEFAULT_PROJECT_NAME = 'my-blog';

async function promptProjectName(): Promise<string> {
  for (;;) {
    const name = await promptPrefilled('Project name: ', DEFAULT_PROJECT_NAME);
    if (VALID_REPO_NAME.test(name)) return name;
    console.log(`  "${name}" isn't a valid GitHub repo name — letters, digits, '.', '-', '_' only, no spaces. Try again.`);
  }
}

/**
 * Masked prompt for the one real secret this flow asks a human to paste
 * (see main()'s own comment for why it, specifically, can't be avoided).
 * Raw-mode stdin read character by character, echoing `*`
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
 * scripts/, live-verified there) into one sequential CLI run.
 *
 * Repo creation (step 1) asks for **no GitHub credential of any kind**,
 * as of a real redesign 2026-07-23. Earlier versions asked for a classic
 * PAT, then an OAuth Device Flow grant — both technically worked, but
 * both meant asking a developer audience to authorize a brand-new,
 * single-developer-authored app ("Carapace Installer by Mike Noel," not
 * an established name) for broad `public_repo` scope: read/write on
 * every public repo the account can touch, plus organization visibility.
 * That's a real, valid thing for a security-conscious developer to be
 * suspicious of — it's structurally the same consent-screen shape a
 * phishing app would show. And it was never actually necessary: MCP's
 * *ongoing* scoped write access has always come entirely from the
 * separate per-adopter GitHub App installed on just the content repo
 * (step 2, below), never from the repo-creation credential, which was
 * only ever used once and discarded. So `generate-repos.ts` now clones
 * the two template repos locally (public, unauthenticated reads),
 * re-roots their git history, and either runs `gh repo create --push`
 * using the user's own already-authenticated `gh` session (Carapace asks
 * for nothing new at all), or — if `gh` isn't available — prints exact
 * manual git commands and waits for confirmation. No PAT fallback,
 * deliberately: same shape `create-next-app` and `create-strapi-app`
 * already use (local-only by default, remote hosting left to the user's
 * own tooling), adapted for the one real difference here — step 2 needs
 * the content repo to already exist remotely before it can install
 * anything on it, so this can't stop at "local only" the way those do.
 *
 * One real, honest gap remains — the "Triangle of Trust" (spec item 19)
 * covers what a user *authorizes*; this is one thing they still have to
 * *paste*, with no clean automation path found:
 *
 * **A scoped Cloudflare API Token** (Account → Cloudflare Pages:Read),
 * for the Scheduler Worker's *ongoing* deployment-status checks.
 * Confirmed live (2026-07-23): the `wrangler login` OAuth session this
 * whole flow otherwise rides on cannot create new API tokens — a real
 * `GET /user/tokens/permission_groups` call with that session returned a
 * clean 403 ("Unauthorized to access requested resource"), confirming
 * token-management rights aren't something an OAuth-authorized CLI
 * session can hold, by Cloudflare's own design (a sensible boundary — an
 * authorized session shouldn't be able to mint itself broader,
 * longer-lived credentials). Structural, not a missing scope to add.
 * This prompt masks its input (promptMasked, above) — a real secret
 * shouldn't sit in plaintext in terminal scrollback just because pasting
 * it was unavoidable.
 *
 * The "Carapace Installer" OAuth App from the eliminated device-flow
 * design stays registered and useful, just not for this — it's the right
 * mechanism for the *hosted* `carapace-app` flow later, via the standard
 * Authorization Code redirect, where its secret lives safely server-side
 * in a Worker rather than a publicly-published npm package. Worth its own
 * scrutiny when that flow is actually built, for the same "some guy's
 * app, not a trusted name" reason raised here.
 *
 * Resumable across Steps 1 and 2 (`src/resume-state.ts`) — built after a
 * real run hit an unrelated bug partway through Step 3 with no way to
 * continue except redoing repo generation and GitHub App creation from
 * scratch, which would have meant real duplicate repos and an
 * unnecessary second App. A small state file, written to the directory
 * the command is run from, checkpoints right after each of those two
 * steps; re-running from the same directory picks up wherever it left
 * off instead. Step 3 (Cloudflare) isn't checkpointed the same way — its
 * own operations (KV/secret/Pages creation) are already safe to retry
 * directly, unlike repo/App creation, which genuinely shouldn't happen
 * twice.
 */
async function main(): Promise<void> {
  console.log(`
${heading('create-carapace')}

Scaffold a new Carapace site:

- GitHub Repos & App
- Cloudflare Setup
`);

  // A hard requirement, not a soft check with a fallback — see
  // generate-repos.ts's own module comment for why. Failing fast here
  // with a clear pointer beats silently limping through a worse path.
  if (!isGhAvailable()) {
    // No official npm/yarn/pnpm distribution exists for gh — confirmed
    // against its own install docs, not assumed. macOS/Linux/Windows each
    // get a real one-line package-manager install instead.
    console.error(
      error('The GitHub CLI (gh) is required and either not installed or not logged in.') +
        `\n\nInstall:\n\n  ${hyperlink('https://cli.github.com')}\n\n` +
        '  macOS:    brew install gh\n' +
        '  Windows:  winget install --id GitHub.cli\n' +
        '  Linux:    see the link above for your distro (apt/dnf/etc.)\n' +
        '\nThen:    gh auth login\n',
    );
    process.exit(1);
  }

  // Also hard-required: the app template depends on @carapace/core via
  // pnpm's workspace protocol, which npm/yarn can't resolve.
  if (!isPnpmAvailable()) {
    console.error(
      error('pnpm is required and was not found.') +
        `\n\nInstall:\n\n  ${hyperlink('https://pnpm.io/installation')}\n\n` +
        '  macOS/Linux:  curl -fsSL https://get.pnpm.io/install.sh | sh -\n' +
        '  Windows:      iwr https://get.pnpm.io/install.ps1 -useb | iex\n' +
        '  Any OS:       npm install -g pnpm\n',
    );
    process.exit(1);
  }

  const workDir = process.cwd();
  const existingState = loadState(workDir);
  if (existingState) {
    console.log(
      dim(`Found an incomplete run for ${existingState.projectName} (${existingState.owner}) — resuming, skipping what's already done.`),
    );
  }

  let projectName: string;
  let owner: string;
  let contentRepo: GeneratedRepo;
  let appRepo: GeneratedRepo;

  if (existingState?.contentRepo && existingState?.appRepo) {
    projectName = existingState.projectName;
    owner = existingState.owner;
    contentRepo = existingState.contentRepo;
    appRepo = existingState.appRepo;
  } else {
    projectName = await promptProjectName();

    // Silently uses the gh-authenticated username by default — asking to
    // confirm it interactively was pure friction for the common case
    // (creating under your own account), especially once the value's
    // already sitting right there as the shown default. --owner is the
    // actual reason this was ever overridable: an org you belong to,
    // rather than yourself — a flag is the more standard shape for that
    // uncommon case anyway, not an interactive question every single run.
    const ownerFlagIndex = process.argv.indexOf('--owner');
    owner = ownerFlagIndex !== -1 ? process.argv[ownerFlagIndex + 1] : getGhUsername();
    if (!owner) {
      console.error(error('--owner needs a value, e.g. --owner my-org'));
      process.exit(1);
    }
    console.log(dim(`Creating repos under ${owner} (use --owner <name> to target an org instead).`));

    console.log(`\n${step('Step 1 of 3: generating your two repos...')}`);
    ({ contentRepo, appRepo } = await generateAdopterRepos(owner, projectName, workDir, (msg) => console.log(dim(`  ${msg}`))));
    // Checkpointed the moment repo generation succeeds — a failure in any
    // later step (a browser OAuth screen, an unrelated npx bug like the
    // one this mechanism was built to recover from) no longer means
    // recreating real repos on a re-run.
    saveState(workDir, { projectName, owner, contentRepo, appRepo });
  }

  console.log(dim('  Content:'));
  console.log(dim(`    ${hyperlink(`https://github.com/${contentRepo.fullName}`)}`));
  console.log(dim('  App:'));
  console.log(dim(`    ${hyperlink(`https://github.com/${appRepo.fullName}`)}`));

  let githubApp: GitHubAppCredentials;
  if (existingState?.githubApp) {
    githubApp = existingState.githubApp;
    console.log(dim('  GitHub App already created — skipping Step 2.'));
  } else {
    console.log(`\n${step('Step 2 of 3: creating your GitHub App')}${dim(' (a browser tab will open)...')}`);
    githubApp = await createGitHubApp({
      appRepoFullName: appRepo.fullName,
      contentRepoFullName: contentRepo.fullName,
      onProgress: (msg) => console.log(dim(`  ${msg}`)),
    });
    saveState(workDir, { projectName, owner, contentRepo, appRepo, githubApp });
  }

  const repoDir = appRepo.localDir;
  const envLocalLines = [
    `GITHUB_APP_ID=${githubApp.appId}`,
    `GITHUB_APP_CLIENT_ID=${githubApp.clientId}`,
    `GITHUB_APP_CLIENT_SECRET=${githubApp.clientSecret}`,
    `GITHUB_APP_PRIVATE_KEY=${Buffer.from(githubApp.privateKeyPem, 'utf8').toString('base64')}`,
    `GITHUB_APP_INSTALLATION_ID=${githubApp.installationId}`,
    `CONTENT_REPO=https://github.com/${contentRepo.fullName}`,
  ];
  fs.writeFileSync(path.join(repoDir, '.env.local'), `${envLocalLines.join('\n')}\n`);
  console.log(dim(`  GitHub App credentials written to ${repoDir}/.env.local.`));

  console.log(
    `\n${step('Step 3 of 3')}` +
      dim(
        " needs a scoped Cloudflare API Token, for the Scheduler Worker's ongoing deployment-status checks\n" +
          "(this is separate from the account access you'll authorize next — that one provisions your infrastructure,\n" +
          'this one is what the scheduler keeps using afterward):\n' +
          `  ${hyperlink('https://dash.cloudflare.com/profile/api-tokens/')}\n` +
          '  (Create Token -> Custom Token)\n' +
          '  Permissions: Account | Cloudflare Pages | Read\n',
      ),
  );
  const cloudflareApiToken = await promptMasked('Paste that token: ');

  console.log(`\n${step('Provisioning Cloudflare')}${dim(' (a browser tab will open to authorize account access)...')}`);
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
    onProgress: (msg) => console.log(dim(`  ${msg}`)),
  });

  // Only reached on a real, full success — the run is complete, so the
  // checkpoint file has nothing left to resume and shouldn't linger with
  // real secrets sitting in it.
  clearState(workDir);

  console.log(`\n${success('Done.')}`);
  if (result.pagesUrl) {
    console.log('Site:');
    console.log(`  ${hyperlink(result.pagesUrl)}`);
  } else if (result.pagesCreationBlocked) {
    console.log(
      warning(
        `Couldn't create the Pages project yet — ${owner}/${projectName} hasn't been granted to Cloudflare's "Workers & Pages" GitHub App. Fix:\n` +
          `  ${hyperlink('https://dash.cloudflare.com')}\n` +
          '  Workers & Pages -> Settings -> Connections -> manage the GitHub connection,\n' +
          `  add ${projectName} (or switch to "All repositories" so future sites skip this), then create the Pages project\n` +
          '  by hand pointing at your new app repo.',
      ),
    );
  }
  console.log(
    `\nLast step: from inside ${projectName}/, run \`pnpm mcp-remote:setup-secrets\` then \`pnpm mcp-remote:deploy\`,\n` +
      'then follow the printed instructions to connect Claude.',
  );
}

main().catch((e) => {
  console.error(error(e instanceof Error ? e.message : String(e)));
  console.error(dim('\nRun the same command again from the same directory to resume — repos/App already created are not recreated.'));
  process.exit(1);
});
