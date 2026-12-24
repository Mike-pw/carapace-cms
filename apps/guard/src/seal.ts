// Signing and sealing, with the web's own crypto and nothing else.
import type { Deps, Env } from './env.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function base64url(bytes: ArrayBuffer | Uint8Array): string {
  let binary = '';
  for (const byte of bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/**
 * Whether GitHub signed this body with the app's webhook secret. The body is
 * taken as bytes and is not parsed until this says yes. `subtle.verify`
 * compares in constant time.
 */
export async function webhookSignatureIsGood(secret: string, header: string | null, body: ArrayBuffer): Promise<boolean> {
  if (!header || !header.startsWith('sha256=')) return false;
  const signature = fromHex(header.slice('sha256='.length));
  if (!signature) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, signature, body);
}

async function sealingKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/**
 * A value only this Worker can read or write, as text that is safe in an
 * address. It is encrypted and not just signed, so a link on a check never
 * shows a repository's name to a log, a browser's history or a referrer.
 * Nothing is kept between requests: the value travels in the link.
 */
export async function seal(env: Env, value: object): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealingKey(env.STATE_SECRET), encoder.encode(JSON.stringify(value)));
  const out = new Uint8Array(iv.length + sealed.byteLength);
  out.set(iv);
  out.set(new Uint8Array(sealed), iv.length);
  return base64url(out);
}

/** The value back, or null when the text was not sealed here, was changed, or has run out (`exp`, in milliseconds). */
export async function unseal(env: Env, deps: Deps, sealed: unknown): Promise<Record<string, unknown> | null> {
  if (typeof sealed !== 'string' || sealed.length > 4096) return null;
  const bytes = fromBase64url(sealed);
  if (!bytes || bytes.length <= 12 + 16) return null;
  try {
    const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await sealingKey(env.STATE_SECRET), bytes.slice(12));
    const value: unknown = JSON.parse(decoder.decode(opened));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (typeof record.exp === 'number' && record.exp < deps.now()) return null;
    return record;
  } catch {
    return null;
  }
}

/** A token that says "I am this app", good for nine minutes. */
export async function appJwt(env: Env, deps: Deps): Promise<string> {
  const der = fromBase64url(env.PRIVATE_KEY.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  if (!der) throw new Error('key');
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(deps.now() / 1000);
  const head = base64url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const body = base64url(encoder.encode(JSON.stringify({ iat: now - 60, exp: now + 9 * 60, iss: String(env.APP_ID) })));
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(`${head}.${body}`));
  return `${head}.${body}.${base64url(signature)}`;
}
