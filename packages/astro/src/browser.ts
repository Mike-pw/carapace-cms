import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Problem } from './check/page.js';

/**
 * The built pages, opened in a real browser (SPEC.md, "Hard checks, not a
 * second opinion", layer 3; step L7). It judges what a page's scripts do, not
 * what their source looks like.
 *
 * Nothing is installed for it. It starts a Chrome that is already on the
 * machine and speaks to it over a pipe, with the browser's own protocol. No
 * request of a page leaves the machine: the site's own files are answered
 * from the built folder, and a request to anywhere else is stopped and named.
 */

/** Where a Chrome, a Chromium or an Edge usually is. Edge is the same engine, and every Windows has one. */
function usualPlaces(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): string[] {
  if (platform === 'darwin') {
    const apps = ['/Applications', ...(env.HOME ? [path.join(env.HOME, 'Applications')] : [])];
    return apps.flatMap((folder) => [
      `${folder}/Google Chrome.app/Contents/MacOS/Google Chrome`,
      `${folder}/Chromium.app/Contents/MacOS/Chromium`,
      `${folder}/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`,
    ]);
  }
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((root): root is string => Boolean(root));
    return roots.flatMap((root) => [
      path.win32.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.win32.join(root, 'Chromium', 'Application', 'chrome.exe'),
      path.win32.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ]);
  }
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'];
  return (env.PATH ?? '').split(':').filter(Boolean).flatMap((folder) => names.map((name) => path.join(folder, name)));
}

/** The browser to use: the one the environment names, or the first found where one usually is. Nothing when there is none. */
export function findChrome(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, exists: (file: string) => boolean = existsSync): string | undefined {
  const named = [env.CARAPACE_CHROME, env.CHROME_PATH, env.CHROME_BIN].filter((file): file is string => Boolean(file));
  return [...named, ...usualPlaces(platform, env)].find((file) => exists(file));
}

interface Message {
  id?: number;
  method?: string;
  sessionId?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
}

/** One running browser, spoken to over its pipe: a message is JSON with a zero byte after it. */
class Browser {
  private next = 0;
  private readonly waiting = new Map<number, { yes: (result: Record<string, unknown>) => void; no: (error: Error) => void }>();
  private readonly listeners = new Set<(message: Message) => void>();
  private buffer = Buffer.alloc(0);
  private closed = false;

  private constructor(
    private readonly child: ChildProcess,
    private readonly profile: string,
  ) {
    const [, , , , from] = child.stdio;
    from?.on('data', (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      for (let end = this.buffer.indexOf(0); end >= 0; end = this.buffer.indexOf(0)) {
        const text = this.buffer.subarray(0, end).toString('utf8');
        this.buffer = this.buffer.subarray(end + 1);
        let message: Message;
        try {
          message = JSON.parse(text) as Message;
        } catch {
          continue;
        }
        const asked = message.id === undefined ? undefined : this.waiting.get(message.id);
        if (asked && message.id !== undefined) {
          this.waiting.delete(message.id);
          if (message.error) asked.no(new Error(message.error.message));
          else asked.yes(message.result ?? {});
        } else {
          for (const listener of this.listeners) listener(message);
        }
      }
    });
    const gone = (): void => {
      this.closed = true;
      for (const { no } of this.waiting.values()) no(new Error('The browser closed.'));
      this.waiting.clear();
    };
    child.on('exit', gone);
    child.on('error', gone);
    // A write to a browser that has gone must not end the check.
    child.stdio[3]?.on('error', gone);
  }

