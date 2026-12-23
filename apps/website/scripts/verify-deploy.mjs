// Checks a deployment of the website from the outside, the way a visitor and a search engine see it.
//
//   node scripts/verify-deploy.mjs https://carapace-v2-preview.mknoel88.workers.dev
//   node scripts/verify-deploy.mjs https://carapace-cms.com --live
//
// --live: the address is the real domain, so it must not send X-Robots-Tag: noindex.
// v1-addresses.json is v1's sitemap, frozen on 2026-12-23 before the domain moved:
// every one of those addresses has to keep answering.
import { readFileSync } from 'node:fs';

const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!/^https?:\/\//.test(base)) {
  console.error('Give the address to check, such as https://carapace-cms.com');
  process.exit(1);
}
const live = process.argv.includes('--live');
let failures = 0;
const fail = (msg) => { failures++; console.log(`FAIL ${msg}`); };
const ok = (msg) => console.log(`ok   ${msg}`);

async function get(url, redirect = 'manual') {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await fetch(url, { redirect, headers: { 'user-agent': 'carapace-verify-deploy' } }); }
    catch (e) { if (attempt === 2) throw e; await new Promise((r) => setTimeout(r, 1000)); }
  }
}
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());

// 1. Old addresses: answer directly or through one redirect, ending at 200 on the same host.
const oldPaths = JSON.parse(readFileSync(new URL('./v1-addresses.json', import.meta.url), 'utf8'));
let direct = 0, redirected = 0;
for (const p of oldPaths) {
  const first = await get(base + p);
  if (first.status === 200) { direct++; continue; }
  if ([301, 302, 307, 308].includes(first.status)) {
    const to = new URL(first.headers.get('location'), base + p);
    if (to.origin !== new URL(base).origin) { fail(`${p} redirects off-site to ${to}`); continue; }
    const second = await get(to.href);
    if (second.status === 200) { redirected++; continue; }
    fail(`${p} -> ${to.pathname} -> ${second.status}`);
    continue;
  }
  fail(`${p} -> ${first.status}`);
}
console.log(`${oldPaths.length} v1 addresses: ${direct} direct, ${redirected} through one redirect.`);

// 2. Every page in the new sitemap: 200, a CSP meta tag, a canonical link on the right host.
const index = await get(`${base}/sitemap-index.xml`);
if (index.status !== 200) fail(`sitemap-index.xml -> ${index.status}`);
const sitemaps = locs(await index.text());
const pages = [];
for (const s of sitemaps) pages.push(...locs(await (await get(base + new URL(s).pathname)).text()));
for (const url of pages) {
  const p = new URL(url).pathname;
  const res = await get(base + p);
  const html = await res.text();
  if (res.status !== 200) { fail(`${p} -> ${res.status}`); continue; }
  if (!/<meta http-equiv="content-security-policy"/i.test(html)) fail(`${p} has no CSP meta`);
  if (!html.includes(`<link rel="canonical" href="https://carapace-cms.com${p}"`)) fail(`${p} canonical isn't https://carapace-cms.com${p}`);
}
console.log(`${pages.length} pages in the new sitemap checked (sitemaps: ${sitemaps.map((s) => new URL(s).host).join(', ')}).`);

// 3. Files and 404.
for (const [p, type] of [['/robots.txt', 'text/plain'], ['/rss.xml', 'xml'], ['/llms.txt', 'text'], ['/sitemap.xml', null]]) {
  const res = await get(base + p, 'follow');
  if (res.status !== 200) fail(`${p} -> ${res.status}`);
  else if (type && !(res.headers.get('content-type') ?? '').includes(type)) fail(`${p} content-type ${res.headers.get('content-type')}`);
  else ok(`${p} 200 ${res.headers.get('content-type')}`);
}
const missing = await get(`${base}/no-such-page-${Date.now()}/`);
const missingHtml = await missing.text();
if (missing.status !== 404 || !missingHtml.includes('<title>')) fail(`missing page -> ${missing.status}`);
else ok('missing page -> 404 with the 404 page');

// 4. Headers on the home page.
const home = await get(`${base}/`);
const h = (n) => home.headers.get(n) ?? '';
for (const [name, test] of [
  ['strict-transport-security', (v) => v.includes('max-age=')],
  ['x-content-type-options', (v) => v === 'nosniff'],
  ['x-frame-options', (v) => v.length > 0],
  ['referrer-policy', (v) => v.length > 0],
  ['permissions-policy', (v) => v.length > 0],
  ['content-security-policy', (v) => v.includes("frame-ancestors 'none'")],
]) test(h(name)) ? ok(`${name}: ${h(name)}`) : fail(`${name}: '${h(name)}'`);
const robotsTag = h('x-robots-tag');
if (live ? robotsTag.includes('noindex') : !robotsTag.includes('noindex')) fail(`x-robots-tag: '${robotsTag}' (live=${live})`);
else ok(`x-robots-tag: '${robotsTag}'`);
const robots = await (await get(`${base}/robots.txt`)).text();
if (/Disallow:\s*\/\s*$/m.test(robots)) fail('robots.txt disallows everything'); else ok('robots.txt allows crawling');

console.log(failures ? `\n${failures} failures.` : '\nAll checks passed.');
process.exitCode = failures ? 1 : 0;
