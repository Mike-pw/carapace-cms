import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ContentValidationError } from './content-validation.ts';
import { DEFAULT_PERMISSIONS, assertValidPermissionsUpdate, resolvePermissions, mergePermissionsUpdate } from './permissions.ts';

describe('assertValidPermissionsUpdate', () => {
  it('accepts a real update (roles only)', () => {
    assert.doesNotThrow(() => assertValidPermissionsUpdate({ roles: { editor: ['create_entry', 'publish_content'] } }));
  });

  it('accepts a real update (assignments only)', () => {
    assert.doesNotThrow(() => assertValidPermissionsUpdate({ assignments: { octocat: 'editor' } }));
  });

  it('accepts an empty update', () => {
    assert.doesNotThrow(() => assertValidPermissionsUpdate({}));
  });

  it('rejects an unknown top-level field', () => {
    assert.throws(() => assertValidPermissionsUpdate({ users: {} }), ContentValidationError);
  });

  it('rejects a non-object roles', () => {
    assert.throws(() => assertValidPermissionsUpdate({ roles: [] }), ContentValidationError);
  });

  it('rejects a role name that is not lowercase-kebab-case', () => {
    for (const name of ['Editor', 'editor_role', 'editor!']) {
      assert.throws(
        () => assertValidPermissionsUpdate({ roles: { [name]: ['read_entry'] } }),
        ContentValidationError,
        `expected "${name}" to be rejected`,
      );
    }
  });

  it('rejects a role whose tool list is not an array of strings', () => {
    assert.throws(() => assertValidPermissionsUpdate({ roles: { editor: 'create_entry' } }), ContentValidationError);
    assert.throws(() => assertValidPermissionsUpdate({ roles: { editor: [123] } }), ContentValidationError);
  });

  it('rejects a non-object assignments', () => {
    assert.throws(() => assertValidPermissionsUpdate({ assignments: [] }), ContentValidationError);
  });

  it('rejects an invalid GitHub username', () => {
    for (const username of ['-octocat', 'octo cat', '']) {
      assert.throws(
        () => assertValidPermissionsUpdate({ assignments: { [username]: 'editor' } }),
        ContentValidationError,
        `expected "${username}" to be rejected`,
      );
    }
  });

  it('rejects an empty role name in assignments', () => {
    assert.throws(() => assertValidPermissionsUpdate({ assignments: { octocat: '' } }), ContentValidationError);
  });

  it('does not validate that a role name in assignments actually exists in roles or the built-ins — that check happens live at resolution time', () => {
    assert.doesNotThrow(() => assertValidPermissionsUpdate({ assignments: { octocat: 'some-made-up-role' } }));
  });

  it('rejects a non-object update', () => {
    assert.throws(() => assertValidPermissionsUpdate('nope'), ContentValidationError);
    assert.throws(() => assertValidPermissionsUpdate(null), ContentValidationError);
  });
});

describe('resolvePermissions', () => {
  it('returns exactly the defaults (empty roles and assignments) when nothing is stored', () => {
    assert.deepEqual(resolvePermissions(null), DEFAULT_PERMISSIONS);
  });

  it('returns the stored partial as-is', () => {
    const stored = { roles: { editor: ['create_entry'] } };
    assert.deepEqual(resolvePermissions(stored), { roles: stored.roles, assignments: {} });
  });
});

describe('mergePermissionsUpdate', () => {
  it('starts fresh when nothing was stored yet', () => {
    const merged = mergePermissionsUpdate(null, { assignments: { octocat: 'editor' } });
    assert.deepEqual(merged, { assignments: { octocat: 'editor' } });
  });

  it('merges roles key-by-key, keeping previously stored roles not mentioned in the update', () => {
    const stored = { roles: { editor: ['create_entry'], designer: ['edit_tokens'] } };
    const merged = mergePermissionsUpdate(stored, { roles: { editor: ['create_entry', 'publish_content'] } });
    assert.deepEqual(merged.roles, { editor: ['create_entry', 'publish_content'], designer: ['edit_tokens'] });
  });

  it('merges assignments key-by-key, keeping previously stored assignments not mentioned in the update', () => {
    const stored = { assignments: { octocat: 'editor', monalisa: 'writer' } };
    const merged = mergePermissionsUpdate(stored, { assignments: { octocat: 'designer' } });
    assert.deepEqual(merged.assignments, { octocat: 'designer', monalisa: 'writer' });
  });

  it('an update with neither field leaves the stored config untouched', () => {
    const stored = { roles: { editor: ['create_entry'] }, assignments: { octocat: 'editor' } };
    const merged = mergePermissionsUpdate(stored, {});
    assert.deepEqual(merged, stored);
  });
});
