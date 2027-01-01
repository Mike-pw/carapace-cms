import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { keepList, readRedirects } from './addresses.js';
import { listingChanges } from './check/listing.js';
import { formChanges, formsIn } from './forms.js';
import { listChanges, listsIn, type Lists } from './lists.js';
import { templateChanges } from './template.js';
import { builtPages, reportBuilt, type BuiltResult } from './check/html.js';
import { check, formattedFiles, report, withoutRepeats } from './check/index.js';
import { codeTools, reachLines as codeReachLines, scanned } from './check/code.js';
import { browse, browserLine, browserTime, hiddenSince } from './browser.js';
import { firstLines } from './first-lines.js';
import { touchesPackages } from './packages.js';
import { ci } from './ci.js';
import { needsTidying } from './check/builtin.js';
import { compareBuilt, comparisonLines, comparisonReport, isStarter, searchLosses, type Comparison } from './compare.js';
import { formatPage } from './format.js';
import { harden } from './harden.js';
import { loadSettings } from './load-settings.js';
import { checkResultVariable } from './settings.js';
import { unprotectedMain, unprotectedLines } from './protection.js';
import { axeInstalled, axeLines, type AxeResult } from './axe.js';
import { serviceChanges, servicesIn } from './services.js';
import { changedFiles, statement } from './statement.js';
import { afterEdit, changedAgainstMain, levelLines } from './told.js';
import { updateLine } from './update-line.js';

const usage = `carapace check [--json] [--no-build] [--no-browser] [--no-update-line]
               [--root <folder>] [--against <branch>]
               [--changed <file> --statement <file> --search <file>]
               [--main <folder>] [--packages-read <n>] [--axe <folder>]

  Checks every page in content/ against the block registry, the metadata
  fields and the site's settings (carapace.settings.json). When the
  content has no errors, it builds the site into a temporary folder and
  checks every built page against the allow-list. Every problem is
  printed with where it is and its fix.

  --json           Print the result as JSON.
  --no-build       Check the content only, for a quick look. It proves less,
                   so CI and agents run the command without it.
  --root <folder>  The site's root. The default is the current folder.
  --changed <file>    For CI. A list of the files a pull request changes,
                      one path on each line.
  --statement <file>  For CI. Where to write the statement: what the change
                      touches outside content, and what the checks found.
                      It needs --changed.
  --search <file>     For CI. Where to write what search engines can lose
                      by the change, for the guard.

  --main <folder>     For CI. The folder main is checked out in. With it,
                      check writes nothing into the site.

  --packages-read <n> For CI. Says the packages were read before the install
                      and how many are new, for the statement's first lines.

  --no-browser        Doesn't open the built pages in a browser. Without it,
                      every built page is opened in a Chrome, a Chromium
                      or an Edge found on this machine, at a phone's width
                      and a computer's, in light and in dark. A page with
                      a script is opened with scripts off too.

  --against <branch>  Builds that branch too, from git, and says which built
                      pages this change makes come out differently, what
                      changed in each, and what search engines will find
                      differently. Run it with main before a pull request
                      for anything outside content/. It never fails the check.

  --axe <folder>      For CI. A folder with axe-core and jsdom installed.
                      With it, axe-core looks at the built pages too, and
                      what it finds is in the statement. It never fails
                      the check.

  --no-update-line    Don't ask npm whether a newer Carapace is out.
                      Setting CARAPACE_NO_UPDATE_LINE does the same, and
                      CARAPACE_NO_BROWSER is --no-browser.

  check keeps content/addresses.txt, the list of every address the site
  has had. It adds the addresses of new pages, and it fails when one in
  the list stops answering: the fix is a line in content/redirects.json.

  When the site's folder is a git repository, check also lists the files
  this branch changes that Carapace Guard would hold for the owner or
  refuse, with where each change belongs. These lines never fail the run.

  In GitHub Actions, check also warns when the repository's main branch
  has no rule that asks for a pull request or a passing check. The warning
  never fails the run.

carapace ci --change <folder>

  For the check job in GitHub Actions, and nowhere else. It is the whole
  job in one command: it lists the files the pull request changes,
  installs the change's packages with install scripts off, runs carapace
  check on it, and writes the statement on the pull request. The workflow
  runs it from the main branch's copy of the package.

  --change <folder>  Where the pull request is checked out.

carapace after-edit

  For the hook an agent's tool runs after it edits a file. It reads the
  tool's input as JSON, and answers at once: a file Carapace Guard would
  refuse, a key that must not be committed, or a problem in a page.

carapace format [--root <folder>]

  Rewrites every page in content/ in canonical Markdoc form, so a later
  change shows only the lines it changed. A page is left alone when
  formatting would change what it says, or when Markdoc can't read it, and
  the command says why, with a fix.

  --root <folder>  The site's root. The default is the current folder.

carapace harden [--no-guard | --guard [--app-id <id>]] [--repo <owner/name>]
                [--root <folder>]

  Turns on the rules that protect the site's main branch on GitHub, with
  your own gh sign-in. Run it yourself: an agent on the web can't change a
  repository's rules. Running it again changes nothing.

  With no option it turns on two rules. Every change arrives as a pull
  request, its check has to pass, and the branch can't be rewritten or
  deleted. And the Carapace Guard app's check is required: a change to
  anything but content waits until you sign in and approve it, and nobody
  can merge round it. If the app isn't installed yet, the command opens
  its install page and carries on when you have clicked Install.

  A site with no .github/workflows/check.yml gets the file written first,
  with the commands that push it, and no rule is changed until it is there.

  --no-guard       The first rule only. It stops a mistake.
  --guard          The guard's rule only.
  --app-id <id>    For your own copy of the guard: its app id.
  --repo <owner/name>  The repository. The default is this folder's.
  --root <folder>  The site's root. The default is the current folder.
`;

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** `carapace format`: every page in content/, rewritten where it is safe. */
function format(root: string): number {
  const changed: string[] = [];
  const left: string[] = [];
  const files = formattedFiles(root, 'carapace format');
  for (const file of files) {
    const result = formatPage(readFileSync(path.join(root, file), 'utf8'));
    if (result.status === 'changed') {
      writeFileSync(path.join(root, file), result.text);
      changed.push(`${file}  formatted`);
    } else if (result.status === 'refused') {
      left.push(`${file}:${result.line}  left alone  ${result.message}`, `  fix: ${result.fix}`, '');
    } else if (result.status === 'unreadable') {
      left.push(
        `${file}:${result.line}  left alone  Markdoc can't read the page.`,
        '  fix: Run carapace check, which names each error, fix them, then run carapace format.',
        '',
      );
    }
  }
  const leftAlone = left.length / 3;
  const lines = [...changed, ...(changed.length > 0 && left.length > 0 ? [''] : []), ...left];
  lines.push(
    changed.length + leftAlone === 0
      ? `All ${count(files.length, 'page')} already formatted.`
      : `${count(changed.length, 'page')} formatted${leftAlone ? `, ${leftAlone} left alone` : ''}. ${count(files.length, 'page')} read.`,
  );
  process.stdout.write(`${lines.join('\n')}\n`);
  return leftAlone > 0 ? 1 : 0;
}

