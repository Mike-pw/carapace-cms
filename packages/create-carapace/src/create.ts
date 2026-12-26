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
  /** Quick takes every default: a public repository, with Carapace Guard. Asked when left out and something is still open. */
  quick?: boolean;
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
  const { ask, run, show } = world;
  const paint = world.paint ?? ((_kind: Paint, text: string): string => text);
  // A line that starts "fix:" is what to do next, so it stands out from what went wrong above it.
  const say = (line: string): void => world.say(line.startsWith('fix: ') ? `${paint('wrong', 'fix:')} ${line.slice(5)}` : line);
  const step = (title: string): void => {
    say('');
    say(paint('step', title));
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
  say(paint('title', 'Carapace: Talk to an agent. Get a website'));
  say(paint('quiet', 'This makes your site, puts it on GitHub with its rules on, and opens Cloudflare so it goes live.'));

  // Quick or manual. Only asked when there is something left to choose.
  let { visibility, guard } = options;
  if (options.yes || options.quick) {
    visibility ??= 'public';
    guard ??= true;
  } else if (options.quick === undefined && (visibility === undefined || guard === undefined)) {
    say('');
    if ((await world.pick('Choose installation type', ['Quick install (default options)', 'Manual install'])) === 0) {
      visibility ??= 'public';
      guard ??= true;
    }
  }

  step('Checking your computer');

  // 1. What has to be here. Node is, or this wouldn't be running, but it may be too old for Astro.
  if (!atLeast(world.node, needsNode)) {
    return stop(`This needs Node ${needsNode} or later, and this is Node ${world.node}.`, 'fix: Install the current version from https://nodejs.org, then run this again.');
  }
  done(`Node ${world.node}`);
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
  const who = (await run('gh', ['api', 'user', '--jq', '"\\(.login) \\(.id)"'])).out.trim().split(' ');
  const [login = '', id = ''] = who;
  done(login ? `Signed in to GitHub as ${login}` : 'Signed in to GitHub');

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
  if (!visibility) {
    say('');
    say('A Carapace site contains rules so that every change is checked before it goes live.');
    say('These rules require either a public GitHub repository, or a paid GitHub plan.');
    say('');
    visibility = (await world.pick('Select repository type', ['Public (recommended)', 'Private (paid)'])) === 0 ? 'public' : 'private';
  }
  if (guard === undefined) {
    say('');
    say('Carapace Guard is a free GitHub app. Changes that only touch content are automatically approved.');
    say('Configurations and code require an extra approval from you.');
    say('Carapace Guard enforces the rules. Without it the rules are merely suggestions to your agent.');
    say('');
    guard = (await world.pick('Carapace Guard', ['Install Carapace Guard (recommended)', 'Skip installation (reduced protection)'])) === 0;
  }

  // 3. The site's files.
  const folder = path.join(world.cwd, name);
  step('Step 1 of 4: Making your site');
  say(`In ${folder}`);
  cpSync(world.template, folder, { recursive: true });
  renameSync(path.join(folder, '_gitignore'), path.join(folder, '.gitignore'));
  for (const file of ['package.json', 'wrangler.jsonc']) {
    const at = path.join(folder, file);
    // The first "name" in each file is the site's own.
    writeFileSync(at, readFileSync(at, 'utf8').replace(/"name":\s*"[^"]*"/, `"name": "${name}"`));
  }
  say('Installing what the site is built with. This takes a minute.');
  if ((await show('npm', ['install', '--no-audit', '--no-fund'], folder)) !== 0) {
    wrong('The install didn’t finish.');
    say(`fix: In ${folder}, run npm install. When it works, delete the folder and run this again, or carry on by hand with gh repo create.`);
    return { ok: false, folder };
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
  step('Step 3 of 4: Turning on the rules');
  say(guard ? 'With Carapace Guard.' : 'Without Carapace Guard.');
  const hardened = (await show('npx', ['carapace', 'harden', ...(guard ? [] : ['--no-guard'])], folder)) === 0;
  if (!hardened) {
    wrong('The site and its repository are made. The rules are not all on yet.');
    say(`fix: In ${folder}, run: ${paint('copy', `npx carapace harden${guard ? '' : ' --no-guard'}`)}`);
  } else done('The rules are on');

  // 6. Cloudflare. A terminal can't connect a repository to Cloudflare's builds (measured 2026-12-26), so the person does, in their browser.
  step('Step 4 of 4: Going live on Cloudflare');
  say(options.yes ? 'Open Cloudflare in a browser, and there:' : 'Your browser is opening Cloudflare now. There:');
  say(paint('quiet', '  If Cloudflare asks which account to continue with, pick your own.'));
  say(`  1. Click Continue with GitHub, and sign in if it asks. If it asks which repositories it may see, include ${repo}.`);
  say(`  2. Pick ${name} from the list, then click Next.`);
  say('  3. Leave every setting as it is, and click Deploy.');
  say(paint('quiet', `${options.yes ? 'The page' : 'If the browser didn’t open'}: ${cloudflarePage}`));
  if (!options.yes) await world.open(cloudflarePage);
  say('From then on, every change you merge on GitHub goes live by itself, and every pull request gets a preview.');

  // 7. What now.
  step(hardened ? 'Done' : 'Nearly done');
  say(`Your site is in     ${folder}`);
  say(`Its repository is   https://github.com/${repo}`);
  say('');
  say('You don’t need to work in that folder. Give your AI coding agent the repository and this:');
  say('');
  say(paint('copy', `  Open ${repo}. Read AGENTS.md first and follow the build-site instructions in it.`));
  say(paint('copy', '  Open a pull request for each change, tell me where the preview is, and leave the merge to me.'));
  say(paint('copy', '  My site is for: '));
  say('');
  return { ok: hardened, folder, repo };
}
