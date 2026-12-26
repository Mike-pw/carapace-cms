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

/** Everything the installer does to the outside world, so a test can stand in for it. */
export interface World {
  /** Runs a command and keeps what it printed. */
  run: (command: string, args: string[], cwd?: string) => Promise<Ran>;
  /** Runs a command the person watches and may answer, such as a sign-in. Gives its exit code, or null when it isn't installed. */
  show: (command: string, args: string[], cwd?: string) => Promise<number | null>;
  say: (line: string) => void;
  /** Asks a question and gives the answer, trimmed. */
  ask: (question: string) => Promise<string>;
  open: (url: string) => void | Promise<void>;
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
  /** Asked when left out. */
  visibility?: 'public' | 'private';
  /** Asked when left out. */
  guard?: boolean;
}

/** Lowercase letters, numbers and dashes: it becomes the folder, the repository and the Worker. */
export const siteName = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const needsNode = '22.23.4';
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
}

export async function create(options: Options, world: World): Promise<Result> {
  const { say, ask, run, show } = world;
  const stop = (...lines: string[]): Result => {
    for (const line of lines) say(line);
    return { ok: false };
  };

  say('Carapace: a website you build and run by asking an AI agent.');
  say('This makes your site, puts it on GitHub with its rules on, and opens Cloudflare so it goes live.');
  say('');

  // 1. What has to be here. Node is, or this wouldn't be running, but it may be too old for Astro.
  if (!atLeast(world.node, needsNode)) {
    return stop(`This needs Node ${needsNode} or later, and this is Node ${world.node}.`, 'fix: Install the current version from https://nodejs.org, then run this again.');
  }
  for (const tool of ['git', 'gh'] as const) {
    if ((await run(tool, ['--version'])).code === 0) continue;
    const way = await wayToInstall(tool, world);
    say(`${tool} isn’t installed. ${way.what}`);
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
    say('');
  }

  // The sign-in is GitHub's own, in the person's browser. The workflow scope lets the first push carry the check workflow.
  let status = await run('gh', ['auth', 'status']);
  if (status.code !== 0) {
    say('You aren’t signed in to GitHub in this terminal yet.');
    if (options.yes) return stop('fix: Run gh auth login --web --git-protocol https --scopes workflow, then run this again.');
    if (!yes(await ask('Sign in now? It opens your browser. (Y/n) '), true)) return stop('fix: Run gh auth login when you are ready, then run this again.');
    if ((await show('gh', ['auth', 'login', '--web', '--git-protocol', 'https', '--scopes', 'workflow'])) !== 0) {
      return stop('The sign-in didn’t finish.', 'fix: Run this again and sign in when the browser opens.');
    }
    status = await run('gh', ['auth', 'status']);
    say('');
  }
  if (!/workflow/.test(status.out)) {
    say('Your GitHub sign-in can’t add a workflow file yet, and your site has one: the check that runs on every change.');
    if (options.yes) return stop('fix: Run gh auth refresh --scopes workflow, then run this again.');
    if ((await show('gh', ['auth', 'refresh', '--scopes', 'workflow'])) !== 0) return stop('fix: Run gh auth refresh --scopes workflow, then run this again.');
    say('');
  }

  // 2. Three questions.
  let name = options.name ?? '';
  while (!siteName.test(name) || existsSync(path.join(world.cwd, name))) {
    if (name && siteName.test(name)) say(`There is already a folder named ${name} here.`);
    else if (name) say('Use lowercase letters, numbers and dashes, such as my-bakery.');
    if (options.yes) return stop(name ? 'fix: Pick another name.' : 'fix: Give the site a name: npm create carapace my-site -- --yes');
    name = await ask('A name for your site, such as my-bakery: ');
  }
  let visibility = options.visibility;
  if (!visibility) {
    if (options.yes) visibility = 'public';
    else {
      say('');
      say('A Carapace site keeps rules on its repository, so that every change is checked before it goes live.');
      say('GitHub offers those rules free on a public repository. On a private one they need a paid GitHub plan.');
      visibility = yes(await ask('Make the repository public? (Y/n) '), true) ? 'public' : 'private';
    }
  }
  let guard = options.guard;
  if (guard === undefined) {
    if (options.yes) guard = true;
    else {
      say('');
      say('The Carapace Guard is a free GitHub app. A change that only touches your content goes through by itself.');
      say('Anything else, such as code or settings, waits until you sign in and approve it. It can’t read or change your code.');
      guard = yes(await ask('Add the guard? (Y/n) '), true);
    }
  }

  // 3. The site's files.
  const folder = path.join(world.cwd, name);
  say('');
  say(`Making your site in ${folder} ...`);
  cpSync(world.template, folder, { recursive: true });
  renameSync(path.join(folder, '_gitignore'), path.join(folder, '.gitignore'));
  for (const file of ['package.json', 'wrangler.jsonc']) {
    const at = path.join(folder, file);
    // The first "name" in each file is the site's own.
    writeFileSync(at, readFileSync(at, 'utf8').replace(/"name":\s*"[^"]*"/, `"name": "${name}"`));
  }
  say('Installing what the site is built with. This takes a minute.');
  if ((await show('npm', ['install', '--no-audit', '--no-fund'], folder)) !== 0) {
    say('The install didn’t finish.');
    say(`fix: In ${folder}, run npm install. When it works, delete the folder and run this again, or carry on by hand with gh repo create.`);
    return { ok: false, folder };
  }

  // 4. The repository. git wants a name on a commit, and a new machine has none set.
  const who = (await run('gh', ['api', 'user', '--jq', '"\\(.login) \\(.id)"'])).out.trim().split(' ');
  const [login = '', id = ''] = who;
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
    say('git couldn’t save the first version of the site.');
    say(`fix: In ${folder}, run git commit -m "A new Carapace site" and read what it says.`);
    return { ok: false, folder };
  }
  say('');
  say(`Making the ${visibility} repository ${login ? `${login}/` : ''}${name} on GitHub ...`);
  const made = await run('gh', ['repo', 'create', name, `--${visibility}`, '--source', '.', '--remote', 'origin', '--push'], folder);
  if (made.code !== 0) {
    say(`GitHub didn’t make the repository: ${made.out.trim().split('\n').at(-1) ?? ''}`);
    say(`fix: If the name is taken on your account, delete the folder ${folder} and run this again with another name.`);
    return { ok: false, folder };
  }
  const repo = (await run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'], folder)).out.trim() || `${login}/${name}`;

  // 5. The rules. This is the site's own `carapace harden`, so the installer and the site can't disagree.
  say('');
  say(guard ? 'Turning on the rules, with the Carapace Guard ...' : 'Turning on the rule on the main branch ...');
  const hardened = (await show('npx', ['carapace', 'harden', ...(guard ? [] : ['--no-guard'])], folder)) === 0;
  if (!hardened) {
    say('');
    say('The site and its repository are made. The rules are not all on yet.');
    say(`To finish, in ${folder}, run: npx carapace harden${guard ? '' : ' --no-guard'}`);
  }

  // 6. Cloudflare. A terminal can't connect a repository to Cloudflare's builds (measured 2026-12-26), so the person does, in their browser.
  say('');
  say('Last step: put it live on Cloudflare. Your browser is opening Cloudflare now.');
  say(`  1. Choose GitHub, and sign in if it asks. If it asks which repositories it may see, include ${repo}.`);
  say(`  2. Pick ${repo} from the list.`);
  say('  3. Leave every setting as it is.');
  say('  4. Click Save and Deploy.');
  say(`If the browser didn’t open: ${cloudflarePage}`);
  if (!options.yes) await world.open(cloudflarePage);
  say('From then on, every change you merge on GitHub goes live by itself, and every pull request gets a preview.');

  // 7. What now.
  say('');
  say(`Your site is in ${folder}`);
  say(`Its repository is https://github.com/${repo}`);
  say('');
  say('You don’t need to work in that folder. Give your AI coding agent the repository and this:');
  say('');
  say(`  Open ${repo}. Read AGENTS.md first and follow the build-site instructions in it.`);
  say('  Open a pull request for each change, tell me where the preview is, and leave the merge to me.');
  say('  My site is for: ');
  say('');
  return { ok: hardened, folder, repo };
}