/** The last lines of what a failed build printed, which is where Astro puts the error. */
const tail = (output: string): string => output.trim().split('\n').slice(-30).join('\n');

/**
 * A folder for the trial build, on the same disk as the site. Astro moves built files into
 * the output folder by renaming them, and a rename can't cross disks. With the site on D: and
 * the system's temporary folder on C:, the build stopped with EXDEV (found on Windows in CI,
 * 2026-12-27), and a Linux machine whose /tmp is a disk of its own is the same case.
 * `node_modules` is the one folder every site has that git ignores and nothing watches.
 */
function workFolder(root: string): string {
  const modules = path.join(root, 'node_modules');
  if (existsSync(modules)) {
    try {
      const cache = path.join(modules, '.cache');
      mkdirSync(cache, { recursive: true });
      return mkdtempSync(path.join(cache, 'carapace-check-'));
    } catch {
      // A folder that can't be written to: the system's own is the next best.
    }
  }
  return mkdtempSync(path.join(tmpdir(), 'carapace-check-'));
}

/** The longest the second opinion may take, in milliseconds. It stops starting pages after one minute, so this is only reached by a page it can't finish. */
const axeTimeLimit = 180_000;

/** axe-core's opinion of the built pages, as lines for the statement. It never fails the check, whatever happens to it. */
async function secondOpinion(dist: string, folder: string): Promise<string[]> {
  if (!axeInstalled(folder)) return axeLines({ failure: 'It couldn’t be installed. Running the job again usually fixes that.' });
  try {
    // A program of its own, with a time limit: a page axe-core never finishes ends that program, and the check goes on.
    const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('./axe-run.js', import.meta.url)), dist, folder], { timeout: axeTimeLimit, maxBuffer: 16 * 1024 * 1024 });
    return axeLines(JSON.parse(stdout) as AxeResult);
  } catch (error) {
    return axeLines({ failure: (error as { killed?: boolean }).killed ? `It took more than ${axeTimeLimit / 60_000} minutes, so it was stopped.` : 'It stopped before it had looked at the built pages.' });
  }
}

