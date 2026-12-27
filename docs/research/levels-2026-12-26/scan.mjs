#!/usr/bin/env node
// Step L0, point 9. Runs the first draft of the default checks over folders of files and over the lines
// pull requests added, and counts what each pattern hits. It reads only, and it never prints a key: a hit
// is shown as the pattern's name, the file, the line number and the first 12 characters of the match.
//
//   node scan.mjs tree <label> <folder>      every file under a folder (node_modules, .git and dist are skipped)
//   node scan.mjs built <label> <folder>     the same, for a built site (nothing is skipped)
//   node scan.mjs prs <label> <folder>       a folder of `gh api repos/…/pulls/N/files` answers, added lines only
//   node scan.mjs selftest                   made-up values in each format: each must be refused, warned or passed as listed
//
// The key formats are each service's own published ones. The README beside this file gives the page for each.

import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join, basename, extname, relative } from 'node:path';

// ---- Refusals: a key in a service's own fixed format --------------------------------------------------
const KEYS = [
  // GitHub: the prefixes are in its docs, the 36 characters in its 2021 post. ghs_ changes shape in 2026, so no length. github_pat_ has no published length.
  ['github-token', /\b(?:ghp|gho|ghu|ghr)_[A-Za-z0-9]{36}\b/g],
  ['github-installation-token', /\bghs_[A-Za-z0-9_.-]{36,}/g],
  ['github-fine-grained-token', /\bgithub_pat_[A-Za-z0-9_]{36,}\b/g],
  // Stripe publishes the prefixes and no length. Its own placeholders (sk_live_..., sk_test_123) are shorter than 10.
  ['stripe-live-key', /\b(?:sk|rk)_(?:org_)?live_[A-Za-z0-9]{10,}\b/g],
  ['stripe-webhook-secret', /\bwhsec_[A-Za-z0-9]{24,}\b/g],
  // AWS: AKIA is a long-term key, ASIA a temporary one. Its example ends in EXAMPLE.
  ['aws-access-key-id', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  // Cloudflare, since 2026-04-14: a prefix, 40 characters and a checksum. Older tokens have no prefix and can't be told from any other 40 characters.
  ['cloudflare-token', /\bcf(?:k|ut|at|oat|ast)_[A-Za-z0-9]{40,}\b/g],
  // Slack: bot, user, app, workflow and rotating tokens. A user token's last part can be 6, 10 or 32 characters.
  ['slack-token', /\b(?:xoxe\.)?xox[bp]-[0-9]+-[0-9]+-[0-9A-Za-z-]{6,}\b|\bxoxe-\d-[A-Za-z0-9]{20,}\b|\bxwfp-[A-Za-z0-9-]{20,}\b|\b(?:xoxe\.)?xapp-\d-[A-Z0-9]+-\d+-[A-Za-z0-9]{20,}\b/g],
  ['slack-webhook', /https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]{20,}/g],
];
// A private key is its header and a body. A header alone is what a how-to page prints.
const PRIVATE_KEY = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g;
// Warned and not refused: Google says a Firebase key is fine in a page, and GOCSPX- is in no Google doc.
const WARN_KEYS = [
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['google-oauth-secret', /\bGOCSPX-[A-Za-z0-9_-]{28}\b/g],
  ['stripe-test-key', /\b(?:sk|rk)_(?:org_)?test_[A-Za-z0-9]{10,}\b/g],
];
// Keys the services print in their own docs. These pass.
const EXAMPLES = [
  /^A[KS]IA[A-Z0-9]{9}EXAMPLE$/,
  /^xoxp-111-222-333-d6bc76/,
  /^https:\/\/hooks\.slack\.com\/services\/T0{8}\/B0{8}\/X{24}$/,
  new RegExp('^AIzaSyDaGmWKa4JsXZ' + '-HjGw7ISLn_3namBGewQe$'), // the one key in Google's own docs, split so this file holds no key-shaped text
];