  /**
   * Starts the browser with the network shut. A page's ordinary requests are stopped and answered by `look`.
   * These switches are for what that can't see: a WebSocket, WebRTC, a worker's own request, a name looked up
   * ahead of time. Every name fails to resolve, everything else is sent to a proxy that isn't there, and
   * WebRTC may not go round the proxy.
   */
  static start(chrome: string, sandbox = true): Browser {
    const profile = mkdtempSync(path.join(tmpdir(), 'carapace-browser-'));
    const child = spawn(
      chrome,
      [
        '--headless=new',
        '--remote-debugging-pipe',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--disable-gpu',
        '--mute-audio',
        '--host-resolver-rules=MAP * ~NOTFOUND',
        '--proxy-server=http://127.0.0.1:1',
        '--proxy-bypass-list=<-loopback>',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        ...(sandbox ? [] : ['--no-sandbox']),
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
    );
    return new Browser(child, profile);
  }

  get gone(): boolean {
    return this.closed;
  }

  /** Asks the browser one thing. An answer that doesn't come in time is an error, so a page can never hold the check. */
  send(method: string, params: Record<string, unknown> = {}, sessionId?: string, time = answerTime): Promise<Record<string, unknown>> {
    if (this.closed) return Promise.reject(new Error('The browser closed.'));
    return new Promise((yes, no) => {
      const id = ++this.next;
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        no(new Error(`The browser didn’t answer ${method} in time.`));
      }, time);
      this.waiting.set(id, {
        yes: (result) => {
          clearTimeout(timer);
          yes(result);
        },
        no: (error) => {
          clearTimeout(timer);
          no(error);
        },
      });
      (this.child.stdio[3] as NodeJS.WritableStream).write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
    });
  }

  listen(listener: (message: Message) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Ends the browser, waits for it to go, and takes its folder away. */
  async close(): Promise<void> {
    const ended = this.child.exitCode !== null || this.child.signalCode !== null ? Promise.resolve() : new Promise<void>((yes) => this.child.once('exit', () => yes()));
    this.closed = true;
    this.child.kill('SIGKILL');
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([ended, new Promise<void>((yes) => (timer = setTimeout(yes, 3000)))]);
    clearTimeout(timer);
    try {
      rmSync(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // The browser can hold a file for a moment after it ends. The folder is in the system's temporary folder.
    }
  }
}

/** How long the browser gets to answer one question, in milliseconds. */
const answerTime = 10_000;

/** The address the built site is opened at. It is never asked of the network: every request to it is answered from the built folder. */
const origin = 'https://carapace-check.invalid';

const types: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  webmanifest: 'application/manifest+json',
  xml: 'application/xml',
  txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  pdf: 'application/pdf',
};

/** The largest built file a page is handed, in bytes. A larger one is answered as missing. */
const largestFile = 64 * 1024 * 1024;

/**
 * The built file an address of the site is, or nothing. Never a file outside the built folder, by a path
 * or by a link. A site with a base path names its files under it (`/docs/_astro/x.js`) and builds them
 * without it, so an address that isn't found is tried again with its first part taken off.
 */
export function builtFile(dist: string, pathname: string): string | undefined {
  let wanted: string;
  let inside: string;
  try {
    wanted = decodeURIComponent(pathname);
    inside = realpathSync(dist);
  } catch {
    return undefined;
  }
  if (wanted.includes('\0')) return undefined;
  const parts = wanted.split('/').filter(Boolean);
  for (let from = 0; from <= Math.min(Math.max(parts.length - 1, 0), 3); from++) {
    const file = path.resolve(inside, ...parts.slice(from));
    if (file !== inside && !file.startsWith(inside + path.sep)) return undefined;
    try {
      const found = statSync(file).isDirectory() ? path.join(file, 'index.html') : file;
      const real = realpathSync(found);
      if (real !== inside && !real.startsWith(inside + path.sep)) return undefined;
      const { size } = statSync(real);
      if (statSync(real).isFile() && size <= largestFile) return real;
    } catch {
      // Not there. Try without the first part.
    }
  }
  return undefined;
}

const attribute = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return found ? (found[1] ?? found[2] ?? found[3] ?? '') : undefined;
};

/**
 * The hosts a page's own policy lets it reach, read from its meta tag, as the policy writes them:
 * `player.vimeo.com`, or `*.example.com` for every name under one. The settings file is where they come from.
 */
