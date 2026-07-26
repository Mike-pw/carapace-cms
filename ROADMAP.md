# Carapace — Engineering Roadmap

Forward-looking only. For the "why" behind the architecture, see `carapace-spec.md`.
For what already happened, see `carapace-dev-blog.md`. This doc exists so a handoff
can point here instead of re-explaining context every time — keep it short, keep it current.

## Just shipped (2026-07-26)

- **`deploy_status` on the remote connector** + `publish_content`/`rollback_content`
  response-shape fix (a failed rebuild no longer reads as unconditional success).
- **`preview()` on the remote connector now returns a real hosted URL**, not just a
  branch name — closes the single highest-leverage gap from real field feedback
  (content was being written and published completely blind).
- **Docs sidebar accordion** — sections now behave as a native exclusive group
  instead of all staying open always.
- `setup-mcp-remote-secrets.ts` moved into `carapace-cms` core (generic across
  every adopter); fixed a wrangler-auth collision in it along the way.
- `create-carapace` now provisions `CLOUDFLARE_API_TOKEN`/`PREVIEW_WORKER_URL`
  correctly for new installs (previously scheduler-only / never filled in).

## Near-term — small, concrete, already scoped

Roughly in the order Mike ranked them (2026-07-26 field-feedback handoff):

1. **`search_entries(query)`** — grep-shaped full-text search across all entries,
   including drafts. Distinct from Pagefind (published-site-only, not MCP-accessible).
   Real, repeated need: hunting stale terminology after a rename, leftover references
   to something removed, etc.
2. **Formalize the batch-publish pattern.** `revalidate`'s own description already
   implies "several writes, one rebuild at the end" as the efficient shape — either
   expose a real `publish_content(slugs: [...])`, or make the pattern the obvious
   documented default instead of something found by reading closely.
3. **`excerpt`/`summary` and a featured-image field** as real base entry fields
   (not SEO metadata — see #7 below). The blog index today shows only title + date;
   nothing to summarize or illustrate a post with.
4. **`hr` and `details`/`summary` primitives.** Already-named spec candidates,
   confirmed wanted in real writing. Cheap — real HTML tags, no new architecture.
5. **Copy-to-clipboard on code blocks.** Confirmed highest-value next component
   for the dev-tool audience.
6. **Rejection-diff specificity.** Both the connector and component feedback hit
   the same gap: a sanitizer rejection shows two full HTML blobs to eyeball-diff
   instead of naming the specific change (`&nbsp; was normalized to a space`).
7. **EXIF/GPS stripping on `add_image_url`/`add_image_data`** (remote connector).
   The local upload path already strips this unconditionally; the two remote tools
   don't — a real gap against this project's own "safe by construction" pitch.
8. **`card-featured` style variant** (enumerated class, not a new primitive) and
   **verify the `column`-outside-`row`-stack edge case** (untested).
9. **Video embed beyond YouTube** (Loom, self-hosted). Correctly last.

## Mid-term — real design decisions, scope with Mike before building

- **`pillar` → `category` rename.** Marketing has settled on the term. Real
  complication: every published post has a literal `"pillar"` key in its
  `index.json` — needs the same backward-compat-alias pattern already proven for
  `create_post` → `create_entry` (accept both keys, write only the new one), not
  a silent one-shot data migration.
- **`entry.seoMetadata` — land it for real.** Named and reserved already; never
  built. At minimum: `description`, `ogImage` reference, `canonical` override,
  read by the existing `structured-data.ts`/`og-image.ts`/`headers.ts` generation.
  Confirmed real gap against live `describe_collections` output, not assumed.
- **A `site` singleton for global config** (`nav`/`tokens` pattern). Concrete,
  already-happened motivating case: `SITE_NAME`/`SITE_URL` are Cloudflare dashboard
  env vars today, and both sat silently wrong for a real stretch this session —
  neither fixable without dashboard access, no git history of the change. Belongs
  in it: `siteName`/`siteUrl`/`description`, social profile URLs (for `sameAs`),
  default OG image, default meta description fallback, maybe the AI-crawler
  allowlist. Explicitly not for genuinely code-level values (build config, CSP,
  fonts) — same content-vs-code boundary as everything else in this system.
- **Taxonomies as a registrable primitive.** Today `pillar`/`category` is a single
  hardcoded field on one collection, and `tags` is free-form/unvalidated — the only
  two relation mechanisms that exist. Generalize the `schema-registry.ts` pattern
  one level up: a `taxonomies` registry (name, applicable collection(s),
  single/multi-value, fixed-enum vs. free-form), with generic
  `getEntriesByTaxonomy`/`getTaxonomyValuesForEntry` replacing one-off
  `getPostsByPillar`-style functions. Needs a matching `describe_taxonomies`
  introspection tool, same discoverability treatment as `describe_collections`.
  Cross-collection relations (a comparison page linking a specific migration guide)
  are a distinct, harder problem — scope separately, don't bundle into the first pass.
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
