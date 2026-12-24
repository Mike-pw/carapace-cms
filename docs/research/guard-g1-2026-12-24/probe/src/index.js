// What a page and a server can see about whoever opens it. Stores nothing, logs nothing.
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SCRIPT = `
const out = {};
out['navigator.webdriver'] = navigator.webdriver;
out['user agent says Headless'] = /Headless/.test(navigator.userAgent);
out['plugins'] = navigator.plugins.length;
out['languages'] = navigator.languages.length;
out['window size'] = innerWidth + 'x' + innerHeight + ' outer ' + outerWidth + 'x' + outerHeight;
out['has focus at load'] = document.hasFocus();
out['visibility'] = document.visibilityState;
let moves = 0; addEventListener('mousemove', () => { moves++; });
const show = () => { document.getElementById('page').textContent = JSON.stringify(out, null, 2); };
show();
document.getElementById('b').addEventListener('click', (e) => {
  out['click isTrusted'] = e.isTrusted;
  out['click pointerType'] = e.pointerType;
  out['click position'] = e.clientX + ',' + e.clientY + ' detail ' + e.detail;
  out['mouse moves before the click'] = moves;
  out['user activation'] = navigator.userActivation ? navigator.userActivation.isActive : 'n/a';
  show();
});`;
export default {
  async fetch(request) {
    const wanted = ['user-agent', 'sec-ch-ua', 'sec-ch-ua-platform', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-user', 'sec-fetch-dest', 'accept-language'];
    const seen = {};
    for (const name of wanted) seen[name] = request.headers.get(name);
    seen['header names'] = [...request.headers.keys()].filter((k) => !k.startsWith('cf-') && !k.startsWith('x-')).sort().join(', ');
    const cf = request.cf ?? {};
    seen['cf.botManagement'] = cf.botManagement ? JSON.stringify(cf.botManagement) : 'not given on this plan';
    seen['cf.verifiedBotCategory'] = cf.verifiedBotCategory ?? '';
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SCRIPT)));
    const hash = btoa(String.fromCharCode(...bytes));
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Who is here</title></head><body>
<h1>Who is here</h1><p>Move the mouse a little, then press the button.</p><p><button id="b" type="button">Press me</button></p>
<h2>What the page sees</h2><pre id="page"></pre><h2>What the server saw</h2><pre>${esc(JSON.stringify(seen, null, 2))}</pre>
<script>${SCRIPT}</script></body></html>`, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${hash}'; base-uri 'none'; frame-ancestors 'none'` },
    });
  },
};
