# Carapace — core philosophy

A five-minute distillation of `carapace-spec.md` (the actual source of truth). Read that for mechanism and detail; read this for shape. When they conflict, the spec wins — see Known drift, below, for how that's tracked.

**Terminology note:** this doc uses `entry`/`metadata`/`seoMetadata` throughout — the settled forward naming ([[carapace_naming_debt]]), confirmed 2026-07-24 as the standard for all new writing even though the code itself (`PostFrontmatter`, etc.) hasn't been renamed yet. Where the spec or older docs still say "post"/"frontmatter," treat that as pre-rename vocabulary, not a disagreement.

## What Carapace IS

**A headless CMS with no CMS server.** Strapi-style tools give you a database, an API layer, and an admin UI — three pieces of infrastructure you run and maintain. Carapace has none of them: git is the database, MCP tool calls from an LLM are the admin UI, and there is no API layer at all. A visitor's request never touches anything that could be called "the CMS."

**Git-native.** Content lives in its own repo, separate from the app repo, on purpose — GitHub's access control is repo-grained, not directory-grained, and two repos get real write isolation for free. Versioning, history, branching, and rollback all come from git itself, not a feature Carapace built on top of it.

**MCP-driven, and MCP is the *only* writer.** No admin UI, ever. Every content operation — create, edit, publish, preview, rollback — is an MCP tool call, from whatever LLM/agent the author is using. This is the actual product, not a feature of it.

**Content as allowlisted HTML, safe by construction.** A small, explicit set of tags/attributes/class-vocabularies is permitted; everything else is rejected, enforced twice (write time and render time) so no single failure point can let something unsafe through. This is what makes direct-write-from-an-LLM safe at all.

**Three tiers, split by risk, not by design-system convention:** Content (HTML — inert, MCP writes directly), Style (CSS-as-data — tokens, validated syntax, MCP writes within a fixed vocabulary), Execution (JS/templates — real code, human-reviewed, never direct-write). Writer and Designer are real MCP roles; Engineer is the review gate the other two operate under, not a third symmetric role.

**Every feature rides an existing primitive.** New capability comes from composing git, the static build, the MCP tool surface, or a Cloudflare platform feature — never a new subsystem. Scheduled publishing is a date filter plus a cron trigger, not a job queue. This rule is explicitly what keeps "fully capable" from becoming "Strapi with extra steps," and it's applied as a real design gate, not an aspiration — see the spec's own running log of things rejected specifically for failing it (a job queue, a write buffer outside git, a session store for the install flow).

**Static output, always.** The visitor path is static HTML/CSS on a CDN, full stop — no per-request compute in production. Cloudflare supplies the operational features around that static core (preview, scheduling, auth, rollback) that a CMS vendor would otherwise charge for; the published `dist/` itself stays portable to any static host even though the workflow is deliberately Cloudflare-coupled.

**A genuinely good standard library, not a ceiling.** The enumerated-vocabulary model (tags, tokens, components) isn't just the safety mechanism — it's a stated product bet: "a lot of UI is pretty common re-usable patterns, and a few basics will go a long way." The goal is a Writer rarely hitting a wall in practice, without the allowlist ever becoming an open door. **Decompose before you build** (spec §2, added 2026-07-29) is this bet's concrete build-time discipline: a requested UI pattern gets checked against existing primitives — composable as-is, or with one small attribute extension — before a new tag is considered. Real proof it works, not just aspiration: "a carousel with next/prev buttons" looked new, but turned out to be `select-group` (already the one-of-N-visible mechanism) plus two more `toggle` actions, zero new tags. The flip side matters as much: primitives get built *general*, not narrowly scoped to whatever triggered them, specifically so they absorb future requests nobody's made yet for free — which is exactly what already happened (`select-group` wasn't built for slideshows, `toggle` wasn't built for a scroll-to-top button).

## What Carapace IS NOT

**Not a visual page builder.** There is no editor UI, ever — that's stated as a non-goal, not a missing feature. The interface is a conversation with an LLM.

