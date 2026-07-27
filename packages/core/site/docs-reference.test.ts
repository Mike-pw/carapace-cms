import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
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

describe('getChangelogEntries — deepens a shallow checkout first (2026-07-27)', () => {
  it('a shallow --depth=1 clone only sees 1 entry before deepening, more than 1 after', () => {
    const repoRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'carapace-shallow-test-'));
    try {
      // --no-local forces git to actually respect --depth — a plain local
      // filesystem clone otherwise silently ignores it and hardlinks the
      // full history in some git versions/configs, which would make this
      // fixture not actually reproduce the shallow-checkout scenario being
      // tested here.
      execFileSync('git', ['clone', '--no-local', '--depth', '1', repoRoot, dir], { stdio: 'ignore' });
      assert.ok(fs.existsSync(path.join(dir, '.git', 'shallow')), 'test setup: expected a real shallow clone');

      const cwdBefore = process.cwd();
      process.chdir(dir);
      try {
        const shallowLog = execFileSync('git', ['log', '--oneline', '-n', '5'], { encoding: 'utf8' }).trim().split('\n');
        assert.equal(shallowLog.length, 1, 'test setup: a fresh --depth=1 clone should only see 1 commit');

        const entries = getChangelogEntries(5);
        assert.ok(entries.length > 1, 'expected ensureEnoughHistory to deepen the shallow clone past 1 entry');
      } finally {
        process.chdir(cwdBefore);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a normal (non-shallow) checkout is left alone — no .git/shallow marker created', () => {
    assert.ok(!fs.existsSync(path.join(process.cwd(), '.git', 'shallow')), 'this checkout should already be a full clone');
    getChangelogEntries(5);
    assert.ok(!fs.existsSync(path.join(process.cwd(), '.git', 'shallow')), 'should still not be shallow after calling getChangelogEntries');
  });
});
