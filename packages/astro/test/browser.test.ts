import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { allowedHosts, browse, browserLine, builtFile, carriesScript, findChrome, hiddenSince, hostAllowed, lookProblems } from '../src/browser.js';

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

  test('a page that shows nothing stops a change, and words that are hard to read or a page too wide for a computer are said', () => {
    const view = { wide: 0, text: 400, all: 400, low: [], lows: 0 };
    const four = [
      { ...view, width: 390, dark: false },
      { ...view, width: 390, dark: true },
      { ...view, width: 1280, dark: false },
      { ...view, width: 1280, dark: true },
    ];
    expect(lookProblems('index.html', { ...quiet, views: four })).toEqual([]);
    const hidden = lookProblems('index.html', { ...quiet, text: 0, views: four.map((each) => ({ ...each, text: 0 })) });
    expect(hidden.map(({ level, message }) => `${level} ${message}`)).toEqual(['error This page shows no words at all at any width, in light or in dark: everything in it is hidden.']);
    // A page with next to nothing in it isn't hidden: it is short.
    expect(lookProblems('index.html', { ...quiet, text: 0, views: four.map((each) => ({ ...each, text: 0, all: 12 })) })).toEqual([]);
    const found = lookProblems('index.html', {
      ...quiet,
      views: four.map((each) => ({ ...each, ...(each.dark ? { low: [{ words: 'Opening hours', ratio: 1.2 }], lows: 3 } : {}), ...(each.width === 1280 ? { wide: 300 } : {}) })),
    });
    // Grey that is only hard to read is a warning.
    expect(lookProblems('index.html', { ...quiet, views: four.map((each) => ({ ...each, low: [{ words: 'Small print', ratio: 2.4 }], lows: 1 })) }).map(({ level, message }) => `${level} ${message}`)).toEqual([
      'warn Some words on this page are hard to read at any width, in light and in dark: “Small print” has a contrast of 2.4 against what is behind it, where text needs 4.5, or 3 when it is large.',
    ]);
    expect(found.map(({ level, message }) => `${level} ${message}`)).toEqual([
      'error Some words on this page can’t be seen on a phone in dark, and on a computer in dark: “Opening hours” has a contrast of 1.2 against what is behind it, where text needs 4.5, or 3 when it is large. 3 pieces of text are like it.',
      'warn On a computer this page scrolls sideways: it is 300 px wider than a 1280 px screen.',
    ]);
  });

  test('a page that froze the browser says that and nothing else', () => {
    const found = lookProblems('game/index.html', { ...quiet, stuck: true, errors: ['x'] }, quiet);
    expect(found.map(({ message }) => message)).toEqual(['A script on this page never lets go of the browser, so the page freezes for a visitor and couldn’t be looked at.']);
  });
});

describe('a page that shows less than it did on the main branch', () => {
  const view = (text: number, all: number, width = 390, dark = false) => ({ width, dark, wide: 0, text, all, low: [], lows: 0 });
  const four = (text: number, all: number) => [view(text, all), view(text, all, 390, true), view(text, all, 1280), view(text, all, 1280, true)];

  test('holding as much and showing far less is said once, with the numbers', () => {
    const found = hiddenSince({ 'index.html': four(1200, 3500) }, { 'index.html': four(3400, 3500) });
    expect(found).toEqual([
      {
        level: 'warn',
        file: 'index.html',
        line: 1,
        message: 'This page shows less than it does on the main branch at any width, in light and in dark: 1,200 characters of text where the main branch shows 3,400, and the page still holds 3,500. Something in this change hides part of it.',
        fix: 'If the words moved into a tab, a details or a step on purpose, there is nothing to fix. If not, look in src/styles/custom.css, and in a block or a layout of the site’s own, for display: none, visibility: hidden, opacity: 0, a font size of 0 or a height of 0, and take it out.',
      },
    ]);
  });

  test('only the views it is true of are named', () => {
    const [problem] = hiddenSince({ 'index.html': [view(100, 900), view(880, 900, 1280)] }, { 'index.html': [view(880, 900), view(880, 900, 1280)] });
    expect(problem?.message).toMatch(/^This page shows less than it does on the main branch on a phone in light: 100 characters/);
  });

  test('a page that was cut, a page that is new, a page with more folded away and a page that shows a little less say nothing', () => {
    // Words taken out of the page are a change to its content, which the comparison shows.
    expect(hiddenSince({ 'index.html': four(1000, 1100) }, { 'index.html': four(3400, 3500) })).toEqual([]);
    expect(hiddenSince({ 'new/index.html': four(100, 3500) }, {})).toEqual([]);
    expect(hiddenSince({ 'index.html': four(3380, 3500) }, { 'index.html': four(3400, 3500) })).toEqual([]);
    // A closed details that is new: more is hidden, and nothing that was shown is gone.
    expect(hiddenSince({ 'index.html': four(3400, 4500) }, { 'index.html': four(3400, 3500) })).toEqual([]);
    // One section of a long page, hidden: a tenth of it.
    expect(hiddenSince({ 'index.html': four(3050, 3500) }, { 'index.html': four(3400, 3500) })).toHaveLength(1);
    expect(hiddenSince({ 'index.html': four(0, 30) }, { 'index.html': four(30, 30) })).toEqual([]);
  });
});

