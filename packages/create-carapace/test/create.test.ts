import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { cloudflarePage, create, guardPage, needsPackage, siteName, windowsHomes, type Options, type Ran, type World } from '../src/create.js';

/** A small stand-in for the starter. */
function template(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-template-'));
  mkdirSync(path.join(root, '.github/workflows'), { recursive: true });
  writeFileSync(path.join(root, '.github/workflows/check.yml'), 'name: check\n');
  writeFileSync(path.join(root, '_gitignore'), 'node_modules\n');
  writeFileSync(path.join(root, 'package.json'), '{\n  "name": "my-site",\n  "dependencies": { "astro": "^7" }\n}\n');
  writeFileSync(path.join(root, 'wrangler.jsonc'), '{\n  // The site.\n  "name": "my-site",\n  "assets": { "directory": "./dist" }\n}\n');
  return root;
}

interface Setup {
  /** Tools that aren't installed. */
  missing?: string[];
  /** Answers to the questions, in order. */
  answers?: string[];
  signedIn?: boolean;
  scopes?: string;
  /** Commands that fail, by their first words. */
  fails?: string[];
  platform?: NodeJS.Platform;
  node?: string;
  gitEmail?: string;
  /** What is chosen from each list, in order, counted from 0. The first choice when left out. */
  picks?: number[];
  /** This machine has no clipboard program. */
  noClipboard?: boolean;
  /** Carapace Guard isn’t on the new repository until its install page has been opened. */
  guardMissing?: boolean;
  /** Names the person already has a repository under on GitHub. */
  taken?: string[];
}

function world(setup: Setup = {}) {
  const missing = new Set(setup.missing ?? []);
  const answers = [...(setup.answers ?? [])];
  const said: string[] = [];
  const asked: string[] = [];
  const raw: string[] = [];
  const copied: string[] = [];
  const picked: string[] = [];
  const picks = [...(setup.picks ?? [])];
  const ran: string[] = [];
  const opened: string[] = [];
  let signedIn = setup.signedIn ?? true;
  let guardMissing = setup.guardMissing ?? false;
  let slept = 0;
  let scopes = setup.scopes ?? "'gist', 'read:org', 'repo', 'workflow'";
  const failing = (line: string): boolean => (setup.fails ?? []).some((start) => line.startsWith(start));
  const cwd = mkdtempSync(path.join(tmpdir(), 'carapace-create-'));
  const answer = (command: string, args: string[]): Ran => {
    const line = [command, ...args].join(' ');
    ran.push(line);
    if (missing.has(command)) return { code: null, out: '' };
    if (failing(line)) return { code: 1, out: `${command} said no` };
    if (line === 'npx carapace harden' && guardMissing) return { code: 1, out: "The Carapace Guard app isn't installed on someone/my-bakery yet.\nfix: Install it" };
    if (line === 'gh auth status') return signedIn ? { code: 0, out: `Logged in. Token scopes: ${scopes}` } : { code: 1, out: 'You are not logged in' };
    if (line.startsWith('gh api repos/someone/')) return { code: (setup.taken ?? []).includes(args[1]?.split('/').at(-1) ?? '') ? 0 : 1, out: '' };
    if (line.startsWith('gh api user')) return { code: 0, out: 'someone 4242\n' };
    if (line === 'git config user.email') return { code: 0, out: setup.gitEmail ?? '' };
    if (line.startsWith('gh repo view')) return { code: 0, out: 'someone/my-bakery\n' };
    return { code: 0, out: '' };
  };
  const it: World = {
    run: async (command, args) => answer(command, args),
    show: async (command, args) => {
      const result = answer(command, args);
      // Installing a tool makes it there. Signing in signs in.
      if (result.code === 0 && (command === 'brew' || command === 'winget')) missing.delete(args.at(1) === '--id' ? (args[2] === 'Git.Git' ? 'git' : 'gh') : (args[1] ?? ''));
      if (result.code === 0 && [command, ...args].join(' ').startsWith('gh auth login')) signedIn = true;
      if (result.code === 0 && [command, ...args].join(' ').startsWith('gh auth refresh')) scopes += ", 'workflow'";
      return result.code;
    },
    // The two-space indent under a heading is layout, kept in `raw` and left out of `said`.
    say: (line) => {
      raw.push(line);
      said.push(line.replace(/^ {2}/, ''));
    },
    ask: async (question) => {
      asked.push(question.trimStart());
      return answers.shift() ?? '';
    },
    pick: async (question, choices) => {
      picked.push(`${question}: ${choices.join(' | ')}`);
      return picks.shift() ?? 0;
    },
    open: (url) => void opened.push(url),
    copy: async (text) => {
      if (setup.noClipboard) return false;
      copied.push(text);
      return true;
    },
    sleep: async () => {
      // The person clicks Install while the installer waits.
      slept += 1;
      if (slept === 2) guardMissing = false;
    },
    platform: setup.platform ?? 'darwin',
    node: setup.node ?? '24.1.0',
    template: template(),
    cwd,
  };
  return { it, said, raw, asked, picked, ran, opened, copied, slept: () => slept, cwd, text: () => said.join('\n') };
}

