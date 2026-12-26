import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
// From the source, not the package name: typecheck runs before anything is built.
import { checkJob, checkWorkflow, guardApp, guardRule, harden, protectMain, type Gh } from '../src/harden.js';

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
  const gh: Gh = async (args, input) => {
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
  return { gh, calls, rulesets };
}

describe('the two rulesets', () => {
  test('protect main has four rules, asks for no approval, and lets nobody round it', () => {
    expect(protectMain.rules.map(({ type }) => type)).toEqual(['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks']);
    expect(protectMain.rules[2]?.parameters?.required_approving_review_count).toBe(0);
    expect(protectMain.rules[3]?.parameters?.required_status_checks).toEqual([{ context: 'check' }]);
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
      'This stops a mistake. It doesn’t stop someone who can change the rules, and you can. For that, see carapace harden --guard.',
      'To see it or turn it off: https://github.com/owner/site/settings/rules',
    ]);
  });

  test('run again, it changes nothing', async () => {
    // As GitHub stores it: with fields of its own added.
    const stored = { ...protectMain, current_user_can_bypass: 'never', rules: protectMain.rules.map((rule) => ({ ...rule, parameters: { ...rule.parameters, do_not_enforce_on_create: false } })) };
    const { gh, calls } = github([stored]);
    const result = await harden({ root: site(), guard: false, gh });
    expect(result).toEqual({ ok: true, lines: [`'Carapace: protect main' is already on for owner/site. Nothing changed.`] });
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

  test('refuses when the site has no check workflow, before it asks GitHub anything', async () => {
    const { gh, calls } = github();
    const result = await harden({ root: site(false), guard: false, gh });
    expect(result.ok).toBe(false);
    expect(result.lines[0]).toContain(`This site has no .github/workflows/check.yml, and the rule requires its 'check' job.`);
    expect(result.lines[1]).toMatch(/^fix: /);
    expect(calls).toEqual([]);
  });

  test('--guard needs no workflow, creates the guard’s rule, and says to install the app', async () => {
    const { gh, rulesets } = github();
    const result = await harden({ root: site(false), guard: true, gh });
    expect(result.ok).toBe(true);
    expect(rulesets).toEqual([{ id: 1, ...guardRule() }]);
    expect(result.lines).toContain('Install it, or see that it is installed: https://github.com/apps/carapace-guard/installations/new');
    expect(result.lines).toContain('The rule only works with the Carapace Guard app installed on owner/site. Without it, no change can merge.');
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
