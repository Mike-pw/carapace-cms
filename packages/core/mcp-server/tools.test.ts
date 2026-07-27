import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toolDefs, deprecatedAliasDefs } from './tools.ts';

describe('deprecatedAliasDefs', () => {
  it('generates exactly the six pre-rename local names (this server has no restore_post to alias — that tool is remote-only)', () => {
    const names = deprecatedAliasDefs.map((d) => d.name).sort();
    assert.deepEqual(names, ['create_branch', 'create_post', 'delete_post', 'edit_post', 'list_posts', 'read_post']);
  });

  it('each alias delegates to the exact same handler as its renamed target', () => {
    const byName = Object.fromEntries(toolDefs.map((d) => [d.name, d]));
    const renameMap: Record<string, string> = {
      list_posts: 'list_entries',
      read_post: 'read_entry',
      create_post: 'create_entry',
      edit_post: 'edit_entry',
      delete_post: 'delete_entry',
      create_branch: 'create_draft',
    };
    for (const alias of deprecatedAliasDefs) {
      const target = byName[renameMap[alias.name]];
      assert.ok(target, `expected a real tool named ${renameMap[alias.name]}`);
      assert.equal(alias.handler, target.handler);
      assert.equal(alias.inputSchema, target.inputSchema);
    }
  });

  it('are not present in the real toolDefs export (the public Tool Reference page must not list deprecated aliases)', () => {
    const realNames = new Set(toolDefs.map((d) => d.name));
    for (const alias of deprecatedAliasDefs) {
      assert.equal(realNames.has(alias.name), false, `${alias.name} should not be a real, listed tool`);
    }
  });

  it("each alias's description names the tool it replaces", () => {
    for (const alias of deprecatedAliasDefs) {
      assert.match(alias.description, /Deprecated alias for/);
    }
  });
});
