import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readSettingsFile, settingsFile, withSettingsFile } from '../src/settings-file.js';

const site = (text: string): string => {
  const root = mkdtempSync(path.join(tmpdir(), 'carapace-settings-'));
  writeFileSync(path.join(root, settingsFile), text);
  return root;
};
const read = (value: unknown) => () => readSettingsFile(site(JSON.stringify(value)));

describe('carapace.settings.json', () => {
  test('a site with no file sets nothing', () => {
    expect(readSettingsFile(mkdtempSync(path.join(tmpdir(), 'carapace-settings-')))).toEqual({});
  });

  test('holds the layout, the forms, the embeds and the analytics', () => {
    const all = {
      layout: './src/layouts/Site.astro',
      forms: { contact: { endpoint: 'https://forms.example/abc' } },
      embeds: ['www.loom.com'],
      analytics: { cloudflare: '0123456789abcdef0123456789abcdef' },
    };
    expect(read(all)()).toEqual(all);
  });

  test.each([
    ['a name it doesn’t know', { embed: [] }, 'it has "embed", which isn\'t a setting.\n  fix: Use "layout", "forms", "embeds", "lists", "analytics", or take it out.'],
    ['a list, not an object', [], 'it must hold one object.'],
    ['plugins, which are code', { plugins: [] }, '"plugins" can\'t be set here, because a plugin is code.\n  fix: Put it in src/blocks.mjs'],
    ['the legacy list, which loosens a check', { legacy: ['src/pages/**'] }, '"legacy" can\'t be set here.'],
    ['a form that holds no settings', { forms: { contact: 'https://a.example' } }, 'the form "contact" must hold its settings.'],
    ['a form whose address isn’t text', { forms: { contact: { endpoint: 5 } } }, 'the "endpoint" of the form "contact" must be text'],
    ['embeds that aren’t a list', { embeds: 'www.loom.com' }, '"embeds" must be a list of hosts.'],
    ['an analytics service it doesn’t know', { analytics: { google: 'G-1' } }, '"analytics" has "google"'],
    ['a layout outside src/', { layout: './public/a.astro' }, '"layout" must be an .astro file inside src/.'],
    ['a layout that climbs out of src/', { layout: './src/../../a.astro' }, '"layout" must be an .astro file inside src/.'],
  ])('refuses %s, with a fix', (_name, value, message) => {
    expect(read(value)).toThrow(`${settingsFile}: ${message}`);
    expect(read(value)).toThrow('\n  fix: ');
  });

  test('says so when it isn’t JSON', () => {
    expect(() => readSettingsFile(site('{ "embeds": [], }'))).toThrow(/^carapace\.settings\.json: it isn't valid JSON\./);
  });

  test('the same setting in the config too is an error that names both places', () => {
    const root = site('{ "embeds": ["www.loom.com"] }');
    expect(() => withSettingsFile(root, { embeds: ['player.vimeo.com'] })).toThrow(
      '"embeds" is set here and in the site\'s Astro config too.\n  fix: Keep the one in carapace.settings.json, and take embeds out of astro.config.mjs.',
    );
    expect(withSettingsFile(root, { layout: './src/a.astro' })).toEqual({ layout: './src/a.astro', embeds: ['www.loom.com'] });
  });
});

// Every build here is its own process, the way a site runs it.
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

describe('a site whose config is two lines', () => {
  const root = path.join(import.meta.dirname, 'fixtures-tmp-settings/site');
  const home = (): string => readFileSync(path.join(root, 'dist/index.html'), 'utf8');

  beforeAll(() => {
    rmSync(path.dirname(root), { recursive: true, force: true });
    mkdirSync(path.dirname(root), { recursive: true });
    cpSync(path.join(import.meta.dirname, 'fixtures/site'), root, { recursive: true, filter: (source) => !/[\\/](dist|\.astro|node_modules)$/.test(source) });
    writeFileSync(path.join(root, 'astro.config.mjs'), "import site from '@carapace-cms/astro/config';\nexport default site();\n");
    mkdirSync(path.join(root, 'src/layouts'), { recursive: true });
    writeFileSync(path.join(root, 'src/layouts/Own.astro'), '<html lang="en"><head><meta charset="utf-8" /><title>Own</title></head><body data-own><main><slot /></main></body></html>\n');
    writeFileSync(
      path.join(root, 'content/index.mdoc'),
      '---\ntitle: Home\ndescription: A page with a form and an embed.\n---\n\n# Home\n\n{% form name="contact" /%}\n\n{% media type="embed" src="https://www.loom.com/embed/abc" alt="A film" /%}\n',
    );
    writeFileSync(
      path.join(root, settingsFile),
      JSON.stringify({ layout: './src/layouts/Own.astro', forms: { contact: { endpoint: 'https://forms.example/abc', fields: [{ name: 'email', label: 'Email', type: 'email' }] } }, embeds: ['www.loom.com'], analytics: { cloudflare: '0123456789abcdef0123456789abcdef' } }),
    );
  });
  afterAll(() => rmSync(path.dirname(root), { recursive: true, force: true }));

  test('the build and carapace check both read every setting from the file', async () => {
    const built = await run([astro, 'build', '--root', root]);
    expect(built.ok, built.output).toBe(true);
    expect(home()).toContain('data-own');
    expect(home()).toContain('action="https://forms.example/abc"');
    expect(home()).toContain('frame-src https://www.loom.com');
    expect(home()).toContain('<script');
    const checked = await run([bin, 'check', '--root', root]);
    expect(checked.ok, checked.output).toBe(true);
  }, 60_000);

  test('with the setting gone, check names the file to put it in', async () => {
    const file = path.join(root, settingsFile);
    const before = readFileSync(file, 'utf8');
    writeFileSync(file, '{}');
    const { ok, output } = await run([bin, 'check', '--no-build', '--root', root]);
    writeFileSync(file, before);
    expect(ok).toBe(false);
    expect(output).toContain('in carapace.settings.json: "forms": { "contact": { "endpoint": "https://..." } }');
    expect(output).toContain('in carapace.settings.json: "embeds": ["..."]');
  }, 60_000);

  test('a mistake in the file stops the build and the check with the same words', async () => {
    const file = path.join(root, settingsFile);
    const before = readFileSync(file, 'utf8');
    writeFileSync(file, '{ "embed": [] }');
    const [built, checked] = await Promise.all([run([astro, 'build', '--root', root]), run([bin, 'check', '--root', root])]);
    writeFileSync(file, before);
    for (const { ok, output } of [built, checked]) {
      expect(ok).toBe(false);
      expect(output).toContain('carapace.settings.json: it has "embed", which isn\'t a setting.');
    }
  }, 60_000);
});
