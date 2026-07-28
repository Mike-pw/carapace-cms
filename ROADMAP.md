# Carapace — Engineering Roadmap

Forward-looking only. For the "why" behind the architecture, see `carapace-spec.md`.
For what already happened, see `carapace-dev-blog.md`. This doc exists so a handoff
can point here instead of re-explaining context every time — keep it short, keep it current.

## Just shipped (2026-07-27)

The entire previous mid-term list, all four items, plus one that wasn't on
the list at all — a real design conversation mid-session surfaced it as
higher-leverage than the remaining two. All typechecked/tested (330+ tests
passing) and lint-clean as it went; carapace-cms bumped to 1.5.0:

- **`entry.seoMetadata`** — `description`/`ogImage`/`canonical` overrides,
  landed for real against confirmed gaps in `structured-data.ts` (no
  description/image in Article JSON-LD) and the post/docs templates (every
  page silently fell back to sitewide defaults or the generated title card,
  with no override mechanism at all).
- **A `site` singleton** (`nav`/`tokens` pattern) — `siteName`/`siteUrl`/
  `description`/`sameAs`/`ogImage`/`aiCrawlerAllowlist`, git-tracked and
  MCP-editable, overriding the env-var-sourced defaults field by field. The
  real fix for the incident that motivated it: `SITE_NAME`/`SITE_URL` sat
  silently wrong in a Cloudflare dashboard env var for a real stretch, with
  no git history of the change and no way to fix it without dashboard
  access.
- **Extensible permission sets** (`lib/permissions.ts`), replacing the
  fixed writer/designer split — not originally scoped, added mid-session
  once "should Writer be draft-only and Editor control publish?" turned
  into "should this be configurable at all?" Two pieces: a `roles` registry
  (permission-set name → tool list, `writer`/`editor`/`designer`/`dev`
  built in, freely redefinable or extensible via `edit_permissions`) and an
  `assignments` map (GitHub username → role name). An unassigned username
  still falls back to the original GitHub-collaborator-permission
  derivation exactly as before — additive, not a migration; nobody's
  default access changed. New default: **Writer can no longer publish**
  (create/edit/draft only) — Editor is the new tier that adds
  publish/rollback, a real behavior change from before this shipped, worth
  knowing about if any existing collaborator was relying on write-level
  access to publish directly.
