import { checkAndTriggerPublish, type DeployCheckConfig } from './deploy-check.ts';
import { getInstallationToken } from '../../lib/github-app-auth.ts';

/**
 * Cron-triggered only — no fetch handler at all, so this Worker is
 * structurally unreachable over HTTP: zero attack surface by
 * construction, not "reachable but told not to respond." Deliberately a
 * separate Worker from workers/preview/ for exactly that reason.
 *
 * Schedule lives in workers/scheduler/wrangler.toml ([triggers] crons).
 *
 * Reads content via the GitHub App's own installation token, not a
 * separate static GITHUB_TOKEN PAT — same simplification as
 * workers/preview/index.ts, spec item 19, 2026-07-23.
 */

// Minimal local declaration rather than pulling in @cloudflare/workers-types
// for one unused parameter's type — the repo's tsconfig lib is plain esnext.
interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

export interface Env {
  GITHUB_APP_ID: string;
  GITHUB_APP_PRIVATE_KEY: string;
  GITHUB_APP_INSTALLATION_ID: string;
  CONTENT_REPO_OWNER: string;
  CONTENT_REPO_NAME: string;
  CLOUDFLARE_API_TOKEN: string;
  CLOUDFLARE_ACCOUNT_ID: string;
  CLOUDFLARE_PAGES_PROJECT: string;
  CLOUDFLARE_DEPLOY_HOOK_URL: string;
}

async function configFrom(env: Env): Promise<DeployCheckConfig> {
  const { token } = await getInstallationToken(env.GITHUB_APP_ID, env.GITHUB_APP_PRIVATE_KEY, Number(env.GITHUB_APP_INSTALLATION_ID));
  return {
    githubToken: token,
    repoOwner: env.CONTENT_REPO_OWNER,
    repoName: env.CONTENT_REPO_NAME,
    cloudflareApiToken: env.CLOUDFLARE_API_TOKEN,
    cloudflareAccountId: env.CLOUDFLARE_ACCOUNT_ID,
    cloudflarePagesProject: env.CLOUDFLARE_PAGES_PROJECT,
    deployHookUrl: env.CLOUDFLARE_DEPLOY_HOOK_URL,
  };
}

export default {
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const result = await checkAndTriggerPublish(await configFrom(env));
    // console.log is this Worker's whole observability story for now —
    // visible in the dashboard via [observability] in wrangler.toml.
    console.log(`scheduler: triggered=${result.triggered} — ${result.reason}`);
  },
};
