import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toolNamesForRole, STYLE_TIER_ONLY_TOOLS, toolDefs, deprecatedAliasDefs } from './tools.ts';

describe('toolNamesForRole', () => {
  it('a writer gets every tool except the style-tier-only ones', () => {
    const names = toolNamesForRole('writer');
    for (const styleOnly of STYLE_TIER_ONLY_TOOLS) {
      assert.equal(names.includes(styleOnly), false, `writer should not see ${styleOnly}`);
    }
    // A real content tool a writer definitely should still see.
    assert.ok(names.includes('create_entry'));
    assert.ok(names.includes('list_entries'));
  });

  it('a designer gets everything a writer gets, plus the style-tier tools', () => {
    const writerNames = new Set(toolNamesForRole('writer'));
    const designerNames = toolNamesForRole('designer');
    for (const name of writerNames) assert.ok(designerNames.includes(name), `designer should still see ${name}`);
    for (const styleOnly of STYLE_TIER_ONLY_TOOLS) assert.ok(designerNames.includes(styleOnly));
  });

  it('no role at all gets zero tools', () => {
    assert.deepEqual(toolNamesForRole(null), []);
  });

  it('a designer sees every real and deprecated-alias tool name that exists', () => {
    const allNames = [...toolDefs, ...deprecatedAliasDefs].map((t) => t.name).sort();
    assert.deepEqual(toolNamesForRole('designer').sort(), allNames);
  });
});
