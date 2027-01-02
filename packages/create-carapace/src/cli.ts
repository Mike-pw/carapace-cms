import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { create, windowsHomes, type Options, type Paint, type Ran, type World } from './create.js';

const usage = `npm create carapace [name] [-- [--local] [--public | --private] [--no-guard] [--yes]]

  Makes a Carapace website: a folder with the site in it, its repository on
  GitHub with protection on, and Cloudflare open at the page that puts it live.

  It asks for anything it needs. It uses git and GitHub's gh with your own
  sign-in, and offers to install either one that is missing.

  name          The site's name: lowercase letters, numbers and dashes.
  --public      A public repository. GitHub's rules are free on one.
  --private     A private repository. The rules need a paid GitHub plan.
  --no-guard    Don't install Carapace Guard.
  --local       Manual install: the site's folder and nothing else. No GitHub,
                no protection, no hosting. Those are yours to set up.
  --yes         Ask nothing and take every default. For an agent or a script:
                it installs no tools and signs in to nothing, and says what
                is missing instead. The name has no default, so give it:
                npm create carapace my-site -- --yes
`;

// On Windows, npm and npx are scripts, which only a shell can start. git and gh are programs, and
// are started directly so that an argument with a space in it stays one argument.
const shell = (command: string): boolean => process.platform === 'win32' && (command === 'npm' || command === 'npx');

/** A word a shell reads as itself: letters, digits and the few marks a flag, a path or a package's name has. */
const plain = /^[\w@./:=-]+$/;

/**
 * Starts a program. Through a shell it is one line and no list of arguments: Node joins a list
 * without escaping it, and warns that it does (DEP0190). The line is only ever npm or npx with
 * fixed words, and anything else is refused before a shell sees it.
 */
function start(command: string, args: string[], options: SpawnOptions): ChildProcess {
  if (!shell(command)) return spawn(command, args, options);
  if (!args.every((arg) => plain.test(arg))) throw new Error(`An argument of ${command} can't be passed through a shell.`);
  return spawn([command, ...args].join(' '), { ...options, shell: true });
}

const run = (command: string, args: string[], cwd?: string): Promise<Ran> =>
  new Promise((done) => {
    let out = '';
    const child = start(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout?.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr?.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('error', () => done({ code: null, out }));
    child.on('close', (code) => done({ code: code ?? 1, out }));
  });

const show = (command: string, args: string[], cwd?: string): Promise<number | null> =>
  new Promise((done) => {
    const child = start(command, args, { cwd, stdio: 'inherit' });
    child.on('error', () => done(null));
    child.on('close', (code) => done(code ?? 1));
  });

/** Finds a tool that was just installed, in the folder its Windows installer uses, and adds the folder to this run's path. */
function look(tool: 'git' | 'gh'): boolean {
  if (process.platform !== 'win32') return false;
  const home = windowsHomes(tool, process.env).find((folder) => existsSync(path.join(folder, `${tool}.exe`)));
  if (!home) return false;
  process.env.PATH = `${home}${path.delimiter}${process.env.PATH ?? ''}`;
  return true;
}

function open(url: string): void {
  const [command, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // The address is on the screen as well.
  }
}

// Colour is for a person at a terminal, and https://no-color.org is honoured. Windows Terminal, PowerShell and
// cmd on Windows 10 and later all take these codes.
const colour = Boolean(process.stdout.isTTY) && process.env.NO_COLOR === undefined && process.env.TERM !== 'dumb';
const codes: Record<Paint, string> = { title: '1;38;5;209', step: '1;36', done: '32', wrong: '1;31', quiet: '2', copy: '33' };
const paint = (kind: Paint, text: string): string => (colour ? `\u001b[${codes[kind]}m${text}\u001b[0m` : text);

interface Key {
  name?: string;
  ctrl?: boolean;
}

/** A short list, moved through with the arrow keys or a number, and chosen with Enter. */
function pick(question: string, choices: string[]): Promise<number> {
  const { stdin, stdout } = process;
  let at = 0;
  const draw = (again: boolean): void => {
    if (again) stdout.write(`\u001b[${choices.length}A`);
    choices.forEach((choice, index) => stdout.write(`\u001b[2K  ${index === at ? `${paint('step', '❯')} ${paint('step', choice)}` : `  ${choice}`}\n`));
  };
  stdout.write(`  ${paint('title', question)} ${paint('quiet', '(arrow keys, then Enter)')}\n`);
  draw(false);
  return new Promise((chosen) => {
    emitKeypressEvents(stdin);
    stdin.setRawMode(true);
    stdin.resume();
    const end = (): void => {
      stdin.off('keypress', onKey);
      stdin.setRawMode(false);
      stdin.pause();
    };
    const onKey = (typed: string | undefined, key: Key): void => {
      if (key.ctrl && key.name === 'c') {
        end();
        stdout.write('\n');
        process.exit(130);
      }
      const number = Number(typed);
      if (key.name === 'up' || key.name === 'k') at = (at + choices.length - 1) % choices.length;
      else if (key.name === 'down' || key.name === 'j' || key.name === 'tab') at = (at + 1) % choices.length;
      else if (number >= 1 && number <= choices.length) at = number - 1;
      else if (key.name === 'return') {
        end();
        // The list folds down to the one line that was chosen.
        stdout.write(`\u001b[${choices.length + 1}A\u001b[0J  ${paint('done', '✓')} ${choices[at]}\n`);
        chosen(at);
        return;
      } else return;
      draw(true);
    };
    stdin.on('keypress', onKey);
  });
}

/** The clipboard, through the program each system has for it. */
function copy(text: string): Promise<boolean> {
  const ways: [string, string[]][] =
    process.platform === 'darwin' ? [['pbcopy', []]] : process.platform === 'win32' ? [['clip', []]] : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]];
  const attempt = (index: number): Promise<boolean> =>
    new Promise((done) => {
      const way = ways[index];
      if (!way) return done(false);
      const child = spawn(way[0], way[1], { stdio: ['pipe', 'ignore', 'ignore'] });
      child.on('error', () => void attempt(index + 1).then(done));
      child.on('close', (code) => (code === 0 ? done(true) : void attempt(index + 1).then(done)));
      child.stdin.on('error', () => {});
      child.stdin.end(text);
    });
  return attempt(0);
}

