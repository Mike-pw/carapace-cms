import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A real 404 shipped once (filter.js, 2026-07-29) because a new site/public/
 * script never got its own fs.copyFileSync(..., path.join(DIST, 'name.js'))
 * line in build.ts — copyDir(PUBLIC_DIR, DIST) only copies the *adopter's*
 * public/ override, not this package's own site/public/ defaults. This test
 * catches that class of mistake mechanically instead of relying on a live
 * browser network-tab check.
 */
describe('site/public/*.js coverage in build.ts', () => {
  it('every script in site/public/ has a matching copyFileSync target in build.ts', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const publicDir = path.join(dir, 'public');
    const scripts = fs.readdirSync(publicDir).filter((f) => f.endsWith('.js'));
    assert.ok(scripts.length > 0, 'expected at least one script in site/public/');

    const buildSource = fs.readFileSync(path.join(dir, 'build.ts'), 'utf-8');
    const copiedNames = new Set(
      [...buildSource.matchAll(/copyFileSync\([^)]*path\.join\(DIST,\s*'([^']+\.js)'\)/g)].map((m) => m[1]),
    );

    const missing = scripts.filter((name) => !copiedNames.has(name));
    assert.deepEqual(missing, [], `site/public/${missing[0] ?? ''} has no fs.copyFileSync(..., path.join(DIST, '${missing[0] ?? ''}')) line in build.ts`);
  });
});
