import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

/**
 * `carapace harden`: turns on the rules that protect a site's main branch on
 * GitHub. It runs as the person, through their own `gh` sign-in, because
 * nothing else can: a file in the repository changes no setting, an agent on
 * the web can't write a repository's rules, and the guard's app holds no
 * admin permission on purpose. Carapace holds no token.
 */

/** The Carapace Guard app on GitHub. A required check that names it can only be met by it. */
export const guardApp = { id: 6386376, slug: 'carapace-guard', check: 'carapace-guard' };
/** The job in the starter's `.github/workflows/check.yml`. */
export const checkJob = 'check';
/**
 * GitHub Actions, as the API numbers it (`gh api apps/github-actions`). The check has to come from there, so a
 * status named `check` that something else posts doesn't count (step L0 point 6: a ruleset takes it, and a
 * look-alike status left the pull request blocked).
 */
export const actionsApp = 15368;
export const checkWorkflow = '.github/workflows/check.yml';
/**
 * The package's own copy of that file, for a site that has none: Cloudflare's Deploy button
 * drops `.github/workflows/` when it copies the starter. A test keeps it the same as the starter's.
 */
export const checkWorkflowSource = fileURLToPath(new URL('../workflows/check.yml', import.meta.url));

interface Rule {
  type: string;
  parameters?: Record<string, unknown>;
}
export interface Ruleset {
  name: string;
  target: 'branch';
  enforcement: 'active';
  conditions: { ref_name: { include: string[]; exclude: string[] } };
  bypass_actors: unknown[];
  rules: Rule[];
}

const onMain = { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } };

/**
 * The four rules every site gets: changes arrive as pull requests, the check
 * has to pass, and the branch can't be rewritten or deleted. No approval is
 * asked for, so a person working alone can merge. It stops a mistake.
 */
export const protectMain: Ruleset = {
  name: 'Carapace: protect main',
  target: 'branch',
  enforcement: 'active',
  conditions: onMain,
  bypass_actors: [],
  rules: [
    { type: 'deletion' },
    { type: 'non_fast_forward' },
    {
      type: 'pull_request',
      parameters: {
        required_approving_review_count: 0,
        dismiss_stale_reviews_on_push: false,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: false,
      },
    },
    {
      type: 'required_status_checks',
      parameters: { strict_required_status_checks_policy: false, required_status_checks: [{ context: checkJob, integration_id: actionsApp }] },
    },
  ],
};

/** The same rule with the check asked for by name alone: what a site had before the guard's own rule, and the fallback. */
const checkFromAnywhere: Ruleset = {
  ...protectMain,
  rules: protectMain.rules.map((rule) =>
    rule.type === 'required_status_checks' ? { ...rule, parameters: { ...rule.parameters, required_status_checks: [{ context: checkJob }] } } : rule,
  ),
};

/** The guard's rule: its check is required, from its own app, with no way round for anyone. */
export const guardRule = (appId: number = guardApp.id): Ruleset => ({
  name: 'Carapace: guard',
  target: 'branch',
  enforcement: 'active',
  conditions: onMain,
  bypass_actors: [],
  rules: [
    {
      type: 'required_status_checks',
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: [{ context: guardApp.check, integration_id: appId }],
      },
    },
  ],
});

/** Runs `gh` with these arguments and this text on its input, and returns what it printed. It throws what `gh` wrote when it fails. */
export type Gh = (args: string[], input?: string) => Promise<string>;

/** `gh`, run in the site's folder, so it finds the site's repository and not the one the command was typed in. */
const ghIn = (root: string): Gh => async (args, input) => {
  const child = promisify(execFile)('gh', args, { cwd: root, maxBuffer: 16 * 1024 * 1024 });
  if (input !== undefined) {
    // If gh has already stopped, the write fails. What gh itself said is the error worth reporting, and it comes below.
    child.child.stdin?.on('error', () => {});
    child.child.stdin?.end(input);
  }
  try {
    return (await child).stdout;
  } catch (error) {
    const { code, stdout = '', stderr = '' } = error as { code?: string | number; stdout?: string; stderr?: string };
    if (code === 'ENOENT') throw new Error('gh-missing');
    throw new Error(`${stderr}${stdout}`.trim() || String(error));
  }
};