/** Astro's own command in a site's folder. It doesn't export its bin, so it is found next to its package.json. */
function astroIn(root: string): string | undefined {
  try {
    return path.join(path.dirname(createRequire(path.join(root, 'package.json')).resolve('astro/package.json')), 'bin/astro.mjs');
  } catch {
    return undefined;
  }
}

/** A new folder for the main branch's files, inside the site's `.astro`. The system's own when that can't be written. */
function mainFolder(root: string): string {
  try {
    const under = path.join(root, '.astro');
    mkdirSync(under, { recursive: true });
    return mkdtempSync(path.join(under, 'carapace-main-'));
  } catch {
    return mkdtempSync(path.join(tmpdir(), 'carapace-main-'));
  }
}

/**
 * The main branch's files in a folder of their own, from git. The folder sits inside the site, so the
 * site's installed packages are found from it the way any package is, by looking in the folders above.
 * A link to them from a folder elsewhere broke the build when the two shared no folder (third review, 2026-12-30).
 * Nothing is written into git. Undefined when git can't give them.
 */
async function mainFromGit(root: string, ref: string, into: string): Promise<string | undefined> {
  const run = promisify(execFile);
  try {
    mkdirSync(into, { recursive: true });
    const tar = `${into}.tar`;
    // From the site's own folder, so a site inside a bigger repository gets only its own files.
    // The branch as the remote has it, when there is one: a local copy of main is often behind.
    let from = ref;
    if (!ref.includes('/')) {
      try {
        await run('git', ['rev-parse', '--verify', '--quiet', `origin/${ref}`], { cwd: root });
        from = `origin/${ref}`;
      } catch {
        // No such branch at the remote. The local one is asked for.
      }
    }
    await run('git', ['archive', '--format=tar', '-o', tar, from, '.'], { cwd: root });
    await run('tar', ['-xf', tar, '-C', into]);
    rmSync(tar, { force: true });
    // Only when the folder had to be made elsewhere: there the packages are not above it.
    if (path.relative(root, into).startsWith('..')) symlinkSync(path.join(root, 'node_modules'), path.join(into, 'node_modules'), 'junction');
    return into;
  } catch {
    return undefined;
  }
}

/** What to compare the change's built site with: a folder that holds main (`carapace ci`), or a branch to take from git (`--against`). */
export type Against = { folder: string } | { ref: string };