export function allowedHosts(html: string): string[] {
  const hosts = new Set<string>();
  for (const [, tag = ''] of html.matchAll(/<meta\b([^>]*)>/gi)) {
    if (attribute(tag, 'http-equiv')?.toLowerCase() !== 'content-security-policy') continue;
    const policy = (attribute(tag, 'content') ?? '').replaceAll('&#39;', "'").replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&');
    for (const word of policy.split(/[\s;]+/)) {
      const host = /^(?:https?:\/\/)?((?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::(?:443|80|\*))?(?:\/|$)/i.exec(word)?.[1];
      if (host) hosts.add(host.toLowerCase());
    }
  }
  // The build's own analytics snippet loads its script from one host and reports to another. The policy names
  // the second, and lets the first through because the build's own script adds it.
  if (hosts.has('cloudflareinsights.com')) hosts.add('static.cloudflareinsights.com');
  return [...hosts];
}

/** Whether a host is one the policy lists, by its name or under a `*.` entry. */
export const hostAllowed = (allowed: readonly string[], host: string): boolean => {
  const name = host.toLowerCase().replace(/:(?:443|80)$/, '');
  return allowed.some((entry) => (entry.startsWith('*.') ? name.endsWith(entry.slice(1)) : name === entry));
};

/** What a `script` holds when the browser doesn't run it: data. */
const dataTypes = new Set(['application/json', 'application/ld+json', 'importmap', 'speculationrules', 'text/plain']);

/** Whether a built page carries something that runs: a script that isn't data, or an attribute such as `onclick`. */
export function carriesScript(html: string): boolean {
  for (const [, tag = ''] of html.matchAll(/<script\b([^>]*)>/gi)) {
    if (!dataTypes.has((attribute(tag, 'type') ?? '').trim().toLowerCase())) return true;
  }
  return /<[a-z][^>]*\son[a-z]+\s*=/i.test(html);
}

/** What one look at one page found. */
interface Look {
  outside: string[];
  /** What a script threw and nothing caught. */
  errors: string[];
  /** What a script wrote to the console as an error. The script went on. */
  said: string[];
  breaches: string[];
  /** Where the page went by itself, when it left the address it was opened at. */
  moved?: string;
  wide: number;
  /** How many characters of text a visitor can see in the page's main part. */
  text: number;
  /** Set when the page kept the browser so busy that it couldn't be measured: a loop that never ends. */
  stuck?: true;
  /** The page as a visitor sees it, at each width, in light and in dark. Left out by the look with scripts off. */
  views?: View[];
}

/** One look at the page as a visitor sees it. */
export interface View {
  /** The screen's width, in CSS pixels. */
  width: number;
  dark: boolean;
  /** How far the page runs past the screen's edge. */
  wide: number;
  /** How many characters of text can be seen in the page's main part, and how many it holds, seen or not. */
  text: number;
  all: number;
  /** Words that are hard to read against what is behind them, the first few, and how many there are. */
  low: { words: string; ratio: number }[];
  lows: number;
}

/** The width of a phone, in CSS pixels. */
const phone = { width: 390, height: 844 };
/** The width of a computer's screen. */
const computer = { width: 1280, height: 800 };
/** The four ways every page is looked at. The first is how it is opened. */
const ways: readonly { size: typeof phone; dark: boolean }[] = [
  { size: phone, dark: false },
  { size: phone, dark: true },
  { size: computer, dark: false },
  { size: computer, dark: true },
];
/** Large text with less contrast than this against what is behind it is hard to read (WCAG AA, for text of 24px, or of 18.66px in bold). */
const leastContrast = 3;
/** The same for text of any other size (WCAG AA). The theme's named colours are held to it too. */
const textContrast = 4.5;
/** Under this the words are the colour of what is behind them, near enough: nobody can see them. */
const unseen = 1.5;
/** A page that holds fewer characters than this has too little to say that it is hidden. */
const fewWords = 40;
/**
 * How long a page's scripts get after it has loaded, in milliseconds of the page's own clock. The browser
 * runs that clock forward without waiting, so a script that waits three seconds before it acts is still seen,
 * and the look takes a fraction of that. `settleAtMost` is the real time it may take.
 */
const settle = 3000;
const settleAtMost = 1500;
/** How long a page gets to load, and to answer when it is measured. */
const pageTime = 8000;
const measureTime = 5000;

/**
 * The text a visitor can see: every text node whose element is drawn. Read the same way with scripts on and off.
 * And how well each piece of it can be read: its colour against the colour behind it, as the browser worked both out.
 * A canvas turns any colour the browser knows into red, green and blue. Text over a picture or a gradient is left out,
 * since what is behind it isn't one colour. Transitions are turned off first, so a colour is never caught half way.
 */
const measure = `(() => {
  if (!window.__carapaceStill) {
    window.__carapaceStill = true;
    try {
      const still = new CSSStyleSheet();
      still.replaceSync('*, *::before, *::after { transition: none !important; }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, still];
    } catch {}
  }
  const main = document.querySelector('main') ?? document.body;
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (colour) => {
    if (!ctx) return [0, 0, 0, 0];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const light = ([r, g, b]) => {
    const part = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const behind = (element) => {
    const layers = [];
    for (let each = element; each; each = each.parentElement) {
      const style = getComputedStyle(each);
      if (style.backgroundImage !== 'none') return undefined;
      const colour = rgba(style.backgroundColor);
      if (colour[3] > 0) layers.push(colour);
      if (colour[3] === 1) break;
    }
    // Nothing solid up to the top: the browser's own page colour is behind, white, or near black where the page says it suits dark.
    if (layers.length === 0 || layers[layers.length - 1][3] < 1) {
      const dark = matchMedia('(prefers-color-scheme: dark)').matches && getComputedStyle(document.documentElement).colorScheme.includes('dark');
      layers.push(dark ? [18, 18, 18, 1] : [255, 255, 255, 1]);
    }
    let back = layers.pop();
    while (layers.length) back = over(layers.pop(), back);
    return back;
  };
  let text = 0;
  let all = 0;
  const low = [];
  const seen = new Set();
  if (main) {
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const words = node.nodeValue.trim();
      if (!words || !parent || parent.closest('script, style, template, noscript')) continue;
      all += words.length;
      if (parent.checkVisibility && !parent.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      // Words drawn with no size take no room on the page: a font size of 0, or a box squeezed to nothing.
      const drawn = document.createRange();
      drawn.selectNodeContents(node);
      const room = drawn.getBoundingClientRect();
      if (room.width === 0 || room.height === 0) continue;
      text += words.length;
      if (!ctx || seen.has(parent) || seen.size >= 800) continue;
      seen.add(parent);
      const back = behind(parent);
      if (!back) continue;
      const front = over(rgba(getComputedStyle(parent).color), back);
      const [a, b] = [light(front), light(back)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const type = getComputedStyle(parent);
      const size = parseFloat(type.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(type.fontWeight) >= 700);
      if (ratio >= (large ? ${leastContrast} : ${textContrast})) continue;
      // A control that is switched off is let off, as WCAG lets it.
      if (parent.closest(':disabled, [aria-disabled="true"]')) continue;
      // What is really under the words, where they are drawn: a picture laid behind them by position isn't in their own chain.
      parent.scrollIntoView({ block: 'center', behavior: 'instant' });
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const under = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!under.includes(parent)) continue;
      if (under.some((each) => /^(img|picture|video|canvas|svg|iframe|object)$/i.test(each.tagName) || getComputedStyle(each).backgroundImage !== 'none')) continue;
      low.push({ words: words.slice(0, 40), ratio: Math.round(ratio * 10) / 10 });
    }
    if (low.length) scrollTo(0, 0);
  }
  const root = document.documentElement;
  // Against the screen's whole width. A scrollbar that takes room makes the page a little narrower than that,
  // and a band 100vw wide is then wider than the page without anything scrolling sideways.
  const probe = document.createElement('div');
  probe.style.cssText = 'position: fixed; left: 0; top: 0; width: 100vw; height: 0; visibility: hidden;';
  root.append(probe);
  const screen = probe.getBoundingClientRect().width;
  probe.remove();
  return { wide: Math.max(0, Math.round(root.scrollWidth - Math.max(root.clientWidth, screen))), text, all, low: low.slice(0, 3), lows: low.length };
})()`;

/** A page's own words, made fit for one line of a report: no control characters, and not long. */
const short = (text: string): string =>
  text
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, 160);