- **`pillar` → `category` rename**, full scope including public URLs
  (`/blog/pillar/<x>/` → `/blog/category/<x>/`, no redirect — a deliberate
  call given how early-stage the site's indexing still is). Every
  MCP-facing spot kept a backward-compat `pillar` alias (same pattern as
  `create_post` → `create_entry`); every post published before the rename
  gets its legacy `"pillar"` key in `index.json` read as `category`
  automatically, at read time, never rewritten in place.
- **Taxonomies as a registrable primitive** (`lib/taxonomies.ts`) — a
  `taxonomies` singleton (name, applicable collection(s),
  single/multi-value cardinality, fixed-enum-or-free-form vocabulary),
  generic `getEntriesByTaxonomy`/`getTaxonomyValuesForEntry`/
  `getAllTaxonomyValues` replacing the one-off category-query trio's
  pattern, and a `describe_taxonomies` introspection tool that also
  reports live values-in-use per taxonomy (not just the static registry) —
  real discoverability, not just documentation. `category`/`tags`
  deliberately NOT migrated into this registry (would've been a silent
  data-shape migration for every existing entry); they stay their own
  hardcoded mechanisms. Write-time validation against the registry
  (right collection, right cardinality, right vocabulary) is a known,
  named gap — see Near-term.
- **README.md rewrite** — was describing the pre-package-split
  architecture (local `content/` pull as if this were a single app repo,
  no `workers/mcp-remote` at all, old tool names). Now explains the
  packages/core-is-the-npm-package structure, the OAuth remote connector,
  and the singleton/role-tier model above.

## Previously shipped (2026-07-26)

Every item from the previous "near-term" list is done — this was a big batch,
all pushed to `main` and typechecked/tested (280+ tests passing) as it went:

- **`deploy_status` on the remote connector** + `publish_content`/`rollback_content`
  response-shape fix (a failed rebuild no longer reads as unconditional success).
- **`preview()` on the remote connector now returns a real hosted URL**, not just a
  branch name — closes the single highest-leverage gap from real field feedback
  (content was being written and published completely blind).
- **`search_entries(query)`** — grep-shaped full-text search across every entry in
  every collection, including drafts, on both local and remote servers.
- **Batch-publish formalized** via `publish_content`'s new `revalidateNow: false` —
  several writes, one rebuild at the end, not N individual rebuilds.
- **`excerpt`/`featuredImage`** landed as real base entry fields (universal across
  collections, unlike `pillar`), rendered on the blog index (thumbnail + excerpt).
- **`hr` and `details`/`summary`** added to the HTML allowlist.
- **Copy-to-clipboard on code blocks** — `code-copy.js`, loads unconditionally.
- **Rejection-diff specificity** — `assertValidHtml` now pinpoints the first actual
  difference and names common rewrites specifically (`&nbsp;` → non-breaking space,
  raw `>`/`<`/`&` re-escaped, a disallowed tag identified by name), not just two
  full blobs to eyeball-diff.
- **EXIF/GPS stripping on `add_image_url`/`add_image_data`** — pure-JS, no-sharp
  format-specific strippers (JPEG/PNG/WEBP), closing the one place "safe by
  construction" didn't hold on the remote connector.
- **`card-featured` style variant** (enumerated class, same pattern as callouts).
- **`column`-outside-`row` edge case verified** (not just assumed) and documented:
  fails cleanly, not oddly — `flex-basis` has no effect outside a flex container.
- **Loom added as a second video-embed provider** — also fixed a real latent bug
  this surfaced: `embeds.ts`'s URL-building was hardcoded to YouTube regardless of
  the validated `provider` attribute, the first thing a second provider would have
  silently broken.
- **Docs sidebar accordion** — sections now behave as a native exclusive group
  instead of all staying open always.
- `setup-mcp-remote-secrets.ts` moved into `carapace-cms` core (generic across
  every adopter); fixed a wrangler-auth collision in it along the way.
- `create-carapace` now provisions `CLOUDFLARE_API_TOKEN`/`PREVIEW_WORKER_URL`
  correctly for new installs (previously scheduler-only / never filled in).

## Near-term

- **Taxonomy write-time validation.** `create_entry`/`edit_entry` currently
  accept any `taxonomyValues` shape unvalidated — the `taxonomies` registry
  is discoverability-only (`describe_taxonomies`), not yet a real gate. Add
  the check (right collection, right cardinality, value in vocabulary if
  fixed-enum) once the registry itself has proven out with real use.
- **Editor-tier real-world tuning.** `writer`/`editor`/`designer`/`dev` tool
  splits (`workers/mcp-remote/tools.ts::builtinPermissionSets`) are a
  reasoned first cut, not field-validated — revisit which tools land in
  which built-in tier once a real multi-person team actually uses
  `edit_permissions` assignments.
- **Deploy the `permissions`/`site`/`taxonomies` singletons for real** on
  the live remote connector (`workers/mcp-remote`) — implemented and
  tested against the local server/content-ops directly, but not yet
  exercised against a real deployed Worker + real content repo end to end.

## Mid-term — real design decisions, scope with the site owner before building

- **Nested/hierarchical output paths.** Every entry is flat today
  (`/docs/<slug>/`); `section` drives sidebar grouping but not the URL. Real open
  question before building: does nesting become part of `slug` itself
  (`guides/migrating-from-wordpress`) or a separate computed `path`? Different
  implications for what a Writer types vs. what the build generates.
- **Nav: dropdown/nested items + content-aware entries.** Flat `items`/`cta` works
  for 3-4 links, not for a "Docs" item that should expand into a real submenu, or
  a link that should track "all docs in category X" instead of a hand-typed URL
  that silently goes stale as pages move.
- **Image captions/descriptions at upload time**, stored as real metadata (not
  relying on `alt` written later, wherever the image gets referenced) — the same
  "guess or re-derive" problem `describe_components` exists to avoid, applied to
  images. Harder version, real design question: auto-generate via Workers AI's
  vision models at upload/build time (same "no standing cost, no API key" shape
  already scoped for the demo-sandbox idea), human/agent correction always
  available. Needs a `search_images(query)`/`list_images()` tool either way — a
  stored description is useless without a way to query across hundreds of them.

- **Tool-surface consolidation candidates**, surfaced from real hands-on use
  this session (not theorized in the abstract) comparing notes against
  Strapi's own MCP tool count (~180 on a ~10-type CMS — the spec's own
  cited reference point, confirmed by the site owner actually trying it).
  Carapace holds up well already (~16-22 tools covering unlimited
  collections, not hundreds), but a few concrete merges surfaced:
  - **`create_draft` may already be redundant on the common path.** Calling
    `edit_entry` directly on an already-published entry with no preceding
    `create_draft` "just worked" more than once this session — implying a
    branch auto-creates on write when needed. If that's reliable (not
    something that got lucky), the explicit step could drop from the
    common flow entirely, only needed when deliberately naming/holding a
    draft ahead of writing to it. **Confirm the real behavior before
    deciding** — check `content-ops.ts`/`content-ops-remote.ts`'s
    `editPost`/`assertSlugEditable` for whether a branch really does
    auto-create, or whether this was direct-to-main edits the whole time.
  - **`read_tokens`/`edit_tokens` and `read_nav`/`edit_nav` (now also
    `read_site`/`edit_site`, `read_permissions`/`edit_permissions`,
    `read_taxonomies`/`edit_taxonomies`) are the same shape six times over**
    — every one a singleton read/write pair. A generic
    `read_singleton(name)`/`edit_singleton(name, ...)` pair, parameterized
    the same way `create_entry`/`edit_entry` already are by collection,
    would cover all of them without adding a new dedicated pair per
    singleton (this pattern already repeated three more times since the
    idea was first floated, in the same session it was floated in).
  - **`add_image_url`/`add_image_data` could merge into one `add_image`**
    accepting either a URL or base64 data as alternate parameters — both
    already share the same underlying `commitImageBytes`-style helper, so
    this is closer to a parameter-shape change than new logic.
  - **`publish_content`/`submit_for_review` could arguably be one tool**
    with a `mode` parameter, mirroring the project's own already-
    established `PUBLISH_MODE` config-switch philosophy (one mechanism,
    config-selected behavior, not two code paths) applied at the
    tool-surface level too.
  - **Lower-conviction, not pushing hard:** `rollback_content`/
    `restore_entry` are conceptually similar ("undo" in two different
    senses) but genuinely distinct enough operations that merging might
    cost clarity rather than gain leanness — a "maybe," not a real
    recommendation.

