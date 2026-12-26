import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { create, type Options, type Ran, type World } from './create.js';

const usage = `npm create carapace [name] [-- --yes] [--public | --private] [--no-guard]

  Makes a Carapace website: a folder with the site in it, its repository on
  GitHub with the rules on, and Cloudflare open at the page that puts it live.

  It asks for anything it needs. It uses git and GitHub's gh with your own
  sign-in, and offers to install either one that is missing.

  name          The site's name: lowercase letters, numbers and dashes.
  --public      A public repository. GitHub's rules are free on one.
  --private     A private repository. The rules need a paid GitHub plan.
  --no-guard    Don't add the Carapace Guard app.
  --yes         Ask nothing and take every default. For an agent or a script:
                it installs nothing and signs in to nothing, and says what is
                missing instead.
`;

// On Windows, npm and npx are scripts, which only a shell can start. git and gh are programs, and
// are started directly so that an argument with a space in it stays one argument.
const shell = (command: string): boolean => process.platform === 'win32' && (command === 'npm' || command === 'npx');

const run = (command: string, args: string[], cwd?: string): Promise<Ran> =>
  new Promise((done) => {
    let out = '';
    const child = spawn(command, args, { cwd, shell: shell(command), stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('error', () => done({ code: null, out }));
    child.on('close', (code) => done({ code: code ?? 1, out }));
  });

const show = (command: string, args: string[], cwd?: string): Promise<number | null> =>
  new Promise((done) => {
    const child = spawn(command, args, { cwd, shell: shell(command), stdio: 'inherit' });
    child.on('error', () => done(null));
    child.on('close', (code) => done(code ?? 1));
  });

function open(url: string): void {
  const [command, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // The address is on the screen as well.
  }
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
  const lines = options.yes ? undefined : createInterface({ input: process.stdin, output: process.stdout });
  const world: World = {
    run,
    show: async (command, commandArgs, cwd) => {
      // A program that asks its own questions needs the keyboard to itself.
      lines?.pause();
      const code = await show(command, commandArgs, cwd);
      lines?.resume();
      return code;
    },
    say: (line) => void process.stdout.write(`${line}\n`),
    ask: async (question) => (lines ? (await lines.question(question)).trim() : ''),
    open,
    platform: process.platform,
    node: process.versions.node,
    template: path.join(import.meta.dirname, '..', 'template'),
    cwd: process.cwd(),
  };
  try {
    const result = await create(options, world);
    return result.ok ? 0 : 1;
  } finally {
    lines?.close();
  }
}

process.exitCode = await main(process.argv.slice(2));