const wait = (ms: number): { done: Promise<void>; clear: () => void } => {
  let timer: NodeJS.Timeout | undefined;
  const done = new Promise<void>((yes) => (timer = setTimeout(yes, ms)));
  return { done, clear: () => clearTimeout(timer) };
};

/**
 * Opens one page once, in a tab of its own, and says what it did. What the page kept in the browser is
 * taken away after, so no look sees another's. `scripts` off is the second look, at what is left without them.
 * `runs` is false for a page that carries no script, which has nothing to wait for.
 */
async function look(browser: Browser, browserContextId: string, dist: string, address: string, allowed: readonly string[], scripts: boolean, runs = true): Promise<Look> {
  const found: Look = { outside: [], errors: [], said: [], breaches: [], wide: 0, text: 0 };
  let stop: () => void = () => {};
  let tab: string | undefined;
  try {
    const { targetId } = (await browser.send('Target.createTarget', { url: 'about:blank', browserContextId })) as { targetId: string };
    tab = targetId;
    const { sessionId } = (await browser.send('Target.attachToTarget', { targetId, flatten: true })) as { sessionId: string };
    const send = (method: string, params: Record<string, unknown> = {}, time?: number): Promise<Record<string, unknown>> => browser.send(method, params, sessionId, time);
    const quietly = (method: string, params: Record<string, unknown>): void => void send(method, params).catch(() => {});
    // As the browser writes it, so an address with a space or an accent is the same on both sides.
    const wanted = new URL(origin + address).href;
    let loaded: () => void = () => {};
    const whenLoaded = new Promise<void>((yes) => (loaded = yes));
    let ran: () => void = () => {};
    const whenRun = new Promise<void>((yes) => (ran = yes));
    let mainFrame = '';
    // A listed host is answered with nothing, so a script that reads its answer fails here and not on the live site.
    let answeredEmpty = false;

    stop = browser.listen((message) => {
      if (message.sessionId !== sessionId) return;
      const params = (message.params ?? {}) as Record<string, any>;
      if (message.method === 'Fetch.requestPaused') {
        const requestId = params.requestId as string;
        let url: URL;
        try {
          url = new URL(params.request.url as string);
        } catch {
          quietly('Fetch.failRequest', { requestId, errorReason: 'Failed' });
          return;
        }
        if (url.origin === origin) {
          let answer = { responseCode: 404, responseHeaders: [{ name: 'Content-Type', value: 'text/plain' }], body: '' };
          try {
            const file = builtFile(dist, url.pathname);
            if (file) answer = { responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: types[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream' }], body: readFileSync(file).toString('base64') };
          } catch {
            // A file that can't be read is a file that isn't there.
          }
          quietly('Fetch.fulfillRequest', { requestId, ...answer });
        } else if (url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'about:') {
          quietly('Fetch.continueRequest', { requestId });
        } else {
          // Nothing leaves the machine. A host the page's own policy lists gets an empty answer, and any other is a finding.
          if (params.resourceType === 'Document' && params.frameId === mainFrame) {
            found.moved = url.origin;
            // The page has left, so its load never comes.
            loaded();
          } else if (!hostAllowed(allowed, url.host)) found.outside.push(url.host);
          else if (params.resourceType === 'Fetch' || params.resourceType === 'XHR') answeredEmpty = true;
          quietly('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }], body: '' });
        }
      } else if (message.method === 'Runtime.exceptionThrown') {
        const details = params.exceptionDetails ?? {};
        found.errors.push(short(String(details.exception?.description ?? details.text ?? 'An error')).split(' at ')[0] ?? 'An error');
      } else if (message.method === 'Runtime.consoleAPICalled' && params.type === 'error') {
        found.said.push(short((params.args as { value?: unknown; description?: string }[]).map((arg) => String(arg.value ?? arg.description ?? '')).join(' ')));
      } else if (message.method === 'Audits.issueAdded' && params.issue?.code === 'ContentSecurityPolicyIssue') {
        const details = params.issue.details?.contentSecurityPolicyIssueDetails ?? {};
        // A policy that only reports stops nothing.
        if (details.isReportOnly) return;
        let blocked = String(details.blockedURL ?? '');
        try {
          blocked = new URL(blocked).host || blocked;
        } catch {
          // Not an address: "inline" or "eval".
        }
        found.breaches.push(`${short(String(details.violatedDirective ?? 'the policy'))}${blocked ? ` (${short(blocked)})` : ''}`);
      } else if (message.method === 'Page.frameNavigated' && !params.frame?.parentId) {
        const url = String(params.frame?.url ?? '');
        if (url.startsWith(origin) && url.split('#')[0] !== wanted.split('#')[0] && url !== 'about:blank') found.moved = short(url.slice(origin.length));
      } else if (message.method === 'Page.javascriptDialogOpening') {
        // An alert holds the page until it is answered. Nobody is here to answer it.
        quietly('Page.handleJavaScriptDialog', { accept: false });
      } else if (message.method === 'Emulation.virtualTimeBudgetExpired') {
        ran();
      } else if (message.method === 'Page.loadEventFired') {
        loaded();
      }
    });

    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Audits.enable')]);
    mainFrame = String(((await send('Page.getFrameTree')).frameTree as { frame: { id: string } }).frame.id);
    await send('Emulation.setDeviceMetricsOverride', { ...phone, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    if (!scripts) await send('Emulation.setScriptExecutionDisabled', { value: true });
    // A page whose script never lets go doesn't answer this either. The wait below is what ends it.
    void send('Page.navigate', { url: wanted }, pageTime * 2).catch(() => {});
    const limit = wait(pageTime);
    await Promise.race([whenLoaded, limit.done]);
    limit.clear();
    if (scripts && runs) {
      const real = wait(settleAtMost);
      await send('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: settle }).catch(() => ran());
      await Promise.race([whenRun, real.done]);
      real.clear();
    }
    type Measured = Omit<View, 'width' | 'dark'>;
    const measured = async (): Promise<Measured> => {
      const { result } = (await send('Runtime.evaluate', { expression: measure, returnByValue: true }, measureTime)) as { result?: { value?: Partial<Measured> } };
      return { wide: result?.value?.wide ?? 0, text: result?.value?.text ?? 0, all: result?.value?.all ?? 0, low: result?.value?.low ?? [], lows: result?.value?.lows ?? 0 };
    };
    try {
      const first = await measured();
      found.wide = first.wide;
      found.text = first.text;
      // With scripts on, the page a visitor gets is looked at the other three ways too, without opening it again.
      if (scripts && found.moved === undefined) {
        found.views = [{ width: phone.width, dark: false, ...first }];
        for (const { size, dark } of ways.slice(1)) {
          await send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: size === phone });
          await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
          found.views.push({ width: size.width, dark, ...(await measured()) });
        }
      }
    } catch (error) {
      if (browser.gone) throw error;
      found.stuck = true;
    }
    if (answeredEmpty) found.errors = [];
  } finally {
    stop();
    // Closing the tab ends its page, whatever the page is doing.
    if (tab) await browser.send('Target.closeTarget', { targetId: tab }).catch(() => {});
    await browser.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' }).catch(() => {});
    await browser.send('Storage.clearCookies', { browserContextId }).catch(() => {});
  }
  return found;
}

export interface BrowserResult {
  /** How many pages the site has, and how many of those were opened. */
  pages: number;
  looked: number;
  /** How many of the pages carry a script. Those are opened a second time, with scripts off. */
  scripted?: number;
  problems: Problem[];
  /** Why no page was opened, when none was. */
  failure?: string;
  /** What each page that was opened shows, by its file: the four views of it. For comparing with the main branch. */
  shown?: Record<string, View[]>;
}

/** How long the pages are opened for, in milliseconds. Past it no new page is started, and the result says how many were. */
export const browserTime = 90_000;

const warn = (file: string, message: string, fix: string): Problem => ({ level: 'warn', file, line: 1, message, fix });
/**
 * Four findings stop a change (decided by Mike 2026-12-30, after a beta of warnings with no false alarm): a script
 * that fails, something the page's own policy stopped, a request to a site the settings don't list, and a page that
 * sends its visitor away. Each is a page that is broken or that does what nobody approved. The rest stay warnings.
 */
const refuse = (file: string, message: string, fix: string): Problem => ({ level: 'error', file, line: 1, message, fix });
const list = (items: readonly string[]): string => {
  const each = [...new Set(items)];
  return each.slice(0, 3).join(', ') + (each.length > 3 ? ` and ${each.length - 3} more` : '');
};

/** A page with scripts off must still show at least this share of what it shows with them on. */
const leastWithout = 0.5;

/** "on a phone in light and in dark", "on a computer in dark": the views a finding is about, said once each. */
function where(views: readonly View[]): string {
  const of = (width: number): string | undefined => {
    const at = views.filter((view) => view.width === width);
    if (at.length === 0) return undefined;
    const tones = [at.some(({ dark }) => !dark) ? 'in light' : '', at.some(({ dark }) => dark) ? 'in dark' : ''].filter(Boolean).join(' and ');
    return `on a ${width === phone.width ? 'phone' : 'computer'} ${tones}`;
  };
  return [of(phone.width), of(computer.width)].filter(Boolean).join(', and ');
}

/**
 * What the looks at one page say, as problems. `off` is the look with scripts off, for a page that carries one.
 * A page that shows nothing at all stops a change, as four of a script's findings do. The rest are for a person to weigh.
 */
export function lookProblems(file: string, on: Look, off?: Look): Problem[] {
  const found: Problem[] = [];
  if (on.stuck) {
    return [warn(file, 'A script on this page never lets go of the browser, so the page freezes for a visitor and couldn’t be looked at.', 'Look for a loop that never ends, or work done all at once that should be done a piece at a time.')];
  }
  if (on.errors.length > 0) {
    found.push(refuse(file, `A script on this page fails in a browser: ${list(on.errors)}`, 'Open the page with the browser’s console showing, fix what it says, and check the page still works with the script off.'));
  }
  if (on.said.length > 0) {
    found.push(warn(file, `A script on this page writes an error to the browser’s console: ${list(on.said)}`, 'Open the page with the browser’s console showing and see what it is about. If the page is right as it is, write it with console.warn, or take the line out.'));
  }
  if (on.breaches.length > 0) {
    found.push(
      refuse(file, `The page’s own security policy stopped something on this page: ${list(on.breaches)}.`, 'A script, a style or a frame the policy doesn’t allow is being added while the page runs. Take it out, or add it the way the guide for that kind of thing says, so the build can list it.'),
    );
  }
  if (on.outside.length > 0) {
    found.push(refuse(file, `This page asks another site for something while it runs: ${list(on.outside)}.`, 'A page reaches only the sites the settings list. If the person wants this service, add it in carapace.settings.json, which they approve. If not, take the request out.'));
  }
  if (on.moved !== undefined) {
    found.push(refuse(file, `This page sends the visitor to ${on.moved} by itself, with nothing clicked.`, 'To move a page, use a redirect in content/redirects.json. A script never sends a visitor somewhere they didn’t choose.'));
  }
  const views = on.views ?? [];
  const hidden = views.filter(({ text, all }) => text === 0 && all >= fewWords);
  if (hidden.length > 0) {
    found.push(
      refuse(
        file,
        `This page shows no words at all ${hidden.length === ways.length ? 'at any width, in light or in dark' : where(hidden)}: everything in it is hidden.`,
        'A style is hiding the page. Look in src/styles/custom.css, and in a block or a layout of the site’s own, for display: none, visibility: hidden or opacity: 0 on main, on body or on something that holds the whole page, and take it out.',
      ),
    );
  }
  const faint = views.filter(({ lows }) => lows > 0);
  if (faint.length > 0) {
    const [worst] = faint.flatMap(({ low }) => low).sort((a, b) => a.ratio - b.ratio);
    const most = Math.max(...faint.map(({ lows }) => lows));
    // Words nobody can see stop a change, as a hidden page does. Words that are only hard to read are for a person to weigh.
    found.push(
      ((worst?.ratio ?? 1) < unseen ? refuse : warn)(
        file,
        `Some words on this page ${(worst?.ratio ?? 1) < unseen ? 'can’t be seen' : 'are hard to read'} ${faint.length === ways.length ? 'at any width, in light and in dark' : where(faint)}: “${short(worst?.words ?? '')}” has a contrast of ${worst?.ratio ?? 1} against what is behind it, where text needs ${textContrast}, or ${leastContrast} when it is large${most > 1 ? `. ${most.toLocaleString('en')} pieces of text are like it` : ''}.`,
        'A colour was set by hand, most often in src/styles/custom.css or in a block of the site’s own, and it only suits light or only dark. Use the theme’s named colours (theme.md), which the check reads as pairs, or set the colour for both.',
      ),
    );
  }
  const wideOnComputer = views.find(({ width, wide }) => width === computer.width && wide > 0);
  if (wideOnComputer) {
    found.push(warn(file, `On a computer this page scrolls sideways: it is ${wideOnComputer.wide} px wider than a ${computer.width} px screen.`, 'Open the page at that width and find what sticks out: usually something given a fixed width, or pushed to one side. Let it shrink or wrap.'));
  }
  if (on.wide > 0) {
    found.push(warn(file, `On a phone this page scrolls sideways: it is ${on.wide} px wider than a ${phone.width} px screen.`, 'Open the page at that width and find what sticks out: usually a wide table, a long word or address, or a fixed width in a style.'));
  }
  if (off && on.text > 0 && off.text < on.text * leastWithout) {
    found.push(
      warn(
        file,
        `With scripts off this page shows ${off.text.toLocaleString('en')} characters of text, and with them on ${on.text.toLocaleString('en')}. A visitor or a search engine without scripts misses most of it.`,
        'Write the content into the page, and let the script only add to it. A block of Carapace’s is whole with scripts off.',
      ),
    );
  }
  return found;
}

/** Text that went out of sight counts as hidden once it is this share of what the main branch's page shows, and never under `fewWords`. */
const shareHidden = 0.05;

/**
 * Part of a page hidden by a change: a visitor sees less text than on the main branch, and the page holds that
 * much more text nobody sees. So words that were cut say nothing (less is shown, and no more is hidden), and a
 * closed details that was added says nothing (more is hidden, and no less is shown). A page with everything hidden is refused by its own look. This is the smaller case, which only
 * shows against the page as it was, since a page may hide words on purpose: a closed details, a tab, a step.
 * A warning, for a person to weigh: words moved into a tab are hidden on purpose too.
 */
export function hiddenSince(change: Readonly<Record<string, readonly View[]>>, main: Readonly<Record<string, readonly View[]>>): Problem[] {
  const found: Problem[] = [];
  for (const [file, views] of Object.entries(change)) {
    const before = main[file];
    if (!before) continue;
    const less = views.flatMap((view) => {
      const was = before.find(({ width, dark }) => width === view.width && dark === view.dark);
      if (!was) return [];
      // What a visitor no longer sees, and how much more the page holds out of sight. The smaller of the two went from seen to unseen.
      const went = Math.min(was.text - view.text, view.all - view.text - (was.all - was.text));
      return went >= Math.max(fewWords, was.text * shareHidden) ? [{ view, was }] : [];
    });
    const [worst] = [...less].sort((a, b) => a.view.text / a.was.text - b.view.text / b.was.text);
    if (!worst) continue;
    found.push(
      warn(
        file,
        `This page shows less than it does on the main branch ${less.length === ways.length ? 'at any width, in light and in dark' : where(less.map(({ view }) => view))}: ${worst.view.text.toLocaleString('en')} characters of text where the main branch shows ${worst.was.text.toLocaleString('en')}, and the page still holds ${worst.view.all.toLocaleString('en')}. Something in this change hides part of it.`,
        'If the words moved into a tab, a details or a step on purpose, there is nothing to fix. If not, look in src/styles/custom.css, and in a block or a layout of the site’s own, for display: none, visibility: hidden, opacity: 0, a font size of 0 or a height of 0, and take it out.',
      ),
    );
  }
  return found;
}

/** How many pages are open at once. */
const atOnce = 4;

/** A browser that answers, or nothing. On Linux a browser whose own sandbox can't start (a container, a runner) is started again without it. */
async function started(chrome: string): Promise<Browser | undefined> {
  const root = process.platform === 'linux' && process.getuid?.() === 0;
  for (const sandbox of root ? [false] : process.platform === 'linux' ? [true, false] : [true]) {
    let browser: Browser | undefined;
    try {
      browser = Browser.start(chrome, sandbox);
      await browser.send('Target.getTargets');
      return browser;
    } catch {
      await browser?.close();
    }
  }
  return undefined;
}

/**
 * Opens every built page, at a phone's width and a computer's, in light and in
 * dark. A page that carries a script is opened again with scripts off. `pages` are the built files, from the
 * built folder, with forward slashes, home page and short addresses first.
 */
export async function browse(dist: string, pages: readonly string[], options: { chrome?: string | undefined; time?: number } = {}): Promise<BrowserResult> {
  const every = pages.map((file) => {
    const html = readFileSync(path.join(dist, file), 'utf8');
    return { file, allowed: allowedHosts(html), script: carriesScript(html) };
  });
  const scripted = every.filter(({ script }) => script).length;
  if (every.length === 0) return { pages: 0, looked: 0, scripted, problems: [] };
  const chrome = 'chrome' in options ? options.chrome : findChrome();
  if (!chrome) return { pages: every.length, looked: 0, scripted, problems: [], failure: 'No Chrome, Chromium or Edge was found on this machine.' };

  const browser = await started(chrome);
  if (!browser) return { pages: every.length, looked: 0, scripted, problems: [], failure: 'The browser couldn’t be started.' };
  const found = new Map<string, Problem[]>();
  const shown: Record<string, View[]> = {};
  const until = Date.now() + (options.time ?? browserTime);
  // The pages with a script first: they take longest, and they are the ones that can do something.
  const queue = [...every.filter(({ script }) => script), ...every.filter(({ script }) => !script)];
  const worker = async (): Promise<void> => {
    // Each worker has a window of its own, so two pages open at once share nothing.
    const { browserContextId } = (await browser.send('Target.createBrowserContext')) as { browserContextId: string };
    for (let next = queue.shift(); next && !browser.gone && Date.now() <= until; next = queue.shift()) {
      const { file, allowed, script } = next;
      const address = `/${file.replace(/(^|\/)index\.html$/, '$1')}`;
      try {
        const on = await look(browser, browserContextId, dist, address, allowed, true, script);
        // A page with no script is the same with scripts off, so it is opened once.
        const off = !script ? undefined : on.stuck ? on : await look(browser, browserContextId, dist, address, allowed, false);
        found.set(file, lookProblems(file, on, off));
        if (on.views) shown[file] = on.views;
      } catch {
        // The browser went, or this page couldn't be opened at all. It is not counted as looked at.
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(atOnce, every.length) }, worker));
  } finally {
    await browser.close();
  }
  if (found.size === 0) return { pages: every.length, looked: 0, scripted, problems: [], failure: 'The browser stopped before it had opened a page.' };
  // In the order the pages were given, whichever finished first.
  return { pages: every.length, looked: found.size, scripted, problems: every.flatMap(({ file }) => found.get(file) ?? []), shown: Object.fromEntries(every.flatMap(({ file }) => (shown[file] ? [[file, shown[file]] as const] : []))) };
}

/** One line for the end of the check's report: how many pages were opened, or why none was. */
export function browserLine({ pages, looked, scripted = 0, problems, failure }: BrowserResult): string | undefined {
  if (pages === 0) return undefined;
  const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (failure) return `${count(pages, 'page')} ${pages === 1 ? 'wasn’t' : 'weren’t'} opened in a browser. ${failure} Set CARAPACE_CHROME to where one is, or run the check where there is one.`;
  const some = looked < pages ? `${looked} of ${count(pages, 'page')}` : count(pages, 'page');
  const twice = scripted === 0 ? '' : ` ${scripted === pages ? (pages === 1 ? 'It has a script, and was' : 'Each has a script, and was') : `The ${scripted} with a script ${scripted === 1 ? 'was' : 'were'}`} opened with scripts off too.`;
  return `${some} opened in a browser, at a phone’s width and a computer’s, in light and in dark.${twice} ${problems.length === 0 ? 'Nothing found.' : `${count(problems.length, 'finding')}, above.`} Text over a picture or a gradient isn’t measured, so look at it yourself.`;
}
