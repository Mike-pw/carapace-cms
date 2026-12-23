// Tests the path real users take: pack the published packages, install the
// tarballs into a fresh site in a temp folder with plain npm (no workspace
// links), build it. Catches a missing file in `files` or a wrong `exports`.
// Once the real starter is built on the packages (v0.2), this copies the
// starter instead of writing a site by hand.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

const work = mkdtempSync(path.join(tmpdir(), 'carapace-pack-'));
const tarballs = path.join(work, 'tarballs');
mkdirSync(tarballs);

const packages = ['astro'];
for (const name of packages) {
  const dir = path.join(root, 'packages', name);
  run('pnpm', ['build'], dir);
  run('pnpm', ['pack', '--pack-destination', tarballs], dir);
}
const files = readdirSync(tarballs).filter((f) => f.endsWith('.tgz'));
if (files.length !== packages.length) throw new Error(`Expected ${packages.length} tarballs, got ${files.length}`);

const site = path.join(work, 'site');
mkdirSync(path.join(site, 'src/pages'), { recursive: true });
writeFileSync(
  path.join(site, 'package.json'),
  JSON.stringify({ name: 'pack-smoke-site', private: true, type: 'module' }, null, 2),
);
writeFileSync(
  path.join(site, 'astro.config.mjs'),
  `import { defineConfig } from 'astro/config';\nimport carapace from '@carapace-cms/astro';\nexport default defineConfig({ integrations: [carapace()] });\n`,
);
writeFileSync(
  path.join(site, 'src/pages/index.astro'),
  `<html lang="en"><head><title>Pack smoke</title></head><body><h1>Pack smoke</h1></body></html>\n`,
);

run('npm', ['install', '--no-audit', '--no-fund', 'astro@^7.5.3', ...files.map((f) => path.join(tarballs, f))], site);
run('npx', ['astro', 'build'], site);

if (!existsSync(path.join(site, 'dist/index.html'))) throw new Error('Build produced no dist/index.html');
rmSync(work, { recursive: true, force: true });
console.log('\nInstall path OK: packed packages installed and built in a fresh site.');