/** True when everything `wanted` says is in `have`. GitHub adds fields of its own to what it stores. */
function holds(have: unknown, wanted: unknown): boolean {
  if (Array.isArray(wanted)) {
    return Array.isArray(have) && have.length === wanted.length && wanted.every((each) => have.some((other) => holds(other, each)));
  }
  if (typeof wanted === 'object' && wanted !== null) {
    if (typeof have !== 'object' || have === null) return false;
    return Object.entries(wanted).every(([key, value]) => holds((have as Record<string, unknown>)[key], value));
  }
  return have === wanted;
}

const byHand = (file: string): string =>
  `By hand, on GitHub: Settings, then Rules, then Rulesets, then New ruleset, then Import a ruleset, and pick ${file}.`;

/** How the command waits while the owner installs the guard's app in a browser. */
export interface Installer {
  /** Opens the app's install page. */
  open: (url: string) => void | Promise<void>;
  sleep: (ms: number) => Promise<void>;
  /** Says a line while it waits. */
  say: (line: string) => void;
  /** How many times to ask GitHub again. The default is five minutes' worth. */
  tries?: number;
}

export interface HardenOptions {
  root: string;
  /**
   * Which rules. `true` is the guard's rule alone and `false` the rule on main alone. Left out,
   * it is both, which is what `carapace harden` does with no option.
   */
  guard?: boolean;
  /** `owner/name`. The default is the repository of the folder. */
  repo?: string;
  /** For someone who runs their own copy of the guard: their app's id. */
  appId?: number;
  gh?: Gh;
  /** Set when a person is at the terminal. Without it, a missing app is reported and nothing waits. */
  installer?: Installer;
}

export interface HardenResult {
  ok: boolean;
  /** What to print, line by line. */
  lines: string[];
  /** One line for each of GitHub's own free checks. A bonus beside the rules, and never a failure. */
  also?: string[];
}

const installPage = `https://github.com/apps/${guardApp.slug}/installations/new`;
/** What GitHub says when a rule names an app that isn't installed on the repository (measured 2026-12-26). */
const notInstalled = /Invalid integration ids/i;
const pause = 3000;

/**
 * GitHub's own free checks: a bonus, never the guarantee. Dependabot alerts
 * and its security updates are turned on where GitHub allows it, and push protection is only reported.
 * Each is one line. A refusal by GitHub is a line of advice, and never a
 * failure of `harden` (measured in step L0, point 10).
 */
async function githubsOwnChecks(gh: Gh, repo: string): Promise<string[]> {
  const lines: string[] = [];
  const where = `https://github.com/${repo}/settings/security_analysis`;
  let alertsOn = false;
  try {
    // 204 when they are on, 404 when they aren't.
    await gh(['api', `repos/${repo}/vulnerability-alerts`]);
    alertsOn = true;
    lines.push(`Dependabot alerts are already on for ${repo}.`);
  } catch {
    // Off, or not ours to read. Try to turn them on.
  }
  if (!alertsOn) {
    try {
      await gh(['api', '-X', 'PUT', `repos/${repo}/vulnerability-alerts`]);
      lines.push(`Dependabot alerts are on for ${repo}. GitHub now tells you when a package the site uses has a known flaw.`);
    } catch {
      lines.push(`GitHub didn't turn on Dependabot alerts for ${repo}. They are free, and you can turn them on at ${where}.`);
    }
  }
  // The fix itself: a pull request from GitHub when a package with a known flaw has a patched version.
  // It needs the alerts, and it is the part that keeps a site safe when nobody is looking (Mike, 2026-12-31).
  let fixes = '';
  try {
    fixes = (await gh(['api', `repos/${repo}/automated-security-fixes`, '--jq', '.enabled'])).trim();
  } catch {
    // Not ours to read. Try to turn them on.
  }
  if (fixes === 'true') {
    lines.push(`Dependabot security updates are already on for ${repo}.`);
  } else {
    try {
      await gh(['api', '-X', 'PUT', `repos/${repo}/automated-security-fixes`]);
      lines.push(`Dependabot security updates are on for ${repo}. When a package the site uses has a known flaw and a fixed version, GitHub opens a pull request with the fix.`);
    } catch {
      lines.push(`GitHub didn't turn on Dependabot security updates for ${repo}. They are free, and you can turn them on at ${where}.`);
    }
  }
  let protection = '';
  try {
    protection = (await gh(['api', `repos/${repo}`, '--jq', '.security_and_analysis.secret_scanning_push_protection.status // "unknown"'])).trim();
  } catch {
    // Not ours to read.
  }
  lines.push(
    protection === 'enabled'
      ? 'Push protection is on. GitHub refuses a push that holds a key it knows.'
      : protection === 'disabled'
        ? `Push protection is off. GitHub offers it free on a public repository, at ${where}. Carapace's own check for keys runs either way.`
        : 'GitHub didn’t say whether push protection is on. Carapace’s own check for keys runs either way.',
  );
  return lines;
}

