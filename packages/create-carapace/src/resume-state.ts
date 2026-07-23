import fs from 'node:fs';
import path from 'node:path';
import type { GeneratedRepo } from './generate-repos.ts';
import type { GitHubAppCredentials } from './create-github-app.ts';

/**
 * Checkpointing for the two failure-prone, third-party-dependent steps
 * (repo generation via `gh`, GitHub App creation via a browser) — built
 * after a real run hit an unrelated bug (a missing `npx -y`) partway
 * through Step 3 and had no way to continue without redoing Steps 1-2,
 * which would have meant recreating two already-real repos and a second,
 * unnecessary GitHub App. Written to the *working directory* (where the
 * user runs `create-carapace` from), not inside either generated repo —
 * this tracks the overall run, not one repo's own state, and deliberately
 * sits outside any git history either generated repo will ever have.
 *
 * Holds real secrets (the GitHub App's client secret and private key) —
 * same acceptable-risk shape as `.env.local` already has elsewhere in
 * this flow, same reasoning: local-only, never committed, and
 * `clearState()` removes it the moment a run actually finishes so it
 * isn't a lingering secret file after success.
 */
export interface ResumeState {
  projectName: string;
  owner: string;
  contentRepo?: GeneratedRepo;
  appRepo?: GeneratedRepo;
  githubApp?: GitHubAppCredentials;
}

const STATE_FILE = '.create-carapace-state.json';

function statePath(workDir: string): string {
  return path.join(workDir, STATE_FILE);
}

export function loadState(workDir: string): ResumeState | null {
  try {
    return JSON.parse(fs.readFileSync(statePath(workDir), 'utf8')) as ResumeState;
  } catch {
    return null;
  }
}

export function saveState(workDir: string, state: ResumeState): void {
  fs.writeFileSync(statePath(workDir), JSON.stringify(state, null, 2));
}

export function clearState(workDir: string): void {
  try {
    fs.unlinkSync(statePath(workDir));
  } catch {
    // Already gone — fine, that's the goal state either way.
  }
}
