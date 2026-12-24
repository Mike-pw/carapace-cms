// A measuring rig for step G1. It is not the guard, and it is deleted when
// the step is done. It answers GitHub's webhook, posts the check, and has a
// page where the owner signs in and says yes, so each of those can be timed
// and looked at.
//
// It stores nothing. Its log lines hold the kind of event, the
// installation's number, the outcome and the time taken, and nothing else.
import { classify } from './classify.js';

const GITHUB_API = 'https://api.github.com';
const USER_AGENT = 'carapace-guard-g1';
const CHECK_NAME = 'carapace-guard';
const SECRETS = ['APP_ID', 'PRIVATE_KEY', 'WEBHOOK_SECRET', 'CLIENT_ID', 'CLIENT_SECRET', 'STATE_SECRET'];
const encoder = new TextEncoder();

function log(kind, installation, outcome, startedAt) {
  console.log(JSON.stringify({ kind, installation: installation ?? null, outcome, ms: Date.now() - startedAt }));
}

// ---- encoding ----

function base64url(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64url(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
function fromHex(hex) {
  if (!/^([0-9a-f]{2})+$/i.test(hex)) return null;
  return Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
}
const escapeHtml = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// ---- signing ----

async function hmacKey(secret, usage) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

/** A value only this Worker could have written: the JSON, a dot, and its HMAC. */
async function seal(secret, value) {
  const body = base64url(encoder.encode(JSON.stringify(value)));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), encoder.encode(body));
  return `${body}.${base64url(signature)}`;
}
async function unseal(secret, sealed) {
  const [body, signature, extra] = String(sealed ?? '').split('.');
  if (!body || !signature || extra !== undefined) return null;
  let signatureBytes;
  try { signatureBytes = fromBase64url(signature); } catch { return null; }
  // subtle.verify compares in constant time.
  const good = await crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), signatureBytes, encoder.encode(body));
  if (!good) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(fromBase64url(body)));
    if (value.exp && value.exp < Date.now()) return null;
    return value;
  } catch { return null; }
}

/** GitHub signs each webhook body with the app's webhook secret. */
async function webhookSignatureIsGood(secret, header, bodyBytes) {
  if (!header || !header.startsWith('sha256=')) return false;
  const signature = fromHex(header.slice('sha256='.length));
  if (!signature) return false;
  return crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), signature, bodyBytes);
}

/** A token that says "I am this app", good for nine minutes. The key is PKCS#8. */
async function appJwt(env, now = Math.floor(Date.now() / 1000)) {
  const der = fromBase64url(
    env.PRIVATE_KEY.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  );
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const head = base64url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const body = base64url(encoder.encode(JSON.stringify({ iat: now - 60, exp: now + 9 * 60, iss: String(env.APP_ID) })));
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(`${head}.${body}`));
  return `${head}.${body}.${base64url(signature)}`;
}

// ---- GitHub ----

async function github(pathname, token, init = {}) {
  const res = await fetch(`${GITHUB_API}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': USER_AGENT,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: res.status, ok: res.ok, json };
}

/** A token for one repository of one installation. It is used and dropped. */
async function repositoryToken(env, installationId, repositoryId) {
  const res = await github(`/app/installations/${installationId}/access_tokens`, await appJwt(env), {
    method: 'POST',
    body: JSON.stringify({ repository_ids: [repositoryId] }),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  return res.json.token;
}

/** Every file GitHub will list for a pull request. It stops at 3,000. */
async function listFiles(token, repo, number) {
  const files = [];
  for (let page = 1; page <= 30; page++) {
    const res = await github(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${page}`, token);
    if (!res.ok) throw new Error(`files ${res.status}`);
    for (const file of res.json) files.push({ filename: file.filename, status: file.status, previous: file.previous_filename });
    if (res.json.length < 100) break;
  }
  return files;
}

async function postCheck(token, repo, sha, conclusion, title, summary, detailsUrl) {
  return github(`/repos/${repo}/check-runs`, token, {
    method: 'POST',
    body: JSON.stringify({
      name: CHECK_NAME,
      head_sha: sha,
      status: 'completed',
      conclusion,
      ...(detailsUrl ? { details_url: detailsUrl } : {}),
      output: { title, summary },
    }),
  });
}

// ---- pages ----

function page(title, bodyHtml, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head><body><h1>${escapeHtml(title)}</h1>${bodyHtml}<p><small>carapace-guard-g1, a throwaway rig for a test. It stores nothing.</small></p></body></html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
}

// ---- the webhook ----

