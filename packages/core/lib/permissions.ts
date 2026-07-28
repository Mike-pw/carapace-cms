import { ContentValidationError } from './content-validation.ts';

/**
 * Configurable role-based access control for the remote MCP server (spec
 * §9/item 18's tiers, generalized 2026-07-26 on a real request: named
 * permission sets shouldn't be a fixed writer/designer split hardcoded in
 * workers/mcp-remote/tools.ts — an adopter should be able to add an
 * "editor" tier (controls publish, distinct from drafting) or a "dev" tier
 * (full trust), rename them, or invent their own, the same "content, not
 * code" treatment nav/tokens/site already got.
 *
 * Two independent concerns, one singleton:
 *   - `roles`: permission-set name -> the list of tool names it grants.
 *     Merged OVER the built-in defaults (workers/mcp-remote/tools.ts's own
 *     builtinPermissionSets) by name — defining "writer" here replaces the
 *     built-in writer list; defining "marketing" adds a wholly new one.
 *   - `assignments`: GitHub username -> permission-set name. A username
 *     with no explicit assignment falls back to the existing
 *     GitHub-collaborator-permission auto-derivation (lib/roles.ts) —
 *     this is additive, not a migration: an adopter who never touches
 *     read_permissions/edit_permissions keeps today's behavior exactly.
 *
 * Pure, transport-agnostic (no git, no filesystem, no HTTP, no knowledge
 * of the real tool list) — same requirement as nav.ts/tokens.ts/site.ts:
 * importable unmodified by both the local fs-backed MCP server and the
 * Worker-hosted remote one. The *built-in* default tool lists for
 * writer/editor/designer/dev live in workers/mcp-remote/tools.ts instead
 * of here, precisely because computing them needs the real tool registry
 * (toolDefs) — this module only knows shapes and merge/validation rules,
 * never tool names themselves.
 */

export type PermissionSets = Record<string, string[]>;
export type RoleAssignments = Record<string, string>;

export interface PermissionsConfig {
  roles: PermissionSets;
  assignments: RoleAssignments;
}

/** No custom sets or assignments by default — every deployment starts on the built-in writer/editor/designer/dev lists and GitHub-permission auto-derivation, exactly like today. */
export const DEFAULT_PERMISSIONS: PermissionsConfig = { roles: {}, assignments: {} };

export type PartialPermissionsConfig = Partial<PermissionsConfig>;

const GITHUB_USERNAME_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const ROLE_NAME_PATTERN = /^[a-z][a-z0-9-]*$/;

function assertValidToolList(value: unknown, context: string): asserts value is string[] {
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new ContentValidationError(`${context} must be an array of tool name strings`);
  }
}

/**
 * Validates a partial permissions update — whatever's actually present,
 * checked against the shape above. Deliberately does NOT validate that
 * tool names in `roles` actually exist (this module has no access to the
 * real tool registry) — an unknown tool name here is simply never
 * grantable, not a validation error; the same "unenforced, real tool
 * registry is the guardrail" posture entry.featuredImage/seoMetadata.
 * ogImage already have for filenames.
 */
export function assertValidPermissionsUpdate(update: unknown): asserts update is PartialPermissionsConfig {
  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    throw new ContentValidationError('Permissions update must be an object');
  }
  const { roles, assignments, ...rest } = update as Record<string, unknown>;
  const unknown = Object.keys(rest);
  if (unknown.length > 0) {
    throw new ContentValidationError(`Unknown permissions field(s): ${unknown.join(', ')} — only "roles" and "assignments" exist`);
  }
  if (roles !== undefined) {
    if (typeof roles !== 'object' || roles === null || Array.isArray(roles)) {
      throw new ContentValidationError('"roles" must be an object mapping role name -> array of tool names');
    }
    for (const [roleName, tools] of Object.entries(roles as Record<string, unknown>)) {
      if (!ROLE_NAME_PATTERN.test(roleName)) {
        throw new ContentValidationError(`Role name "${roleName}" must be lowercase-kebab-case`);
      }
      assertValidToolList(tools, `roles.${roleName}`);
    }
  }
  if (assignments !== undefined) {
    if (typeof assignments !== 'object' || assignments === null || Array.isArray(assignments)) {
      throw new ContentValidationError('"assignments" must be an object mapping GitHub username -> role name');
    }
    for (const [username, roleName] of Object.entries(assignments as Record<string, unknown>)) {
      if (!GITHUB_USERNAME_PATTERN.test(username)) {
        throw new ContentValidationError(`"${username}" is not a valid GitHub username`);
      }
      if (typeof roleName !== 'string' || roleName.trim().length === 0) {
        throw new ContentValidationError(`assignments.${username} must be a non-empty role name string`);
      }
    }
  }
}

/** Resolves a stored partial (whatever's actually in permissions/permissions.json, possibly nothing at all) over the empty default. */
export function resolvePermissions(stored: PartialPermissionsConfig | null): PermissionsConfig {
  return {
    roles: stored?.roles ?? DEFAULT_PERMISSIONS.roles,
    assignments: stored?.assignments ?? DEFAULT_PERMISSIONS.assignments,
  };
}

/**
 * Same "store only the delta" reasoning as mergeSiteUpdate — but unlike
 * site's flat fields, `roles`/`assignments` are themselves maps that merge
 * key-by-key (setting one role definition shouldn't drop every other
 * custom role already stored; assigning one user shouldn't unassign
 * everyone else).
 */
export function mergePermissionsUpdate(
  stored: PartialPermissionsConfig | null,
  update: PartialPermissionsConfig,
): PartialPermissionsConfig {
  return {
    ...(update.roles || stored?.roles
      ? { roles: { ...(stored?.roles ?? {}), ...(update.roles ?? {}) } }
      : {}),
    ...(update.assignments || stored?.assignments
      ? { assignments: { ...(stored?.assignments ?? {}), ...(update.assignments ?? {}) } }
      : {}),
  };
}
