import type { IncomingMessage } from 'node:http';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';

export interface Identity {
  name: string;
  email: string;
}

/**
 * The single pluggable auth seam (spec §5.6). Default: permissive pass-through
 * for solo/local use — every caller resolves to this generic identity. Swap in
 * Clerk/NextAuth/BetterAuth/whatever by replacing this function's body; the
 * rest of the server (tools.ts, index.ts) never needs to change, since they
 * only ever see the resolved `Identity | null`, not how it was resolved.
 */
export async function verifyAuth(_req: IncomingMessage): Promise<Identity | null> {
  return { name: 'Carapace', email: 'carapace@localhost' };
}

export function toAuthInfo(identity: Identity): AuthInfo {
  return {
    token: '',
    clientId: identity.email,
    scopes: [],
    extra: { name: identity.name, email: identity.email },
  };
}
