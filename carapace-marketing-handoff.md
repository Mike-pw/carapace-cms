# Engineering → Marketing Handoff: Carapace Website & Docs

Response to the "Carapace Website & Docs — Requirements Brief for Build." Read alongside `carapace-spec.md` (the product spec, recently rewritten — treat it as the source of truth for architecture and sequencing; section references below point at it). Everything in the brief has been reviewed; this document records what's accepted, what's corrected, what's ruled on, and what engineering committed to in the product roadmap as a result.

## 1. One critical correction before anything else: the stack

The brief references Next.js, ISR, RSC, and `next/image` (its §7 and §13). **None of those exist in this product.** Carapace pivoted to a hand-rolled TypeScript static-site generator deployed on Cloudflare Pages: no framework, no client-side JavaScript at all today, a custom sharp-based image pipeline that outputs responsive `<picture>` markup at build time, and draft previews planned as a Cloudflare Worker rather than any ISR mechanism.

What this changes for the brief: **almost nothing**, which is the good news. Every "cheap given the architecture" assumption still holds — it's actually cheaper. Core Web Vitals should be verified with Lighthouse rather than assumed, but a site that ships zero JavaScript, pre-sized images, and static HTML from a CDN starts at the theoretical ceiling. Please scrub Next.js/ISR/RSC/`next/image` vocabulary from future revisions of the plan, and do not frame any marketing copy or comparison content around hosting platforms or former stacks — comparisons target CMS incumbents (WordPress, Strapi, Contentful, Sanity, Ghost), nothing else.

## 2. Your Section 13 asks: all accepted, here's where they landed

Everything the brief asked of the CMS layer was accepted and is now a committed roadmap item — spec §10, Phase 3, item 11 ("The `docs` collection + per-collection frontmatter schemas"). Specifically:

| Brief ask | Status |
|---|---|
| `pillar` / `source` / `docs_version` fields with tool support | Committed — per-collection frontmatter schemas with server-side defaults (`source` → `ai-drafted`, `docs_version` → installed version from package.json), exactly as specified |
| Posts-by-pillar and pillar-of-post queries | Committed — both directions, in `lib/posts.ts`, so cluster linking is a query, never human memory |
| `carapace://docs/*` MCP resource | Committed — read-only, reusing existing content-reading functions |
| Warn-not-block style lint in `create_post`/`edit_post` | Committed — banned-phrase wordlist returned in the tool response, never blocking; your "linter vs. compiler" framing was adopted verbatim into the spec |
| Changelog reads the app repo, not the content repo | Confirmed correct — one caveat in §4 below |
| Tool introspection for the MCP Tool Reference | Confirmed — no server work needed, and it's even simpler than the brief assumed (see §4) |

Your estimate that this is "small net-new work" was accurate and is reflected in the roadmap sizing.

## 3. Sequencing: what you can run with now vs. what waits

**No dependency on engineering, start anytime:** all content strategy, IA, copywriting, branding decisions, the site map, pillar/cluster planning, the writing style guide, logo work. The site shell (your build step 1) is app-repo template work and can also start early.

**Waits on spec §10 Phase 3 item 11** (the docs collection + schemas): your build steps 2 onward, in the sense that docs *content entry through MCP* needs that item. The item is deliberately scoped small.

**The site itself is the product's flagship dogfood** — spec §10 Phase 5 item 20. It may be built as a direct clone of the app repo before `create-carapace` templatization exists; that's by design, not a shortcut.

**Deferred, matching your own §11, plus engineering's additions:** chat widget and any RAG infrastructure (your full-context-stuffing ruling is endorsed — when built, no vector DB); the standalone public docs MCP endpoint (when built: read-only and architecturally separate from the write server, never merged — this constraint is now recorded in the spec); monetization; general JS/CSS/HTML tutorial content.

## 4. Engineering rulings that affect how you plan the build