// ---- Refusals: files and characters out of place ------------------------------------------------------
const SECRET_FILE = /(^|\/)(\.env(\.(?!example$|sample$|template$)[^/]*)?|[^/]*\.(pem|key|p12|pfx|jks|keystore)|id_(rsa|dsa|ecdsa|ed25519))$/i;
const PROGRAM_OR_ARCHIVE = /\.(exe|msi|dmg|pkg|app|apk|ipa|deb|rpm|jar|war|dll|so|dylib|bin|iso|img|scr|com|bat|cmd|ps1|vbs|zip|tar|gz|tgz|bz2|xz|7z|rar)$/i;
// The nine characters of CVE-2021-42574 ("Trojan Source").
const DIRECTION_MARKS = /[\u202A-\u202E\u2066-\u2069]/g;

// ---- Warnings ---------------------------------------------------------------------------------------
const NAMED_VALUE = /\b[A-Za-z0-9_.-]*(?:key|token|secret|password|passwd)[A-Za-z0-9_]*["']?\s*[:=]\s*["'`]([A-Za-z0-9+/=_-]{24,})["'`]/gi;
const PASSWORD_FIELD = /<input\b[^>]*\btype\s*=\s*["']?password/gi;
const CARD_FIELD = /<input\b[^>]*\b(?:autocomplete\s*=\s*["']?cc-(?:number|csc|exp)|name\s*=\s*["']?(?:card-?number|cardnumber|cc-?number|cvv|cvc))/gi;
const META_REFRESH = /<meta\b[^>]*http-equiv\s*=\s*["']?refresh[^>]*url\s*=\s*https?:/gi;
const NOINDEX = /<meta\b[^>]*name\s*=\s*["']?robots["']?[^>]*noindex/gi;
const LONG_LINE = 5000;
const TEXT = /\.(astro|ts|tsx|js|jsx|mjs|cjs|json|jsonc|md|mdoc|mdx|css|html|htm|txt|yml|yaml|toml|svg|xml|sh|py|vue|svelte|map|webmanifest)$|(^|\/)(_headers|_redirects|\.[a-z]+rc|\.gitignore|\.node-version|\.nvmrc|LICENSE|CODEOWNERS|[A-Z]+)$/i;
const IMAGE = /\.(png|jpe?g|webp|avif|gif)$/i;

const SKIP = new Set(['node_modules', '.git', 'dist', '.astro', '.wrangler', '.cache']);

function entropy(s) {
  const n = {};
  for (const c of s) n[c] = (n[c] ?? 0) + 1;
  return Object.values(n).reduce((h, k) => h - (k / s.length) * Math.log2(k / s.length), 0);
}

const hits = [];
const counts = {};
const hit = (kind, level, where, shown = '') => {
  hits.push({ kind, level, where, shown });
  counts[kind] = (counts[kind] ?? 0) + 1;
};

function scanName(path) {
  if (SECRET_FILE.test(path)) hit('env-or-key-file', 'refuse', path);
  if (PROGRAM_OR_ARCHIVE.test(path)) hit('program-or-archive', 'refuse', path);
}

function scanText(path, text, { lineNumbers, built } = {}) {
  const lines = text.split('\n');
  const isCode = !/\.(md|mdoc|mdx|txt|html|htm|json)$/i.test(path);
  lines.forEach((line, i) => {
    const at = `${path}:${lineNumbers ? lineNumbers[i] : i + 1}`;
    for (const [name, re] of KEYS) {
      for (const m of line.matchAll(re)) {
        if (EXAMPLES.some((e) => e.test(m[0]))) hit(`${name} (a published example, passes)`, 'pass', at, m[0].slice(0, 12));
        else hit(name, 'refuse', at, m[0].slice(0, 12));
      }
    }
    for (const m of line.matchAll(PRIVATE_KEY)) {
      const after = (line.slice(m.index + m[0].length) + (lines[i + 1] ?? '') + (lines[i + 2] ?? '')).replace(/\\[nr]|\s/g, '');
      if (/^(?:[A-Za-z-]+:[^A-Z]*)*[A-Za-z0-9+/=]{60,}/.test(after)) hit('private-key-block', 'refuse', at, m[0].slice(11, 30));
      else hit('private-key-header-with-no-key (passes)', 'pass', at);
    }
    for (const [name, re] of WARN_KEYS) {
      for (const m of line.matchAll(re)) {
        if (EXAMPLES.some((e) => e.test(m[0]))) hit(`${name} (a published example, passes)`, 'pass', at, m[0].slice(0, 12));
        else hit(name, 'warn', at, m[0].slice(0, 12));
      }
    }
    for (const m of line.matchAll(DIRECTION_MARKS)) hit(isCode ? 'direction-mark-in-code' : 'direction-mark-in-text', isCode ? 'refuse' : 'warn', at, 'U+' + m[0].codePointAt(0).toString(16).toUpperCase());
    for (const m of built ? [] : line.matchAll(NAMED_VALUE)) {
      if (entropy(m[1]) >= 3.5 && /[0-9]/.test(m[1]) && /[A-Za-z]/.test(m[1])) hit('long-random-value-with-a-secret-name', 'warn', at, m[0].slice(0, 12));
    }
    if (!built && line.length > LONG_LINE && !/\.(map|svg)$|package-lock\.json$|pnpm-lock\.yaml$/.test(path)) hit('line-over-5000-characters', 'warn', at, `${line.length} characters`);
    if (/\.(html?|astro|mdoc|md)$/i.test(path)) {
      if (PASSWORD_FIELD.test(line)) hit('password-field', 'warn', at);
      if (CARD_FIELD.test(line)) hit('card-number-field', 'warn', at);
      if (META_REFRESH.test(line)) hit('redirect-to-another-host (meta refresh)', 'warn', at);
      PASSWORD_FIELD.lastIndex = CARD_FIELD.lastIndex = META_REFRESH.lastIndex = 0;
    }
  });
  if (/(^|\/)robots\.txt$/.test(path) && /^\s*User-agent:\s*\*\s*\n(?:\s*#.*\n)*\s*Disallow:\s*\/\s*$/im.test(text)) hit('robots-hides-the-whole-site', 'warn', path);
  if (/(^|\/)_redirects$/.test(path)) for (const [i, l] of lines.entries()) if (/^\s*\S+\s+https?:\/\//.test(l)) hit('redirect-to-another-host (_redirects)', 'warn', `${path}:${i + 1}`);
}

// A JPEG says where it was taken in an Exif GPS block: tag 0x8825 in the first folder of tags.
function hasLocation(buf) {
  const i = buf.indexOf(Buffer.from('Exif\0\0'));
  if (i < 0) return false;
  const tiff = buf.subarray(i + 6, i + 6 + 65536);
  const le = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  try {
    const ifd = u32(4);
    const n = u16(ifd);
    for (let k = 0; k < n; k++) if (u16(ifd + 2 + k * 12) === 0x8825) return true;
  } catch {}
  return false;
}

const sizes = { image: [], script: [] };

function walk(root, dir, built) {
  for (const name of readdirSync(dir)) {
    if (!built && SKIP.has(name)) continue;
    const full = join(dir, name);
    const rel = relative(root, full);
    const st = lstatSync(full);
    if (st.isSymbolicLink()) { hit('link-file', 'refuse', rel); continue; }
    if (st.isDirectory()) { walk(root, full, built); continue; }
    if (name === '.gitmodules') hit('submodule', 'refuse', rel);
    scanName(rel);
    if (IMAGE.test(name)) {
      sizes.image.push([st.size, rel]);
      if (/\.jpe?g$/i.test(name) && hasLocation(readFileSync(full))) hit('photo-says-where-it-was-taken', 'warn', rel);
      continue;
    }
    if (built && /\.(js|mjs)$/.test(name)) sizes.script.push([st.size, rel]);
    if (!TEXT.test(rel) || st.size > 5_000_000) continue;
    scanText(rel, readFileSync(full, 'utf8'), { built: built && !process.env.L0_FIRST_DRAFT });
    if (built && rel === 'index.html' && NOINDEX.test(readFileSync(full, 'utf8'))) hit('noindex-on-the-home-page', 'warn', rel);
  }
}

function scanPrs(dir) {
  let files = 0, added = 0;
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const pr = basename(f, '.json');
    const list = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const gone = list.filter((x) => x.status === 'removed' && /^content\/.*\.(mdoc|md)$/.test(x.filename)).length;
    if (gone >= 5) hit('many-pages-deleted', 'warn', pr, `${gone} pages`);
    for (const x of list) {
      files++;
      const where = `${pr} ${x.filename}`;
      if (x.status !== 'removed') scanName(where);
      if (!x.patch) continue;
      const text = [], nums = [];
      let n = 0;
      for (const l of x.patch.split('\n')) {
        const h = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(l);
        if (h) { n = Number(h[1]); continue; }
        if (l.startsWith('+')) { text.push(l.slice(1)); nums.push(n++); added++; }
        else if (!l.startsWith('-')) n++;
      }
      scanText(where, text.join('\n'), { lineNumbers: nums });
    }
  }
  console.log(`${files} files, ${added} added lines`);
}

// Made-up values in each published format, put together here so that no key-shaped text sits in this file.
function selftest() {
  const r = (n, set = 'aB3dE5gH7jK9mN1pQ2rS4tU6vW8xYz0') => Array.from({ length: n }, (_, i) => set[(i * 7 + 3) % set.length]).join('');
  const must = {
    refuse: ['ghp' + '_' + r(36), 'ghs' + '_' + r(60), 'github' + '_pat_' + r(22) + '_' + r(59), 'sk' + '_live_' + r(24), 'rk' + '_live_' + r(24), 'whsec' + '_' + r(32),
      'AK' + 'IA' + r(16, 'ABCDEFGHJKLMNPQRSTUVWXYZ234567'), 'cfut' + '_' + r(48), 'cfat' + '_' + r(48), 'cfk' + '_' + r(48), 'xo' + 'xb-123456-234567-' + r(24),
      'https://hooks.slack' + '.com/services/T' + r(8, 'ABC123') + '/B' + r(8, 'ABC123') + '/' + r(24),
      '-----BEGIN RSA PRIVATE' + ' KEY-----\n' + r(64), '-----BEGIN OPENSSH PRIVATE' + ' KEY-----\n' + r(70)],
    warn: ['AI' + 'za' + r(35), 'sk' + '_test_' + r(24), 'const apiKey = "' + r(32) + '"'],
    pass: ['AKIAIOSFODNN7' + 'EXAMPLE', 'sk_live_...', 'sk_test_123', 'xoxp-111-222-333-' + 'd6bc768412', 'https://hooks.slack' + '.com/services/T00000000/B00000000/' + 'X'.repeat(24),
      '-----BEGIN PRIVATE' + ' KEY-----\\nPRIVATE_KEY\\n-----END', 'pk_live_' + r(24), 'token: "your-token-goes-here-please"', 'YOUR-TOKEN'],
  };
  let bad = 0;
  for (const [want, list] of Object.entries(must)) for (const [i, sample] of list.entries()) {
    hits.length = 0;
    scanText('sample.ts', sample);
    const got = hits.some((h) => h.level === 'refuse') ? 'refuse' : hits.some((h) => h.level === 'warn') ? 'warn' : 'pass';
    if (got !== want) { bad++; console.log(`WRONG: ${want} sample ${i + 1} came out as ${got}`); }
  }
  const n = Object.values(must).flat().length;
  console.log(`${n - bad} of ${n} samples came out as they should`);
  process.exit(bad ? 1 : 0);
}
if (process.argv[2] === 'selftest') selftest();

const [mode, label, folder] = process.argv.slice(2);
if (!folder) { console.error('usage: node scan.mjs tree|built|prs <label> <folder>'); process.exit(2); }
console.log(`== ${label} (${mode})`);
if (mode === 'prs') scanPrs(folder); else walk(folder, folder, mode === 'built');
for (const [k, v] of Object.entries(counts).sort()) console.log(`${String(v).padStart(5)}  ${k}`);
if (!hits.length) console.log('    0  hits');
for (const h of hits) console.log(`  [${h.level}] ${h.kind}  ${h.where}  ${h.shown}`);
for (const [kind, list] of Object.entries(sizes)) {
  if (!list.length) continue;
  list.sort((a, b) => b[0] - a[0]);
  const over = (n) => list.filter(([s]) => s > n).length;
  console.log(`${kind}s: ${list.length}, over 100 kB ${over(100_000)}, over 200 kB ${over(200_000)}, over 500 kB ${over(500_000)}, over 1 MB ${over(1_000_000)}. Largest ${Math.round(list[0][0] / 1000)} kB ${list[0][1]}`);
}