**Not a general app framework.** No arbitrary HTML/CSS/JS surface for content authors. New expressiveness comes from purpose-built components and enumerated vocabularies, never from widening what raw tags can do. A developer retains full, ordinary code power in the app repo via the normal PR-reviewed path — but that's Engineer territory, not something Writer/Designer roles ever reach.

**Not trying to match every CMS feature.** No concurrent multi-author merge resolution beyond branch-per-author/prevent-first. No row-level permissions ("this freelancer edits only their own drafts" is app-layer convention, not a substrate guarantee). No hosted query engine for a true multi-channel content hub. No i18n yet (a shape is reserved, nothing built). These are named as accepted structural limits, not gaps scheduled to be fixed.

**Not for every kind of site or team.** Stated positioning, verbatim from the spec: "Carapace is for developer-led teams and solo builders whose content is shaped like a site — blog, docs, marketing pages — who want agent-native authoring, content as reviewable git history, zero CMS infrastructure to run, and a static attack surface with nothing to breach on the read path... It is not for enterprise marketing orgs, newsroom-scale concurrent publishing, heavy localization, or multi-channel content hubs — and it doesn't pretend otherwise."

**Not "zero JavaScript."** A real, common mischaracterization the spec explicitly corrects: the site is expected to carry more client JS over time (search today; scroll-reveal/counters/etc. planned). The permanent rule isn't *how much* JS ships, it's *who writes it* — always an Engineer, reviewed, self-hosted, hash-pinned, never a content author and never a third-party/tracking script.

**Not vendor-neutral, and not trying to be.** Cloudflare and GitHub are the whole platform on the default path — "the two-ecosystem ceiling," stated explicitly, on purpose. Lock-in is accepted where it buys real leverage (free-tier operational features) and confined to where it can't hold the published site hostage (the static output itself stays portable).

## The two mental models underneath everything

1. **Everything really happens in git.** Editorial status isn't stored, it's derived from git/PR state. Deletion isn't destructive, `restore_entry` just walks git history. Locking is a branch name, not a lock table. If a feature needs a second source of truth alongside git, that's usually a sign it's the wrong shape.
2. **The model is the user, not a human typing by hand.** Markdown's whole design point — minimizing symbols for manual typing — doesn't bind an LLM. What the model needs instead is a *discoverable grammar*: live MCP resources (style guide, component registry, collection schemas) it reads before writing, so it never has to guess or memorize. This is why growth happens through components and enumerated vocabularies with real descriptions, not through loosening what raw HTML can do.

## Known drift (spec vs. reality)

The synthesis pass behind this document included checking the spec against actual code, not just reading both. One real gap it found (§5.2 not yet documenting the layout-primitive system, nav-as-data, or the just-closed remote `describe_components` resource gap) was fixed the same day — see `carapace-spec.md` §5.2/§9, items 12a/14a, updated 2026-07-24 alongside this document. Kept as a live section, not deleted, since the underlying risk (shipped code outrunning the spec) is ongoing, not a one-time event:

- One older memory file (`carapace_content_repo_split.md`) still describes the app repo as "the Next.js site" deployed on Vercel — flatly contradicted by the current spec (hand-rolled TS static-site generator, Cloudflare Pages). That memory predates the architecture pivot and is stale; noted here so it doesn't get cited as current by mistake in some future session, not acted on.

## Where we go from here — resolved 2026-07-24

Everything below was open when this document was first drafted; it was all answered in one sitting the same day. Kept as a record, not left as a live open-questions list — see the memory files linked throughout for the durable version of each decision.

**Scope is permanent, not a v1 line.** "Not for enterprise marketing orgs, newsroom-scale publishing, heavy localization, multi-channel content hubs" is a real, permanent ceiling — not something team-mode or future growth is expected to erase. Same answer for a plugin/extension marketplace: it conflicts with the fixed-tool-count, enumerated-vocabulary model directly, not just today's roadmap priorities. Neither is revisited without a real reason to reopen it.

