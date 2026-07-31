import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toolDefs, deprecatedAliasDefs, deprecatedSingleAliasDefs } from './tools.ts';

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
      edit_post: 'update_entry',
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

describe('read_single/update_single (unified generic MCP tool surface, 2026-07-31)', () => {
  it('read_single accepts exactly the five folded-in single names, not permissions', () => {
    const readSingle = toolDefs.find((d) => d.name === 'read_single')!;
    const nameField = readSingle.inputSchema!.name as unknown as { options: string[] };
    assert.deepEqual([...nameField.options].sort(), ['collections', 'nav', 'site', 'taxonomies', 'tokens']);
  });

  it('update_single accepts exactly the five folded-in single names, not permissions', () => {
    const editSingle = toolDefs.find((d) => d.name === 'update_single')!;
    const nameField = editSingle.inputSchema!.name as unknown as { options: string[] };
    assert.deepEqual([...nameField.options].sort(), ['collections', 'nav', 'site', 'taxonomies', 'tokens']);
  });

  it('update_single rejects when the data field matching name is missing', async () => {
    const editSingle = toolDefs.find((d) => d.name === 'update_single')!;
    const result = await editSingle.handler({ name: 'nav' }, {} as any);
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /"nav" data is required/);
  });

  it('read_single/update_single reject an unknown name at the handler level too, not just the schema', async () => {
    const readSingle = toolDefs.find((d) => d.name === 'read_single')!;
    const result = await readSingle.handler({ name: 'bogus' }, {} as any);
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /unknown name/);
  });

  it('permissions is not folded in — read_permissions/update_permissions still exist as their own tools', () => {
    const names = new Set(toolDefs.map((d) => d.name));
    assert.ok(names.has('read_permissions'));
    assert.ok(names.has('update_permissions'));
  });

  it('the twelve old per-single tool names are gone from the real toolDefs', () => {
    const names = new Set(toolDefs.map((d) => d.name));
    for (const old of ['read_tokens', 'edit_tokens', 'read_nav', 'edit_nav', 'read_site', 'edit_site', 'read_taxonomies', 'edit_taxonomies', 'read_collections', 'edit_collections']) {
      assert.equal(names.has(old), false, `${old} should no longer be a real, listed tool`);
    }
  });
});

describe('deprecatedSingleAliasDefs', () => {
  it('generates exactly the ten renamed single tool names', () => {
    const names = deprecatedSingleAliasDefs.map((d) => d.name).sort();
    assert.deepEqual(names, [
      'edit_collections',
      'edit_nav',
      'edit_site',
      'edit_taxonomies',
      'edit_tokens',
      'read_collections',
      'read_nav',
      'read_site',
      'read_taxonomies',
      'read_tokens',
    ]);
  });

  it('are not present in the real toolDefs export', () => {
    const realNames = new Set(toolDefs.map((d) => d.name));
    for (const alias of deprecatedSingleAliasDefs) {
      assert.equal(realNames.has(alias.name), false, `${alias.name} should not be a real, listed tool`);
    }
  });

  it("each alias's description names read_single or update_single as its replacement", () => {
    for (const alias of deprecatedSingleAliasDefs) {
      assert.match(alias.description, /Deprecated alias for `(read|update)_single`/);
    }
  });
});
