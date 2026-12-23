import path from 'node:path';
import { check, report } from './check/index.js';
import { loadSettings } from './settings.js';

const usage = `carapace check [--json] [--root <folder>]

  Checks every page in content/ against the block registry, the front
  matter schema and the site's settings in its Astro config, and prints
  every problem with its file, line and fix.

  --json           Print the result as JSON.
  --root <folder>  The site's root. The default is the current folder.
`;

async function main(args: string[]): Promise<number> {
  const [command, ...rest] = args;
  if (command === undefined || command === '--help' || command === '-h') {
    process.stdout.write(usage);
    return command === undefined ? 1 : 0;
  }
  if (command !== 'check') {
    process.stderr.write(`carapace has no command '${command}'.\n\n${usage}`);
    return 1;
  }

  let json = false;
  let root = process.cwd();
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    if (arg === '--json') json = true;
    else if (arg === '--root' && rest[index + 1]) root = path.resolve(rest[++index] ?? '');
    else {
      process.stderr.write(`carapace check takes no option '${arg}'.\n\n${usage}`);
      return 1;
    }
  }

  let result;
  try {
    result = check(root, await loadSettings(root));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  const errors = result.problems.filter(({ level }) => level === 'error').length;
  process.stdout.write(
    json
      ? `${JSON.stringify({ pages: result.pages, errors, warnings: result.problems.length - errors, problems: result.problems }, null, 2)}\n`
      : report(result),
  );
  return errors > 0 ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
