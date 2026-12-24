// Tests what a person gets from npm: the site pack-smoke.mjs builds, with the published
// package installed from the registry in place of a packed tarball. It can only pass once
// that version is published, so CI doesn't run it. Run it after a release:
//   pnpm test:registry          the version in packages/astro/package.json
//   pnpm test:registry 0.1.0    a version you name
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { smokeSite } from './smoke-site.mjs';

const root = path.resolve(import.meta.dirname, '..');
const local = JSON.parse(readFileSync(path.join(root, 'packages/astro/package.json'), 'utf8'));
const version = process.argv[2] ?? local.version;
const spec = `${local.name}@${version}`;

// Ask the registry first, so a version that isn't there fails in one line and not in npm's log.
let published;
try {
  published = execFileSync('npm', ['view', spec, 'version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
} catch {
  published = '';
}
if (published !== version) {
  console.error(`${spec} is not on the npm registry. This test can only pass after that version is published.`);
  process.exit(1);
}

const work = mkdtempSync(path.join(tmpdir(), 'carapace-registry-'));
smokeSite(path.join(work, 'site'), [spec], version);

// The installed copy is the one from the registry, at the version asked for.
const installed = JSON.parse(readFileSync(path.join(work, 'site/node_modules', local.name, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(path.join(work, 'site/package-lock.json'), 'utf8'));
const from = lock.packages[`node_modules/${local.name}`]?.resolved ?? '';
if (installed.version !== version || !from.startsWith('https://registry.npmjs.org/')) {
  throw new Error(`The site should hold ${spec} from the registry. It holds ${installed.version} from ${from}.`);
}

rmSync(work, { recursive: true, force: true });
console.log(`\nRegistry path OK: ${spec} installed from npm, \`carapace check\` ran, and a fresh site with no page files built its page.`);
