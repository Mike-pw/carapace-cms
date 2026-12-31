import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { blocksFile, readBlocksFile } from '../src/site-blocks.js';

const site = (text: string): string => {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-blocks-'));
  mkdirSync(path.join(root, 'src'));
  writeFileSync(path.join(root, blocksFile), text);
  return root;
};

describe('src/blocks.mjs', () => {
  test('a site with no file adds nothing', async () => {
    expect(await readBlocksFile(mkdtempSync(path.join(tmpdir(), 'carapace-blocks-')))).toEqual([]);
  });

  test('its blocks become one plugin named after the file, after the plugins it lists', async () => {
    const root = site("export const plugins = [{ name: 'from-a-package' }];\nexport const blocks = { quiz: { component: './src/blocks/Quiz.astro' } };\n");
    expect(await readBlocksFile(root)).toEqual([{ name: 'from-a-package' }, { name: 'src/blocks.mjs', components: { quiz: { component: './src/blocks/Quiz.astro' } } }]);
  });

  test.each([
    ['a default export', 'export default {};', "it exports 'default'."],
    ['any other export', 'export const widgets = {};', "it exports 'widgets'."],
    ['blocks that are a list', 'export const blocks = [];', 'blocks must hold each block by its tag.'],
    ['plugins that are not a list', 'export const plugins = {};', 'plugins must be a list.'],
    ['code that does not load', 'export const blocks = {', "it couldn't be loaded."],
  ])('refuses %s, with a fix', async (_name, text, message) => {
    await expect(readBlocksFile(site(text))).rejects.toThrow(`src/blocks.mjs: ${message}`);
    await expect(readBlocksFile(site(text))).rejects.toThrow('\n  fix: ');
  });
});

const astro = path.join(path.dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin/astro.mjs');
const bin = path.join(import.meta.dirname, '../bin/carapace.js');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VITEST|BASE_URL|DEV|MODE|NODE_ENV|PROD|SSR|TEST)/.test(key)));
const run = async (args: string[]): Promise<{ ok: boolean; output: string }> => {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, args, { env });
    return { ok: true, output: stdout + stderr };
  } catch (error) {
    const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
    return { ok: false, output: stdout + stderr };
  }
};

describe('a site with blocks of its own', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-blocks/site');
  const write = (file: string, text: string): void => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  const twoLines = "import site from '@carapace-cms/astro/config';\nexport default site();\n";
  const blocks = `import { registry } from '@carapace-cms/astro';

export const blocks = {
  // A new block, with a component of the site's own.
  pullquote: {
    description: 'A line someone said.',
    useWhen: 'A page quotes a customer.',
    attributes: { by: { type: 'string', description: 'Who said it.', required: true } },
    children: 'flow',
    example: '{% pullquote by="Dana" %}\\nIt builds in a second.\\n{% /pullquote %}',
    markdown: ({ by }, children) => children.join('\\n\\n') + '\\n\\n' + by,
    behaviour: null,
    component: './src/blocks/Pullquote.astro',
  },
  // One of Carapace's, built on: the same attributes, and a component that wraps Carapace's own.
  'price-card': {
    ...registry.card,
    description: 'A card for one price.',
    example: '{% price-card %}\\nTune-up, 40 dollars.\\n{% /price-card %}',
    component: './src/blocks/PriceCard.astro',
  },
};
`;

  beforeAll(() => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    write('astro.config.mjs', twoLines);
    write('src/blocks.mjs', blocks);
    write('src/blocks/Pullquote.astro', '---\nconst { by } = Astro.props;\n---\n<blockquote class="pullquote"><slot /><footer>{by}</footer></blockquote>\n');
    write('src/blocks/PriceCard.astro', "---\nimport Card from '@carapace-cms/astro/components/Card.astro';\n---\n<div class=\"price-card\"><Card {...Astro.props}><slot /></Card></div>\n");
    write('content/index.mdoc', '---\ntitle: Home\ndescription: A page with two blocks of the site’s own.\n---\n\n# Home\n\n{% pullquote by="Dana" %}\nIt builds in a second.\n{% /pullquote %}\n\n{% price-card tone="accent" %}\nTune-up, 40 dollars.\n{% /price-card %}\n\n{% card %}\nCarapace’s own card still works.\n{% /card %}\n');
  });
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('a new block and one built on Carapace’s both build, and the check knows them', async () => {
    const [built, checked] = await Promise.all([run([astro, 'build', '--root', root]), run([bin, 'check', '--no-build', '--root', root])]);
    expect(built.ok, built.output).toBe(true);
    expect(checked.ok, checked.output).toBe(true);
    const home = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
    expect(home).toContain('<blockquote class="pullquote"><p>It builds in a second.</p><footer>Dana</footer></blockquote>');
    expect(home).toContain('<div class="price-card"><div class="card card-dark card-accent card-span-1">');
    expect(home).toContain('<div class="card card-plain card-span-1">');
  }, 60_000);

  test('a wrong attribute on the site’s own block is an error with a fix, like any other', async () => {
    const page = path.join(root, 'content/about.mdoc');
    const before = readFileSync(page, 'utf8');
    writeFileSync(page, `${before}\n{% pullquote %}\nNobody said this.\n{% /pullquote %}\n`);
    const { ok, output } = await run([bin, 'check', '--no-build', '--root', root]);
    writeFileSync(page, before);
    expect(ok).toBe(false);
    expect(output).toContain("'pullquote' needs the attribute 'by'.");
  }, 60_000);

  test('Carapace’s own blocks can’t be replaced', async () => {
    write('src/blocks.mjs', "export const blocks = { card: { attributes: {}, children: 'flow', component: './src/blocks/Pullquote.astro' } };\n");
    const [built, checked] = await Promise.all([run([astro, 'build', '--root', root]), run([bin, 'check', '--no-build', '--root', root])]);
    write('src/blocks.mjs', blocks);
    for (const { ok, output } of [built, checked]) {
      expect(ok).toBe(false);
      expect(output).toContain("Plugin 'src/blocks.mjs' registers the tag 'card', which Carapace already has. Give it another name.");
    }
  }, 60_000);

  test('a config that lists markdoc() first is told how to fix it', async () => {
    write('astro.config.mjs', "import markdoc from '@astrojs/markdoc';\nimport carapace from '@carapace-cms/astro';\nexport default { integrations: [markdoc(), carapace()] };\n");
    const { ok, output } = await run([astro, 'build', '--root', root]);
    write('astro.config.mjs', twoLines);
    expect(ok).toBe(false);
    expect(output).toContain('src/blocks.mjs adds blocks, and the site\'s Astro config lists markdoc() before carapace()');
  }, 60_000);
});
