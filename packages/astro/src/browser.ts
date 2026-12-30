import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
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
    const apps = ['/Applications', path.join(env.HOME ?? '', 'Applications')];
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

  static start(chrome: string): Browser {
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
        // A CI runner is often root in a container, where Chrome's own sandbox can't start. The pages are the site's own build.
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
    );
    return new Browser(child, profile);
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown>> {
    if (this.closed) return Promise.reject(new Error('The browser closed.'));
    return new Promise((yes, no) => {
      const id = ++this.next;
      this.waiting.set(id, { yes, no });
      (this.child.stdio[3] as NodeJS.WritableStream).write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
    });
  }

  listen(listener: (message: Message) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close(): void {
    this.closed = true;
    this.child.kill();
    try {
      rmSync(this.profile, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // The browser can hold a file for a moment after it ends. The folder is in the system's temporary folder.
    }
  }
}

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

/**
 * The built file an address of the site is, or nothing. Never a file outside the built folder.
 * A site with a base path names its files under it (`/docs/_astro/x.js`) and builds them without it,
 * so an address that isn't found is tried again with its first part taken off.
 */
function builtFile(dist: string, pathname: string): string | undefined {
  let wanted: string;
  try {
    wanted = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  const parts = wanted.split('/').filter(Boolean);
  const folder = wanted.endsWith('/') || parts.length === 0;
  for (let from = 0; from <= Math.min(parts.length, 3); from++) {
    const file = path.resolve(dist, ...parts.slice(from));
    if (file !== dist && !file.startsWith(dist + path.sep)) return undefined;
    try {
      const found = statSync(file).isDirectory() ? path.join(file, 'index.html') : file;
      if (statSync(found).isFile() && (!folder || found.endsWith('index.html'))) return found;
    } catch {
      // Not there. Try without the first part.
    }
  }
  return undefined;
}

/** The hosts a page's own policy lets it reach, read from its meta tag. The settings file is where they come from. */
export function allowedHosts(html: string): Set<string> {
  const policy = /<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*\bcontent=(?:"([^"]*)"|'([^']*)')/i.exec(html);
  const hosts = new Set<string>();
  for (const word of (policy?.[1] ?? policy?.[2] ?? '').replaceAll('&#39;', "'").split(/[\s;]+/)) {
    const host = /^https?:\/\/([^/]+)/i.exec(word)?.[1];
    if (host) hosts.add(host.toLowerCase());
  }
  // The build's own analytics snippet loads its script from one host and reports to another. The policy names
  // the second, and lets the first through because the build's own script adds it.
  if (hosts.has('cloudflareinsights.com')) hosts.add('static.cloudflareinsights.com');
  return hosts;
}

/** Whether a built page carries a script that runs. Structured data is not one. */
export const carriesScript = (html: string): boolean => /<script\b(?![^>]*\btype=["']?application\/(?:ld\+)?json)/i.test(html);

/** What one look at one page found. */
interface Look {
  outside: string[];
  errors: string[];
  breaches: string[];
  /** Where the page went by itself, when it left the address it was opened at. */
  moved?: string;
  wide: number;
  /** How many characters of text a visitor can see in the page's main part. */
  text: number;
}

/** The width of a phone, in CSS pixels, and how long a page's scripts get after it has loaded. */
const phone = { width: 390, height: 844 };
const settle = 60;
const pageTime = 8000;

/** The text a visitor can see: every text node whose element is drawn. Read the same way with scripts on and off. */
const measure = `(() => {
  const main = document.querySelector('main') ?? document.body;
  let text = 0;
  if (main) {
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, template, noscript')) continue;
      if (parent.checkVisibility && !parent.checkVisibility()) continue;
      text += node.nodeValue.trim().length;
    }
  }
  const root = document.documentElement;
  return { wide: root.scrollWidth - root.clientWidth, text };
})()`;

const short = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 160);

async function look(browser: Browser, dist: string, address: string, allowed: ReadonlySet<string>, scripts: boolean): Promise<Look> {
  const { targetId } = (await browser.send('Target.createTarget', { url: 'about:blank' })) as { targetId: string };
  const { sessionId } = (await browser.send('Target.attachToTarget', { targetId, flatten: true })) as { sessionId: string };
  const send = (method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> => browser.send(method, params, sessionId);
  const found: Look = { outside: [], errors: [], breaches: [], wide: 0, text: 0 };
  const wanted = origin + address;
  let loaded: () => void = () => {};
  const whenLoaded = new Promise<void>((yes) => (loaded = yes));

  const stop = browser.listen((message) => {
    if (message.sessionId !== sessionId) return;
    const params = (message.params ?? {}) as Record<string, any>;
    if (message.method === 'Fetch.requestPaused') {
      const requestId = params.requestId as string;
      let url: URL;
      try {
        url = new URL(params.request.url as string);
      } catch {
        void send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
        return;
      }
      if (url.origin === origin) {
        const file = builtFile(dist, url.pathname);
        const answer = file
          ? { responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: types[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream' }], body: readFileSync(file).toString('base64') }
          : { responseCode: 404, responseHeaders: [{ name: 'Content-Type', value: 'text/plain' }], body: '' };
        void send('Fetch.fulfillRequest', { requestId, ...answer }).catch(() => {});
      } else if (url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'about:') {
        void send('Fetch.continueRequest', { requestId }).catch(() => {});
      } else {
        // Nothing leaves the machine. A host the page's own policy lists gets an empty answer, and any other is a finding.
        if (params.resourceType === 'Document' && params.frameId === mainFrame) {
          found.moved = url.origin;
          // The page has left, so its load never comes.
          loaded();
        } else if (!allowed.has(url.host.toLowerCase())) found.outside.push(url.host);
        // The stand-in answer lets a fetch from the page through, so a call to a listed host is not an error here.
        void send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }], body: '' }).catch(() => {});
      }
    } else if (message.method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails ?? {};
      found.errors.push(short(String(details.exception?.description ?? details.text ?? 'An error')).split(' at ')[0] ?? 'An error');
    } else if (message.method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      found.errors.push(short((params.args as { value?: unknown; description?: string }[]).map((arg) => String(arg.value ?? arg.description ?? '')).join(' ')));
    } else if (message.method === 'Audits.issueAdded' && params.issue?.code === 'ContentSecurityPolicyIssue') {
      const details = params.issue.details?.contentSecurityPolicyIssueDetails ?? {};
      let blocked = String(details.blockedURL ?? '');
      try {
        blocked = new URL(blocked).host || blocked;
      } catch {
        // Not an address: "inline" or "eval".
      }
      found.breaches.push(`${String(details.violatedDirective ?? 'the policy')}${blocked ? ` (${short(blocked)})` : ''}`);
    } else if (message.method === 'Page.frameNavigated' && !params.frame?.parentId) {
      const url = String(params.frame?.url ?? '');
      if (url.startsWith(origin) && url.split('#')[0] !== wanted && url !== 'about:blank') found.moved = url.slice(origin.length);
    } else if (message.method === 'Page.loadEventFired') {
      loaded();
    }
  });

  let mainFrame = '';
  try {
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Audits.enable')]);
    mainFrame = String(((await send('Page.getFrameTree')).frameTree as { frame: { id: string } }).frame.id);
    await send('Emulation.setDeviceMetricsOverride', { ...phone, deviceScaleFactor: 1, mobile: true });
    if (!scripts) await send('Emulation.setScriptExecutionDisabled', { value: true });
    await send('Page.navigate', { url: wanted });
    await Promise.race([whenLoaded, new Promise((yes) => setTimeout(yes, pageTime))]);
    if (scripts) await new Promise((yes) => setTimeout(yes, settle));
    const measured = (await send('Runtime.evaluate', { expression: measure, returnByValue: true })) as { result?: { value?: { wide: number; text: number } } };
    found.wide = measured.result?.value?.wide ?? 0;
    found.text = measured.result?.value?.text ?? 0;
  } finally {
    stop();
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  }
  return found;
}

export interface BrowserResult {
  /** How many pages carry a script, and how many of those were opened. */
  pages: number;
  looked: number;
  problems: Problem[];
  /** Why no page was opened, when none was. */
  failure?: string;
}

/** How long the pages are opened for, in milliseconds. Past it no new page is started, and the result says how many were. */
export const browserTime = 90_000;

const warn = (file: string, message: string, fix: string): Problem => ({ level: 'warn', file, line: 1, message, fix });
const list = (items: readonly string[]): string => {
  const each = [...new Set(items)];
  return each.slice(0, 3).join(', ') + (each.length > 3 ? ` and ${each.length - 3} more` : '');
};

/** A page with scripts off must still show at least this share of what it shows with them on. */
const leastWithout = 0.5;

/** What the two looks at one page say, as problems. Each is a warning: the check is new (HANDOFF, "Releases"). */
export function lookProblems(file: string, on: Look, off: Look): Problem[] {
  const found: Problem[] = [];
  if (on.errors.length > 0) {
    found.push(warn(file, `A script on this page fails in a browser: ${list(on.errors)}`, 'Open the page with the browser’s console showing, fix what it says, and check the page still works with the script off.'));
  }
  if (on.breaches.length > 0) {
    found.push(
      warn(file, `The page’s own security policy stopped something on this page: ${list(on.breaches)}.`, 'A script, a style or a frame the policy doesn’t allow is being added while the page runs. Take it out, or add it the way the guide for that kind of thing says, so the build can list it.'),
    );
  }
  if (on.outside.length > 0) {
    found.push(warn(file, `This page asks another site for something while it runs: ${list(on.outside)}.`, 'A page reaches only the sites the settings list. If the person wants this service, add it in carapace.settings.json, which they approve. If not, take the request out.'));
  }
  if (on.moved !== undefined) {
    found.push(warn(file, `This page sends the visitor to ${on.moved} by itself, with nothing clicked.`, 'To move a page, use a redirect in content/redirects.json. A script never sends a visitor somewhere they didn’t choose.'));
  }
  if (on.wide > 0) {
    found.push(warn(file, `On a phone this page scrolls sideways: it is ${on.wide} px wider than a ${phone.width} px screen.`, 'Open the page at that width and find what sticks out: usually a wide table, a long word or address, or a fixed width in a style.'));
  }
  if (on.text > 0 && off.text < on.text * leastWithout) {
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

/**
 * Opens every built page that carries a script, at a phone's width, once with
 * scripts on and once with them off. `pages` are the built files, from the
 * built folder, with forward slashes, home page and short addresses first.
 */
export async function browse(dist: string, pages: readonly string[], options: { chrome?: string | undefined; time?: number } = {}): Promise<BrowserResult> {
  const withScript = pages.flatMap((file) => {
    const html = readFileSync(path.join(dist, file), 'utf8');
    return carriesScript(html) ? [{ file, allowed: allowedHosts(html) }] : [];
  });
  if (withScript.length === 0) return { pages: 0, looked: 0, problems: [] };
  const chrome = 'chrome' in options ? options.chrome : findChrome();
  if (!chrome) return { pages: withScript.length, looked: 0, problems: [], failure: 'No Chrome, Chromium or Edge was found on this machine.' };

  let browser: Browser;
  try {
    browser = Browser.start(chrome);
  } catch {
    return { pages: withScript.length, looked: 0, problems: [], failure: 'The browser couldn’t be started.' };
  }
  const problems: Problem[] = [];
  const until = Date.now() + (options.time ?? browserTime);
  let looked = 0;
  try {
    await browser.send('Target.getTargets');
    for (const { file, allowed } of withScript) {
      if (Date.now() > until) break;
      const address = `/${file.replace(/(^|\/)index\.html$/, '$1')}`;
      const on = await look(browser, dist, address, allowed, true);
      const off = await look(browser, dist, address, allowed, false);
      problems.push(...lookProblems(file, on, off));
      looked++;
    }
  } catch {
    if (looked === 0) return { pages: withScript.length, looked: 0, problems: [], failure: 'The browser stopped before it had opened a page.' };
  } finally {
    browser.close();
  }
  return { pages: withScript.length, looked, problems };
}

/** One line for the end of the check's report: how many pages were opened, or why none was. */
export function browserLine({ pages, looked, problems, failure }: BrowserResult): string | undefined {
  if (pages === 0) return undefined;
  const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (failure) return `${count(pages, 'page')} with a script ${pages === 1 ? 'wasn’t' : 'weren’t'} opened in a browser. ${failure} Set CARAPACE_CHROME to where one is, or run the check where there is one.`;
  const some = looked < pages ? `${looked} of ${count(pages, 'page')} with a script` : `${count(pages, 'page')} with a script`;
  return `${some} opened in a browser at a phone’s width, with scripts on and off. ${problems.length === 0 ? 'Nothing found.' : `${count(problems.length, 'finding')}, above.`}`;
}