const named: Options = { name: 'my-bakery', yes: false };

describe('the site’s name', () => {
  test.each(['my-bakery', 'a', 'site2', 'a-b-c'])('%s is a name', (name) => expect(siteName.test(name)).toBe(true));
  test.each(['My-Bakery', '-site', 'site-', 'my site', 'my_site', '', 'a'.repeat(64)])('%s is not', (name) => expect(siteName.test(name)).toBe(false));
});

describe('the starter it carries', () => {
  // Mike's run on 2026-12-26 made a site with no guard: the starter's lockfile held 0.1.6, whose harden has no guard by default.
  test('locks a package whose harden turns Carapace Guard on', () => {
    const lock = JSON.parse(readFileSync(path.join(import.meta.dirname, '../../../starter/package-lock.json'), 'utf8')) as { packages: Record<string, { version: string }> };
    const have = lock.packages['node_modules/@carapace-cms/astro']?.version ?? '0';
    const number = (version: string): number => version.split('.').reduce((sum, part) => sum * 1000 + Number.parseInt(part, 10), 0);
    expect(number(have), `the starter locks ${have}`).toBeGreaterThanOrEqual(number(needsPackage));
  });
});

describe('npm create carapace', () => {
  test('with everything in place: the site, the repository, the rules and Cloudflare, in that order', async () => {
    const w = world({ answers: ['', ''] });
    const result = await create(named, w.it);
    expect(result).toEqual({ ok: true, folder: path.join(w.cwd, 'my-bakery'), repo: 'someone/my-bakery' });
    const steps = w.ran.filter((line) => /^(npm install|git init|git commit|gh repo create|npx carapace)/.test(line));
    expect(steps).toEqual([
      'npm install --no-audit --no-fund',
      'git init --initial-branch main',
      'git commit --message A new Carapace site',
      'gh repo create my-bakery --public --source . --remote origin --push',
      'npx carapace harden',
    ]);
    expect(w.opened).toEqual([cloudflarePage]);
    expect(w.text()).toContain('Pick my-bakery from the list, then click Next.');
    expect(w.text()).toContain('Change nothing. Click Deploy.');
    expect(w.text()).toContain('Asked which account? Pick your own.');
    expect(w.text()).toContain('Open someone/my-bakery. Read AGENTS.md first');
  });

  test('the folder is the starter with the site’s own name in it, and its .gitignore back', async () => {
    const w = world({ answers: ['', ''] });
    await create(named, w.it);
    const folder = path.join(w.cwd, 'my-bakery');
    expect(JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')).name).toBe('my-bakery');
    expect(readFileSync(path.join(folder, 'wrangler.jsonc'), 'utf8')).toContain('"name": "my-bakery"');
    expect(readFileSync(path.join(folder, 'wrangler.jsonc'), 'utf8')).toContain('// The site.');
    expect(existsSync(path.join(folder, '.gitignore'))).toBe(true);
    expect(existsSync(path.join(folder, '_gitignore'))).toBe(false);
    expect(existsSync(path.join(folder, '.github/workflows/check.yml'))).toBe(true);
  });

  test('asks for a name until it gets a good one that isn’t taken', async () => {
    const w = world({ answers: ['My Bakery', 'taken', 'my-bakery', '', ''] });
    mkdirSync(path.join(w.cwd, 'taken'));
    const result = await create({ yes: false }, w.it);
    expect(result.ok).toBe(true);
    expect(w.text()).toContain('Use lowercase letters, numbers and dashes');
    expect(w.text()).toContain('There is already a folder named taken here.');
  });

  test('a name the person already has a repository under is asked again, before anything is made', async () => {
    const w = world({ answers: ['my-bakery'], taken: ['my-site'] });
    const result = await create({ name: 'my-site', yes: false }, w.it);
    expect(result).toEqual({ ok: true, folder: path.join(w.cwd, 'my-bakery'), repo: 'someone/my-bakery' });
    expect(w.text()).toContain('You already have a repository named my-site on GitHub.');
    expect(w.asked[0]).toBe('Another name: ');
    expect(existsSync(path.join(w.cwd, 'my-site'))).toBe(false);
    expect(w.ran.some((line) => line.startsWith('gh repo create my-site'))).toBe(false);
  });

  test('--yes with a name that is taken on GitHub stops, and makes nothing', async () => {
    const w = world({ taken: ['my-bakery'] });
    expect((await create({ name: 'my-bakery', yes: true }, w.it)).ok).toBe(false);
    expect(w.text()).toContain('You already have a repository named my-bakery on GitHub.');
    expect(existsSync(path.join(w.cwd, 'my-bakery'))).toBe(false);
  });

  test('it opens with the tagline and one choice: full or local only', async () => {
    const w = world({ guardMissing: true });
    await create(named, w.it);
    expect(w.said[1]).toBe('Carapace: Talk to an agent. Get a website');
    expect(w.picked).toEqual(['Choose installation type: Recommended install (GitHub, Cloudflare, full protection) | Manual install (just the files)']);
    expect(w.ran).toContain('gh repo create my-bakery --public --source . --remote origin --push');
    expect(w.ran).toContain('npx carapace harden');
    expect(w.text()).toContain('Carapace Guard enforces the rules. Without it the rules are merely suggestions to your agent.');
    expect(w.text()).not.toContain('The Carapace Guard');
  });

  test('local only makes the folder and stops: no git, no GitHub, no rules, no browser', async () => {
    const w = world({ picks: [1], missing: ['git', 'gh'], signedIn: false });
    const result = await create(named, w.it);
    expect(result).toEqual({ ok: true, folder: path.join(w.cwd, 'my-bakery') });
    expect(w.ran).toEqual(['npm install --no-audit --no-fund']);
    expect(w.asked).toEqual([]);
    expect(w.opened).toEqual([]);
    expect(existsSync(path.join(w.cwd, 'my-bakery', '.gitignore'))).toBe(true);
    expect(w.text()).toContain('It isn’t on GitHub or online yet, and it has no protection on.');
    expect(w.text()).toContain('npm run dev');
  });

  test('--local asks for nothing but a name', async () => {
    const w = world({ answers: ['my-bakery'] });
    const result = await create({ yes: false, local: true }, w.it);
    expect(result.ok).toBe(true);
    expect(w.picked).toEqual([]);
    expect(w.asked).toEqual(['A name for your site, such as my-bakery: ']);
  });

  test('the guard not installed yet: what to click, Enter, the install page, then it waits and carries on', async () => {
    const w = world({ guardMissing: true });
    const order: string[] = [];
    const { ask, open } = w.it;
    w.it.ask = async (question) => (order.push(`ask ${question.trimStart()}`), ask(question));
    w.it.open = (url) => (order.push(`open ${url}`), open(url));
    const result = await create(named, w.it);
    expect(result.ok).toBe(true);
    expect(order).toEqual([
      'ask Press Enter to open it ',
      `open ${guardPage}`,
      'ask Press Enter to open Cloudflare ',
      `open ${cloudflarePage}`,
      'ask Press Enter to copy it ',
    ]);
    expect(w.slept()).toBe(2);
    expect(w.ran.filter((line) => line === 'npx carapace harden')).toHaveLength(3);
    const said = w.text();
    expect(said).toContain('Choose Only select repositories and pick my-bakery.');
    expect(said).toContain('Return to this terminal. It carries on by itself.');
    expect(said.indexOf('Return to this terminal')).toBeLessThan(said.indexOf('Waiting for the install'));
    expect(said).toContain('✓ Carapace Guard is installed on my-bakery, and holds anything but content until you approve it');
    expect(said.indexOf('Click Continue with GitHub.')).toBeLessThan(said.indexOf(`If the browser didn’t open: ${cloudflarePage}`));
  });

  test('the guard already installed: no install page, and three short lines for what is on', async () => {
    const w = world();
    await create(named, w.it);
    expect(w.opened).toEqual([cloudflarePage]);
    expect(w.asked).toEqual(['Press Enter to open Cloudflare ', 'Press Enter to copy it ']);
    const said = w.said.slice(w.said.indexOf('Step 3 of 4: Turning on protection'), w.said.indexOf('Step 4 of 4: Going live on Cloudflare'));
    expect(said).toEqual([
      'Step 3 of 4: Turning on protection',
      '✓ Every change arrives as a pull request, and its check has to pass',
      '✓ Carapace Guard is installed on my-bakery, and holds anything but content until you approve it',
      '✓ Protection is on',
      'To see the rules or turn one off: https://github.com/someone/my-bakery/settings/rules',
      '',
    ]);
  });

  test('--yes with the guard not installed: it says where to install it, and waits for nothing', async () => {
    const w = world({ guardMissing: true });
    const result = await create({ name: 'my-bakery', yes: true }, w.it);
    expect(result.ok).toBe(false);
    expect(w.slept()).toBe(0);
    expect(w.text()).toContain(`Carapace Guard isn’t installed on someone/my-bakery. Install it at ${guardPage}`);
  });

  test('without the guard there is no install page to wait for', async () => {
    const w = world({ guardMissing: true });
    await create({ ...named, guard: false, visibility: 'public' }, w.it);
    expect(w.ran).toContain('npx carapace harden --no-guard');
    expect(w.opened).toEqual([cloudflarePage]);
    expect(w.text()).not.toContain('Carapace Guard is installed');
  });

  test('the prompt for the agent is copied to the clipboard on Enter, whole', async () => {
    const w = world();
    await create(named, w.it);
    expect(w.copied).toEqual([
      'Open someone/my-bakery. Read AGENTS.md first and follow the build-site instructions in it.\nOpen a pull request for each change, tell me where the preview and my live site are, and leave the merge to me.\nMy site is for: ',
    ]);
    expect(w.text()).toContain('✓ Copied. Paste it into your agent, and finish the last line.');
  });

  test('no clipboard on this machine: it says to select the lines, and --yes copies nothing', async () => {
    const none = world({ noClipboard: true });
    await create(named, none.it);
    expect(none.text()).toContain('This terminal has no clipboard to copy to.');
    const quiet = world();
    await create({ name: 'my-bakery', yes: true }, quiet.it);
    expect(quiet.copied).toEqual([]);
  });

  test('headings sit at the left edge, and everything under one is indented', async () => {
    const w = world();
    await create(named, w.it);
    for (const line of w.raw) {
      if (line === '') continue;
      const heading = /^(Carapace: Talk|Checking your computer|Step \d of 4|Done)/.test(line);
      expect(line.startsWith('  '), line).toBe(!heading);
    }
  });

  test('npm’s own lines stay out of sight unless the install fails', async () => {
    const w = world({ fails: ['npm install'] });
    const result = await create(named, w.it);
    expect(result.ok).toBe(false);
    expect(w.text()).toContain('npm said no');
    expect(w.text()).toContain('fix: In ');
  });

  test('every step has a heading, in order', async () => {
    const w = world();
    await create(named, w.it);
    expect(w.said.filter((line) => /^(Checking|Step \d|Done)/.test(line))).toEqual([
      'Checking your computer',
      'Step 1 of 4: Making your site',
      'Step 2 of 4: Putting it on GitHub',
      'Step 3 of 4: Turning on protection',
      'Step 4 of 4: Going live on Cloudflare',
      'Done',
    ]);
    expect(w.text()).toContain('✓ Signed in to GitHub as someone');
  });

  test('colour goes through paint, and plain text is the same words', async () => {
    const plain = world();
    await create(named, plain.it);
    const painted = world();
    painted.it.paint = (kind, text) => `<${kind}>${text}</${kind}>`;
    await create(named, painted.it);
    expect(painted.said).toContain('<title>Carapace: Talk to an agent. Get a website</title>');
    expect(painted.said).toContain('<step>Step 1 of 4: Making your site</step>');
    const strip = (line: string): string => line.replace(/<\/?[a-z]+>/g, '').replaceAll(painted.cwd, plain.cwd);
    expect(painted.said.map(strip)).toEqual(plain.said);
  });

  test('private and no guard are what the command line said, and nothing more is asked', async () => {
    const w = world();
    await create({ ...named, visibility: 'private', guard: false }, w.it);
    expect(w.picked).toEqual([]);
    expect(w.ran).toContain('gh repo create my-bakery --private --source . --remote origin --push');
    expect(w.ran).toContain('npx carapace harden --no-guard');
  });

  test('a commit gets GitHub’s own private address when git has none', async () => {
    const w = world({ answers: ['', ''] });
    await create(named, w.it);
    expect(w.ran).toContain('git config user.name someone');
    expect(w.ran).toContain('git config user.email 4242+someone@users.noreply.github.com');
  });

  test('a commit keeps the address git already has', async () => {
    const w = world({ answers: ['', ''], gitEmail: 'me@example.com\n' });
    await create(named, w.it);
    expect(w.ran.some((line) => line.startsWith('git config user.email '))).toBe(false);
  });

  test('an old Node stops it before anything is made', async () => {
    const w = world({ node: '20.11.0' });
    const result = await create(named, w.it);
    expect(result.ok).toBe(false);
    expect(w.text()).toContain('This needs Node 22.23.4 or later, and this is Node 20.11.0.');
    expect(existsSync(path.join(w.cwd, 'my-bakery'))).toBe(false);
  });

  test('gh missing on a Mac with Homebrew: it says what gh is, asks, installs and carries on', async () => {
    const w = world({ missing: ['gh'], answers: ['y', '', ''] });
    const result = await create(named, w.it);
    expect(result.ok).toBe(true);
    expect(w.text()).toContain('gh is GitHub’s own command-line tool.');
    expect(w.asked[0]).toBe('Install gh now, with brew? (Y/n) ');
    expect(w.ran).toContain('brew install gh');
  });

  test('git missing on Windows: winget, by its exact id', async () => {
    const w = world({ missing: ['git'], answers: ['', '', ''], platform: 'win32' });
    await create(named, w.it);
    expect(w.ran).toContain('winget install --id Git.Git -e --source winget');
  });

  test('a tool that installed and still can’t be found: open a new terminal', async () => {
    const w = world({ missing: ['gh'], answers: ['y'], platform: 'win32' });
    // winget says yes, and gh stays missing for this terminal.
    w.it.show = async () => 0;
    const result = await create(named, w.it);
    expect(result.ok).toBe(false);
    expect(w.text()).toContain('Close this terminal, open a new one, and run the same command again.');
  });

  test('a tool that installed where this terminal can’t see it is looked for in its own folder, and the run carries on', async () => {
    const w = world({ answers: ['y', '', ''], platform: 'win32' });
    // gh isn't on the machine until winget puts it there, and stays unseen until this run looks in winget's folder.
    let installed = false;
    let found = false;
    let looked = 0;
    const run = w.it.run;
    w.it.run = async (command, args, cwd) => (command === 'gh' && !found ? { code: null, out: '' } : run(command, args, cwd));
    w.it.show = async () => {
      installed = true;
      return 0;
    };
    w.it.look = (tool) => {
      looked += 1;
      expect(tool).toBe('gh');
      found = installed;
      return installed;
    };
    await create(named, w.it);
    // Once before it offers to install, and once after.
    expect(looked).toBe(2);
    expect(w.text()).toContain('gh is installed');
    expect(w.text()).not.toContain('open a new one');
  });

  test('a tool already on the machine that this terminal can’t see is found, and nothing is installed', async () => {
    const w = world({ answers: ['', ''], platform: 'win32' });
    let found = false;
    let shown = 0;
    const run = w.it.run;
    w.it.run = async (command, args, cwd) => (command === 'gh' && !found ? { code: null, out: '' } : run(command, args, cwd));
    w.it.show = async () => {
      shown += 1;
      return 0;
    };
    w.it.look = () => (found = true);
    await create(named, w.it);
    expect(shown).toBe(0);
    expect(w.text()).toContain('gh, GitHub’s command-line tool');
    expect(w.text()).not.toContain('gh isn’t installed');
  });

  test('an installer that says no when the tool is already there doesn’t stop the run', async () => {
    const w = world({ answers: ['y', '', ''], platform: 'win32' });
    // winget ends with an error when there is nothing newer to install. The first look misses, as on a machine
    // whose folders this run doesn't know, and the tool answers after the install.
    let tried = false;
    const run = w.it.run;
    w.it.run = async (command, args, cwd) => (command === 'gh' && !tried ? { code: null, out: '' } : run(command, args, cwd));
    w.it.show = async () => {
      tried = true;
      return 1;
    };
    w.it.look = () => false;
    await create(named, w.it);
    expect(w.text()).toContain('gh is installed');
    expect(w.text()).not.toContain('didn’t install');
  });

  test('where the Windows installers put a tool, from the machine’s own folders', () => {
    const env = { ProgramFiles: 'C:\\Program Files', ProgramW6432: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\ada\\AppData\\Local' };
    expect(windowsHomes('gh', env)).toEqual(['C:\\Program Files\\GitHub CLI', 'C:\\Program Files (x86)\\GitHub CLI', 'C:\\Users\\ada\\AppData\\Local\\Programs\\GitHub CLI']);
    expect(windowsHomes('git', env)[0]).toBe('C:\\Program Files\\Git\\cmd');
    expect(windowsHomes('gh', {})).toEqual([]);
  });

  test('no standard installer on the machine: the link, and nothing is run', async () => {
    const w = world({ missing: ['gh', 'brew'] });
    const result = await create(named, w.it);
    expect(result.ok).toBe(false);
    expect(w.text()).toContain('fix: Install it from https://cli.github.com');
    expect(w.asked).toEqual([]);
  });

  test('saying no to an install stops it, with the link', async () => {
    const w = world({ missing: ['git'], answers: ['n'] });
    const result = await create(named, w.it);
    expect(result.ok).toBe(false);
    expect(w.ran).not.toContain('brew install git');
    expect(w.text()).toContain('https://git-scm.com/downloads');
  });

  test('not signed in to GitHub: it offers the sign-in, with the workflow scope', async () => {
    const w = world({ signedIn: false, answers: ['', '', ''] });
    const result = await create(named, w.it);
    expect(result.ok).toBe(true);
    expect(w.ran).toContain('gh auth login --web --git-protocol https --scopes workflow');
  });

  test('signed in without the workflow scope: it asks GitHub for it before the first push', async () => {
    const w = world({ scopes: "'gist', 'read:org', 'repo'", answers: ['', ''] });
    const result = await create(named, w.it);
    expect(result.ok).toBe(true);
    expect(w.ran.indexOf('gh auth refresh --scopes workflow')).toBeLessThan(w.ran.findIndex((line) => line.startsWith('gh repo create')));
  });

  test('--yes asks nothing, takes the defaults, and opens no browser', async () => {
    const w = world();
    const result = await create({ name: 'my-bakery', yes: true }, w.it);
    expect(result.ok).toBe(true);
    expect(w.asked).toEqual([]);
    expect(w.ran).toContain('gh repo create my-bakery --public --source . --remote origin --push');
    expect(w.ran).toContain('npx carapace harden');
    expect(w.opened).toEqual([]);
    expect(w.text()).toContain(cloudflarePage);
  });

  test('--yes installs nothing and signs in to nothing: it says the command instead', async () => {
    const missing = world({ missing: ['gh'] });
    expect((await create({ name: 'my-bakery', yes: true }, missing.it)).ok).toBe(false);
    expect(missing.text()).toContain('fix: Install it with: brew install gh');
    expect(missing.ran).not.toContain('brew install gh');

    const out = world({ signedIn: false });
    expect((await create({ name: 'my-bakery', yes: true }, out.it)).ok).toBe(false);
    expect(out.text()).toContain('fix: Run gh auth login --web --git-protocol https --scopes workflow, then run this again.');
  });

  test('--yes with no name stops and says how to give one', async () => {
    const w = world();
    expect((await create({ yes: true }, w.it)).ok).toBe(false);
    expect(w.text()).toContain('npm create carapace my-site -- --yes');
  });

  test('GitHub refusing the repository stops it, and says what it said', async () => {
    const w = world({ answers: ['', ''], fails: ['gh repo create'] });
    const result = await create(named, w.it);
    expect(result).toEqual({ ok: false, folder: path.join(w.cwd, 'my-bakery') });
    expect(w.text()).toContain('GitHub didn’t make the repository: gh said no');
    expect(w.ran.some((line) => line.startsWith('npx carapace'))).toBe(false);
  });

  test('the rules not finishing is said plainly, and the rest still happens', async () => {
    const w = world({ answers: ['', ''], fails: ['npx carapace harden'] });
    const result = await create(named, w.it);
    expect(result.ok).toBe(false);
    expect(result.repo).toBe('someone/my-bakery');
    expect(w.text()).toContain('Protection is not all on yet.');
    expect(w.text()).toContain('run: npx carapace harden');
    expect(w.opened).toEqual([cloudflarePage]);
  });
});
