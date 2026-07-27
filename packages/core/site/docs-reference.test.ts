import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { toolDefs } from '../mcp-server/tools.ts';
import {
  buildToolReference,
  buildStyleGuideReference,
  buildConfigReference,
  buildChangelog,
  getChangelogEntries,
  parseEnvExample,
} from './docs-reference.ts';

describe('buildToolReference', () => {
  it('includes every tool from mcp-server/tools.ts, not a second hand-maintained list', () => {
    const html = buildToolReference();
    for (const tool of toolDefs) {
      assert.match(html, new RegExp(`<code>${tool.name}</code>`));
    }
  });

  it('table has one row per tool', () => {
    const html = buildToolReference();
    const rowCount = (html.match(/<tr>/g) ?? []).length - 1; // minus the header row
    assert.equal(rowCount, toolDefs.length);
  });
});

describe('buildStyleGuideReference', () => {
  it('mentions the callout and code-language vocabularies', () => {
    const html = buildStyleGuideReference();
    assert.match(html, /callout-warning/);
    assert.match(html, /language-ts/);
    assert.match(html, /table/); // the vocab addition this same change introduces
  });
});

describe('parseEnvExample / buildConfigReference', () => {
  it('parses a real comment-block-per-variable fixture', () => {
    const fixture = `# First line of description.
# Second line.
FOO_BAR=

# One-liner.
BAZ=default-value
`;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'carapace-env-test-'));
    const file = path.join(dir, '.env.example');
    fs.writeFileSync(file, fixture);

    const vars = parseEnvExample(file);
    assert.equal(vars.length, 2);
    assert.equal(vars[0].name, 'FOO_BAR');
    assert.equal(vars[0].description, 'First line of description. Second line.');
    assert.equal(vars[1].name, 'BAZ');
    assert.equal(vars[1].description, 'One-liner.');

    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('the real .env.example produces one entry per variable it actually defines', () => {
    const vars = parseEnvExample();
    const names = vars.map((v) => v.name);
    // Spot-check a few known variables rather than hardcoding the full
    // list, so this doesn't need updating every time .env.example grows.
    for (const expected of ['CONTENT_REPO', 'SITE_URL', 'PUBLISH_MODE']) {
      assert.ok(names.includes(expected), `expected ${expected} in parsed vars`);
    }
  });

  it('renders every parsed variable into the reference table', () => {
    const vars = parseEnvExample();
    const html = buildConfigReference();
    for (const v of vars) {
      assert.match(html, new RegExp(`<code>${v.name}</code>`));
    }
  });
});

describe('buildChangelog', () => {
  it('produces at least one entry from real git history', () => {
    const html = buildChangelog(5);
    const items = html.match(/<li>/g) ?? [];
    assert.ok(items.length > 0);
    assert.ok(items.length <= 5);
  });
});

describe('getChangelogEntries — reads carapace-cms\'s own history, not whatever repo happens to be checked out (2026-07-27 correction)', () => {
  it('prefers a bundled dist/CHANGELOG.json over live git log when one exists', () => {
    const bundledPath = path.join(import.meta.dirname, '..', 'CHANGELOG.json');
    const hadExisting = fs.existsSync(bundledPath);
    const backup = hadExisting ? fs.readFileSync(bundledPath, 'utf8') : null;

    fs.writeFileSync(bundledPath, JSON.stringify([{ hash: 'fake123', date: '2099-01-01', subject: 'A fabricated bundled entry' }]));
    try {
      const entries = getChangelogEntries(5);
      assert.equal(entries.length, 1);
      assert.equal(entries[0].hash, 'fake123');
      assert.equal(entries[0].subject, 'A fabricated bundled entry');
    } finally {
      if (backup !== null) fs.writeFileSync(bundledPath, backup);
      else fs.rmSync(bundledPath, { force: true });
    }
  });

  it('respects the limit against a bundled file larger than requested', () => {
    const bundledPath = path.join(import.meta.dirname, '..', 'CHANGELOG.json');
    const hadExisting = fs.existsSync(bundledPath);
    const backup = hadExisting ? fs.readFileSync(bundledPath, 'utf8') : null;

    const fabricated = Array.from({ length: 10 }, (_, i) => ({ hash: `h${i}`, date: '2099-01-01', subject: `Entry ${i}` }));
    fs.writeFileSync(bundledPath, JSON.stringify(fabricated));
    try {
      assert.equal(getChangelogEntries(3).length, 3);
    } finally {
      if (backup !== null) fs.writeFileSync(bundledPath, backup);
      else fs.rmSync(bundledPath, { force: true });
    }
  });

  it('falls back to real (core-scoped) git log when no bundled file exists yet — local dev/test only', () => {
    const bundledPath = path.join(import.meta.dirname, '..', 'CHANGELOG.json');
    const hadExisting = fs.existsSync(bundledPath);
    const backup = hadExisting ? fs.readFileSync(bundledPath, 'utf8') : null;
    if (hadExisting) fs.rmSync(bundledPath);

    try {
      const entries = getChangelogEntries(5);
      assert.ok(entries.length > 0);
      assert.ok(entries.length <= 5);
    } finally {
      if (backup !== null) fs.writeFileSync(bundledPath, backup);
    }
  });
});
