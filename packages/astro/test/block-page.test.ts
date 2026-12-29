import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { blockPageAddress, blockPageFile, blockPageSource, blockPictureAddress } from '../src/block-page.js';
import { checkPage } from '../src/check/index.js';
import { currentBlocks, grouped, registry } from '../src/registry/index.js';

const tags = Object.keys(currentBlocks(registry));

describe('the Markdoc of the page that shows every block', () => {
  test('holds every block under a heading of its name, with its example', () => {
    const source = blockPageSource(registry, ['contact']);
    for (const tag of tags) expect(source).toContain(`### ${tag}\n`);
    // Under the groups, in their order, as the list an agent reads is.
    expect([...source.matchAll(/^## (.+) blocks$/gm)].map((match) => match[1])).toEqual(grouped(registry).map(({ title }) => title));
    expect(source.indexOf('## Layout blocks\n\n### hero\n')).toBe(0);
    // An example's own headings sit under its block's, and never skip a level.
    expect(source).not.toMatch(/^#{1,3} (?![a-z]+\n)(?!Layout|Input|Text|Media|Data|Social)/m);
    expect(source).toContain('{% callout type="warning" %}');
  });

  test('gives an example that names a picture beside the page the sample picture', () => {
    const source = blockPageSource(registry, ['contact']);
    expect(source).toContain(`![Two people repairing a bicycle](${blockPictureAddress})`);
    expect(source).not.toContain('./workshop.jpg');
  });

  test('draws the example embed only where its host is on the site’s embed list', () => {
    expect(blockPageSource(registry, ['contact'])).toContain('{% embed\n   src="https://www.youtube-nocookie.com/');
    const source = blockPageSource(registry, ['contact'], [], ['www.loom.com']);
    expect(source).not.toContain('{% embed');
    expect(source).toContain('isn’t on this site’s embed list');
  });

  test('holds no old block', () => {
    const old = Object.keys(registry).filter((tag) => !tags.includes(tag));
    expect(old.sort()).toEqual(['entries', 'media', 'people', 'plans', 'stats', 'tabs']);
    for (const tag of old) expect(blockPageSource(registry, ['contact'], ['drinks'])).not.toContain(`{% ${tag} `);
  });

  test('draws the form example with a form the site has', () => {
    expect(blockPageSource(registry, ['contact'])).toContain('{% form name="contact" %}');
    expect(blockPageSource(registry, ['booking', 'contact'])).toContain('{% form name="contact" %}');
    expect(blockPageSource(registry, ['booking'])).toContain('{% form name="booking" %}');
  });

  test('says so when the site has no form, and draws none', () => {
    const source = blockPageSource(registry, []);
    expect(source).toContain('This site has no form yet.');
    expect(source).not.toContain('{% form');
  });
});

test("a page of the site in Carapace's own folder fails the check", () => {
  const page = '---\ntitle: Mine\ndescription: A page of the site at the address of the page that shows every block.\n---\n\n# Mine\n';
  const [problem] = checkPage(page, 'content/_carapace/blocks.mdoc');
  expect(problem).toMatchObject({ level: 'error', line: 1, fix: 'Move the page to a folder with another name.' });
  expect(problem?.message).toContain("content/_carapace/ is Carapace's own");
  expect(checkPage(page, 'content/mine.mdoc')).toEqual([]);
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));
const run = promisify(execFile);
const port = 47613;
const everyFile = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8', withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));

describe('the page that shows every block', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-block-page/site');
  const astroIn = (...args: string[]) => run(process.execPath, [astro, ...args, '--root', root], { env });

  beforeAll(() => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    const site = JSON.parse(readFileSync(path.join(root, 'content/site.json'), 'utf8')) as Record<string, unknown>;
    // With an address, so the build writes a sitemap.
    writeFileSync(path.join(root, 'content/site.json'), JSON.stringify({ ...site, url: 'https://bikes.example' }));
  });
  afterAll(async () => {
    await astroIn('dev', 'stop').catch(() => undefined);
    rmSync(path.dirname(root), { recursive: true, force: true });
  });

  test('is no part of a build: no file, and no word of it in the sitemap, the address list or any page', async () => {
    await astroIn('build');
    const dist = path.join(root, 'dist');
    expect(existsSync(path.join(dist, 'sitemap.xml'))).toBe(true);
    expect(existsSync(path.join(dist, '_carapace'))).toBe(false);
    expect(existsSync(path.join(root, blockPageFile))).toBe(false);
    const text = everyFile(dist).filter((file) => /\.(html|xml|txt|md|json)$|_redirects$|_headers$/.test(file));
    expect(text.length).toBeGreaterThan(10);
    for (const file of text) expect(readFileSync(file, 'utf8'), file).not.toContain('_carapace');
  }, 180_000);

  test('is served by dev, with every block drawn and the sample picture beside it', async () => {
    await astroIn('dev', '--background', '--port', String(port));
    const address = `http://localhost:${port}`;
    let page: Response | undefined;
    for (let tries = 0; tries < 60 && page?.status !== 200; tries += 1) {
      page = await fetch(`${address}${blockPageAddress}/`).catch(() => undefined);
      if (page?.status !== 200) await new Promise((done) => setTimeout(done, 500));
    }
    expect(page?.status).toBe(200);
    const html = (await page?.text()) ?? '';
    for (const tag of tags) expect(html, tag).toContain(`<h3 id="${tag}">`);
    // The site's own layout and styles: its name in the header, and the stylesheet.
    expect(html).toContain('Riverside Bikes');
    expect(html).toContain('<meta name="robots" content="noindex"');
    expect(html).toContain(`src="${blockPictureAddress}"`);
    const picture = await fetch(`${address}${blockPictureAddress}`);
    expect(picture.status).toBe(200);
    expect(picture.headers.get('content-type')).toContain('image/svg+xml');
    // The same page in a shape a page can pick, to look at the shape.
    const article = await (await fetch(`${address}${blockPageAddress}/article/`)).text();
    expect(article).toContain('shape-article');
    expect(article).toMatch(/<nav class="frame-sections"[^>]* aria-label="On this page"/);
    expect(html).not.toContain('class="frame-sections"');
    // The pages of the site are served as before.
    expect((await fetch(`${address}/about/`)).status).toBe(200);
  }, 120_000);
});
