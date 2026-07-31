import OAuthProvider from '@cloudflare/workers-oauth-provider';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import githubHandler from './github-handler.ts';
import { registerTools, toolNamesForRole } from './tools.ts';
import { registerResources } from './resources.ts';
import { getInstallationToken } from '../../lib/github-app-auth.ts';
import { getCollaboratorPermission, readPermissions, type GitHubApiConfig } from '../../lib/content-ops-remote.ts';
import { roleFromGitHubPermission } from '../../lib/roles.ts';

/**
 * The Cloudflare-hosted remote MCP server (spec §10 item 17) — Streamable
 * HTTP + OAuth, so an author signs in with their real GitHub identity and
 * a client (Claude's workspace connector) talks to it over the network,
 * no local install. Two separate GitHub credential systems meet here, on
 * purpose, not by accident: the OAuth App (github-handler.ts) only ever
 * answers "who is this," and the GitHub App (lib/github-app-auth.ts,
 * lib/content-ops-remote.ts) is the one actually authorized to write to
 * the content repo — installed with access scoped to *only* that repo,
 * never this app repo, which is what makes "the connector can't touch
 * site code" a structural guarantee rather than a convention.
 *
 * Stateless by the same design as mcp-server/ (the local server): one
 * McpServer + one WebStandardStreamableHTTPServerTransport per request,
 * no Durable Object, no session state held across requests — nothing
 * here needs server-initiated notifications between calls.
 */

interface Props {
  login: string;
  name: string;
  email: string;
}

export interface Env {
  // Injected by OAuthProvider itself at runtime — declared here so this
  // Env satisfies github-handler.ts's Env structurally too (both handlers
  // share one Env in practice; OAuthProviderOptions is only generic over
  // a single Env type, not one per handler).
  OAUTH_PROVIDER: import('@cloudflare/workers-oauth-provider').OAuthHelpers;
  OAUTH_KV: KVNamespace;
  // The GitHub App's own client_id/secret, doubling as the OAuth identity
  // provider — see github-handler.ts's own header comment for the full
  // reasoning (no separate plain OAuth App anymore, spec item 19).
  GITHUB_APP_CLIENT_ID: string;
  GITHUB_APP_CLIENT_SECRET: string;
  STATE_SIGNING_KEY: string;
  GITHUB_APP_ID: string;
  GITHUB_APP_PRIVATE_KEY: string;
  GITHUB_APP_INSTALLATION_ID: string;
  CONTENT_REPO_OWNER: string;
  CONTENT_REPO_NAME: string;
  // Comma-separated tool names — unset means the full surface (mirrors
  // mcp-server/index.ts's own MCP_TOOL_ALLOWLIST default). This Worker's
  // own wrangler.toml sets a restricted default for real deployments
  // (spec item 18's mechanism) rather than leaving it unset, since an
  // internet-facing connector is a meaningfully different risk profile
  // than a local, interactive, solo-machine server.
  MCP_TOOL_ALLOWLIST?: string;
  /** Passed through to publish()/revalidate() — see GitHubApiConfig's own comment for the real bug this closes. */
  CLOUDFLARE_DEPLOY_HOOK_URL?: string;
  /** Passed through to deploy_status — see GitHubApiConfig's own comment on these three fields. */
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_PAGES_PROJECT?: string;
  /** The deployed Preview Worker's own origin, e.g. https://carapace-preview.<subdomain>.workers.dev — see GitHubApiConfig's previewWorkerUrl comment. */
  PREVIEW_WORKER_URL?: string;
}

function toAuthInfo(props: Props): AuthInfo {
  return {
    token: '',
    clientId: props.login,
    scopes: [],
    extra: { name: props.name, email: props.email },
  };
}

