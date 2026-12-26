/**
 * `npm create carapace`: one command that ends with a site in a folder, its repository on GitHub
 * with the rules on, and Cloudflare open at the page that connects the two.
 *
 * It is thin on purpose. It copies the starter that came inside this package, and then runs
 * other people's tools as the person: git, GitHub's `gh` with their own sign-in, and
 * `carapace harden` from the site's own package. It holds no token and writes no rule itself.
 */
import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** What a command gave back. `code` is null when the command isn't installed. */
export interface Ran {
  code: number | null;
  out: string;
}

/** The few looks a line can have: the name at the top, a step's heading, a thing done, a thing wrong, a quiet aside, something to copy. */
export type Paint = 'title' | 'step' | 'done' | 'wrong' | 'quiet' | 'copy';

/** Everything the installer does to the outside world, so a test can stand in for it. */
export interface World {
  /** Runs a command and keeps what it printed. */
  run: (command: string, args: string[], cwd?: string) => Promise<Ran>;
  /** Runs a command the person watches and may answer, such as a sign-in. Gives its exit code, or null when it isn't installed. */
  show: (command: string, args: string[], cwd?: string) => Promise<number | null>;
  say: (line: string) => void;
  /** Asks a question and gives the answer, trimmed. */
  ask: (question: string) => Promise<string>;
  /** Shows a short list to choose from and gives the number of the one chosen, from 0. The first is the default. */
  pick: (question: string, choices: string[]) => Promise<number>;
  /** Colours a piece of text for the terminal. Left out, text stays plain. */
  paint?: (kind: Paint, text: string) => string;
  open: (url: string) => void | Promise<void>;
  /** Puts text on the clipboard. False when this machine has no way to. */
  copy: (text: string) => Promise<boolean>;
  /** Asks a web address for its page and gives the status, such as 200, or null when nothing answered. */
  reach: (url: string) => Promise<number | null>;
  /** Waits this many milliseconds. */
  sleep: (ms: number) => Promise<void>;
  platform: NodeJS.Platform;
  /** This Node's version, such as `24.1.0`. */
  node: string;
  /** Where the starter is: the `template` folder of this package. */
  template: string;
  /** The folder the command was typed in. */
  cwd: string;
}

export interface Options {
  /** The site's name, when it was given on the command line. */
  name?: string;
  /** No questions: every default is taken, and nothing is installed or signed in to. For an agent or a script. */
  yes: boolean;
  /** Local only: the site's folder and nothing else. No GitHub, no rules, no hosting. Asked when left out. */
  local?: boolean;
  /** Public when left out. */
  visibility?: 'public' | 'private';
  /** On when left out. */
  guard?: boolean;
}

/** Lowercase letters, numbers and dashes: it becomes the folder, the repository and the Worker. */
export const siteName = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const needsNode = '22.23.4';
/** The first `@carapace-cms/astro` whose `carapace harden` turns Carapace Guard on by default and waits for its install. The starter's lockfile has to hold this or later, or a new site gets the rule on main and no guard. */
export const needsPackage = '0.1.7';
export const guardPage = 'https://github.com/apps/carapace-guard/installations/new';
export const cloudflarePage = 'https://dash.cloudflare.com/?to=/:account/workers-and-pages/create';

const atLeast = (have: string, need: string): boolean => {
  const a = have.split('.').map(Number);
  const b = need.split('.').map(Number);
  for (let index = 0; index < 3; index++) {
    if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0);
  }
  return true;
};

const yes = (answer: string, byDefault: boolean): boolean => (answer === '' ? byDefault : /^y(es)?$/i.test(answer));

/** How to install a tool on this machine: a command this installer may run, or only where to get it. */
interface Way {
  /** What the tool is, in a line. */
  what: string;
  /** A command to run, when the machine has a standard installer for it. */
  command?: [string, string[]];
  /** Where to get it by hand. */
  link: string;
}

