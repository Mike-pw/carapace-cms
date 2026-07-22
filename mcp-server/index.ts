import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { hostHeaderValidation, localhostHostValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { registerTools } from './tools.ts';
import { registerResources } from './resources.ts';
import { verifyAuth, toAuthInfo } from './auth.ts';

const PORT = Number(process.env.PORT ?? 3939);
const ALLOWED_HOSTNAMES = process.env.MCP_ALLOWED_HOSTNAMES?.split(',');
// Unset by default (full tool surface, normal solo/interactive use). Set
// for a restricted-purpose server instance — e.g. the docs-refresh CI
// workflow starts this server with a narrow allowlist so the agent it runs
// structurally cannot call delete_entry/rollback_content/discard_draft,
// regardless of what its own permission-bypass flags allow.
const TOOL_ALLOWLIST = process.env.MCP_TOOL_ALLOWLIST?.split(',');

const app = express();
// Default express.json() limit is 100kb — nowhere near enough for a
// base64-encoded photo (upload_image tool). Sized for ~10MB source images
// (content-ops.ts's MAX_IMAGE_BYTES) plus base64/JSON-envelope overhead.
app.use(express.json({ limit: '15mb' }));
app.use(ALLOWED_HOSTNAMES ? hostHeaderValidation(ALLOWED_HOSTNAMES) : localhostHostValidation());

// Stateless: each request gets its own McpServer + transport pair. Simpler to
// reason about than session-tracked transports, and sufficient since nothing
// here needs server-initiated notifications between calls — revisit only if
// that changes.
app.post('/mcp', async (req, res) => {
  try {
    const identity = await verifyAuth(req);
    if (identity) {
      (req as express.Request & { auth?: unknown }).auth = toAuthInfo(identity);
    }

    const server = new McpServer({ name: 'carapace', version: '0.1.0' });
    registerTools(server, TOOL_ALLOWLIST);
    registerResources(server);

    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      transport.close();
      server.close();
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error('MCP request failed:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

app.listen(PORT, () => {
  console.log(`Carapace MCP server listening on http://localhost:${PORT}/mcp`);
});
