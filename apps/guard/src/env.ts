/** The Worker's secrets, set with `wrangler secret put`. None has a default. */
export interface Env {
  /** The GitHub app's number. */
  APP_ID: string;
  /** The app's private key, as PKCS#8 PEM. GitHub hands it out as PKCS#1, so it is converted once, at setup. */
  PRIVATE_KEY: string;
  /** The secret GitHub signs each webhook with. */
  WEBHOOK_SECRET: string;
  /** The app's client id and secret, for the owner's sign-in. */
  CLIENT_ID: string;
  CLIENT_SECRET: string;
  /** The guard's own secret, for the links and forms it seals. 32 random bytes or more, as text. */
  STATE_SECRET: string;
}

export const SECRETS = ['APP_ID', 'PRIVATE_KEY', 'WEBHOOK_SECRET', 'CLIENT_ID', 'CLIENT_SECRET', 'STATE_SECRET'] as const;

/** What a Worker is handed beside the request. Only `waitUntil` is used. */
export interface Context {
  waitUntil(work: Promise<unknown>): void;
}

/** Everything outside the Worker that a test replaces. */
export interface Deps {
  fetch: typeof fetch;
  now: () => number;
  /** A pause, in milliseconds. */
  wait: (ms: number) => Promise<void>;
}

export const realDeps: Deps = { fetch: (input, init) => fetch(input, init), now: () => Date.now(), wait: (ms) => new Promise((done) => setTimeout(done, ms)) };
