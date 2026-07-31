import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  toolNamesForRole,
  builtinPermissionSets,
  STYLE_TIER_ONLY_TOOLS,
  PUBLISH_TIER_ONLY_TOOLS,
  PERMISSIONS_TIER_ONLY_TOOLS,
  toolDefs,
  deprecatedAliasDefs,
  deprecatedSingleAliasDefs,
} from './tools.ts';

describe('toolNamesForRole', () => {
  it('a writer gets every tool except the style-tier, publish-tier, and permissions-tier ones', () => {
    const names = toolNamesForRole('writer');
    for (const tierOnly of [...STYLE_TIER_ONLY_TOOLS, ...PUBLISH_TIER_ONLY_TOOLS, ...PERMISSIONS_TIER_ONLY_TOOLS]) {
      assert.equal(names.includes(tierOnly), false, `writer should not see ${tierOnly}`);
    }
    // A real content tool a writer definitely should still see.
    assert.ok(names.includes('create_entry'));
    assert.ok(names.includes('list_entries'));
  });

  it('an editor gets everything a writer gets, plus the publish-tier tools, but not style or permissions', () => {
    const writerNames = new Set(toolNamesForRole('writer'));
    const editorNames = toolNamesForRole('editor');
    for (const name of writerNames) assert.ok(editorNames.includes(name), `editor should still see ${name}`);
    for (const publishOnly of PUBLISH_TIER_ONLY_TOOLS) assert.ok(editorNames.includes(publishOnly));
    for (const styleOnly of STYLE_TIER_ONLY_TOOLS) assert.equal(editorNames.includes(styleOnly), false);
    for (const permOnly of PERMISSIONS_TIER_ONLY_TOOLS) assert.equal(editorNames.includes(permOnly), false);
  });

  it('a designer gets everything an editor gets, plus the style-tier tools, but not permissions', () => {
    const editorNames = new Set(toolNamesForRole('editor'));
    const designerNames = toolNamesForRole('designer');
    for (const name of editorNames) assert.ok(designerNames.includes(name), `designer should still see ${name}`);
    for (const styleOnly of STYLE_TIER_ONLY_TOOLS) assert.ok(designerNames.includes(styleOnly));
    for (const permOnly of PERMISSIONS_TIER_ONLY_TOOLS) assert.equal(designerNames.includes(permOnly), false);
  });

  it('dev gets every real and deprecated-alias tool name that exists, including permissions', () => {
    const allNames = [...toolDefs, ...deprecatedAliasDefs, ...deprecatedSingleAliasDefs].map((t) => t.name).sort();
    assert.deepEqual(toolNamesForRole('dev').sort(), allNames);
    for (const permOnly of PERMISSIONS_TIER_ONLY_TOOLS) assert.ok(toolNamesForRole('dev').includes(permOnly));
  });

  it('no role at all gets zero tools', () => {
    assert.deepEqual(toolNamesForRole(null), []);
  });

  it('an unrecognized role name (not built-in, not a custom set) gets zero tools', () => {
    assert.deepEqual(toolNamesForRole('nonexistent-role'), []);
  });

  it('a custom role set merges over the built-in defaults by name, without disturbing the others', () => {
    const custom = { writer: ['create_entry', 'list_entries'] };
    assert.deepEqual(toolNamesForRole('writer', custom), ['create_entry', 'list_entries']);
    // designer (not overridden) keeps its normal built-in list.
    assert.deepEqual(toolNamesForRole('designer', custom), builtinPermissionSets().designer);
  });

  it('a wholly new custom role name is reachable alongside the four built-ins', () => {
    const custom = { marketing: ['list_entries', 'read_entry'] };
    assert.deepEqual(toolNamesForRole('marketing', custom), ['list_entries', 'read_entry']);
  });
});
