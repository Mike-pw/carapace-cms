# Carapace — Engineering Roadmap

Forward-looking only. For the "why" behind the architecture, see `carapace-spec.md`.
For what already happened, see `carapace-dev-blog.md`. This doc exists so a handoff
can point here instead of re-explaining context every time — keep it short, keep it current.

## In flight right now

- **carapace-cms 1.4.0 publish.** Adds `deploy_status` to the remote MCP connector,
  fixes `publish_content`/`rollback_content`'s response shape (a failed rebuild no
  longer reads as unconditional success), and the docs sidebar accordion fix.
  Blocked on manual `npm publish` (2FA). Once live: deploy the `carapace-mcp-remote`
  Worker with the new `CLOUDFLARE_API_TOKEN`/`ACCOUNT_ID`/`PAGES_PROJECT` secrets/vars.

## Near-term (small, already-scoped, do next)

1. **`hr` and `details`/`summary` primitives.** Already-named spec candidates,
   confirmed wanted in real writing (component-showcase post). Cheap — reuses
   existing HTML tags, no new architecture.
2. **Copy-to-clipboard on code blocks.** Confirmed highest-value next component
   for the dev-tool audience. More work than a plain tag, still contained.
3. **Rejection-diff specificity.** Both the connector feedback and the component
   feedback hit the same gap: a sanitizer rejection shows two full HTML blobs to
   eyeball-diff instead of naming the specific change (`&nbsp; was normalized to
   a space`). One fix serves both feedback threads.
4. **`card-featured` style variant.** An enumerated class, not a new primitive —
   same pattern as callout variants.
5. **Verify the `column`-outside-`row`-stack edge case.** Untested; someone should
   deliberately check whether it fails cleanly or just renders oddly.
6. **Video embed beyond YouTube** (Loom, self-hosted). Correctly last — noted,
   not urgent.

## Mid-term (real design decisions, bring to Mike before building)

7. **Rename `pillar` → `category`.** More recognizable name. Touches the schema
   registry, `describe_collections` output, and every published entry's
   frontmatter — do deliberately, not as a drive-by rename.
8. **Categories as an adopter-editable singleton**, same shape as `nav`/`tokens`:
   a `categories.json` an adopter can add their own values to, with `category`
   (and `tags`) on each entry validated against it instead of being a free-form
   string with zero validation (today, a typo silently orphans a category).
9. **A `static` collection for one-off marketing pages** (About, Home, How It
   Works, Use Cases, ...). Generalizes the existing `docs` pattern (landing page +
   flat child entries under one URL prefix) rather than giving every page its
   own bespoke singleton. Closes "MCP can't touch About/Home" without inventing
   new architecture — `create_entry`/`edit_entry` already take `collection` as a
   free string, so this is mostly registry + routing work, not new tools.
10. **Font-size / line-height / opacity design tokens.** Real gaps vs. Plasmic's
    token taxonomy; color and spacing are covered, typography isn't yet.

## Long-term (V2 territory — real architecture change, not scoped yet)

11. **Custom post types, WordPress-style.** Adopters define their own top-level
    sections (`/resources/`, `/events/`, `/videos/`) instead of being limited to
    the built-in `blog`/`docs`. This is the generalized version of #9 — nested
    one level deep (`/resources/guide-to-styling`), not arbitrary-depth page
    trees, which nothing has needed yet.
12. **A unified generic MCP tool surface** (`update`/`create`/`read`/`delete`/`list`
    working identically whether the target is `nav`, `about`, a blog post, or a
    custom collection), replacing today's per-shape tool pairs
    (`read_nav`/`edit_nav`, `read_tokens`/`edit_tokens`, etc.). The natural
    end-state of #11 — dispatches on what the schema registry knows about a
    collection's shape rather than needing a new tool pair per content shape.
    Must keep today's collection-specific validation errors and non-git-flavored
    tool naming (both called out explicitly as real strengths in field feedback)
    — a generic tool that degrades to "invalid input" would be a regression, not
    a simplification.
13. **Spec-vs-shipped-reality drift detection.** A script diffing
    `describe_collections`/`describe_components`'s live output against what the
    spec's prose claims, flagging mismatches automatically instead of relying on
    someone noticing during an addendum pass.

## Explicitly not planned

See `carapace-spec.md` §3 (non-goals) and `carapace-philosophy.md` — no plugin
marketplace, no granular per-user approval chains, no e-commerce/transactional
data, no real-time/high-frequency publishing, no visual drag-and-drop builder.
These are permanent stances, not items waiting for a future version.
