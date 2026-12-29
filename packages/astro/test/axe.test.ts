import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import { JSDOM, VirtualConsole } from 'jsdom';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { blockPageSource, blockPicture, blockPictureAddress } from '../src/block-page.js';
import { currentBlocks, registry } from '../src/registry/index.js';

// A second opinion on Carapace's own blocks and layout, from rules Carapace didn't write. axe-core is a
// development dependency of this repository only: no site installs it, and `carapace check` doesn't use it.
// It runs in jsdom, which draws nothing, so the rules that need a drawn page say "can't tell" and are not
// counted: colour contrast is the theme check's (step C5). Only what axe-core is sure of fails this test.

const require = createRequire(import.meta.url);
const astro = path.join(path.dirname(require.resolve('astro/package.json')), 'bin/astro.mjs');
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));
const run = promisify(execFile);

interface Found {
  id: string;
  help: string;
  nodes: { html: string }[];
}
interface Axe {
  run(context: unknown, options: object): Promise<{ violations: Found[]; passes: Found[] }>;
}

/** What axe-core is sure is wrong on one built page, as lines a person can read. */
async function axe(html: string): Promise<{ wrong: string[]; passed: number }> {
  const dom = new JSDOM(html, { runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  try {
    dom.window.eval(axeSource);
    const { violations, passes } = await (dom.window as unknown as { axe: Axe }).axe.run(dom.window.document, {
      // Without this a page with a video waits 10 seconds for a file jsdom never loads.
      preload: false,
      // jsdom draws nothing, so this rule can only ever say "can't tell". The theme check holds contrast.
      rules: { 'color-contrast': { enabled: false } },
      resultTypes: ['violations', 'passes'],
    });
    return { wrong: violations.map((each) => `${each.id}: ${each.help} ${each.nodes.map((node) => node.html.slice(0, 120)).join(' | ')}`), passed: passes.length };
  } finally {
    dom.window.close();
  }
}

const pagesOf = (dist: string): string[] =>
  readdirSync(dist, { recursive: true, encoding: 'utf8', withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => path.relative(dist, path.join(entry.parentPath, entry.name)))
    .sort();

describe('axe-core, on the pages Carapace draws', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-axe/site');
  const dist = path.join(root, 'dist');

  beforeAll(async () => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    // One more page, with the example of every block in the registry, so a new block is looked at the day it is added.
    mkdirSync(path.join(root, 'public'), { recursive: true });
    writeFileSync(path.join(root, 'public/sample.svg'), blockPicture);
    // A form with a field of every kind, so each kind's label is looked at.
    const fields = [
      { name: 'name', label: 'Your name', type: 'text', required: true },
      { name: 'email', label: 'Email', type: 'email', required: true },
      { name: 'phone', label: 'Phone', type: 'phone' },
      { name: 'topic', label: 'What is it about?', type: 'choice', options: ['A booking', 'A question'] },
      { name: 'message', label: 'Message', type: 'long-text', required: true },
      { name: 'news', label: 'Send me the newsletter', type: 'checkbox' },
    ];
    // And a collection, so the block that shows one has entries to draw.
    const { collections: lists } = JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures/lists/carapace.settings.json'), 'utf8')) as { collections: Record<string, unknown> };
    cpSync(path.join(import.meta.dirname, 'fixtures/lists/content/drinks'), path.join(root, 'content/drinks'), { recursive: true });
    writeFileSync(path.join(root, 'carapace.settings.json'), JSON.stringify({ forms: { contact: { endpoint: 'https://forms.example.com/contact', fields } }, collections: { drinks: lists.drinks } }));
    const every = blockPageSource(registry, ['contact'], ['drinks']).replaceAll(blockPictureAddress, '/sample.svg');
    writeFileSync(path.join(root, 'content/every-block.mdoc'), `---\ntitle: Every block\ndescription: The example of each block Carapace has, on one page, for the tests to look at.\n---\n\n# Every block\n\n${every}`);
    // An example links to pages of its own invention. Each gets a short page, so the build's link check passes.
    for (const [, name] of every.matchAll(/(?:href="|\]\()\/([a-z0-9-]+)\/[")#]/g)) {
      const file = path.join(root, `content/${name}.mdoc`);
      if (!existsSync(file)) writeFileSync(file, `---\ntitle: ${name}\ndescription: A page that is here only so a link in an example of a block leads somewhere.\n---\n\n# ${name}\n\nBack to [every block](/every-block/).\n`);
    }
    await run(process.execPath, [astro, 'build', '--root', root], { env });
  }, 120_000);
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('finds nothing wrong in a block or the layout, on any page of the site or on the page of every block', async () => {
    const pages = pagesOf(dist);
    expect(pages).toContain(path.join('every-block', 'index.html'));
    const found: Record<string, string[]> = {};
    let passed = 0;
    for (const page of pages) {
      const result = await axe(readFileSync(path.join(dist, page), 'utf8'));
      if (result.wrong.length > 0) found[page] = result.wrong;
      passed += result.passed;
    }
    // The one thing it finds is in the fixture's words, not in a block: its home page goes from `#` to `###`.
    // Carapace's own check warns about the same heading, so the two agree.
    expect(found).toEqual({ 'index.html': ['heading-order: Heading levels should only increase by one <h3 id="repairs">Repairs</h3>'] });
    // It did look: a run that passed no rule at all would also find nothing.
    expect(passed).toBeGreaterThan(pages.length * 10);
  }, 120_000);

  test('the page of every block holds every block', () => {
    const source = readFileSync(path.join(root, 'content/every-block.mdoc'), 'utf8');
    for (const tag of Object.keys(currentBlocks(registry))) expect(source).toContain(`{% ${tag}`);
  });

  test('says so when a page is wrong, so a pass means something', async () => {
    const { wrong } = await axe('<!doctype html><html><head><title>t</title></head><body><main><h1>Page</h1><img src="/a.png"><a href="/b/"></a></main></body></html>');
    expect(wrong.map((line) => line.split(':')[0])).toEqual(expect.arrayContaining(['html-has-lang', 'image-alt', 'link-name']));
  });
});
