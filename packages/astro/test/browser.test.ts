import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { allowedHosts, browse, browserLine, builtFile, carriesScript, findChrome, hostAllowed, lookProblems } from '../src/browser.js';

/** The built pages in a real browser (step L7). Four findings are errors (decided 2026-12-30) and the rest are warnings. */

describe('finding a browser', () => {
  test('the one the environment names comes first', () => {
    const exists = (file: string) => ['/opt/mine/chrome', '/usr/bin/chromium'].includes(file);
    expect(findChrome({ CARAPACE_CHROME: '/opt/mine/chrome', PATH: '/usr/bin' }, 'linux', exists)).toBe('/opt/mine/chrome');
    expect(findChrome({ CARAPACE_CHROME: '/not/there', PATH: '/usr/bin' }, 'linux', exists)).toBe('/usr/bin/chromium');
  });

  test('each system is looked at where a browser usually is, and Edge counts', () => {
    expect(findChrome({ HOME: '/Users/a' }, 'darwin', (file) => file === '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')).toContain('Google Chrome');
    const edge = path.win32.join('C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe');
    expect(findChrome({ 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)' }, 'win32', (file) => file === edge)).toBe(edge);
    expect(findChrome({ PATH: '/usr/bin' }, 'linux', () => false)).toBeUndefined();
  });
});

describe('what a page says about itself', () => {
  test('a script that runs is one, and structured data is not', () => {
    expect(carriesScript('<script type="module">go()</script>')).toBe(true);
    expect(carriesScript('<script src="/a.js"></script>')).toBe(true);
    expect(carriesScript('<script type="application/ld+json">{}</script><p>Hi</p>')).toBe(false);
    // Only the real type counts, and an attribute that runs is a script too.
    expect(carriesScript('<script data-type="application/json">go()</script>')).toBe(true);
    expect(carriesScript('<body onload="go()"><p>Hi</p></body>')).toBe(true);
    expect(carriesScript('<p>Call me on=the phone</p>')).toBe(false);
  });

  test('the hosts its policy lists are the ones it may reach', () => {
    const page = `<meta http-equiv="content-security-policy" content="frame-src https://player.vimeo.com;connect-src 'self' https://cloudflareinsights.com; script-src 'self' 'strict-dynamic'">`;
    expect([...allowedHosts(page)].sort()).toEqual(['cloudflareinsights.com', 'player.vimeo.com', 'static.cloudflareinsights.com']);
    expect(allowedHosts('<p>No policy</p>')).toEqual([]);
    // The attributes in the other order, a name under a star, and a port.
    const other = `<meta content="img-src https://*.example.com; connect-src https://api.example.org:443" http-equiv="Content-Security-Policy">`;
    const allowed = allowedHosts(other);
    expect(hostAllowed(allowed, 'cdn.example.com')).toBe(true);
    expect(hostAllowed(allowed, 'API.example.org:443')).toBe(true);
    expect(hostAllowed(allowed, 'example.com.evil.test')).toBe(false);
    expect(hostAllowed(allowed, 'notexample.com')).toBe(false);
  });

  test('a built file is only ever one inside the built folder', () => {
    const dist = mkdtempSync(path.join(tmpdir(), 'carapace-built-file-'));
    const outside = mkdtempSync(path.join(tmpdir(), 'carapace-outside-'));
    try {
      mkdirSync(path.join(dist, 'about'));
      writeFileSync(path.join(dist, 'index.html'), 'home');
      writeFileSync(path.join(dist, 'about/index.html'), 'about');
      writeFileSync(path.join(dist, 'app.js'), '1');
      writeFileSync(path.join(outside, 'secret.txt'), 'secret');
      const at = (address: string) => builtFile(dist, address)?.slice(-16);
      expect(at('/')).toContain('index.html');
      expect(at('/about/')).toContain('about/index.html'.slice(-16));
      // Under a base path the file is found with the first part taken off.
      expect(at('/docs/app.js')).toContain('app.js');
      // A file that isn't there is not the home page.
      expect(builtFile(dist, '/missing.js')).toBeUndefined();
      expect(builtFile(dist, '/../secret.txt')).toBeUndefined();
      expect(builtFile(dist, '/%2e%2e/%2e%2e/etc/passwd')).toBeUndefined();
      if (process.platform !== 'win32') {
        symlinkSync(path.join(outside, 'secret.txt'), path.join(dist, 'link.txt'));
        expect(builtFile(dist, '/link.txt')).toBeUndefined();
      }
    } finally {
      rmSync(dist, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

describe('what two looks at a page come to', () => {
  const quiet = { outside: [], errors: [], said: [], breaches: [], wide: 0, text: 400 };

  test('a page that behaves says nothing', () => {
    expect(lookProblems('index.html', quiet, quiet)).toEqual([]);
    // More text with scripts off is what tabs do: every panel is shown.
    expect(lookProblems('index.html', quiet, { ...quiet, text: 900 })).toEqual([]);
  });

  test('each thing is a finding of its own, with a fix, and four of them stop a change', () => {
    const found = lookProblems(
      'game/index.html',
      { outside: ['evil.example', 'evil.example'], errors: ['TypeError: x is not a function'], said: ['The list is empty'], breaches: ['script-src-elem (cdn.example)'], moved: 'https://elsewhere.example', wide: 120, text: 1000 },
      { ...quiet, text: 100 },
    );
    expect(found.map(({ message }) => message)).toEqual([
      'A script on this page fails in a browser: TypeError: x is not a function',
      'A script on this page writes an error to the browser’s console: The list is empty',
      'The page’s own security policy stopped something on this page: script-src-elem (cdn.example).',
      'This page asks another site for something while it runs: evil.example.',
      'This page sends the visitor to https://elsewhere.example by itself, with nothing clicked.',
      'On a phone this page scrolls sideways: it is 120 px wider than a 390 px screen.',
      'With scripts off this page shows 100 characters of text, and with them on 1,000. A visitor or a search engine without scripts misses most of it.',
    ]);
    expect(found.every(({ file, line, fix }) => file === 'game/index.html' && line === 1 && fix.length > 0)).toBe(true);
    // A script that fails, something the policy stopped, a site nobody listed and a visitor sent away. The other three are for a person to weigh.
    expect(found.map(({ level }) => level)).toEqual(['error', 'warn', 'error', 'error', 'error', 'warn', 'warn']);
  });

  test('a page that froze the browser says that and nothing else', () => {
    const found = lookProblems('game/index.html', { ...quiet, stuck: true, errors: ['x'] }, quiet);
    expect(found.map(({ message }) => message)).toEqual(['A script on this page never lets go of the browser, so the page freezes for a visitor and couldn’t be looked at.']);
  });
});

describe('the line at the end of the check', () => {
  test('says how many were opened, or why none was', () => {
    expect(browserLine({ pages: 0, looked: 0, problems: [] })).toBeUndefined();
    expect(browserLine({ pages: 3, looked: 3, problems: [] })).toBe('3 pages with a script opened in a browser at a phone’s width, with scripts on and off. Nothing found.');
    expect(browserLine({ pages: 9, looked: 4, problems: [] })).toContain('4 of 9 pages with a script opened');
    expect(browserLine({ pages: 1, looked: 0, problems: [], failure: 'No Chrome, Chromium or Edge was found on this machine.' })).toBe(
      '1 page with a script wasn’t opened in a browser. No Chrome, Chromium or Edge was found on this machine. Set CARAPACE_CHROME to where one is, or run the check where there is one.',
    );
  });
});

const chrome = findChrome();
const policy = `<meta http-equiv="content-security-policy" content="object-src 'none'; connect-src 'self' https://ok.example; script-src 'self' 'unsafe-inline'">`;
const page = (body: string, head = ''): string => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${head}</head><body><main>${body}</main></body></html>`;
const words = '<p>The workshop opens at nine and closes at five, six days a week, and has done since 1988.</p>';

// In CI every system has a browser, so there the pass is never skipped.
describe.skipIf(!chrome && !process.env.CI)('in a real browser', () => {
  const dist = mkdtempSync(path.join(tmpdir(), 'carapace-browser-test-'));
  afterAll(() => rmSync(dist, { recursive: true, force: true }));
  const pages: Record<string, string> = {
    'index.html': page(`${words}<button hidden>More</button><script type="module">document.querySelector('button').hidden = false; fetch('/data.json'); fetch('https://ok.example/ping');</script>`, policy),
    'plain/index.html': page(words),
    'calls/index.html': page(`${words}<script type="module">fetch('https://tracker.example/collect?x=1').catch(() => {});</script>`),
    'throws/index.html': page(`${words}<script type="module">undefinedThing();</script>`),
    'says/index.html': page(`${words}<script type="module">console.error('The list is empty');</script>`),
    'moves/index.html': page(`${words}<script type="module">location.href = 'https://elsewhere.example/landing';</script>`),
    'breach/index.html': page(`${words}<script src="/app.js"></script>`, `<meta http-equiv="content-security-policy" content="script-src 'self'; img-src 'self'">`),
    'wide/index.html': page(`${words}<div style="width: 900px">A table that is too wide</div><script type="module">1;</script>`),
    // Blocks with reveal="right" and "left" wait to one side of their place, unseen, under Carapace's own stylesheet. The page is no wider for them.
    'waits/index.html': page(
      `${words}<section class="section reveal reveal-right reveal-wait"><p>Words that come in.</p></section><section class="section reveal reveal-left reveal-wait"><p>Words that come in.</p></section>` +
        `<div class="grid grid-2 reveal reveal-each reveal-right reveal-wait"><div class="card"><p>One</p></div><div class="card"><p>Two</p></div></div><figure class="reveal reveal-right reveal-wait"><p>A picture</p><figcaption>Its caption</figcaption></figure><script type="module">1;</script>`,
      `<style>${readFileSync(new URL('../styles/carapace.css', import.meta.url), 'utf8').replace(/@import[^;]+;/g, '')}</style>`,
    ),
    'drawn/index.html': page(`<p>Menu</p><div id="app"></div><script type="module">document.querySelector('#app').textContent = ${JSON.stringify(words.repeat(4))};</script>`),
  };
  for (const [file, html] of Object.entries(pages)) {
    mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
    writeFileSync(path.join(dist, file), html);
  }
  // What the review of this check found: each is a way a page could get past it or hold it up.
  Object.assign(pages, {
    'late/index.html': page(`${words}<script type="module">setTimeout(() => fetch('https://late.example/x').catch(() => {}), 2500);</script>`),
    'asks/index.html': page(`${words}<script type="module">alert('Hello'); document.title = 'after';</script>`),
    'loops/index.html': page(`${words}<script type="module">while (true) {}</script>`),
    'café menu/index.html': page(`${words}<script type="module">1;</script>`),
    'listed/index.html': page(`${words}<script type="module">const data = await (await fetch('https://ok.example/list')).json(); console.log(data);</script>`, policy),
  });
  for (const [file, html] of Object.entries(pages)) {
    mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
    writeFileSync(path.join(dist, file), html);
  }
  writeFileSync(path.join(dist, 'data.json'), '{}');
  writeFileSync(path.join(dist, 'app.js'), `const img = new Image(); img.src = 'https://pixel.example/a.gif'; document.body.append(img);`);

  test('each page is judged by what its script does', { timeout: 120_000 }, async () => {
    expect(chrome, 'CI must have a browser').toBeTruthy();
    const result = await browse(dist, Object.keys(pages), { chrome });
    expect(result.failure).toBeUndefined();
    // The page with no script is not opened.
    expect(result).toMatchObject({ pages: 14, looked: 14 });
    const said = result.problems.map(({ file, message }) => `${file}  ${message}`);
    expect(said.filter((line) => line.startsWith('index.html'))).toEqual([]);
    expect(said).toContain('calls/index.html  This page asks another site for something while it runs: tracker.example.');
    expect(said.find((line) => line.startsWith('throws/'))).toContain('A script on this page fails in a browser: ReferenceError: undefinedThing is not defined');
    expect(said).toContain('says/index.html  A script on this page writes an error to the browser’s console: The list is empty');
    expect(said).toContain('moves/index.html  This page sends the visitor to https://elsewhere.example by itself, with nothing clicked.');
    expect(said.find((line) => line.startsWith('breach/'))).toContain('The page’s own security policy stopped something on this page: img-src (pixel.example).');
    expect(said.filter((line) => line.startsWith('waits/'))).toEqual([]);
    expect(said.find((line) => line.startsWith('wide/'))).toMatch(/On a phone this page scrolls sideways: it is \d+ px wider than a 390 px screen\./);
    expect(said.find((line) => line.startsWith('drawn/'))).toMatch(/^drawn\/index\.html  With scripts off this page shows 4 characters of text, and with them on \d+\./);
    const stops = (folder: string): string[] => result.problems.filter(({ file }) => file.startsWith(folder)).map(({ level }) => level);
    for (const folder of ['calls/', 'throws/', 'moves/', 'breach/', 'late/']) expect(stops(folder), folder).toContain('error');
    for (const folder of ['says/', 'wide/', 'drawn/', 'loops/']) expect(stops(folder), folder).toEqual(['warn']);
    // A request made two and a half seconds after the page loads is still seen, without waiting that long.
    expect(said).toContain('late/index.html  This page asks another site for something while it runs: late.example.');
    // A loop that never ends is said, and doesn't hold the check.
    expect(said).toContain('loops/index.html  A script on this page never lets go of the browser, so the page freezes for a visitor and couldn’t be looked at.');
    // An alert is closed, an address with a space and an accent is not "moved", and a listed host's empty answer is not the page's error.
    for (const quiet of ['asks/', 'café menu/', 'listed/']) expect(said.filter((line) => line.startsWith(quiet))).toEqual([]);
    // One finding each, and nothing else.
    expect(result.problems).toHaveLength(9);
  });

  test('nothing a page does reaches the network, by a WebSocket either', { timeout: 60_000 }, async () => {
    // A server on this machine stands in for the outside world. Whatever reaches it got out.
    let reached = 0;
    const server = createServer((socket) => {
      reached++;
      socket.destroy();
    });
    await new Promise<void>((yes) => server.listen(0, '127.0.0.1', yes));
    const { port } = server.address() as { port: number };
    const out = mkdtempSync(path.join(tmpdir(), 'carapace-browser-net-'));
    try {
      writeFileSync(
        path.join(out, 'index.html'),
        page(`${words}<script type="module">
          new WebSocket('ws://127.0.0.1:${port}/a');
          fetch('http://127.0.0.1:${port}/b').catch(() => {});
          navigator.sendBeacon('http://127.0.0.1:${port}/c', 'x');
          new Image().src = 'http://127.0.0.1:${port}/d.gif';
          const link = document.createElement('link'); link.rel = 'preconnect'; link.href = 'http://127.0.0.1:${port}'; document.head.append(link);
        </script>`),
      );
      const result = await browse(out, ['index.html'], { chrome });
      expect(result.looked).toBe(1);
      expect(result.problems.map(({ message }) => message).join(' ')).toContain('asks another site for something while it runs');
      expect(reached).toBe(0);
    } finally {
      await new Promise((yes) => server.close(yes));
      rmSync(out, { recursive: true, force: true });
    }
  });

  test('with no browser it says so and finds nothing', async () => {
    const result = await browse(dist, Object.keys(pages), { chrome: undefined });
    expect(result).toEqual({ pages: 14, looked: 0, problems: [], failure: 'No Chrome, Chromium or Edge was found on this machine.' });
  });

  test('a browser that can’t start is said, and the check goes on', async () => {
    const result = await browse(dist, Object.keys(pages), { chrome: path.join(dist, 'not-a-browser') });
    expect(result.looked).toBe(0);
    expect(result.failure).toMatch(/browser/);
  });
});
