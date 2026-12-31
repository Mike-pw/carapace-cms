import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { checkJob, checkWorkflow, checkWorkflowSource, guardApp, guardRule, harden, protectMain, type Gh, type Installer } from '../src/harden.js';

/** What an earlier version wrote for a site with no workflow: the rule on main, asking for no check. */
const protectMainWithoutCheck = { ...protectMain, rules: protectMain.rules.filter(({ type }) => type !== 'required_status_checks') };

/** A site's folder, with the check workflow or without. */
function site(withWorkflow = true): string {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-'));
  if (withWorkflow) {
    mkdirSync(path.dirname(path.join(root, checkWorkflow)), { recursive: true });
    writeFileSync(path.join(root, checkWorkflow), 'name: check\n');
  }
  return root;
}

/** A stand-in for GitHub: it holds rulesets and records every call. */
function github(start: object[] = [], refuse?: string) {
  const rulesets: ({ id: number; name?: string } & Record<string, unknown>)[] = start.map((each, index) => ({ id: index + 1, ...each }));
  const calls: string[] = [];
  /** GitHub's own checks: whether Dependabot alerts are on, what push protection says, and every call about them. */
  const own = { alerts: false, refuseAlerts: false, fixes: false, protection: 'disabled', calls: [] as string[] };
  const gh: Gh = async (args, input) => {
    const about = args.find((arg) => arg.startsWith('repos/')) ?? '';
    if (about.endsWith('/vulnerability-alerts') || about.endsWith('/automated-security-fixes') || args.includes('--jq')) {
      if (args[0] !== 'repo') {
        own.calls.push(args.join(' '));
        if (about.endsWith('/automated-security-fixes')) {
          if (args[1] !== '-X') return `${own.fixes}\n`;
          if (own.refuseAlerts) throw new Error('gh: Resource not accessible (HTTP 403)');
          own.fixes = true;
          return '';
        }
        if (!about.endsWith('/vulnerability-alerts')) return `${own.protection}\n`;
        if (args[1] === '-X') {
          if (own.refuseAlerts) throw new Error('gh: Resource not accessible (HTTP 403)');
          own.alerts = true;
          return '';
        }
        if (!own.alerts) throw new Error('gh: Not Found (HTTP 404)');
        return '';
      }
    }
    calls.push(args.join(' '));
    if (args[0] === 'repo') return 'owner/site\n';
    const method = args[1] === '-X' ? args[2] : 'GET';
    const url = args.find((arg) => arg.startsWith('repos/')) ?? '';
    if (refuse && (method !== 'GET' || refuse.startsWith('read:'))) throw new Error(refuse.replace(/^read:/, ''));
    const id = Number(/rulesets\/(\d+)$/.exec(url)?.[1]);
    if (method === 'POST') rulesets.push({ id: rulesets.length + 1, ...(JSON.parse(input ?? '{}') as object) });
    else if (method === 'PUT') Object.assign(rulesets.find((each) => each.id === id) ?? {}, JSON.parse(input ?? '{}'));
    else if (id) return JSON.stringify(rulesets.find((each) => each.id === id));
    return JSON.stringify(rulesets.map(({ id: each, name }) => ({ id: each, name })));
  };
  return { gh, calls, rulesets, own };
}

describe('the two rulesets', () => {
  test('protect main has four rules, asks for no approval, and lets nobody round it', () => {
    expect(protectMain.rules.map(({ type }) => type)).toEqual(['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks']);
    expect(protectMain.rules[2]?.parameters?.required_approving_review_count).toBe(0);
    expect(protectMain.rules[3]?.parameters?.required_status_checks).toEqual([{ context: 'check', integration_id: 15368 }]);
    expect(protectMain.bypass_actors).toEqual([]);
    expect(protectMain.conditions.ref_name.include).toEqual(['~DEFAULT_BRANCH']);
  });

  test('the guard’s rule names the guard’s own app, so no other check of that name counts', () => {
    expect(guardRule().rules).toEqual([
      {
        type: 'required_status_checks',
        parameters: { strict_required_status_checks_policy: false, required_status_checks: [{ context: 'carapace-guard', integration_id: guardApp.id }] },
      },
    ]);
    expect(guardRule().bypass_actors).toEqual([]);
    expect(guardRule(42).rules[0]?.parameters?.required_status_checks).toEqual([{ context: 'carapace-guard', integration_id: 42 }]);
  });
});

