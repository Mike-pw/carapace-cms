import { execSync } from 'node:child_process';

/**
 * Works out this site's GitHub "owner/repo" at build time, from the git
 * remote of the checkout the host built from. Returns null if it can't,
 * and the page falls back to asking the person to pick the repo.
 */
export function getRepoSlug(): string | null {
  const candidates = [process.env.CARAPACE_REPO, process.env.GITHUB_REPOSITORY];
  try {
    candidates.push(execSync('git config --get remote.origin.url', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  } catch {
    // no git, or no remote
  }
  for (const value of candidates) {
    if (!value) continue;
    const match = value.trim().match(/(?:github\.com[:/])?([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
    if (match) return `${match[1]}/${match[2]}`;
  }
  return null;
}