/** Builds main as the check builds the change, and compares the two built sites. A line of words when it couldn't. */
async function compared(root: string, against: Against, work: string): Promise<Comparison | string> {
  // Outside node_modules: a build treats source under it as a package's. Inside `.astro`, which Astro makes and every site's .gitignore names.
  const scratch = 'ref' in against ? mainFolder(root) : undefined;
  try {
    const main = 'folder' in against ? against.folder : await mainFromGit(root, against.ref, path.join(scratch ?? work, 'site'));
    if (main === undefined) return `git has no branch named '${'ref' in against ? against.ref : ''}' to compare with, so the built pages weren’t compared.`;
    const astro = astroIn(main);
    if (astro === undefined) return 'The main branch has no Astro installed, so the built pages weren’t compared.';
    const out = path.join(work, 'main-dist');
    try {
      await promisify(execFile)(process.execPath, [astro, 'build', '--root', main, '--outDir', out], {
        cwd: main,
        env: { ...process.env, [checkResultVariable]: path.join(work, 'main-result.json') },
        maxBuffer: 64 * 1024 * 1024,
      });
    } catch (error) {
      // The build's own last words, so the reason isn't a guess: most often main is at an older Carapace than the packages installed here.
      // The line that names the error, and not the last one, which is where in Astro it happened.
      const lines = String((error as { stderr?: unknown }).stderr ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
      const said = (lines.find((line) => line.includes('[ERROR]')) ?? [...lines].reverse().find((line) => !line.startsWith('at ')) ?? lines.at(-1))?.replace(/\u001b\[[0-9;]*m/g, '').slice(0, 300);
      return `The main branch didn’t build, so the built pages weren’t compared.${said ? ` Its build said: ${said}` : ''}`;
    }
    const redirects = new Map(readRedirects(root).redirects.flatMap(({ from, to }) => (to === undefined ? [] : [[from, to] as const, [from.replace(/\/$/, ''), to] as const])));
    const found = compareBuilt(out, path.join(work, 'dist'), redirects);
    return isStarter(main) ? { ...found, starter: true } : found;
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * Builds the site into a temporary folder, the way `astro build` does, and
 * returns what the check on the built HTML found. The integration does the
 * checking: it writes its result to a file here, in place of stopping the build.
 */
async function checkBuild(root: string, axeFolder?: string, against?: Against, browser = true): Promise<{ built: BuiltResult; axe?: string[]; compared?: Comparison | string; browser?: string } | { failure: string }> {
  const astro = astroIn(root);
  if (astro === undefined) {
    return {
      failure:
        `carapace check couldn't find Astro in ${root}, so the built pages weren't checked. ` +
        `Install the site's packages, or pass --no-build to check the content only.`,
    };
  }

  const work = workFolder(root);
  const resultFile = path.join(work, 'result.json');
  try {
    const { stdout, stderr } = await promisify(execFile)(
      process.execPath,
      [astro, 'build', '--root', root, '--outDir', path.join(work, 'dist')],
      // In the site's own folder, as `astro build` is run there. Astro writes part of a build
      // from the working folder, so from anywhere else a page can lose a package it imports.
      { cwd: root, env: { ...process.env, [checkResultVariable]: resultFile }, maxBuffer: 64 * 1024 * 1024 },
    );
    if (!existsSync(resultFile)) {
      return {
        failure:
          `The site built, but Carapace wasn't part of the build, so the built pages weren't checked. ` +
          `Add carapace() to integrations in astro.config.mjs.\n\n${tail(stdout + stderr)}`,
      };
    }
    const built = JSON.parse(readFileSync(resultFile, 'utf8')) as BuiltResult;
    // Every built page, opened in a real browser. Four of its findings are errors and the rest are warnings. With no browser on the machine it says so in one line and the check goes on.
    const dist = path.join(work, 'dist');
    const legacy = new Set(built.legacy);
    const opened = browser ? await browse(dist, builtPages(dist).filter((file) => !legacy.has(`/${file.replace(/(^|\/)index\.html$/, '$1')}`))).catch(() => undefined) : undefined;
    if (opened) built.problems.push(...opened.problems);
    const axe = axeFolder === undefined ? undefined : await secondOpinion(path.join(work, 'dist'), axeFolder);
    const pagesCompared = against === undefined ? undefined : await compared(root, against, work);
    // The main branch's pages are opened too, where it built, to see whether a page shows less than it did.
    // Only the pages both have, and for half the time: this look is for one finding.
    const mainDist = path.join(work, 'main-dist');
    if (opened?.shown && pagesCompared !== undefined && typeof pagesCompared !== 'string' && existsSync(mainDist)) {
      const both = builtPages(mainDist).filter((file) => opened.shown?.[file] !== undefined);
      const before = await browse(mainDist, both, { time: browserTime / 2 }).catch(() => undefined);
      const hidden = before?.shown ? hiddenSince(opened.shown, before.shown) : [];
      built.problems.push(...hidden);
      // The line at the end counts these too: they were found in the browser.
      opened.problems.push(...hidden);
    }
    const browserSaid = opened ? browserLine(opened) : undefined;
    // All of these read the built pages, which are gone when this function ends.
    return {
      built,
      ...(browserSaid ? { browser: browserSaid } : {}),
      ...(axe === undefined ? {} : { axe }),
      ...(pagesCompared === undefined ? {} : { compared: pagesCompared }),
    };
  } catch (error) {
    const { stdout = '', stderr = '', message = '' } = error as { stdout?: string; stderr?: string; message?: string };
    return { failure: `The build failed, so the built pages weren't checked.\n\n${tail(stdout + stderr) || message}` };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** Opens an address in the person's own browser. If that fails, the address is already on the screen. */
function openInBrowser(url: string): void {
  const [command, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // Nothing to open it with.
  }
}

async function main(args: string[]): Promise<number> {
  const [command, ...rest] = args;
  if (command === undefined || command === '--help' || command === '-h') {
    process.stdout.write(usage);
    return command === undefined ? 1 : 0;
  }
  if (command === 'format') {
    let root = process.cwd();
    for (let index = 0; index < rest.length; index++) {
      const arg = rest[index];
      if (arg === '--root' && rest[index + 1]) root = path.resolve(rest[++index] ?? '');
      else {
        process.stderr.write(`carapace format takes no option '${arg}'.\n\n${usage}`);
        return 1;
      }
    }
    try {
      return format(root);
    } catch (error) {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      return 1;
    }
  }
  if (command === 'ci') {
    if (rest.length !== 2 || rest[0] !== '--change' || !rest[1]) {
      process.stderr.write(`carapace ci takes one option, --change <folder>.\n\n${usage}`);
      return 1;
    }
    return ci({ change: path.resolve(rest[1]) });
  }
  if (command === 'harden') {
    let root = process.cwd();
    let guard: boolean | undefined;
    let repo: string | undefined;
    let appId: number | undefined;
    for (let index = 0; index < rest.length; index++) {
      const arg = rest[index];
      if ((arg === '--guard' || arg === '--no-guard') && guard === undefined) guard = arg === '--guard';
      else if (arg === '--root' && rest[index + 1]) root = path.resolve(rest[++index] ?? '');
      else if (arg === '--repo' && /^[\w.-]+\/[\w.-]+$/.test(rest[index + 1] ?? '')) repo = rest[++index];
      else if (arg === '--app-id' && /^[1-9]\d*$/.test(rest[index + 1] ?? '')) appId = Number(rest[++index]);
      else {
        process.stderr.write(`carapace harden takes no option '${arg}', or its value is missing or not in the right form.\n\n${usage}`);
        return 1;
      }
    }
    if (appId !== undefined && guard === false) {
      process.stderr.write(`carapace harden takes --app-id only when the guard's rule is being turned on.\n\n${usage}`);
      return 1;
    }
    // Only a person at a terminal is waited for. An agent or a script gets the link and an exit code.
    const installer = process.stdin.isTTY && process.stdout.isTTY ? { open: openInBrowser, sleep: (ms: number) => new Promise<void>((done) => setTimeout(done, ms)), say: (line: string) => void process.stdout.write(`${line}\n`) } : undefined;
    const result = await harden({ root, ...(guard === undefined ? {} : { guard }), ...(repo ? { repo } : {}), ...(appId ? { appId } : {}), ...(installer ? { installer } : {}) });
    (result.ok ? process.stdout : process.stderr).write(`${result.lines.join('\n')}\n`);
    if (result.also?.length) process.stdout.write(`\n${result.also.join('\n')}\n`);
    return result.ok ? 0 : 1;
  }
  if (command === 'after-edit') {
    const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
    let input: { file_path?: unknown; command?: unknown; old_string?: unknown; new_string?: unknown } = {};
    try {
      input = ((JSON.parse(readFileSync(0, 'utf8')) as { tool_input?: typeof input }).tool_input ?? {}) as typeof input;
    } catch {
      // No input to read: nothing to check.
      return 0;
    }
    const { lines, content } = afterEdit(root, input);
    if (content) {
      try {
        const result = check(root, await loadSettings(root));
        if (result.problems.some(({ level }) => level === 'error')) lines.push(report(result).trimEnd(), '', 'Fix these before you write another page. Then run: npm run check');
      } catch (error) {
        lines.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (lines.length === 0) return 0;
    process.stderr.write(`${lines.join('\n').trimEnd()}\n`);
    // Exit code 2 is how a hook hands its message to the agent.
    return 2;
  }
  if (command !== 'check') {
    process.stderr.write(`carapace has no command '${command}'.\n\n${usage}`);
    return 1;
  }

  let json = false;
  let build = true;
  let update = !process.env.CARAPACE_NO_UPDATE_LINE;
  let root = process.cwd();
  let changedFile: string | undefined;
  let statementFile: string | undefined;
  let searchFile: string | undefined;
  // The folder main is checked out in. Given by carapace ci, where the check judges a change and writes nothing into it.
  let mainFolder: string | undefined;
  // The folder axe-core is installed in. Given by carapace ci, on a change to what draws every page.
  let axeFolder: string | undefined;
  // The branch to compare the built site with, from git. For the agent, before it pushes.
  let againstRef: string | undefined;
  // Whether the built pages are opened in a browser, when one is found.
  let browser = !process.env.CARAPACE_NO_BROWSER;
  // How many new packages carapace ci read before the install. Given only when the change touches the packages.
  let packagesRead: number | undefined;
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    if (arg === '--json') json = true;
    else if (arg === '--changed' && rest[index + 1]) changedFile = path.resolve(rest[++index] ?? '');
    else if (arg === '--statement' && rest[index + 1]) statementFile = path.resolve(rest[++index] ?? '');
    else if (arg === '--search' && rest[index + 1]) searchFile = path.resolve(rest[++index] ?? '');
    else if (arg === '--main' && rest[index + 1]) mainFolder = path.resolve(rest[++index] ?? '');
    else if (arg === '--packages-read' && /^\d+$/.test(rest[index + 1] ?? '')) packagesRead = Number(rest[++index]);
    else if (arg === '--axe' && rest[index + 1]) axeFolder = path.resolve(rest[++index] ?? '');
    else if (arg === '--against' && rest[index + 1]) againstRef = rest[++index] ?? '';
    else if (arg === '--no-build') build = false;
    else if (arg === '--no-browser') browser = false;
    else if (arg === '--no-update-line') update = false;
    else if (arg === '--root' && rest[index + 1]) root = path.resolve(rest[++index] ?? '');
    else {
      process.stderr.write(`carapace check takes no option '${arg}'.\n\n${usage}`);
      return 1;
    }
  }

  if ((changedFile === undefined) !== (statementFile === undefined)) {
    process.stderr.write(`carapace check takes --changed and --statement together.\n\n${usage}`);
    return 1;
  }
  let changed: string[] = [];
  if (changedFile) {
    try {
      changed = changedFiles(readFileSync(changedFile, 'utf8'));
    } catch {
      process.stderr.write(`carapace check couldn't read the list of changed files at ${changedFile}.\n`);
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
  const contentErrors = result.problems.filter(({ level }) => level === 'error').length;
  const warnings = result.problems.length - contentErrors;

  // The build stops on a content error too, so there are no built pages to check until the content is right.
  const against: Against | undefined = againstRef !== undefined ? { ref: againstRef } : mainFolder !== undefined ? { folder: mainFolder } : undefined;
  // A page that only needs tidying builds as it is, so the built pages are still checked (third review, 2026-12-30).
  const stops = result.problems.filter(({ level, message }) => level === 'error' && message !== needsTidying).length;
  const second = build && stops === 0 ? await checkBuild(root, axeFolder, against, browser) : undefined;
  // A plugin's check runs both times. What it said about the content isn't said again.
  const built = second && 'built' in second ? withoutRepeats(second.built, result.problems) : undefined;
  // The address list. By hand the check keeps it up to date. In CI it only reads it, and a change that left it behind fails.
  // The tests run the command on fixtures in this repository, which it must not write into.
  const list = built && (mainFolder !== undefined || !process.env.CARAPACE_NO_ADDRESS_LIST) ? keepList(root, built, mainFolder) : undefined;
  if (built && list) built.problems.push(...list.problems);
  // Against main only: a page that was listed by search engines and no longer is, and a change of the site's address.
  const listing = built && mainFolder !== undefined ? listingChanges(root, mainFolder) : undefined;
  if (built && listing) built.problems.push(...listing.problems);
  const failure = second && 'failure' in second ? second.failure : undefined;
  const axe = second && 'built' in second && second.axe?.length ? second.axe : undefined;
  // Which built pages came out differently from main's. Help for whoever looks at the change, and never a reason to fail.
  const pagesCompared = second && 'built' in second ? second.compared : undefined;
  const builtErrors = built?.problems.filter(({ level }) => level === 'error').length ?? 0;
  const errors = contentErrors + builtErrors;
  const allWarnings = warnings + (built?.problems.length ?? 0) - builtErrors;

  // In CI only, and never a reason to fail: it is about the repository, not this change.
  const unprotected = await unprotectedMain();

  if (json) {
    process.stdout.write(
      `${JSON.stringify({ pages: result.pages, errors, warnings: allWarnings, problems: result.problems, built: built ?? null, ...(failure ? { failure } : {}), ...(axe ? { axe } : {}), ...(typeof pagesCompared === 'object' ? { compared: pagesCompared, search: searchLosses(pagesCompared) } : {}), ...(unprotected ? { unprotected } : {}) }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(report(result));
    if (built) process.stdout.write(`\n${reportBuilt(built)}`);
    else if (build && stops > 0) process.stdout.write(`\nThe built pages are checked once the content has no errors. Broken links, pages opened in a browser and what changed against main come then, so expect a second round.\n`);
    if (failure) process.stderr.write(`\n${failure}\n`);
    if (list?.said) process.stdout.write(`\n${list.said}\n`);
    if (listing?.said) process.stdout.write(`\n${listing.said}\n`);
    if (second && 'browser' in second && second.browser) process.stdout.write(`\n${second.browser}\n`);
    if (axe) process.stdout.write(`\n${axe.join('\n')}\n`);
    // The long form is for the agent that asked for it. In CI the short form goes on the statement.
    if (againstRef !== undefined && pagesCompared !== undefined) process.stdout.write(`\n${typeof pagesCompared === 'string' ? pagesCompared : comparisonReport(pagesCompared).join('\n')}\n`);
    else if (againstRef !== undefined && !failure) process.stdout.write('\nThe built pages are compared with the main branch once the content has no errors.\n');
    if (unprotected) process.stdout.write(`\n${unprotectedLines(unprotected).join('\n')}\n`);
    // Help for the agent that made the change, before it pushes. Never a reason to fail.
    const touches = levelLines(changedFile ? changed : changedAgainstMain(root));
    if (touches.length > 0) process.stdout.write(`\n${touches.join('\n')}\n`);
    // A warning is not a pass: nothing told a hurried agent which ones matter (third review, 2026-12-30).
    if (errors === 0 && allWarnings > 0) process.stdout.write(`\nA warning doesn’t stop the change, and each one is still yours. Fix it, or tell the person which you left and why.\n`);
    const newer = update ? await updateLine() : null;
    if (newer) process.stdout.write(`\n${newer}\n`);
  }
  // For `carapace ci`, which tells the guard: codes only, and `not-compared` when the two builds couldn't be set side by side.
  if (searchFile) writeFileSync(searchFile, JSON.stringify(typeof pagesCompared === 'object' ? searchLosses(pagesCompared) : ['not-compared']));
  if (statementFile) {
    const line = ({ file, line: at, message }: { file: string; line: number; message: string }): string => `${file}:${at}  ${message}`;
    const all = [...result.problems, ...(built?.problems ?? [])];
    const tools = codeTools(root);
    const reach = codeReachLines(root, changed, tools);
    const settingsLines = mainFolder !== undefined ? { forms: formChanges(formsIn(mainFolder), formsIn(root)), services: serviceChanges(servicesIn(mainFolder), servicesIn(root)) } : undefined;
    writeFileSync(
      statementFile,
      statement({
        changed,
        first: firstLines({
          problems: all,
          builtRead: built !== undefined,
          ...(settingsLines ? { settingsLines: settingsLines.forms.length + settingsLines.services.length } : {}),
          packages: !touchesPackages(changed) ? 'same' : packagesRead ?? 'unread',
          code: { changed: changed.filter(scanned).length, named: reach.length, read: tools !== undefined },
          ...(typeof pagesCompared === 'object' ? { gone: pagesCompared.gone.length } : {}),
        }),
        pages: result.pages,
        errors,
        warnings: allWarnings,
        problems: all.filter(({ level }) => level === 'error').map(line),
        ...(failure ? { failure: failure.split('\n')[0] ?? failure } : {}),
        ...(typeof pagesCompared === 'object' ? { look: comparisonLines(pagesCompared) } : {}),
        reach,
        // Against main's copy of the settings, when the check was told where main is.
        ...(mainFolder !== undefined && settingsLines ? settingsLines : {}),
        // A template redraws every page of its collection, so it is named with how many.
        lists: [...(mainFolder !== undefined ? listChanges(listsIn(mainFolder), listsIn(root)) : []), ...templateChanges(root, changed, listsIn(root) as unknown as Lists, mainFolder)],
        ...(axe ? { axe } : {}),
        ...(unprotected ? { unprotected } : {}),
      }),
    );
  }
  return errors > 0 || failure ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
