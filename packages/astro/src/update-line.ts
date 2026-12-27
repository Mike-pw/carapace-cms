import { packageVersion } from './version.js';

/**
 * One line for a site that has fallen behind. Nothing updates a site by
 * itself, so `carapace check` says when npm has a newer Carapace.
 *
 * It asks npm's registry for the newest version and nothing else, sends
 * nothing about the site, waits two seconds at most, and says nothing when
 * there is no answer. It is never a problem and never changes the exit code.
 */
const registry = 'https://registry.npmjs.org/@carapace-cms/astro/latest';
const WAIT_MS = 2000;

/** Numbers first, and a version with a hyphen comes before the same one without. */
export function isNewer(candidate: string, than: string): boolean {
  const parts = (version: string): { numbers: number[]; pre: string } => {
    const [main = '', ...pre] = version.split('-');
    return { numbers: main.split('.').map((part) => Number.parseInt(part, 10) || 0), pre: pre.join('-') };
  };
  const a = parts(candidate);
  const b = parts(than);
  for (let index = 0; index < 3; index++) {
    const difference = (a.numbers[index] ?? 0) - (b.numbers[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  if (a.pre === b.pre) return false;
  if (a.pre === '') return true;
  if (b.pre === '') return false;
  return a.pre.localeCompare(b.pre, 'en', { numeric: true }) > 0;
}

export async function updateLine(have: string = packageVersion, ask: typeof fetch = fetch): Promise<string | null> {
  try {
    const answer = await ask(registry, { signal: AbortSignal.timeout(WAIT_MS), headers: { Accept: 'application/json' } });
    if (!answer.ok) return null;
    const { version } = (await answer.json()) as { version?: unknown };
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version) || !isNewer(version, have)) return null;
    return (
      `A newer Carapace is out: ${version}. This site has ${have}. ` +
      `To update, run npm install @carapace-cms/astro@${version} and open a pull request that holds package.json and package-lock.json and nothing else.`
    );
  } catch {
    // No network, a slow one, or an answer that isn't JSON. Silence.
    return null;
  }
}