async function handleWebhook(request, env) {
  const startedAt = Date.now();
  const bodyBytes = await request.arrayBuffer();
  if (!(await webhookSignatureIsGood(env.WEBHOOK_SECRET, request.headers.get('X-Hub-Signature-256'), bodyBytes))) {
    log('webhook', null, 'bad-signature', startedAt);
    return new Response('Bad signature.', { status: 401 });
  }
  const event = request.headers.get('X-GitHub-Event');
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(bodyBytes)); } catch { return new Response('Not JSON.', { status: 400 }); }
  const installationId = payload.installation?.id;
  if (event !== 'pull_request' || !['opened', 'synchronize', 'reopened'].includes(payload.action)) {
    log(`webhook:${event}`, installationId, 'ignored', startedAt);
    return new Response(null, { status: 204 });
  }

  const repo = payload.repository.full_name;
  const number = payload.pull_request.number;
  const sha = payload.pull_request.head.sha;
  const token = await repositoryToken(env, installationId, payload.repository.id);
  const files = await listFiles(token, repo, number);
  const verdict = classify(files, payload.pull_request.changed_files);
  const classifiedMs = Date.now() - startedAt;

  let res;
  if (verdict.contentOnly) {
    res = await postCheck(token, repo, sha, 'success', 'Content only', `Every changed file is content. Classified in ${classifiedMs} ms.`);
  } else {
    const sealed = await seal(env.STATE_SECRET, { repo, repositoryId: payload.repository.id, number, sha, installationId });
    const yesUrl = `${new URL(request.url).origin}/yes?t=${sealed}`;
    res = await postCheck(
      token, repo, sha, 'action_required', 'Held for the owner',
      `${verdict.reason} Classified in ${classifiedMs} ms.\n\n[Open the page to say yes](${yesUrl})`,
      yesUrl,
    );
  }
  const outcome = `${verdict.contentOnly ? 'passed' : 'held'}:${res.status}`;
  log(`webhook:pull_request.${payload.action}`, installationId, outcome, startedAt);
  return Response.json({ outcome, files: files.length, ms: Date.now() - startedAt }, { status: res.ok ? 200 : 502 });
}

// ---- the yes ----

async function handleYes(url, env) {
  const held = await unseal(env.STATE_SECRET, url.searchParams.get('t'));
  if (!held) return page('This link is not valid', '<p>Open the link from the check on the pull request again.</p>', 400);
  const authorize = new URL('https://github.com/login/oauth/authorize');
  authorize.searchParams.set('client_id', env.CLIENT_ID);
  authorize.searchParams.set('redirect_uri', `${url.origin}/callback`);
  authorize.searchParams.set('state', url.searchParams.get('t'));
  return page(
    'A change is waiting for the owner',
    `<p>Pull request ${escapeHtml(held.number)} in ${escapeHtml(held.repo)} changes something outside the site's content, so it is held.</p>
<p><a href="${escapeHtml(authorize.toString())}">Sign in with GitHub to see what it changes</a></p>`,
  );
}

async function userToken(env, code) {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
    body: JSON.stringify({ client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, code }),
  });
  const json = await res.json().catch(() => null);
  return json?.access_token ?? null;
}

