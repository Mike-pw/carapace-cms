/**
 * Role derivation from GitHub reality (spec §7/§9, item 18) — pure
 * mapping logic, no HTTP, so it's testable without a real GitHub call
 * and reusable from both the OAuth-callback-time reject and the
 * per-request tool-tier filter (workers/mcp-remote's github-handler.ts
 * and index.ts).
 *
 * GitHub's own collaborator-permission levels (`pull_requests`-adjacent
 * concept but distinct: `GET /repos/{owner}/{repo}/collaborators/
 * {username}/permission`) are the actual signal used, not org team
 * membership — a deliberate adaptation, not the spec's original literal
 * wording ("collaborator permission on the content repo (or org team
 * membership)"). Org team membership needs an actual GitHub
 * Organization; this project's real content repo is owned by a personal
 * account (no org exists), so that half of the spec's own "or" was never
 * actually available to implement against real infrastructure. Collaborator
 * permission level is the real, always-available signal instead: `admin`/
 * `maintain` (the two tiers above plain write access — repo owners and
 * anyone explicitly trusted with repo administration) map to Designer;
 * plain `write` maps to Writer; anything less (`read`/`triage`, or no
 * access at all) gets no role, and therefore no MCP tools at all — see
 * index.ts's own use of this for the "zero tools" consequence.
 */

/**
 * Only the fallback path since lib/permissions.ts generalized role
 * resolution (2026-07-26) — an explicit permissions/permissions.json
 * assignment for a GitHub username wins first; this derivation only
 * applies to a username with no explicit assignment. Kept exactly as-is
 * (still just writer/designer, not editor/dev) so nobody's default access
 * changes just from that generalization landing — editor/dev are reachable
 * only via an explicit assignment.
 */
export type Role = 'writer' | 'designer';

export function roleFromGitHubPermission(permission: string): Role | null {
  if (permission === 'admin' || permission === 'maintain') return 'designer';
  if (permission === 'write') return 'writer';
  return null;
}
