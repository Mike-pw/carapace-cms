import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { roleFromGitHubPermission } from './roles.ts';

describe('roleFromGitHubPermission', () => {
  it('maps admin and maintain to designer', () => {
    assert.equal(roleFromGitHubPermission('admin'), 'designer');
    assert.equal(roleFromGitHubPermission('maintain'), 'designer');
  });

  it('maps write to writer', () => {
    assert.equal(roleFromGitHubPermission('write'), 'writer');
  });

  it('maps read, triage, and none to no role at all', () => {
    assert.equal(roleFromGitHubPermission('read'), null);
    assert.equal(roleFromGitHubPermission('triage'), null);
    assert.equal(roleFromGitHubPermission('none'), null);
  });

  it('maps an unrecognized value to no role, not a guess', () => {
    assert.equal(roleFromGitHubPermission('something-github-adds-later'), null);
  });
});