export async function harden({ root, guard, repo: named, appId, gh = ghIn(root), installer }: HardenOptions): Promise<HardenResult> {
  const both = guard === undefined;
  const fail = (...lines: string[]): HardenResult => ({ ok: false, lines });
  const hasWorkflow = existsSync(path.join(root, checkWorkflow));

  // The check has to be in the repository before a rule asks for it, or nothing could ever merge.
  // So a site without the file gets it written, is told how to push it, and no rule is touched
  // yet. It goes in before the guard's rule too, which would hold a change to `.github/`.
  if (guard !== true && !hasWorkflow) {
    const target = path.join(root, checkWorkflow);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, readFileSync(checkWorkflowSource));
    // With the rule on main already on, a push to main is refused, and the file needs a pull request.
    let protectedAlready = false;
    try {
      const repo = named ?? (await gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'])).trim();
      const rules = JSON.parse(await gh(['api', `repos/${repo}/rulesets`, '--paginate'])) as { name: string }[];
      protectedAlready = rules.some(({ name }) => name === protectMain.name);
    } catch {
      // No gh, or not signed in. The plain push is the likelier case, and the next run says what is wrong with gh.
    }
    const add = `  git add ${checkWorkflow}`;
    const commit = '  git commit -m "Add the Carapace check"';
    return fail(
      `This site had no ${checkWorkflow}, the check that runs on every pull request. Carapace has written it into your folder. No rule is changed yet.`,
      `fix: Put the file in your repository with these commands, then run carapace harden again.`,
      ...(protectedAlready
        ? [
            '  git checkout -b add-carapace-check',
            add,
            commit,
            '  git push -u origin add-carapace-check',
            '  gh pr create --fill',
            `The rule '${protectMain.name}' is already on, so the file arrives as a pull request. Merge it on GitHub. If Carapace Guard is on, approve it there first.`,
          ]
        : [add, commit, '  git push']),
    );
  }

  let repo = named;
  try {
    repo ??= (await gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'])).trim();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message === 'gh-missing') {
      return fail(
        'carapace harden uses the GitHub CLI, gh, with your own sign-in, and gh is not installed.',
        'fix: Install it from https://cli.github.com, run gh auth login, then run carapace harden again.',
        byHand('.github/rulesets/protect-main.json'),
      );
    }
    return fail(
      `carapace harden couldn't tell which GitHub repository this folder belongs to: ${message.split('\n')[0]}`,
      'fix: Run it in the site’s folder after gh auth login, or name the repository: carapace harden --repo owner/name.',
    );
  }

  const explain = (error: unknown, doing: string, forGuard: boolean): HardenResult => {
    const message = error instanceof Error ? error.message : String(error);
    if (/Upgrade to GitHub Pro|make this repository public/i.test(message)) {
      return fail(
        `GitHub doesn't offer rules on a private repository with a free account, so ${repo} can't be protected as it is.`,
        'fix: Make the repository public, or move to a paid GitHub plan, then run carapace harden again.',
      );
    }
    if (forGuard && notInstalled.test(message)) {
      return fail(
        `The Carapace Guard app isn't installed on ${repo} yet, so GitHub won't take the rule that asks for its check. Nothing was changed for the guard.`,
        `fix: Install it on ${repo} at ${installPage}, then run the same command again. To go without the guard, run carapace harden --no-guard.`,
      );
    }
    if (/HTTP 40[34]|Must have admin|Resource not accessible/i.test(message)) {
      return fail(
        `Your GitHub sign-in may not change the rules of ${repo}. Only someone with admin rights on the repository can.`,
        'fix: Sign in as the owner with gh auth login, then run carapace harden again.',
      );
    }
    if (/HTTP 422/.test(message)) {
      // GitHub's own words are in the body: {"errors":["..."]}.
      const said = /"errors":\s*(\[[^\]]*\])/.exec(message)?.[1] ?? '';
      return fail(
        `GitHub refused the rule for ${repo}${said ? `: ${said}` : '.'}`,
        forGuard
          ? `fix: See that the Carapace Guard app is installed on ${repo} (${installPage}), then run carapace harden again.`
          : 'fix: Open the repository’s Settings, then Rules, and see whether a rule of the same name is there already.',
      );
    }
    return fail(`carapace harden couldn't ${doing} on ${repo}: ${message.split('\n')[0]}`, 'fix: Run gh auth status to see that you are signed in, then try again.');
  };

  let existing: { id: number; name: string }[];
  try {
    existing = JSON.parse(await gh(['api', `repos/${repo}/rulesets`, '--paginate'])) as { id: number; name: string }[];
  } catch (error) {
    return explain(error, 'read the rules', guard === true);
  }

  /** Turns one rule on, or leaves it when it is already as wanted. It throws what `gh` said. */
  const apply = async (wanted: Ruleset): Promise<'same' | 'changed' | 'new'> => {
    const found = existing.find(({ name }) => name === wanted.name);
    if (found) {
      const current: unknown = JSON.parse(await gh(['api', `repos/${repo}/rulesets/${found.id}`]));
      if (holds(current, wanted)) return 'same';
      await gh(['api', '-X', 'PUT', `repos/${repo}/rulesets/${found.id}`, '--input', '-'], JSON.stringify(wanted));
      return 'changed';
    }
    await gh(['api', '-X', 'POST', `repos/${repo}/rulesets`, '--input', '-'], JSON.stringify(wanted));
    return 'new';
  };
  const said = (name: string, did: 'same' | 'changed' | 'new'): string =>
    did === 'same'
      ? `'${name}' is already on for ${repo}. Nothing changed.`
      : did === 'changed'
        ? `'${name}' was on for ${repo} with other settings, and is now as Carapace sets it.`
        : `'${name}' is on for ${repo}.`;

  const lines: string[] = [];
  let changed = false;

  if (guard !== true) {
    const wanted = protectMain;
    let did;
    let fromAnywhere = false;
    try {
      did = await apply(wanted);
    } catch (error) {
      // GitHub refuses a rule that names an app the repository doesn't have. Should it ever say so about
      // GitHub Actions, the rule still goes on, asking for the check by name alone, as it did before.
      if (!/Invalid integration ids/.test(error instanceof Error ? error.message : String(error))) return explain(error, 'turn the rule on', false);
      try {
        did = await apply(checkFromAnywhere);
        fromAnywhere = true;
      } catch (second) {
        return explain(second, 'turn the rule on', false);
      }
    }
    changed ||= did !== 'same';
    lines.push(said(wanted.name, did));
    if (fromAnywhere) lines.push('GitHub would not tie the check to GitHub Actions on this repository, so the rule asks for it by name. Run carapace harden again after the check has run once.');
    if (did !== 'same') {
      lines.push(`From now on every change to ${repo} arrives as a pull request, and its check has to pass before it can merge.`);
      if (!both) lines.push('This stops a mistake. It doesn’t stop someone who can change the rules, and you can. For that, run carapace harden with no option, which adds the Carapace Guard.');
    }
  }

  if (guard !== false) {
    const wanted = guardRule(appId);
    let did: 'same' | 'changed' | 'new' | undefined;
    let last: unknown;
    try {
      did = await apply(wanted);
    } catch (error) {
      last = error;
    }
    // GitHub refuses the rule until the app is installed, so the order can't go wrong: ask again until it takes it.
    if (!did && installer && notInstalled.test(last instanceof Error ? last.message : String(last))) {
      installer.say(`The Carapace Guard app isn't installed on ${repo} yet. Opening its install page: ${installPage}`);
      installer.say(`In the browser, choose ${repo} and click Install. This carries on by itself when it is done. Ctrl+C stops it, and nothing is half done.`);
      await installer.open(installPage);
      for (let tries = installer.tries ?? 100; tries > 0 && !did; tries--) {
        await installer.sleep(pause);
        try {
          did = await apply(wanted);
        } catch (error) {
          last = error;
          if (!notInstalled.test(error instanceof Error ? error.message : String(error))) break;
        }
      }
    }
    if (!did) {
      const failed = explain(last, 'turn the guard’s rule on', true);
      return { ok: false, lines: [...lines, ...failed.lines] };
    }
    changed ||= did !== 'same';
    lines.push(said(wanted.name, did));
    if (did !== 'same') {
      lines.push(
        'From now on a change to the site’s code or settings waits until you sign in and approve it. A change to content, the theme or pictures passes by itself.',
        `If the app is ever uninstalled while this rule is on, no change can merge. Turn the rule off first.`,
      );
    }
  }

  if (changed) lines.push(`To see the rules or turn one off: https://github.com/${repo}/settings/rules`);
  return { ok: true, lines, also: await githubsOwnChecks(gh, repo) };
}
