// The Carapace guard: a GitHub app's Worker. A change that only touches
// content, or files that can't run code, passes by itself. Anything else is
// held until the site's owner says yes. It stores nothing.
import { SECRETS, realDeps, type Context, type Deps, type Env } from './env.js';
import { GitHubFailed } from './github.js';
import { log } from './log.js';
import { page, stylesheet } from './pages.js';
import { handleProof } from './proof.js';
import { handleWebhook } from './webhook.js';
import { handleApprove, handleCallback, handleReview, handleYes } from './yes.js';

export async function handle(request: Request, env: Env, ctx: Context, deps: Deps = realDeps): Promise<Response> {
  const startedAt = deps.now();
  const url = new URL(request.url);
  const route = `${request.method} ${url.pathname}`;
  try {
    if (route === 'GET /') {
      return page('A reviewer for your site', '<p>Carapace Guard lets a change through by itself when it only touches your site’s content, and holds anything else until you approve it.</p><p><a href="https://carapace-cms.com">carapace-cms.com</a></p>');
    }
    if (route === 'GET /style.css') return stylesheet();
    if (SECRETS.some((name) => !env[name])) {
      log('error', null, 'not-set-up', deps.now() - startedAt);
      return new Response('Not set up yet.\n', { status: 503 });
    }
    if (route === 'POST /webhook') return await handleWebhook(request, env, ctx, deps);
    if (route === 'POST /proof') return await handleProof(request, url, env, deps);
    if (route === 'GET /proof') return page('Waiting for the check', '<p>This change only touches the site’s content. It passes once the site’s own check has passed on it and told Carapace Guard so. Go back to the pull request and look at the check named <code>check</code>.</p>');
    if (route === 'GET /yes') return await handleYes(request, url, env, deps);
    if (route === 'GET /callback') return await handleCallback(url, env, deps);
    if (route === 'GET /review') return await handleReview(url, env, deps);
    if (route === 'POST /approve') return await handleApprove(request, env, deps);
    return new Response('Not found.\n', { status: 404 });
  } catch (error) {
    log('error', null, error instanceof GitHubFailed ? 'github-failed' : 'crashed', deps.now() - startedAt);
    return page('Something went wrong', '<p>Nothing was changed. Open the link from the check on the pull request and try again.</p>', error instanceof GitHubFailed ? 502 : 500);
  }
}

export default {
  fetch: (request: Request, env: Env, ctx: Context): Promise<Response> => handle(request, env, ctx),
};
