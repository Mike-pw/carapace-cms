// Shared pieces for the guard spike. No dependencies, Node 24.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Where the app's credentials are kept. `.env*` is in the repo's .gitignore. */
export function credsPath(kind) {
  return path.join(here, `.env.guard-spike.${kind}.json`);
}

export function readCreds(kind) {
  const file = credsPath(kind);
  if (!fs.existsSync(file)) {
    throw new Error(`No credentials at ${file}. Run create-app.mjs first.`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeCreds(kind, values) {
  const file = credsPath(kind);
  const before = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  fs.writeFileSync(file, JSON.stringify({ ...before, ...values }, null, 2) + '\n', { mode: 0o600 });
  return file;
}

const b64url = (input) => Buffer.from(input).toString('base64url');

/** A JSON Web Token that says "I am this app", good for nine minutes. */
export function appJwt(appId, pem, now = Math.floor(Date.now() / 1000)) {
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iat: now - 60, exp: now + 9 * 60, iss: String(appId) }));
  const signature = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(pem).toString('base64url');
  return `${head}.${body}.${signature}`;
}

async function github(pathname, token, init = {}) {
  const res = await fetch(`https://api.github.com${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'carapace-guard-spike',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, ok: res.ok, json };
}

/** A token for the one installation, good for an hour. Carries only the app's own permissions. */
export async function installationToken(creds) {
  const jwt = appJwt(creds.id, creds.pem);
  const res = await github(`/app/installations/${creds.installation_id}/access_tokens`, jwt, { method: 'POST' });
  if (!res.ok) throw new Error(`Installation token: HTTP ${res.status} ${JSON.stringify(res.json)}`);
  return res.json.token;
}

export async function asApp(creds) {
  const token = await installationToken(creds);
  return (pathname, init) => github(pathname, token, init);
}

/**
 * The spike's whole rule. A change is "content only" when every file it
 * touches sits under one of the open folders. Anything else is held.
 */
export function classify(filenames, openPrefixes) {
  const held = filenames.filter((name) => !openPrefixes.some((prefix) => name.startsWith(prefix)));
  return { contentOnly: held.length === 0 && filenames.length > 0, held };
}

export const CHECK_NAME = 'carapace-guard';

export function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const [key, inline] = arg.slice(2).split('=');
      if (inline !== undefined) flags[key] = inline;
      else if (argv[i + 1] && !argv[i + 1].startsWith('--')) flags[key] = argv[++i];
      else flags[key] = true;
    } else rest.push(arg);
  }
  return { flags, rest };
}