async function wayToInstall(tool: 'git' | 'gh', world: World): Promise<Way> {
  const about = {
    git: { what: 'git keeps the history of your site’s files. Every change to a Carapace site is a git change.', link: 'https://git-scm.com/downloads' },
    gh: { what: 'gh is GitHub’s own command-line tool. It signs you in to GitHub in your browser, and this installer uses that sign-in to make your repository and turn its rules on. Carapace never sees it.', link: 'https://cli.github.com' },
  }[tool];
  if (world.platform === 'win32' && (await world.run('winget', ['--version'])).code === 0) {
    return { ...about, command: ['winget', ['install', '--id', tool === 'git' ? 'Git.Git' : 'GitHub.cli', '-e', '--source', 'winget']] };
  }
  if (world.platform === 'darwin' && (await world.run('brew', ['--version'])).code === 0) {
    return { ...about, command: ['brew', ['install', tool]] };
  }
  return about;
}

export interface Result {
  ok: boolean;
  /** The site's folder, when it was made. */
  folder?: string;
  /** `owner/name`, when the repository was made. */
  repo?: string;
  /** The site's address, when the person gave it and it answered. */
  live?: string;
}

export async function create(options: Options, world: World): Promise<Result> {
  const { run, show } = world;
  const paint = world.paint ?? ((_kind: Paint, text: string): string => text);
  // A line that starts "fix:" is what to do next, so it stands out from what went wrong above it.
  // Headings sit at the left edge and everything under one is indented, so the parts can be told apart at a glance.
  const say = (line: string): void => world.say(line === '' ? '' : `  ${line.startsWith('fix: ') ? `${paint('wrong', 'fix:')} ${line.slice(5)}` : line}`);
  const ask = (question: string): Promise<string> => world.ask(`  ${question}`);
  /** A pause the person ends: a blank line sets it apart from what is above. */
  const press = async (what: string): Promise<void> => {
    say('');
    await ask(what);
  };
  const step = (title: string): void => {
    world.say('');
    world.say(paint('step', title));
  };
  const done = (line: string): void => say(`${paint('done', '✓')} ${line}`);
  const wrong = (line: string): void => say(`${paint('wrong', '✗')} ${line}`);
  const stop = (first: string, ...lines: string[]): Result => {
    if (first.startsWith('fix: ')) say(first);
    else wrong(first);
    for (const line of lines) say(line);
    return { ok: false };
  };

  say('');
  world.say(paint('title', 'Carapace: Talk to an agent. Get a website'));

  // Full or local only. Asked unless the command line already said.
  let local = options.local;
  if (local === undefined) {
    if (options.yes || options.visibility !== undefined || options.guard !== undefined) local = false;
    else {
      say('');
      local = (await world.pick('Choose installation type', ['Recommended install (GitHub, Cloudflare, full protection)', 'Manual install (just the files)'])) === 1;
    }
  }
  const visibility = options.visibility ?? 'public';
  const guard = options.guard ?? true;

  step('Checking your computer');

  // 1. What has to be here. Node is, or this wouldn't be running, but it may be too old for Astro.
  if (!atLeast(world.node, needsNode)) {
    return stop(`This needs Node ${needsNode} or later, and this is Node ${world.node}.`, 'fix: Install the current version from https://nodejs.org, then run this again.');
  }
  done(`Node ${world.node}`);
  let login = '';
  let id = '';
  if (!local) {
  for (const tool of ['git', 'gh'] as const) {
    if ((await run(tool, ['--version'])).code === 0) {
      done(tool === 'git' ? 'git' : 'gh, GitHub’s command-line tool');
      continue;
    }
    const way = await wayToInstall(tool, world);
    wrong(`${tool} isn’t installed.`);
    say(`  ${way.what}`);
    if (!way.command || options.yes) {
      return stop(way.command ? `fix: Install it with: ${way.command[0]} ${way.command[1].join(' ')}` : `fix: Install it from ${way.link}`, 'Then run this again.');
    }
    if (!yes(await ask(`Install ${tool} now, with ${way.command[0]}? (Y/n) `), true)) {
      return stop(`fix: Install it from ${way.link}, then run this again.`);
    }
    const code = await show(way.command[0], way.command[1]);
    if (code !== 0 || (await run(tool, ['--version'])).code !== 0) {
      // On Windows a new program is often only found by a terminal opened after it was installed.
      return stop(
        code === 0 ? `${tool} is installed, and this terminal can’t see it yet.` : `${tool} didn’t install.`,
        code === 0 ? 'fix: Close this terminal, open a new one, and run the same command again.' : `fix: Install it from ${way.link}, then run this again.`,
      );
    }
    done(`${tool} is installed`);
  }

  // The sign-in is GitHub's own, in the person's browser. The workflow scope lets the first push carry the check workflow.
  let status = await run('gh', ['auth', 'status']);
  if (status.code !== 0) {
    wrong('You aren’t signed in to GitHub in this terminal yet.');
    if (options.yes) return stop('fix: Run gh auth login --web --git-protocol https --scopes workflow, then run this again.');
    if (!yes(await ask('Sign in now? It opens your browser. (Y/n) '), true)) return stop('fix: Run gh auth login when you are ready, then run this again.');
    if ((await show('gh', ['auth', 'login', '--web', '--git-protocol', 'https', '--scopes', 'workflow'])) !== 0) {
      return stop('The sign-in didn’t finish.', 'fix: Run this again and sign in when the browser opens.');
    }
    status = await run('gh', ['auth', 'status']);
  }
  if (!/workflow/.test(status.out)) {
    wrong('Your GitHub sign-in can’t add a workflow file yet, and your site has one: the check that runs on every change.');
    if (options.yes) return stop('fix: Run gh auth refresh --scopes workflow, then run this again.');
    if ((await show('gh', ['auth', 'refresh', '--scopes', 'workflow'])) !== 0) return stop('fix: Run gh auth refresh --scopes workflow, then run this again.');
  }
  [login = '', id = ''] = (await run('gh', ['api', 'user', '--jq', '"\\(.login) \\(.id)"'])).out.trim().split(' ');
  done(login ? `Signed in to GitHub as ${login}` : 'Signed in to GitHub');
  }

  // 2. The questions. The name is checked against the folder and the person's GitHub account before anything is made.
  let name = options.name ?? '';
  for (;;) {
    let trouble = '';
    if (!name) trouble = options.yes ? 'The site needs a name.' : '';
    else if (!siteName.test(name)) trouble = `${name} can’t be the name. Use lowercase letters, numbers and dashes, such as my-bakery.`;
    else if (existsSync(path.join(world.cwd, name))) trouble = `There is already a folder named ${name} here.`;
    else if (login && (await run('gh', ['api', `repos/${login}/${name}`, '--silent'])).code === 0) trouble = `You already have a repository named ${name} on GitHub.`;
    else break;
    if (options.yes) return stop(trouble, name ? 'fix: Pick another name.' : 'fix: Give the site a name: npm create carapace my-site -- --yes');
    say('');
    if (trouble) wrong(trouble);
    name = await ask(trouble ? 'Another name: ' : 'A name for your site, such as my-bakery: ');
  }

  // 3. The site's files.
  const folder = path.join(world.cwd, name);
  step(local ? 'Making your site' : 'Step 1 of 4: Making your site');
  say(`In ${folder}`);
  cpSync(world.template, folder, { recursive: true });
  renameSync(path.join(folder, '_gitignore'), path.join(folder, '.gitignore'));
  for (const file of ['package.json', 'wrangler.jsonc']) {
    const at = path.join(folder, file);
    // The first "name" in each file is the site's own.
    writeFileSync(at, readFileSync(at, 'utf8').replace(/"name":\s*"[^"]*"/, `"name": "${name}"`));
  }
  say('Installing what the site is built with. This takes a minute ...');
  // Quietly: npm's own lines mean nothing to the person unless it fails.
  const installed = await run('npm', ['install', '--no-audit', '--no-fund'], folder);
  if (installed.code !== 0) {
    for (const line of installed.out.trim().split('\n').slice(-5)) say(paint('quiet', `  ${line}`));
    wrong('The install didn’t finish.');
    say(`fix: In ${folder}, run npm install.${local ? '' : ' When it works, delete the folder and run this again, or carry on by hand with gh repo create.'}`);
    return { ok: false, folder };
  }
  if (local) {
    // Local only stops here. The rest is the person's own: where it lives and where it is hosted.
    done('Your site’s files are ready');
    step('Done');
    say(`Your site is in ${folder}`);
    say('');
    say(paint('copy', `  cd ${name}`));
    say(paint('copy', '  npm run dev      ') + paint('quiet', 'see it in your browser'));
    say(paint('copy', '  npm run check    ') + paint('quiet', 'check it the way your agent will'));
    say('');
    say('It isn’t on GitHub or online yet, and it has no protection on. Hosting it is yours to set up: https://carapace-cms.com/docs/hosting/');
    say(`For the full install later, run ${paint('copy', 'npm create carapace')} again with another name.`);
    say('');
    return { ok: true, folder };
  }

  // 4. The repository. git wants a name on a commit, and a new machine has none set.
  const git = async (...args: string[]): Promise<Ran> => run('git', args, folder);
  await git('init', '--initial-branch', 'main');
  if (!(await git('config', 'user.email')).out.trim() && login && id) {
    await git('config', 'user.name', login);
    // GitHub's own address for someone who keeps theirs private.
    await git('config', 'user.email', `${id}+${login}@users.noreply.github.com`);
  }
  await git('add', '--all');
  const committed = await git('commit', '--message', 'A new Carapace site');
  if (committed.code !== 0) {
    wrong('git couldn’t save the first version of the site.');
    say(`fix: In ${folder}, run git commit -m "A new Carapace site" and read what it says.`);
    return { ok: false, folder };
  }
  done('Your site’s files are ready');
  step('Step 2 of 4: Putting it on GitHub');
  say(`Making the ${visibility} repository ${login ? `${login}/` : ''}${name} ...`);
  const made = await run('gh', ['repo', 'create', name, `--${visibility}`, '--source', '.', '--remote', 'origin', '--push'], folder);
  if (made.code !== 0) {
    wrong(`GitHub didn’t make the repository: ${made.out.trim().split('\n').at(-1) ?? ''}`);
    say(`fix: Delete the folder ${folder} and run this again. If GitHub says the name is taken, use another name.`);
    return { ok: false, folder };
  }
  const repo = (await run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'], folder)).out.trim() || `${login}/${name}`;

  done(`https://github.com/${repo}`);

  // 5. The rules. This is the site's own `carapace harden`, so the installer and the site can't disagree.
  step('Step 3 of 4: Turning on protection');
  // Run quietly: what `harden` prints is written for someone who typed it, and here it would be a wall of text.
  const harden = ['carapace', 'harden', ...(guard ? [] : ['--no-guard'])];
  const missing = (ran: Ran): boolean => ran.code !== 0 && /isn.t installed/.test(ran.out);
  let rules = await run('npx', harden, folder);
  if (guard && missing(rules) && !options.yes) {
    // Nothing opens until the person says so, and they know what to click before it does.
    say('Carapace Guard enforces the rules. Without it the rules are merely suggestions to your agent.');
    say('Your browser opens its install page on GitHub. What you do there:');
    say('');
    say(`  1. Choose ${paint('copy', 'Only select repositories')} and pick ${paint('copy', name)}.`);
    say(`  2. Click ${paint('copy', 'Install')}.`);
    say('  3. Return to this terminal. It carries on by itself.');
    await press('Press Enter to open it ');
    await world.open(guardPage);
    say(paint('quiet', `If the browser didn’t open: ${guardPage}`));
    say(paint('quiet', 'Waiting for the install ... Ctrl+C stops it, and nothing is half done.'));
    // Five minutes, the same as `harden` gives when it waits by itself.
    for (let tries = 0; tries < 100 && missing(rules); tries++) {
      await world.sleep(3000);
      rules = await run('npx', harden, folder);
    }
  }
  const hardened = rules.code === 0;
  if (hardened) {
    done('Every change arrives as a pull request, and its check has to pass');
    // GitHub refuses the guard's rule unless the app is on the repository, so the rule being on is the proof.
    if (guard) done(`Carapace Guard is installed on ${name}, and holds anything but content until you approve it`);
    done('Protection is on');
    say(paint('quiet', `To see the rules or turn one off: https://github.com/${repo}/settings/rules`));
  } else {
    wrong('The site and its repository are made. Protection is not all on yet.');
    if (missing(rules)) say(`Carapace Guard isn’t installed on ${repo}. Install it at ${guardPage}`);
    else for (const line of rules.out.trim().split('\n').slice(-3)) say(paint('quiet', `  ${line}`));
    say(`fix: In ${folder}, run: ${paint('copy', `npx carapace harden${guard ? '' : ' --no-guard'}`)}`);
  }

  // 6. Cloudflare. A terminal can't connect a repository to Cloudflare's builds (measured 2026-12-26), so the person does, in their browser.
  step('Step 4 of 4: Going live on Cloudflare');
  let live = '';
  say(options.yes ? 'Open Cloudflare in a browser. What you do there:' : 'Your browser opens Cloudflare. What you do there:');
  say('');
  say(`  1. Click ${paint('copy', 'Continue with GitHub')}.`);
  say(`  2. Pick ${paint('copy', name)} from the list, then click ${paint('copy', 'Next')}.`);
  say(`  3. Change nothing. Click ${paint('copy', 'Deploy')}.`);
  say('');
  say(paint('quiet', 'Asked which account? Pick your own.'));
  say(paint('quiet', `${name} not in the list? At https://github.com/settings/installations, click Configure beside Cloudflare Workers and Pages and add it.`));
  if (options.yes) say(paint('quiet', `The page: ${cloudflarePage}`));
  else {
    await press('Press Enter to open Cloudflare ');
    await world.open(cloudflarePage);
    say(paint('quiet', `If the browser didn’t open: ${cloudflarePage}`));
    say('');
    say('When Cloudflare says the site is deployed, it shows its address, ending in workers.dev.');
    // Cloudflare tells GitHub nothing about a first deploy (measured 2026-12-26), so the address comes from the person.
    for (;;) {
      const typed = (await ask('Paste the address here, or press Enter to skip: ')).replace(/\/+$/, '');
      if (!typed) break;
      const address = /^https?:\/\//.test(typed) ? typed : `https://${typed}`;
      if (!/^https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(address)) {
        wrong('That doesn’t look like a web address. It looks like my-site.your-name.workers.dev');
        continue;
      }
      // A first build takes about a minute, so a miss is tried again before it is believed.
      let status = await world.reach(address);
      for (let tries = 0; tries < 4 && status !== 200; tries++) {
        await world.sleep(3000);
        status = await world.reach(address);
      }
      if (status === 200) {
        live = address;
        done(`Your site is live at ${address}`);
        // On the repository's front page, where the person and their agent will both look for it.
        if ((await run('gh', ['repo', 'edit', repo, '--homepage', address])).code === 0) done('Its address is on the repository’s page on GitHub');
      } else {
        wrong(`${address} isn’t answering yet${status === null ? '' : ` (it said ${status})`}. The first build can take a minute or two.`);
        say('fix: Watch the build on Cloudflare. When it is done, open the address in your browser.');
      }
      break;
    }
  }

  // 7. What now.
  step(hardened ? 'Done' : 'Nearly done');
  if (live) say(`Your site is live at   ${live}`);
  say(`Its repository is     https://github.com/${repo}`);
  say(`Its files are in      ${folder}`);
  say('');
  say('Every change you merge on GitHub goes live by itself, and every pull request gets a preview link from Cloudflare.');
  say('');
  say('You don’t need to work in that folder. Give your AI coding agent the repository and this:');
  say('');
  const prompt = [
    `Open ${repo}. Read AGENTS.md first and follow the build-site instructions in it.`,
    'Open a pull request for each change, tell me where the preview is, and leave the merge to me.',
    'My site is for: ',
  ];
  for (const line of prompt) say(paint('copy', `  ${line}`));
  say('');
  if (!options.yes) {
    await press('Press Enter to copy it ');
    if (await world.copy(prompt.join('\n'))) done('Copied. Paste it into your agent, and finish the last line.');
    else say(paint('quiet', 'This terminal has no clipboard to copy to. Select the three lines above.'));
    say('');
  }
  return { ok: hardened, folder, repo, ...(live ? { live } : {}) };
}