1. **Auto-generated reference pages are app-repo templates, not content entries.** The MCP Tool Reference, Style Guide reference, Configuration Reference, and Changelog derive from *code*, so they live and version *with code* — generated at build time in the app repo. Human-authored docs (getting started, guides, troubleshooting) are content-repo `docs` entries. This split is what makes your "never hand-edited, cannot drift" requirement structurally enforceable rather than a policy people have to remember: the generated pages have no hand-editable source to drift from.
2. **The Tool Reference is even cheaper than the brief assumed.** `mcp-server/tools.ts` exports the tool definitions as a plain data structure — the build script imports it directly. No live server, no protocol call needed.
3. **The Configuration Reference's "prerequisite" already exists.** `.env.example` is a fully comment-annotated description of every env var, kept current — generate from it.
4. **Changelog caveat:** the app repo does not use conventional commits and won't adopt them retroactively. The generator must tolerate free-form commit messages (or the changelog page curates from git log rather than parsing it mechanically). Also: the content pull step must not become a shallow clone if per-page last-updated timestamps come from content-repo git history — flagged so the two features don't silently fight later.
5. **Docs content must pass the HTML allowlist, and tables aren't in it yet.** Reference-style writing wants tables; `table`/`thead`/`tbody`/`tr`/`th`/`td` are inert and will be added as a deliberate vocabulary addition when the docs collection ships (spec §12). Don't design docs content that needs iframes or arbitrary embeds — richer elements arrive via the component registry, not raw HTML.
6. **Fonts are self-hosted, no exceptions.** The site ships a strict CSP with no external requests (spec §10 Phase 1 item 5). Space Grotesk and Inter are both OFL-licensed — self-hosting is fine, font CDNs are not.
7. **Branding tokens land as `:root` CSS custom properties now, and become the tokens collection's first real data when the Style tier ships** (spec §9 / §10 item 12). Exactly as the brief's §9 anticipated — there will never be a second theming mechanism. Dark mode is the same accent hue at adjusted lightness via per-scheme token values, per your spec.
8. **Your §7 note about the allowlist enforcing clean semantic HTML "by construction" is correct and is now marketing-usable product truth** — it's a real differentiator (content security and SEO hygiene from the same mechanism), cite it freely.
9. **Sitemap, robots.txt (with the explicit AI-crawler directives), llms.txt, schema.org markup, canonicals, OG/Twitter cards:** all build-time generation on the static architecture, all straightforwardly supported, none blocked on product work.

## 5. Your Section 12 risks: all five agreed, with the guarantee mechanism for each

1. Docs as real per-file git entries — guaranteed by docs being a collection (same shape as blog), not a bespoke system.
2. Tool Reference staleness — guaranteed structurally by ruling #1 above: there is no hand-editable page to drift.
3. Metadata added late is expensive — the three fields ship *with* the collection (spec item 11's done-when explicitly includes "`docs_version` present from day one").
4. Manual internal linking won't hold at 38 posts — the pillar queries are the mechanism; the "back to pillar" link and cluster lists are template output, not authored prose.
5. No docs over MCP before `docs_version` exists — sequenced inside a single roadmap item so it cannot ship out of order.

## 6. Positioning inputs for site copy

The spec now carries an explicit positioning statement (§13) — align copy with it rather than inventing parallel framing:

- **For:** developer-led teams and solo builders whose content is shaped like a site (blog, docs, marketing pages) who want agent-native authoring, content as reviewable git history, zero CMS infrastructure to run, and a static attack surface.
- **Not for (say so honestly):** enterprise marketing orgs, newsroom-scale concurrent publishing, heavy localization, multi-channel content hubs. "What it doesn't do is a decision, not a gap."
- **Differentiators that are technically true and defensible:** no server to breach on the read path; double-sanitized, execution-inert content; two independent rollback layers (git revert + instant deploy rollback); the LLM reads the design system before writing (style-guide resource / component registry — genuinely novel); every draft gets a protected shareable preview (Phase 2); ~$0 infrastructure at hobby-to-serious scale; content quality over content volume as an explicit stance.
- **Tone:** the writing style guide's own rules (no buzzwords, no hedging, no filler) match how the spec itself is written — keep that voice.

## 7. What engineering did NOT adopt from the brief

Nothing was rejected outright. Two things were reshaped: the chat widget and public docs endpoint deferrals were kept but given recorded constraints (read-only separation; context-stuffing over RAG), and the brief's Next.js-era vocabulary is corrected per §1. If a future revision of the marketing plan conflicts with `carapace-spec.md`, the spec wins and the conflict should come back to engineering rather than being resolved editorially.

---

## Addendum 1 (sent after the original handoff — additive, nothing above is invalidated)

Three platform commitments were firmed up after the handoff went out. Each is copy-relevant.

1. **The two-ecosystem ceiling is now explicit product truth.** Everything runs on Cloudflare (delivery, previews, scheduling, coordination, the authorization server itself) and GitHub (content, code, identity, enforcement, CI) — and nothing else. No third vendor is load-bearing anywhere on the default path. Copy-safe framing: *"your content lives in GitHub, your site runs on Cloudflare — there is no third place you have to trust."*

2. **The sign-in story (team mode):** authors sign in with GitHub — the same account that already governs the content repo — via an OAuth server Carapace itself runs on Cloudflare. Roles (Writer/Designer/Engineer) derive from GitHub collaborator permissions rather than a separate user database, and team workspaces use fixed client credentials an admin sets once (no Dynamic Client Registration, no per-user setup). Marketing-usable differentiator: *"permissions live where your content lives — there is no user database to manage, breach, or fall out of sync."* Do not name or compare against third-party auth vendors; the story is that none is needed.

3. **Concurrency positioning sharpened.** Per-entry draft branches mean authors never queue behind each other in normal work; the only serialized instant is two publishes racing, resolved safely by git's own semantics. Honest, defensible copy: *"built for a dozen deliberate authors, not a hundred concurrent ones — and honest about it."* This pairs with the quality-over-quantity stance already in §6.
