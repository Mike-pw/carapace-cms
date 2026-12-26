// Copies the starter into this package as template/, so the installer needs no network and no
// git to make a site, and a site is made from the starter this version was tested with.
// npm leaves a file named .gitignore out of a package, so it travels as _gitignore.
import { cpSync, existsSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';

const here = path.resolve(import.meta.dirname, '..');
const starter = path.resolve(here, '../../starter');
const template = path.join(here, 'template');
const left = new Set(['node_modules', 'dist', '.astro', '.wrangler', '.DS_Store']);

rmSync(template, { recursive: true, force: true });
cpSync(starter, template, { recursive: true, filter: (from) => !left.has(path.basename(from)) });
renameSync(path.join(template, '.gitignore'), path.join(template, '_gitignore'));
for (const needed of ['package.json', 'wrangler.jsonc', 'AGENTS.md', '.github/workflows/check.yml', '.github/rulesets/guard.json', 'content/index.mdoc', '_gitignore']) {
  if (!existsSync(path.join(template, needed))) throw new Error(`The template is missing ${needed}.`);
}