async function main(args: string[]): Promise<number> {
  const options: Options = { yes: false };
  for (const arg of args) {
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(usage);
      return 0;
    }
    if (arg === '--yes' || arg === '-y') options.yes = true;
    else if (arg === '--public' || arg === '--private') options.visibility = arg === '--public' ? 'public' : 'private';
    else if (arg === '--no-guard') options.guard = false;
    else if (arg === '--local') options.local = true;
    else if (!arg.startsWith('-') && options.name === undefined) options.name = arg;
    else {
      process.stderr.write(`npm create carapace takes no option '${arg}'.\n\n${usage}`);
      return 1;
    }
  }
  // With nobody to answer, a question would wait for ever.
  if (!options.yes && !(process.stdin.isTTY && process.stdout.isTTY)) {
    process.stderr.write(`npm create carapace asks a few questions, and there is nobody at this terminal to answer.\nfix: Run it yourself in a terminal, or add --yes: npm create carapace my-site -- --yes\n`);
    return 1;
  }
  const world: World = {
    run,
    // A program that asks its own questions gets the keyboard to itself: nothing here is listening between questions.
    show,
    say: (line) => void process.stdout.write(`${line}\n`),
    ask: async (question) => {
      if (options.yes) return '';
      const lines = createInterface({ input: process.stdin, output: process.stdout });
      try {
        // The indent stays outside the colour, so the prompt lines up with the text above it.
        return (await lines.question(question.replace(/^(\s*)(.*)$/, (_all, indent: string, words: string) => indent + paint('title', words)))).trim();
      } catch {
        // Ctrl+C at a question: leave quietly, the way a terminal program is expected to.
        lines.close();
        process.stdout.write('\n');
        process.exit(130);
      } finally {
        lines.close();
      }
    },
    pick,
    paint,
    copy,
    sleep: (ms) => new Promise((wake) => setTimeout(wake, ms)),
    open,
    look,
    platform: process.platform,
    node: process.versions.node,
    template: path.join(import.meta.dirname, '..', 'template'),
    cwd: process.cwd(),
  };
  const result = await create(options, world);
  return result.ok ? 0 : 1;
}

process.exitCode = await main(process.argv.slice(2));
