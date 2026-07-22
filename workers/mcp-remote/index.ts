import OAuthProvider from '@cloudflare/workers-oauth-provider';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import githubHandler from './github-handler.ts';
import { registerTools } from './tools.ts';
import { getInstallationToken } from '../../lib/github-app-auth.ts';
import type { GitHubApiConfig } from '../../lib/content-ops-remote.ts';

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
  GITHUB_OAUTH_CLIENT_ID: string;
  GITHUB_OAUTH_CLIENT_SECRET: string;
  STATE_SIGNING_KEY: string;
  SETUP_SECRET?: string;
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
      };

      const server = new McpServer({ name: 'carapace-remote', version: '0.1.0' });
      registerTools(server, config, env.MCP_TOOL_ALLOWLIST?.split(','));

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

export default new OAuthProvider({
  apiRoute: '/mcp',
  apiHandler: mcpApiHandler,
  defaultHandler: githubHandler,
  authorizeEndpoint: '/authorize',
  tokenEndpoint: '/token',
  // No clientRegistrationEndpoint — no DCR (spec §7). The pre-registered
  // client is created once via OAuthHelpers.createClient(), not through a
  // public registration endpoint this Worker exposes.
  scopesSupported: ['content:write'],
});
