import { checkAndTriggerPublish, type DeployCheckConfig } from './deploy-check.ts';

/**
 * Cron-triggered only — no fetch handler at all, so this Worker is
 * structurally unreachable over HTTP: zero attack surface by
 * construction, not "reachable but told not to respond." Deliberately a
 * separate Worker from workers/preview/ for exactly that reason.
 *
 * Schedule lives in workers/scheduler/wrangler.toml ([triggers] crons).
 */

// Minimal local declaration rather than pulling in @cloudflare/workers-types
// for one unused parameter's type — the repo's tsconfig lib is plain esnext.
interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

export interface Env {
  GITHUB_TOKEN: string;
  CONTENT_REPO_OWNER: string;
  CONTENT_REPO_NAME: string;
  CLOUDFLARE_API_TOKEN: string;
  CLOUDFLARE_ACCOUNT_ID: string;
  CLOUDFLARE_PAGES_PROJECT: string;
  CLOUDFLARE_DEPLOY_HOOK_URL: string;
}

function configFrom(env: Env): DeployCheckConfig {
  return {
    githubToken: env.GITHUB_TOKEN,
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
    const result = await checkAndTriggerPublish(configFrom(env));
    // console.log is this Worker's whole observability story for now —
    // visible in the dashboard via [observability] in wrangler.toml.
    console.log(`scheduler: triggered=${result.triggered} — ${result.reason}`);
  },
};
