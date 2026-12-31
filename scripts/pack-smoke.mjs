// Tests the path real users take: pack the published packages, install the
// tarballs into a fresh site in a temp folder with plain npm (no workspace
// links), check it and build it. Catches a missing file in `files`, a wrong
// `exports` or a `bin` that doesn't run.
// Once the real starter is built on the packages (v0.2), this copies the
// starter instead of writing a site by hand.
// The site itself is in smoke-site.mjs, which registry-smoke.mjs builds too.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { smokeSite } from './smoke-site.mjs';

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

// `tsc` doesn't compile .astro files or the stylesheet, so they ship as source.
// Every one of them has to be in the tarball.
const sources = ['components', 'routes', 'layouts', 'styles', 'workflows', 'agents', 'axe'].flatMap((folder) =>
  // Every file, at any depth: the block list has a folder with one file for each block.
  readdirSync(path.join(root, 'packages/astro', folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(path.join(root, 'packages/astro'), path.join(entry.parentPath, entry.name)).split(path.sep).join('/')),
);
const packed = execFileSync('tar', ['-tzf', path.join(tarballs, files[0])], { encoding: 'utf8' }).split('\n');

// Nothing from this repo but the package itself reaches a site: no research notes, tests,
// fixtures or website. Each entry's top folder or file has to be one of these.
const allowedFolders = ['bin', 'dist', 'components', 'routes', 'layouts', 'styles', 'fonts', 'workflows', 'agents', 'axe'];
const allowedFiles = ['README.md', 'LICENSE', 'package.json'];
const outside = (entries) =>
  entries
    .filter(Boolean)
    .map((entry) => entry.replace(/^package\//, ''))
    .filter((entry) => {
      const [top, ...rest] = entry.split('/');
      return rest.length > 0 ? !allowedFolders.includes(top) : !allowedFiles.includes(top);
    });
// The rule itself, on a list that breaks it, so it can't quietly pass everything.
if (outside(['package/dist/index.js', 'package/test/check.test.ts', 'package/SPEC.md', 'package/dist']).join() !== 'test/check.test.ts,SPEC.md,dist') {
  throw new Error('The tarball rule should refuse a file outside the allowed folders and files.');
}
const extra = outside(packed);
if (extra.length > 0) throw new Error(`The tarball holds files outside ${[...allowedFolders, ...allowedFiles].join(', ')}:\n${extra.join('\n')}`);
const absent = allowedFiles.filter((file) => !packed.includes(`package/${file}`));
if (absent.length > 0) throw new Error(`The tarball is missing ${absent.join(', ')}.`);
console.log(`\nTarball holds only ${[...allowedFolders, ...allowedFiles].join(', ')}.`);
const missing = sources.filter((file) => !packed.includes(`package/${file}`));
if (missing.length > 0) throw new Error(`The tarball is missing source files: ${missing.join(', ')}`);
console.log(`\nTarball holds all ${sources.length} .astro files and stylesheets.`);

// The installer, `npm create carapace`, carries the starter inside it. Packed, it has to hold the
// starter whole: npm leaves some dot-files out of a package without saying so.
const installer = path.join(root, 'packages/create-carapace');
run('pnpm', ['pack', '--pack-destination', path.join(work, 'installer')], installer);
const [installerTarball] = readdirSync(path.join(work, 'installer'));
const inInstaller = execFileSync('tar', ['-tzf', path.join(work, 'installer', installerTarball)], { encoding: 'utf8' }).split('\n');
const carried = ['bin/create-carapace.js', 'dist/cli.js', 'README.md', 'template/_gitignore', 'template/package.json', 'template/package-lock.json', 'template/wrangler.jsonc', 'template/AGENTS.md', 'template/.node-version', 'template/.carapace-version', 'template/.github/workflows/check.yml', 'template/.github/dependabot.yml', 'template/.github/rulesets/protect-main.json', 'template/.github/rulesets/guard.json', 'template/.claude/skills/build-site/SKILL.md', 'template/content/index.mdoc'];
const notCarried = carried.filter((file) => !inInstaller.includes(`package/${file}`));
if (notCarried.length > 0) throw new Error(`The installer's tarball is missing: ${notCarried.join(', ')}`);
if (inInstaller.some((entry) => /\/(node_modules|dist|\.astro)\//.test(entry.replace('package/dist/', '')))) throw new Error('The installer carries a built or installed folder of the starter.');
const versionOf = (name) => JSON.parse(readFileSync(path.join(root, 'packages', name, 'package.json'), 'utf8')).version;
if (versionOf('create-carapace') !== versionOf('astro')) throw new Error(`create-carapace is ${versionOf('create-carapace')} and @carapace-cms/astro is ${versionOf('astro')}. They go out with the same number.`);
console.log(`\nThe installer's tarball carries the starter whole: ${carried.length} files looked for, all there.`);

const { version } = JSON.parse(readFileSync(path.join(root, 'packages/astro/package.json'), 'utf8'));
smokeSite(path.join(work, 'site'), files.map((f) => path.join(tarballs, f)), version);

rmSync(work, { recursive: true, force: true });
console.log('\nInstall path OK: packed packages installed, `carapace check` ran, and a fresh site with no page files built a page with the default layout, one stylesheet, five blocks, one block from a plugin and a Content Security Policy.');