**The script-authorship line, refined.** The actual axis was never "self-hosted vs. third-party" — it's "did an MCP/LLM write this unreviewed, or did a human Engineer author and review it." An LLM (through MCP) can never add arbitrary or unreviewed scripts, full stop — but a human developer has always had full, ordinary code power in the app repo, and that was never in question. What's genuinely new: real interest in *safely* widening what a Writer/Designer can drop in, specifically via sandboxed/isolated embeds rather than raw script — the concrete first candidate being a Claude Artifact embed (already named in spec item 14, an idea from 2026-07-23), riding the exact same reserved-tag/iframe mechanism `video-embed` already proved. Comments specifically stay unbuilt, but not because of a hard "no comments" rule — just no concrete need yet.

**A real architectural split surfaced: local CLI stays simple, the hosted web app carries the real infrastructure — including ISR.** This wasn't fully decided anywhere before this conversation. The local `create-carapace` CLI (proven end-to-end already, via local script rather than the real npm package) should stay deliberately low-friction — plausibly just a local MCP server with minimal setup, not the full Workers/preview stack. The hosted flow (`app.carapace-cms.com`) is where the *real* hosting lives: Workers, draft previews, and — newly elevated from "not scheduled" to **a real near-term direction** — incremental rebuild (ISR), scoped specifically to the hosted path rather than the local dev flow. Same two-flow shape Vercel itself has (`create-next-app` vs. the one-click deploy button), just with ISR now explicitly assigned a home. This is new enough that it isn't in the spec yet — see the new memory file for the durable record.

**Terminology: use `entry`/`metadata`/`seoMetadata` starting now, in specs and docs — don't wait for the code rename.** Confirmed explicitly and stated strongly: "entry/entries, metadata + seoMetadata are the way forward, forget the rest in specs, comments etc." The actual code rename (`PostFrontmatter` → `EntryMetadata`, etc.) still lands as one deliberate pass, triggered **before the npm scaffold ships** — but new writing shouldn't wait for that and shouldn't introduce fresh "post"/"frontmatter" references in the meantime. This document has been updated to match (see the terminology note in "What Carapace IS," and everywhere else in this doc that referenced entries).

**Near-term priorities, confirmed:**
- Update spec §5.2/§9 now to document the layout-primitive system and nav-as-data — real, shipped, undocumented architecture, not left to lag further.
- Close the remote-server `describe_components` gap soon — a real functional papercut for any remote-connected Writer, not just a documentation nice-to-have.
- Real site content for `carapace-cms.com` is **not** blocked on JS primitives or anything else engineering-side — just needs MCP + the site set up correctly, then it's a marketing task, independent of any remaining roadmap item.
- The public zero-install demo sandbox idea is worth a real design pass soon (elevated from "shelved" — genuine interest, not just a someday-idea).
- `carapace-cms`'s public npm publish bar is **time-based**: a set dogfooding period running live, not gated on a second adopter existing.
- The public issue-triage pipeline stays not-now — this document doesn't change its actual blocker (test-coverage rigor), confirmed directly.
- This document itself stays an internal/contributor artifact for now — but content from it (like everything else engineering produces) may get fed to marketing later and reshaped for an external audience; keeping it accurate matters for that reason too, not just for contributors.

**Roadmap sequencing, also resolved:** the scaffold's local E2E run already happened (via local script, not the published npm package yet) and counts as proven, so no separate "run it end to end" milestone remains — what's left is the local-vs-hosted split above. Item 18a's step 5 and "finish the scaffold" are the same task viewed from two angles, not competing priorities.

---

**What I read, in order:** `carapace-spec.md` (full, 477 lines), memory files `carapace_component_philosophy.md`, `carapace_js_primitives_roadmap.md`, `carapace_naming_debt.md` (as directed), plus `carapace_deploy_philosophy.md`, `carapace_mcp_tool_scaling.md`, `carapace_testing_linting_philosophy.md`, `carapace_marketing_is_mike.md`, `carapace_role_based_mcp_tiers.md`, `carapace_content_repo_split.md` (for positioning/philosophy content not already folded into the spec). Codebase checks: confirmed no framework dependency (`package.json`/`packages/core/package.json`), confirmed the `packages/core` workspace split is real and live, and confirmed the sanitizer's current `ALLOWED_TAGS` against §5.2's claims (source of the drift note above). Follow-up: every open question from the first draft was answered directly the same day (2026-07-24) — see "Where we go from here" above for the resolved record, and the linked memory files for the durable version of each decision.