describe('the line at the end of the check', () => {
  test('says how many were opened, or why none was', () => {
    expect(browserLine({ pages: 0, looked: 0, problems: [] })).toBeUndefined();
    expect(browserLine({ pages: 3, looked: 3, problems: [] })).toBe('3 pages opened in a browser, at a phone’s width and a computer’s, in light and in dark. Nothing found. Text over a picture or a gradient isn’t measured, so look at it yourself.');
    expect(browserLine({ pages: 12, looked: 12, scripted: 2, problems: [] })).toBe(
      '12 pages opened in a browser, at a phone’s width and a computer’s, in light and in dark. The 2 with a script were opened with scripts off too. Nothing found. Text over a picture or a gradient isn’t measured, so look at it yourself.',
    );
    expect(browserLine({ pages: 1, looked: 1, scripted: 1, problems: [] })).toContain('It has a script, and was opened with scripts off too.');
    expect(browserLine({ pages: 9, looked: 4, problems: [] })).toContain('4 of 9 pages opened');
    expect(browserLine({ pages: 1, looked: 0, problems: [], failure: 'No Chrome, Chromium or Edge was found on this machine.' })).toBe(
      '1 page wasn’t opened in a browser. No Chrome, Chromium or Edge was found on this machine. Set CARAPACE_CHROME to where one is, or run the check where there is one.',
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
    // Three pages with no script, which only a look at every page finds: one a style hides, one with words the colour of the page, one too wide for a computer.
    'hidden/index.html': page(words, '<style>main { display: none; }</style>'),
    'faint/index.html': page(`${words}<p style="color: #fdfdfd">Words nobody can read, in light.</p>`),
    // White words over a photo laid behind them by position: what is behind them isn't one colour, so nothing is said.
    'cover/index.html': page(`${words}<div style="position: relative; height: 200px"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" style="position: absolute; inset: 0; width: 100%; height: 100%"><p style="position: relative; color: #fff">Words over a photo of the workshop.</p></div>`),
    // A band as wide as the screen on a page long enough to scroll. Where the scrollbar takes room the page is narrower than the band, and nothing scrolls sideways.
    'band/index.html': page(`${words}<div style="width: 100vw; margin-inline: calc(50% - 50vw)">A band from edge to edge</div><div style="height: 3000px"></div>`, '<style>body { margin: 0; overflow-x: clip; }</style>'),
    'broad/index.html': page(`${words}<div style="width: 1600px">A row that is too wide</div>`),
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
    const said = result.problems.map(({ file, message }) => `${file}  ${message}`);
    // Every page is opened, the ones with no script too.
    expect(result).toMatchObject({ pages: 20, looked: 20, scripted: 14 });
    expect(said.filter((line) => line.startsWith('band/'))).toEqual([]);
    expect(said.filter((line) => line.startsWith('cover/'))).toEqual([]);
    expect(said.filter((line) => line.startsWith('plain/'))).toEqual([]);
    expect(said).toContain('hidden/index.html  This page shows no words at all at any width, in light or in dark: everything in it is hidden.');
    expect(said.find((line) => line.startsWith('faint/'))).toMatch(/^faint\/index\.html  Some words on this page can’t be seen at any width, in light and in dark: “Words nobody can read, in light\.” has a contrast of 1 against/);
    expect(said.filter((line) => line.startsWith('broad/')).map((line) => line.replace(/\d+ px wider/, 'N px wider'))).toEqual([
      'broad/index.html  On a computer this page scrolls sideways: it is N px wider than a 1280 px screen.',
      'broad/index.html  On a phone this page scrolls sideways: it is N px wider than a 390 px screen.',
    ]);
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
    for (const folder of ['calls/', 'throws/', 'moves/', 'breach/', 'late/', 'hidden/', 'faint/']) expect(stops(folder), folder).toContain('error');
    for (const folder of ['says/', 'wide/', 'drawn/', 'loops/']) expect(stops(folder), folder).toEqual(['warn']);
    // A request made two and a half seconds after the page loads is still seen, without waiting that long.
    expect(said).toContain('late/index.html  This page asks another site for something while it runs: late.example.');
    // A loop that never ends is said, and doesn't hold the check.
    expect(said).toContain('loops/index.html  A script on this page never lets go of the browser, so the page freezes for a visitor and couldn’t be looked at.');
    // An alert is closed, an address with a space and an accent is not "moved", and a listed host's empty answer is not the page's error.
    for (const quiet of ['asks/', 'café menu/', 'listed/']) expect(said.filter((line) => line.startsWith(quiet))).toEqual([]);
    // One finding each, and nothing else.
    expect(result.problems).toHaveLength(13);
  });

  test('a page with part of it hidden by a style is found against the page as it was', { timeout: 120_000 }, async () => {
    expect(chrome, 'CI must have a browser').toBeTruthy();
    const [was, now] = [mkdtempSync(path.join(tmpdir(), 'carapace-browser-main-')), mkdtempSync(path.join(tmpdir(), 'carapace-browser-change-'))];
    const long = `<h2>What we do</h2>${words}<div class="more">${words.repeat(3)}</div>`;
    const tabs = `${words}<div hidden>${words.repeat(3)}</div>`;
    const sites: [string, Record<string, string>][] = [
      [was, { 'part/index.html': page(long), 'small/index.html': page(long), 'tabs/index.html': page(tabs), 'cut/index.html': page(long) }],
      [
        now,
        {
          // A style hides most of the page, another draws most of it with no size, one page hid as much before, and one lost its words.
          'part/index.html': page(long, '<style>.more { display: none; }</style>'),
          'small/index.html': page(long, '<style>.more { font-size: 0; }</style>'),
          'tabs/index.html': page(tabs),
          'cut/index.html': page(`<h2>What we do</h2>${words}`),
        },
      ],
    ];
    for (const [folder, files] of sites) {
      for (const [file, html] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
        writeFileSync(path.join(folder, file), html);
      }
    }
    try {
      const files = Object.keys(sites[0]?.[1] ?? {});
      const [before, after] = [await browse(was, files, { chrome }), await browse(now, files, { chrome })];
      // Neither site has a finding of its own: no page is all hidden.
      expect([...before.problems, ...after.problems]).toEqual([]);
      const found = hiddenSince(after.shown ?? {}, before.shown ?? {});
      expect(found.map(({ level, file }) => `${level} ${file}`)).toEqual(['warn part/index.html', 'warn small/index.html']);
      expect(found[0]?.message).toMatch(/^This page shows less than it does on the main branch at any width, in light and in dark: \d+ characters of text where the main branch shows \d+/);
    } finally {
      for (const folder of [was, now]) rmSync(folder, { recursive: true, force: true });
    }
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
    expect(result).toEqual({ pages: 20, looked: 0, scripted: 14, problems: [], failure: 'No Chrome, Chromium or Edge was found on this machine.' });
  });

  test('a browser that can’t start is said, and the check goes on', async () => {
    const result = await browse(dist, Object.keys(pages), { chrome: path.join(dist, 'not-a-browser') });
    expect(result.looked).toBe(0);
    expect(result.failure).toMatch(/browser/);
  });
});