async function handleCallback(url, env) {
  const startedAt = Date.now();
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const installationId = url.searchParams.get('installation_id');
  const setupAction = url.searchParams.get('setup_action');

  // What arrives, by name only. This is one of the things being measured.
  const arrived = [...url.searchParams.keys()].sort().join(', ');

  const held = state ? await unseal(env.STATE_SECRET, state) : null;
  if (!held) {
    // Sent here by GitHub straight after Install, when the app asks for
    // sign-in during installation. There is no held change to show.
    let login = null;
    if (code) {
      const token = await userToken(env, code);
      if (token) login = (await github('/user', token)).json?.login ?? null;
    }
    log('callback:install', installationId ? Number(installationId) : null, login ? 'signed-in' : 'no-sign-in', startedAt);
    return page(
      setupAction ? 'Installed' : 'Signed in',
      `<p>GitHub sent these fields: <code>${escapeHtml(arrived || 'none')}</code></p>
<p>setup_action: <code>${escapeHtml(setupAction ?? 'none')}</code></p>
<p>Signed in from the code: <code>${escapeHtml(login ? 'yes' : 'no')}</code></p>
<p>You can close this tab.</p>`,
    );
  }

  if (!code) return page('GitHub sent no sign-in code', '<p>Open the link from the check again.</p>', 400);
  const token = await userToken(env, code);
  if (!token) return page('The sign-in did not finish', '<p>Open the link from the check again.</p>', 400);

  // Three ways to ask "may this person say yes for this repository".
  const me = await github('/user', token);
  const login = me.json?.login;
  const asUserRepo = await github(`/repos/${held.repo}`, token);
  const asUserInstallation = await github(`/user/installations/${held.installationId}/repositories?per_page=100`, token);
  const appToken = await repositoryToken(env, held.installationId, held.repositoryId);
  const asApp = await github(`/repos/${held.repo}/collaborators/${login}/permission`, appToken);

  const viaInstallation = asUserInstallation.json?.repositories?.find((r) => r.id === held.repositoryId);
  const measured = {
    'GET /repos/{repo} as the person': { status: asUserRepo.status, permissions: asUserRepo.json?.permissions ?? null },
    'GET /user/installations/{id}/repositories as the person': { status: asUserInstallation.status, permissions: viaInstallation?.permissions ?? null },
    'GET /repos/{repo}/collaborators/{login}/permission as the app': { status: asApp.status, permission: asApp.json?.permission ?? null, role_name: asApp.json?.role_name ?? null },
  };
  const maySayYes = asApp.ok && ['admin', 'write'].includes(asApp.json?.permission);

  const files = await listFiles(appToken, held.repo, held.number);
  const verdict = classify(files, files.length);
  const fileList = verdict.held.slice(0, 50).map((name) => `<li><code>${escapeHtml(name)}</code></li>`).join('');

  log('callback:yes-page', held.installationId, maySayYes ? 'may' : 'may-not', startedAt);
  if (!maySayYes) {
    return page('You can’t say yes for this site', `<p>Only someone who can write to ${escapeHtml(held.repo)} can.</p><pre>${escapeHtml(JSON.stringify(measured, null, 2))}</pre>`, 403);
  }
  const grant = await seal(env.STATE_SECRET, { ...held, yes: true, exp: Date.now() + 10 * 60 * 1000 });
  return page(
    'Say yes to this change?',
    `<p>Pull request ${escapeHtml(held.number)} in ${escapeHtml(held.repo)}, commit <code>${escapeHtml(held.sha.slice(0, 7))}</code>, changes these outside the site's content:</p>
<ul>${fileList}</ul>
<form method="post" action="/approve"><input type="hidden" name="grant" value="${escapeHtml(grant)}"><button type="submit">Yes, let this change through</button></form>
<p>GitHub sent these fields: <code>${escapeHtml(arrived)}</code></p>
<p>What the rig measured about who you are to this repository:</p>
<pre>${escapeHtml(JSON.stringify(measured, null, 2))}</pre>`,
  );
}

async function handleApprove(request, env) {
  const startedAt = Date.now();
  const form = await request.formData();
  const grant = await unseal(env.STATE_SECRET, form.get('grant'));
  if (!grant || grant.yes !== true) return page('This yes has run out', '<p>Open the link from the check again.</p>', 400);
  const token = await repositoryToken(env, grant.installationId, grant.repositoryId);
  const pull = await github(`/repos/${grant.repo}/pulls/${grant.number}`, token);
  if (!pull.ok) return page('The pull request could not be read', '', 502);
  if (pull.json.head.sha !== grant.sha) {
    log('approve', grant.installationId, 'stale-commit', startedAt);
    return page('The change has moved on', '<p>A newer commit was pushed after this page was opened, so this yes no longer fits. Open the link from the newest check.</p>', 409);
  }
  const res = await postCheck(token, grant.repo, grant.sha, 'success', 'The owner said yes', 'Held for the owner, who signed in and said yes to this commit.');
  log('approve', grant.installationId, `yes:${res.status}`, startedAt);
  if (!res.ok) return page('GitHub refused the check', `<p>HTTP ${escapeHtml(res.status)}</p>`, 502);
  return page('Done', `<p>The check on commit <code>${escapeHtml(grant.sha.slice(0, 7))}</code> now passes. You can close this tab and merge on GitHub.</p>`);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/' && request.method === 'GET') return page('carapace-guard-g1', '<p>A throwaway rig for one test.</p>');
      const missing = SECRETS.filter((name) => !env[name]);
      if (missing.length) return new Response(`Not set up yet: ${missing.length} secrets missing.`, { status: 503 });
      if (url.pathname === '/webhook' && request.method === 'POST') return await handleWebhook(request, env);
      if (url.pathname === '/yes' && request.method === 'GET') return await handleYes(url, env);
      if (url.pathname === '/callback' && request.method === 'GET') return await handleCallback(url, env);
      if (url.pathname === '/approve' && request.method === 'POST') return await handleApprove(request, env);
      return new Response('Not found.', { status: 404 });
    } catch (error) {
      // The message is one of this file's own short codes, such as "files 404".
      console.log(JSON.stringify({ kind: 'error', outcome: String(error?.message ?? 'unknown').slice(0, 40) }));
      return new Response('Something went wrong.', { status: 500 });
    }
  },
};