describe('the files for turning a rule on by hand', () => {
  // GitHub's Import a ruleset takes a JSON file. These are the same rules the command writes.
  // The starter ships them, so every new site has them. The copies in docs/drafts are what the
  // website's guard page links to, and go once it links to the starter's.
  const repo = path.join(import.meta.dirname, '../../..');
  test.each(['starter/.github/rulesets', 'docs/drafts/step-14c'])('in %s are the rules the command writes', (folder) => {
    expect(JSON.parse(readFileSync(path.join(repo, folder, 'protect-main.json'), 'utf8'))).toEqual(protectMain);
    expect(JSON.parse(readFileSync(path.join(repo, folder, 'guard.json'), 'utf8'))).toEqual(guardRule());
  });
  test('the starter’s workflow has the job the rule on main asks for', () => {
    const workflow = readFileSync(path.join(repo, 'starter', checkWorkflow), 'utf8');
    expect(workflow).toMatch(new RegExp(`^\\s+name: ${checkJob}$`, 'm'));
    expect(workflow).toMatch(/^on: pull_request$/m);
  });
});

describe('carapace harden', () => {
  test('creates the ruleset, and says what it does and doesn’t stop', async () => {
    const { gh, calls, rulesets } = github();
    const result = await harden({ root: site(), guard: false, gh });
    expect(result.ok).toBe(true);
    expect(rulesets).toEqual([{ id: 1, ...protectMain }]);
    expect(calls.at(-1)).toBe('api -X POST repos/owner/site/rulesets --input -');
    expect(result.lines).toEqual([
      `'Carapace: protect main' is on for owner/site.`,
      'From now on every change to owner/site arrives as a pull request, and its check has to pass before it can merge.',
      'This stops a mistake. It doesn’t stop someone who can change the rules, and you can. For that, run carapace harden with no option, which adds the Carapace Guard.',
      'To see the rules or turn one off: https://github.com/owner/site/settings/rules',
    ]);
  });

  test('run again, it changes nothing', async () => {
    // As GitHub stores it: with fields of its own added.
    const stored = { ...protectMain, current_user_can_bypass: 'never', rules: protectMain.rules.map((rule) => ({ ...rule, parameters: { ...rule.parameters, do_not_enforce_on_create: false } })) };
    const { gh, calls } = github([stored]);
    const result = await harden({ root: site(), guard: false, gh });
    expect(result).toMatchObject({ ok: true, lines: [`'Carapace: protect main' is already on for owner/site. Nothing changed.`] });
    expect(calls.some((call) => call.includes('-X'))).toBe(false);
  });

  test.each([
    ['switched off', { ...protectMain, enforcement: 'disabled' }],
    ['with a way round for someone', { ...protectMain, bypass_actors: [{ actor_type: 'RepositoryRole', actor_id: 5 }] }],
    ['with a rule missing', { ...protectMain, rules: protectMain.rules.slice(0, 3) }],
    ['asking for a different check', { ...protectMain, rules: [...protectMain.rules.slice(0, 3), { type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'other' }] } }] }],
  ])('a ruleset of the same name %s is put back', async (_, changed) => {
    const { gh, calls, rulesets } = github([changed]);
    const result = await harden({ root: site(), guard: false, gh });
    expect(result.lines[0]).toBe(`'Carapace: protect main' was on for owner/site with other settings, and is now as Carapace sets it.`);
    expect(calls.at(-1)).toBe('api -X PUT repos/owner/site/rulesets/1 --input -');
    expect(rulesets[0]).toMatchObject(protectMain);
  });

  test('a site with no check workflow gets the package’s own, is told how to push it, and no rule is changed', async () => {
    const { gh, calls, rulesets } = github();
    const root = site(false);
    const result = await harden({ root, guard: false, gh });
    expect(result.ok).toBe(false);
    expect(readFileSync(path.join(root, checkWorkflow), 'utf8')).toBe(readFileSync(checkWorkflowSource, 'utf8'));
    expect(result.lines).toEqual([
      'This site had no .github/workflows/check.yml, the check that runs on every pull request. Carapace has written it into your folder. No rule is changed yet.',
      'fix: Put the file in your repository with these commands, then run carapace harden again.',
      '  git add .github/workflows/check.yml',
      '  git commit -m "Add the Carapace check"',
      '  git push',
    ]);
    expect(rulesets).toEqual([]);
    expect(calls.some((call) => /POST|PUT/.test(call))).toBe(false);
  });

  test('the starter has the package’s check workflow, once it is on a package that has carapace ci', () => {
    const starter = path.resolve(import.meta.dirname, '../../../starter');
    const { dependencies } = JSON.parse(readFileSync(path.join(starter, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const theirs = readFileSync(path.join(starter, checkWorkflow), 'utf8');
    // `carapace ci` is new in 0.2.0-beta.1. The Deploy button copies the starter as it is on main,
    // so until it asks for that release it keeps the workflow that works on 0.1.
    if (/^\D*0\.1\./.test(dependencies['@carapace-cms/astro'] ?? '')) expect(theirs).toContain('npx carapace check --changed');
    else expect(theirs).toBe(readFileSync(checkWorkflowSource, 'utf8'));
  });

  test('the workflow holds one command of Carapace’s, run from the main branch’s copy', () => {
    const text = readFileSync(checkWorkflowSource, 'utf8');
    expect(text.match(/carapace\.js|npx /g)).toEqual(['carapace.js']);
    expect(text).toContain('run: node main/node_modules/@carapace-cms/astro/bin/carapace.js ci --change change\n');
    // The default branch, and not the pull request's base: a change aimed at another branch would be judged by that one.
    expect(text).toContain('ref: ${{ github.event.repository.default_branch }}');
    // Neither checkout leaves the token on the disk, where the change's code could read it.
    expect(text.match(/persist-credentials: false/g)).toHaveLength(2);
    expect(text.match(/npm ci .*--ignore-scripts/g)).toHaveLength(1);
  });

  test('with no gh, the file is still written, with the plain push', async () => {
    const root = site(false);
    const result = await harden({
      root,
      gh: async () => {
        throw new Error('gh-missing');
      },
    });
    expect(result.ok).toBe(false);
    expect(readFileSync(path.join(root, checkWorkflow), 'utf8')).toContain('carapace.js ci --change change');
    expect(result.lines.at(-1)).toBe('  git push');
  });

  test('--guard needs no workflow, creates the guard’s rule, and says what it means', async () => {
    const { gh, rulesets } = github();
    const result = await harden({ root: site(false), guard: true, gh });
    expect(result.ok).toBe(true);
    expect(rulesets).toEqual([{ id: 1, ...guardRule() }]);
    expect(result.lines).toContain('From now on a change to the site’s code or settings waits until you sign in and approve it. A change to content, the theme or pictures passes by itself.');
    expect(result.lines).toContain('If the app is ever uninstalled while this rule is on, no change can merge. Turn the rule off first.');
  });

  test('--guard beside the plain rule leaves the plain one alone', async () => {
    const { gh, rulesets } = github([protectMain]);
    await harden({ root: site(), guard: true, gh });
    expect(rulesets.map(({ name }) => name)).toEqual(['Carapace: protect main', 'Carapace: guard']);
  });

  test('--repo names the repository, and the folder isn’t asked', async () => {
    const { gh, calls } = github();
    await harden({ root: site(), guard: false, repo: 'someone/else', gh });
    expect(calls).toEqual(['api repos/someone/else/rulesets --paginate', 'api -X POST repos/someone/else/rulesets --input -']);
  });

  test.each([
    ['a free private repository', 'gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)', 'GitHub doesn\'t offer rules on a private repository with a free account'],
    ['no admin rights', 'gh: Must have admin rights to Repository. (HTTP 403)', 'Your GitHub sign-in may not change the rules of owner/site.'],
    ['a rule GitHub refuses', 'gh: Validation Failed (HTTP 422)\n{"message":"Validation Failed","errors":["Name must be unique"]}', 'GitHub refused the rule for owner/site: ["Name must be unique"]'],
    ['anything else', 'gh: something broke', 'carapace harden couldn\'t turn the rule on on owner/site: gh: something broke'],
  ])('%s is said in plain words, with a fix', async (_, error, message) => {
    const result = await harden({ root: site(), guard: false, gh: github([], error).gh });
    expect(result.ok).toBe(false);
    expect(result.lines[0]).toContain(message);
    expect(result.lines[1]).toMatch(/^fix: /);
  });

  test('without gh, it says how to install it and how to do it by hand', async () => {
    const result = await harden({ root: site(), guard: false, gh: () => Promise.reject(new Error('gh-missing')) });
    expect(result.ok).toBe(false);
    expect(result.lines.join('\n')).toContain('gh is not installed');
    expect(result.lines.join('\n')).toContain('Import a ruleset');
  });

  test('gh runs in the site’s folder, not the folder the command was typed in', async () => {
    // A stand-in gh on the PATH that writes down where it was run. The real one finds the repository from its folder.
    const bin = mkdtempSync(path.join(tmpdir(), 'carapace-gh-'));
    const seen = path.join(bin, 'seen.txt');
    writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\npwd >> "${seen}"\ncase "$1" in repo) echo owner/site;; *) echo '[]';; esac\n`);
    chmodSync(path.join(bin, 'gh'), 0o755);
    const root = site(false);
    const before = process.env.PATH;
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    try {
      const result = await harden({ root, guard: true });
      expect(result.ok, result.lines.join('\n')).toBe(true);
    } finally {
      process.env.PATH = before;
    }
    const folders = new Set(readFileSync(seen, 'utf8').trim().split('\n'));
    expect([...folders]).toEqual([realpathSync(root)]);
  });
});

describe('carapace harden with no option: both rules, and the guard by default', () => {
  /** What GitHub answers when a rule names an app that isn't installed (measured 2026-12-26). */
  const refusal = 'gh: Validation Failed (HTTP 422)\n{"message":"Validation Failed","errors":["Invalid rule \'required_status_checks\': Invalid parameter required_status_checks: Invalid integration ids"],"status":"422"}';
  /** A GitHub where the guard's app gets installed after the rule has been refused this many times. */
  function withInstall(refusals: number, other?: string) {
    const real = github();
    let left = refusals;
    const gh: Gh = async (args, input) => {
      // The rule on the main branch names GitHub Actions, which every repository has. Only the guard's app can be missing.
      if (args[2] === 'POST' && (input ?? '').includes(`"integration_id":${guardApp.id}`)) {
        if (other) throw new Error(other);
        if (left-- > 0) throw new Error(refusal);
      }
      return real.gh(args, input);
    };
    return { ...real, gh };
  }
  function person(tries?: number) {
    const opened: string[] = [];
    const said: string[] = [];
    let slept = 0;
    const installer: Installer = { open: (url) => void opened.push(url), sleep: async () => void slept++, say: (line) => void said.push(line), ...(tries ? { tries } : {}) };
    return { installer, opened, said, slept: () => slept };
  }

  test('turns on the rule on main and the guard’s rule when the app is installed', async () => {
    const { gh, rulesets } = github();
    const result = await harden({ root: site(), gh });
    expect(result.ok).toBe(true);
    expect(rulesets).toEqual([{ id: 1, ...protectMain }, { id: 2, ...guardRule() }]);
    expect(result.lines[0]).toBe(`'Carapace: protect main' is on for owner/site.`);
    expect(result.lines).toContain(`'Carapace: guard' is on for owner/site.`);
    expect(result.lines.at(-1)).toBe('To see the rules or turn one off: https://github.com/owner/site/settings/rules');
    // The plain rule's "it only stops a mistake" line is for the plain rule alone.
    expect(result.lines.join('\n')).not.toContain('This stops a mistake');
  });

  test('run again, it changes nothing and says so twice', async () => {
    const { gh, calls } = github([protectMain, guardRule()]);
    const result = await harden({ root: site(), gh });
    expect(result.lines).toEqual([`'Carapace: protect main' is already on for owner/site. Nothing changed.`, `'Carapace: guard' is already on for owner/site. Nothing changed.`]);
    expect(calls.some((call) => /POST|PUT/.test(call))).toBe(false);
  });

  test('on a site with no check workflow, plain harden writes the file and turns on neither rule', async () => {
    const { gh, rulesets } = github();
    const root = site(false);
    const result = await harden({ root, gh });
    expect(result.ok).toBe(false);
    expect(readFileSync(path.join(root, checkWorkflow), 'utf8')).toBe(readFileSync(checkWorkflowSource, 'utf8'));
    expect(rulesets).toEqual([]);
    expect(result.lines.at(-1)).toBe('  git push');
  });

  test('when the rule on main is already on, the file goes in as a pull request', async () => {
    const { gh, rulesets } = github([protectMainWithoutCheck, guardRule()]);
    const result = await harden({ root: site(false), gh });
    expect(result.ok).toBe(false);
    expect(result.lines.slice(2)).toEqual([
      '  git checkout -b add-carapace-check',
      '  git add .github/workflows/check.yml',
      '  git commit -m "Add the Carapace check"',
      '  git push -u origin add-carapace-check',
      '  gh pr create --fill',
      `The rule 'Carapace: protect main' is already on, so the file arrives as a pull request. Merge it on GitHub. If Carapace Guard is on, approve it there first.`,
    ]);
    expect(rulesets[0]?.rules).toEqual(protectMainWithoutCheck.rules);
  });

  test('once the site has the workflow, running it again adds the check to the rule', async () => {
    const { gh, rulesets } = github([protectMainWithoutCheck, guardRule()]);
    const result = await harden({ root: site(), gh });
    expect(rulesets[0]?.rules).toEqual(protectMain.rules);
    expect(result.lines[0]).toBe(`'Carapace: protect main' was on for owner/site with other settings, and is now as Carapace sets it.`);
  });

  test('with nobody at the terminal and no app, it stops with the link and has not written the guard’s rule', async () => {
    const { gh, rulesets } = withInstall(Infinity);
    const result = await harden({ root: site(), gh });
    expect(result.ok).toBe(false);
    expect(rulesets.map(({ name }) => name)).toEqual(['Carapace: protect main']);
    expect(result.lines.join('\n')).toContain('The Carapace Guard app isn’t installed on owner/site yet'.replace('’', "'"));
    expect(result.lines.at(-1)).toBe(
      'fix: Install it on owner/site at https://github.com/apps/carapace-guard/installations/new, then run the same command again. To go without the guard, run carapace harden --no-guard.',
    );
  });

  test('with a person at the terminal, it opens the install page once and carries on when the app is there', async () => {
    const { gh, rulesets } = withInstall(3);
    const { installer, opened, said, slept } = person();
    const result = await harden({ root: site(), gh, installer });
    expect(result.ok).toBe(true);
    expect(opened).toEqual(['https://github.com/apps/carapace-guard/installations/new']);
    // Refused once before the page opened, then twice more while waiting.
    expect(slept()).toBe(3);
    expect(said.join('\n')).toContain('choose owner/site and click Install');
    expect(rulesets.map(({ name }) => name)).toEqual(['Carapace: protect main', 'Carapace: guard']);
  });

  test('it gives up after the tries it was given, and the guard’s rule is not there', async () => {
    const { gh, rulesets } = withInstall(Infinity);
    const { installer, slept } = person(4);
    const result = await harden({ root: site(), gh, installer });
    expect(result.ok).toBe(false);
    expect(slept()).toBe(4);
    expect(rulesets.map(({ name }) => name)).toEqual(['Carapace: protect main']);
  });

  test('a refusal that isn’t about the app opens nothing and waits for nothing', async () => {
    const { gh } = withInstall(0, 'gh: Must have admin rights to Repository. (HTTP 403)');
    const { installer, opened, slept } = person();
    const result = await harden({ root: site(), gh, installer });
    expect(result.ok).toBe(false);
    expect(opened).toEqual([]);
    expect(slept()).toBe(0);
    expect(result.lines.join('\n')).toContain('may not change the rules of owner/site');
  });

  test('--guard alone waits for the install too', async () => {
    const { gh, rulesets } = withInstall(1);
    const { installer, opened } = person();
    const result = await harden({ root: site(false), guard: true, gh, installer });
    expect(result.ok).toBe(true);
    expect(opened).toHaveLength(1);
    expect(rulesets.map(({ name }) => name)).toEqual(['Carapace: guard']);
  });

  test('if GitHub won’t tie the check to GitHub Actions, the rule still goes on, by name, and says so', async () => {
    const real = github();
    const gh: Gh = async (args, input) => {
      if (args[2] === 'POST' && (input ?? '').includes('"integration_id":15368')) throw new Error(refusal);
      return real.gh(args, input);
    };
    const result = await harden({ root: site(), guard: false, gh });
    expect(result.ok).toBe(true);
    expect(real.rulesets.map(({ name }) => name)).toEqual(['Carapace: protect main']);
    expect(JSON.stringify(real.rulesets[0])).not.toContain('integration_id');
    expect(result.lines.join('\n')).toContain('asks for it by name');
  });

  test('--no-guard never asks about the app', async () => {
    const { gh, rulesets } = withInstall(Infinity);
    const result = await harden({ root: site(), guard: false, gh });
    expect(result.ok).toBe(true);
    expect(rulesets.map(({ name }) => name)).toEqual(['Carapace: protect main']);
  });
});

describe('GitHub’s own free checks', () => {
  test('Dependabot alerts are turned on, and push protection is reported, one line each', async () => {
    const { gh, own } = github();
    const result = await harden({ root: site(), guard: false, gh });
    expect(result.ok).toBe(true);
    expect(own.alerts).toBe(true);
    expect(result.also).toEqual([
      'Dependabot alerts are on for owner/site. GitHub now tells you when a package the site uses has a known flaw.',
      'Dependabot security updates are on for owner/site. When a package the site uses has a known flaw and a fixed version, GitHub opens a pull request with the fix.',
      'Push protection is off. GitHub offers it free on a public repository, at https://github.com/owner/site/settings/security_analysis. Carapace\'s own check for keys runs either way.',
    ]);
  });

  test('run again, it changes nothing', async () => {
    const { gh, own } = github();
    own.alerts = true;
    own.fixes = true;
    own.protection = 'enabled';
    const result = await harden({ root: site(), guard: false, gh });
    expect(result.also).toEqual(['Dependabot alerts are already on for owner/site.', 'Dependabot security updates are already on for owner/site.', 'Push protection is on. GitHub refuses a push that holds a key it knows.']);
    expect(own.calls.some((call) => call.includes('-X PUT'))).toBe(false);
  });

  test('a refusal by GitHub is a line of advice, and harden still succeeds', async () => {
    const { gh, own } = github();
    own.refuseAlerts = true;
    own.protection = 'unknown';
    const result = await harden({ root: site(), guard: false, gh });
    expect(result.ok).toBe(true);
    expect(result.also?.[0]).toContain('GitHub didn\'t turn on Dependabot alerts for owner/site.');
    expect(result.also?.[1]).toContain('GitHub didn\'t turn on Dependabot security updates for owner/site.');
    expect(result.also?.[2]).toContain('GitHub didn’t say whether push protection is on.');
  });

  test('nothing is asked when a rule could not be turned on', async () => {
    const { gh, own } = github([], 'gh: Must have admin rights to Repository. (HTTP 403)');
    const result = await harden({ root: site(), guard: false, gh });
    expect(result.ok).toBe(false);
    expect(own.calls).toEqual([]);
  });
});