const mcpApiHandler = {
  // ctx.props is `unknown` here — the library's own apiHandler field type
  // (ExportedHandlerWithFetch<Env>) doesn't thread a Props generic through,
  // so this signature has to match that exactly; the props shape is only
  // knowable at the point of use, hence the narrow cast just below rather
  // than on the parameter itself.
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      const props = ctx.props as Props;
      const { token } = await getInstallationToken(
        env.GITHUB_APP_ID,
        env.GITHUB_APP_PRIVATE_KEY,
        Number(env.GITHUB_APP_INSTALLATION_ID),
      );
      const config: GitHubApiConfig = {
        owner: env.CONTENT_REPO_OWNER,
        repo: env.CONTENT_REPO_NAME,
        token,
        deployHookUrl: env.CLOUDFLARE_DEPLOY_HOOK_URL,
        cloudflareApiToken: env.CLOUDFLARE_API_TOKEN,
        cloudflareAccountId: env.CLOUDFLARE_ACCOUNT_ID,
        cloudflarePagesProject: env.CLOUDFLARE_PAGES_PROJECT,
        previewWorkerUrl: env.PREVIEW_WORKER_URL,
      };

      // Spec item 18 — resolved fresh from GitHub's own collaborator
      // reality on every request, not cached from OAuth-grant time (this
      // Worker holds no session state between requests anyway — see this
      // file's own docstring — and a role resolved once at sign-in could
      // go stale if permission changes later without forcing a re-auth).
      // github-handler.ts's /callback does the same resolution once more,
      // independently, purely to reject a non-collaborator early with a
      // clear message — this is the check that actually governs what
      // tools get registered for the call in front of us right now.
      //
      // An explicit permissions/permissions.json assignment (lib/
      // permissions.ts, generalized 2026-07-26) wins when one exists for
      // this GitHub username; otherwise the same GitHub-collaborator-
      // permission auto-derivation as before (admin/maintain -> designer,
      // write -> writer) is the fallback — additive, not a migration, so
      // an adopter who never touches read_permissions/update_permissions
      // keeps today's behavior exactly.
      const [permission, permissions] = await Promise.all([
        getCollaboratorPermission(config, props.login),
        readPermissions(config),
      ]);
      const roleName = permissions.assignments[props.login] ?? (permission ? roleFromGitHubPermission(permission) : null);
      const roleAllowedNames = toolNamesForRole(roleName, permissions.roles);
      const staticAllowedNames = env.MCP_TOOL_ALLOWLIST?.split(',');
      const allowedNames = staticAllowedNames
        ? roleAllowedNames.filter((name) => staticAllowedNames.includes(name))
        : roleAllowedNames;

      const server = new McpServer({ name: 'carapace-remote', version: '0.1.0' });
      registerTools(server, config, allowedNames);
      registerResources(server);

      const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      await server.connect(transport);
      return await transport.handleRequest(request, { authInfo: toAuthInfo(props) });
    } catch (error) {
      console.error('Remote MCP request failed:', error);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  },
};

// Real OAuth Dynamic Client Registration (RFC 7591), replacing the old
// admin-gated /setup-client single-client bootstrap (spec §7, 2026-07-25
// reversal). That approach worked but was real, recurring friction — every
// time the OAUTH_KV namespace gets reset (a real Worker reprovision, not
// rare), the one pre-registered client goes with it, and reconnecting
// meant manually re-running a curl command and pasting a clientId into
// Claude's connector settings by hand. DCR means Claude's connector just
// registers itself the normal way.
//
// The actual security boundary in this system was never "is the client
// pre-registered" — it's GitHub sign-in (/callback, below) plus the
// GitHub App's own installation scope (limited to just the content repo).
// Registering a client grants no access by itself; open DCR's real risk
// is a *phishing* one (a malicious client tricking a user into
// authorizing it via an attacker-controlled redirect_uri) — mitigated
// here with a real allowlist, not just "DCR is on, hope for the best".
//
// http://localhost/http://127.0.0.1 added 2026-07-27 for CLI-based MCP
// clients (Gemini CLI, and any other loopback-flow tool) — these spawn a
// local server on a random port and register a redirect_uri like
// http://localhost:PORT/callback, which a fixed-port allowlist entry can't
// match; the prefix-match here works because the port/path always come
// after the prefix. This is the standard, RFC 8252-recommended shape for
// a native/CLI app's OAuth redirect — not a special case invented for this
// project — and doesn't weaken the real security boundary above: a
// malicious client can still only redirect to a port on the user's own
// machine, not an attacker-controlled origin.
const ALLOWED_REDIRECT_URI_PREFIXES = ['https://claude.ai/', 'http://localhost', 'http://127.0.0.1'];

export default new OAuthProvider({
  apiRoute: '/mcp',
  apiHandler: mcpApiHandler,
  defaultHandler: githubHandler,
  authorizeEndpoint: '/authorize',
  tokenEndpoint: '/token',
  clientRegistrationEndpoint: '/register',
  // Confidential clients only (a real client_secret required) — a public
  // client (no secret, e.g. a bare SPA) registering here would still be
  // gated by the redirect_uri allowlist and GitHub sign-in below, but
  // requiring a secret is a cheap extra bar for a server only ever meant
  // to serve one real client (Claude's connector).
  disallowPublicClientRegistration: true,
  clientRegistrationCallback: ({ clientMetadata }) => {
    const redirectUris = clientMetadata.redirect_uris;
    if (!Array.isArray(redirectUris) || redirectUris.length === 0) {
      return { code: 'invalid_redirect_uri', description: 'redirect_uris is required', status: 400 };
    }
    const allAllowed = redirectUris.every(
      (uri) => typeof uri === 'string' && ALLOWED_REDIRECT_URI_PREFIXES.some((prefix) => uri.startsWith(prefix)),
    );
    if (!allAllowed) {
      return {
        code: 'invalid_redirect_uri',
        description: `Every redirect_uri must start with one of: ${ALLOWED_REDIRECT_URI_PREFIXES.join(', ')}`,
        status: 400,
      };
    }
  },
  scopesSupported: ['content:write'],
});