## Long-term — V2 territory, real architecture change, not scoped yet

The atomic-design framing (2026-07-26 handoff) reframes most of this as one
direction rather than a list: **atoms** (HTML allowlist, enumerated class
vocabularies) and **molecules** (the component registry) are done and mature.
**Organisms, templates, and pages are where the real gap is:**

- **Organisms as data.** A way to define a reusable, composed *section* (hero
  block, feature grid, testimonial row) from existing molecules, placeable by a
  Writer/Designer rather than needing new template code per use. A genuinely new
  primitive, not an extension of anything that exists yet.
- **Template selection as content, not code.** Let an entry declare *which*
  template renders it, instead of template being fully fixed per collection.
  Smaller than it sounds — the template functions are already generic/pure; the
  gap is exposing the *choice* as data.
- **A `pages` collection.** The actual missing piece behind every one-off
  marketing page (About, How It Works, Use Cases, Style Guide, Pricing) needing a
  developer to hand-place a template file today. Built on organisms +
  template-selection, this closes nearly every "wrote the copy, can't publish it
  myself" gap raised across every handoff so far — probably the single
  highest-leverage piece of architecture on this entire roadmap.
- **Custom post types, WordPress-style.** Adopters define their own top-level
  sections (`/resources/`, `/events/`) instead of being limited to `blog`/`docs`.
  The generalized version of the `pages` collection — one level of nesting
  (`/resources/guide-to-styling`), not arbitrary-depth trees, which nothing has
  needed yet.
- **A unified generic MCP tool surface** (`update`/`create`/`read`/`delete`/`list`
  working identically whether the target is `nav`, `about`, a blog post, or a
  custom collection), replacing today's per-shape tool pairs. Must keep today's
  collection-specific validation errors and non-git-flavored tool naming — both
  called out explicitly as real strengths in field feedback; a generic tool that
  degrades to "invalid input" would be a regression, not a simplification.
- **SEO/structured-data additions**, riding infrastructure that already exists
  (JSON-LD, sitemap, OG generation are real and working): `WebSite` +
  `SearchAction` on the homepage (Google sitelinks search box eligibility, cheap
  given Pagefind already exists), `HowTo` schema for Getting Started (already
  shaped as numbered steps), `VideoObject` alongside `video-embed`, image sitemap
  entries (`<image:image>`, riding the existing responsive-image pipeline),
  `Person`/author entity with `sameAs` if posts ever carry real author attribution.
  Not urgent — genuinely additive, no new infrastructure required.
- **Spec-vs-shipped-reality drift detection.** A script diffing
  `describe_collections`/`describe_components`'s live output against what the
  spec's prose claims, flagging mismatches automatically instead of relying on
  someone noticing during an addendum pass.

## Explicitly not planned

See `carapace-spec.md` §3 (non-goals) and `carapace-philosophy.md` — no plugin
marketplace, no granular per-user approval chains, no e-commerce/transactional
data, no real-time/high-frequency publishing, no visual drag-and-drop builder.
These are permanent stances, not items waiting for a future version.
