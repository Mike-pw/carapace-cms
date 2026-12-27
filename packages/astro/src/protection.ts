// Whether the site's main branch is protected, asked of GitHub when `check` runs in CI.
//
// It reads the rules that apply to the default branch. A rule that asks for a pull request, or
// for a check to pass, means nobody pushes straight to it. With neither, `check` says so and
// gives the link to the Rules page. It never fails the run: this is a warning about the
// repository, not a problem in the change.
import { readFileSync } from 'node:fs';

export interface Unprotected {
  /** `owner/name`. */
  repo: string;
  branch: string;
}

export type Env = Readonly<Record<string, string | undefined>>;
type Ask = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/** Set by `carapace ci` for the `check` it starts, which has no token: what GitHub answered, as JSON. */
export const answerFromCi = 'CARAPACE_UNPROTECTED';

/** The rule types that keep a push from landing on the branch by itself. */
const holding = new Set(['pull_request', 'required_status_checks']);
const repoName = /^[\w.-]+\/[\w.-]+$/;
const branchName = /^[\w./-]+$/;

/** The default branch, from the event GitHub hands the run. A pull request's base when the event can't be read. */
function defaultBranch(env: Env): string | undefined {
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH ?? '', 'utf8')) as { repository?: { default_branch?: unknown } };
    const name = event.repository?.default_branch;
    if (typeof name === 'string' && name) return name;
  } catch {
    // No event file, or not one to read.
  }
  return env.GITHUB_BASE_REF || undefined;
}

/**
 * The repository and branch when `check` runs in GitHub Actions and the default branch has no
 * rule that holds it. Nothing when it is protected, when this isn't CI, or when GitHub couldn't
 * be asked: a warning that comes and goes with the network would be worse than none.
 */
export async function unprotectedMain(env: Env = process.env, ask: Ask = fetch): Promise<Unprotected | undefined> {
  if (env.GITHUB_ACTIONS !== 'true') return undefined;
  const told = env[answerFromCi];
  if (told !== undefined) {
    try {
      return (JSON.parse(told) as Unprotected | null) ?? undefined;
    } catch {
      return undefined;
    }
  }
  const repo = env.GITHUB_REPOSITORY ?? '';
  const branch = defaultBranch(env) ?? '';
  if (!repoName.test(repo) || !branchName.test(branch)) return undefined;
  const api = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  const headers = {
    accept: 'application/vnd.github+json',
    'user-agent': 'carapace-check',
    'x-github-api-version': '2022-11-28',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
  const get = async (path: string): Promise<unknown> => {
    const answer = await ask(`${api}/repos/${repo}/${path}`, { headers, signal: AbortSignal.timeout(5000) });
    if (!answer.ok) throw new Error('not ok');
    return answer.json();
  };
  try {
    const rules = await get(`rules/branches/${branch.split('/').map(encodeURIComponent).join('/')}?per_page=100`);
    if (!Array.isArray(rules)) return undefined;
    if (rules.some((rule) => holding.has((rule as { type?: string }).type ?? ''))) return undefined;
    // The older kind of protection isn't in that list. The branch itself says whether it has any.
    const info = (await get(`branches/${branch.split('/').map(encodeURIComponent).join('/')}`)) as { protected?: unknown };
    if (info.protected !== false) return undefined;
    return { repo, branch };
  } catch {
    return undefined;
  }
}

/** The warning, as plain lines. */
export const unprotectedLines = ({ repo, branch }: Unprotected): string[] => [
  `warning  ${branch} isn’t protected. Anyone with access, and any agent working as them, can change the live site without a pull request.`,
  `  fix: Run \`npx carapace harden\` on your own computer, or turn a rule on by hand at https://github.com/${repo}/settings/rules`,
];
