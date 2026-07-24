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
| Warn-not-block style lint in `create_entry`/`edit_entry` | Committed — banned-phrase wordlist returned in the tool response, never blocking; your "linter vs. compiler" framing was adopted verbatim into the spec |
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

---

## Addendum 2 — Workers + GitHub App wiring, status as of 2026-07-17

Responding to a batch of questions about what's actually shipped vs. designed vs. genuinely open in the Phase 4 team-mode work, since that's what's currently in flight. Confidence level is marked per item — several were checked directly against code today, not just against the spec, and two corrections landed on things stated with more confidence than was warranted earlier.

**Read this addendum's confidence tags literally.** "Built & verified" means real code, exercised end-to-end against a real (disposable) repo. "Designed, not built" means it's a committed spec decision with no code yet — safe to describe as roadmap, not as capability. "Open" means genuinely undecided — don't imply a decision exists. "Couldn't verify" means exactly that — not confirmed false, just not re-checked, so don't upgrade it to a fact either direction.

### A. GitHub App / sole-writer enforcement

*Correction: this is spec §10 Phase **4** item 16, not Phase 5 — Phase 5 is templatization and dogfooding, unrelated. If any copy already says Phase 5, fix it.*

1. **Is the one-click-per-adopter App flow real, or a stand-in?** *(Built & verified, but only run once.)* `scripts/create-github-app.ts` drives GitHub's actual app-manifest flow — generates a page that auto-submits to GitHub's own "create this app" confirmation, receives the callback, exchanges the code for real credentials. Not a mock. But it's been run exactly once, by hand, against one disposable test repo. It is not yet wired into anything an adopter running the future `create-carapace` installer would trigger automatically — that packaging is still Phase 5 item 19, unstarted. **Copy-safe today:** "the one-click App registration flow is built and proven." **Not yet copy-safe:** "any adopter gets a one-click install today" — that requires Phase 5 work that hasn't started.

2. **Does this cross the spec's own bar for hard enforcement (repo owner's PAT literally cannot push to main)?** *(Open — and worth flagging as a real gap, not rounding up.)* A GitHub App has its own identity, so branch protection restricting push to just the App *can* genuinely exclude even the owner's personal account — but GitHub's Rulesets/branch-protection only *enforces* that on private repos at GitHub Team tier or above. On Free, the same rule can be defined but stays advisory. This was already hit once running the real content repo. **Live status not re-verified today** — no `gh` CLI and no token scoped to `carapace-content` were available to re-check it in this pass; treat "does the bar get crossed" as unresolved until it's checked again, not as settled either way. Practically: crossing it requires either a plan upgrade or deliberately revoking the owner's own direct push access — neither has happened. **Do not write copy claiming this bar is crossed yet.**

3. **Does the Worker hold long-lived secrets, or only short-lived tokens?** *(Designed, not built — the Worker itself doesn't exist yet.)* By design, yes — it must hold the App's private key and client secret (long-lived, Cloudflare-encrypted) to mint short-lived JWTs (~10 min) and installation tokens (~1 hr) on demand. **Accurate framing:** "callers only ever receive short-lived tokens" — not "the Worker holds nothing sensitive." Once this Worker is live, it's a real thing to secure, unlike the static read path. Keep "nothing to breach" claims scoped to the read path specifically — that one stays true regardless of any of this.

4. **Concurrency: single process, or does this need Durable Objects?** *(Built & verified — stronger claim than previously stated.)* Checked `lib/content-ops-remote.ts` directly: the retry-on-conflict logic is real, working code today (`putFileWithRetry`, retrying on a genuine `HTTP 409`; a real `MergeConflictError` thrown on a genuine publish-time conflict) — not just a documented intention. The local Node deployment keeps its in-memory lock; the Worker/GitHub-API deployment doesn't need one at all, because GitHub's own Contents+Merges API is already compare-and-swap. No Durable Object by default, and that's demonstrated, not assumed. (The architecture diagram in the spec still said "+ DO" until today — fixed, it had drifted from this decision.)

### B. Role-gating (Writer / Designer / Engineer)

5. **Is role resolution being built alongside the App work?** *(Confirmed not — checked the actual auth code.)* No. It's a later, sequential roadmap item (18), after the OAuth-provider wiring (17) — which itself hasn't started. Checked `mcp-server/auth.ts` directly: the `Identity` type has no `role` field at all, and `verifyAuth()` is hardcoded to return one generic identity for every caller, full stop. There is no per-user distinction of any kind in the running server today, let alone role distinction. Source of truth for roles, once built, is designed to be GitHub collaborator/team state directly (no separate user database) — but the exact mapping (which GitHub permission level = which Carapace role) isn't decided anywhere yet.

### C. Preview URLs

6. **Do shareable draft previews need their own access control?** *(Designed, not built — but the decision itself predates and is independent of the App work, so it won't move.)* Yes — gated by Cloudflare Access, a separate zero-trust product sitting in front of the Preview Worker. Not obscure-URL security, and not inherited from whatever the eventual MCP OAuth Worker does. Two distinct mechanisms, deliberately.

### D. Style tier / tokens (Phase 3, not started)

7. **Token edit → full rebuild, or a lighter CSS-only redeploy?** *(Designed, not built.)* Full rebuild, same pipeline as any content edit — tokens are explicitly "same content-type pattern as blog" in the spec. No fast path is designed anywhere.

8. **Does dark/light mode stay purely CSS once real auth exists?** *(True today, and structurally unaffected by anything in this addendum.)* Yes — `prefers-color-scheme`, no session state, no server involvement. Auth governs who can *write* tokens; it has zero relationship to how a visitor's browser *renders* them.

### E. Component registry (Phase 3, not started)

9. **Wire format for an embed like a YouTube component?** *(Open — genuinely undecided, with a concrete precedent worth citing.)* Correction to an earlier answer: the closest shipped precedent (callout boxes) is *not* a custom element — checked `lib/sanitize.ts` directly: it's a standard `blockquote` tag plus a reserved `className` from a fixed allowlist (`callout-info`/`-warning`/`-danger`/`-success`) that the sanitizer specifically checks for. The likely shape for embeds is closer to "a standard tag + a reserved class or data-attribute the sanitizer recognizes" than a novel element name — but this is a prediction from precedent, not a decision. It's an explicit open item in the spec, decided only when Phase 3 embed work actually starts.

### F. Docs collection (Phase 3, next scheduled item)

10. **Does docs get its own role-gating, separate from blog?** *(Designed, not built — and moot today since role-gating doesn't exist yet.)* No distinction planned. Docs is HTML content, same Content tier as blog, same Writer role — no separate docs role anywhere in the design.

### G. `create-carapace` templatization (Phase 5, current top scaffold priority)

11. **Does scaffolding a new project auto-register its own GitHub App?** *(Open — not in the currently documented scope.)* The three documented scaffold-time prompts are site name, content repo URL, CSS choice. App registration isn't among them. Plausible future integration given the script already exists standalone, but not committed.

12. **Does the CSS-framework prompt exist yet, with real options?** *(Not built — confirmed via today's dead-code audit that `packages/create-carapace/` is still just the npm-name-reserving placeholder, no scaffold logic at all.)* The only committed answer so far is the *default*: plain CSS. What alternative options the prompt would ever list is undecided, not just unbuilt — don't imply a menu of framework choices exists.

### H. Sequencing, for planning purposes

The roadmap items behind this addendum land strictly in order, not in parallel: **17 (OAuth-provider Worker wiring — GitHub as upstream identity)** → **18 (role-gated tool exposure)**. Item 16 (the App credential chain itself) is done; 17 hasn't started. Nothing about tokens, docs, or the component registry (Phase 3) depends on 17/18 landing first — those are a separate, parallel track that can move independently. Worth planning content around: role-gating copy has no real substance to point to until 18 ships, which is strictly after 17.

**Next update trigger:** when the OAuth-provider Worker wiring (item 17) actually starts, or when branch-protection status on the real content repo gets re-verified live — whichever comes first.

---

## Addendum 3 — The image pipeline: real, working, and genuinely differentiated copy material

Flagged as worth surfacing on its own: the image handling is more sophisticated than "we resize images," and every claim below is checked against the actual shipped code (`site/images.ts`, `lib/content-validation.ts`), not aspirational.

**Upload time — privacy and correctness, not just storage:**
- Every uploaded image is decoded and re-encoded, which strips EXIF/GPS metadata *unconditionally* — not a toggle, not opt-in. Copy-safe claim: *"no photo you publish leaks the GPS coordinates it was taken at, and it's not something you have to remember to turn on."* This matters concretely for a git-native CMS — metadata baked into a committed file is there in history forever unless someone rewrites it, so stripping it before it's ever committed is the only version of this that's actually safe.
- Orientation is normalized from EXIF before that metadata gets stripped, so a sideways phone photo doesn't end up sideways.
- Format/size are validated against what the file actually *is*, not just its extension — a mislabeled file is rejected, not silently trusted.

**Build time — real responsive images, not a single re-encode:**
- Every local image becomes a `<picture>` element with up to 4 width variants (480/800/1200/1600px, capped at the image's real size — never upscaled) in 3 format families (AVIF, WebP, and an original-format fallback) — the browser picks exactly what it needs via standard `srcset`/`sizes`, informed by the site's real content-width breakpoint, not a guess.
- The largest-contentful-paint image (the first one on the page) is deliberately *not* lazy-loaded — a known, easy-to-miss anti-pattern this pipeline avoids by design.
- Everything is content-addressed and cached (locally, and now in R2 for CI) — an unchanged image is never re-encoded twice, anywhere.

**Positioning:** this is exactly the kind of "boring infrastructure done right by default" story that's hard for a competitor bolting image optimization on as an afterthought to match — it's not a plugin, it's the only path images take through the system, so there's no "forgot to enable it" failure mode.

**Philosophy question raised in conversation, worth flagging for future copy:** the current defaults (quality levels, width breakpoints, the 10MB upload cap, accepted formats) are fixed, not configurable — deliberately, for now. The stated direction (Mike, in conversation): solid defaults out of the box, with configuration exposed *where reasonable* over time — same "zero-config default, swappable behind a clean seam" principle the spec already commits to elsewhere (§2), just not yet extended to the image pipeline specifically. Not built yet; noted here so copy doesn't get ahead of what's actually configurable versus what's a good fixed default today.

**Follow-up, same session: time-based auto-pruning shipped too, and it's a good example of doing the "obvious" feature correctly.** Old, orphaned image cache entries in R2 now get deleted automatically after a configurable window — but not via the naive "delete anything not touched in N days" approach, which would have been a real, silent bug: R2's own last-modified timestamp only updates on write, and a stable, unchanged, still-published image is never rewritten, so it would eventually have gotten deleted out from under a live page. The actual mechanism tracks "last confirmed still in use," refreshed every build for every image a real post still references — copy-safe framing: *"old images clean themselves up automatically, without any risk of an old post's images vanishing just because nothing edited that post recently."*

## Addendum 4 — Branding fonts are real now, not aspirational

Space Grotesk (headings) and IBM Plex Sans (body — swapped from the original Inter placeholder, deliberately, to stay distinct from Mike's own personal-work branding) are shipped, self-hosted, live-verified. Copy-relevant specifics:

- **Self-hosted, not a Google Fonts `<link>` at runtime.** `pnpm fonts` pulls the actual font files from Google's own distribution once and commits them — visitors never make a request to `fonts.googleapis.com`, consistent with the site's no-third-party-request posture everywhere else.
- **Deliberately minimal weights** — 400/700 for body, 600 only for headings (a subtler weight than browsers' default heading-bold of 700, a real deliberate choice, not an oversight). Chosen because that's what real rendered content actually asks for; nothing here is a hedge against a hypothetical future need.
- **Real subsetting**, not just a marketing word for it: only the Latin/Latin-extended character-range files are self-hosted (matches the site's current English-only scope), and the browser's own `unicode-range` matching — not a custom tool — picks the right file at render time.
- **A preload hint for the single highest-value file** (body text, regular weight) shrinks the font-discovery delay that would otherwise exist before the browser even knows the font file exists.
- **Total footprint: 6 files, 164KB.** Copy-safe claim: *"typography that's fast by construction, not fast because someone remembered to optimize it."*

## Addendum 5 — Hosted draft previews: LIVE now, safe to write as a shipped capability

**Status update, 2026-07-20: the deployment blocker this addendum originally flagged is resolved.** The Preview Worker is deployed to a real, reachable URL, gated by a real Cloudflare Access policy, and verified end-to-end against actual infrastructure — a real draft, pushed to its own branch, rendered correctly for an authenticated request and correctly bounced to a login page for a logged-out one. **Safe to write "draft previews" as a shipped, present-tense capability now** — "share a live preview link before publishing" is true today, not "coming soon."

## Addendum 6 — Scheduled publishing: also LIVE now, same status update

**Also resolved as of 2026-07-20**, same shared deployment blocker as Addendum 5 (they did in fact go live together, as predicted below). The Scheduler Worker is deployed and its first real cron tick has been confirmed to have actually fired (verified via Cloudflare's own invocation analytics, not just "the dashboard says deployed"). Both verified paths hold in production: a future-dated post is genuinely invisible in the real build, and the hourly checker correctly rebuilds when — and only when — something has actually become due.

Copy-relevant mechanics, all now true in present tense, safe to write as shipped:
- **Write now, publish later, no human in the loop.** Date a post in the future and it stays off the site until its time arrives — then goes live within the hour, automatically.
- **No wasted builds.** The checker only triggers a rebuild when a post has actually become due — it never rebuilds on a timer for its own sake. (Genuinely relevant to the "free tier covers it" story: build quota isn't burned by scheduling.)
- **No scheduling database.** "What's scheduled" is just the post's own date field in git, same as everything else — there is no separate queue to manage, inspect, or fall out of sync.

## Addendum 7 — Editorial states: "what's waiting for review?" is now a real, live answer

Shipped and verified against a real GitHub PR, safe to write as present-tense. Every post now carries a real status — drafting, in review, changes requested, published, or archived — read live from git/PR state, not stored anywhere that could drift out of sync with reality.

Copy-relevant framing:
- **The status can't lie, because it isn't a status field.** There's no "mark as published" checkbox to forget to click, no database row that can disagree with what's actually true. A post shows "in review" because there's a real, open pull request against it — the moment that PR merges or closes, the status changes itself, with no one having to remember to update anything.
- **Answers "what's waiting for review?" in one question**, not a manual audit across branches and PRs — genuinely useful the moment more than one thing is in flight at once, which is exactly when a stored-status system usually starts drifting from reality in other tools.

## Addendum 8 — Full-text search: shipped, live, zero third-party anything

Site search went live via [Pagefind](https://pagefind.app/) — a static search index generated at build time, with no database, no third-party search service, and no runtime infrastructure of any kind.

Copy-relevant framing, all checked against the real shipped implementation:
- **Search that doesn't phone home.** No third-party search API, no analytics vendor riding along with the search box, nothing about a visitor's search query ever leaves the site's own origin. Consistent with the site's broader stance (self-hosted fonts, no third-party scripts anywhere) rather than a special case carved out for search.
- **Instant, because there's no server round-trip to wait on.** The entire index is static files served from the same static host as everything else — there's no search backend to be slow, rate-limited, or down.
- **Free at any traffic volume**, for the same reason: search cost doesn't scale with visitors or queries, because there's no per-query compute happening anywhere.

**One real caveat worth knowing, not copy material:** getting this actually working in production surfaced two genuinely tricky browser-security bugs (both documented in `carapace-dev-blog.md` and `carapace-spec.md` §10 item 8) — the site's strict Content-Security-Policy needed two specific, narrow exceptions (`'wasm-unsafe-eval'` for Pagefind's WebAssembly runtime, `connect-src 'self'` for its background search worker) before search would actually function in a real browser, despite working perfectly in every local test along the way. Not something to write about externally, but worth knowing if search ever mysteriously stops working after a future security-header change — check those two CSP directives first.

## Addendum 9 — Top nav, About page, and a real FAQ capability — action needed from marketing

The site now has a real top nav (Blog / Docs / About) and an About page, both live. **The About page's copy is explicitly placeholder** — a couple of generic paragraphs and three placeholder FAQ items, written only to prove the layout and the FAQ schema work, not intended to ship as final copy.

**Action needed:** write the real About page copy, and — this was an explicit ask — a real FAQ section with genuine, useful questions (pricing/cost model, self-hosting requirements, how content editing actually works day to day, how this compares to a traditional headless CMS, whatever else visitors are likely to actually ask). The technical capability is already built and ready: `faqJsonLd()` in `site/structured-data.ts` takes a plain list of `{ question, answer }` pairs and produces correct schema.org `FAQPage`/`Question`/`Answer` JSON-LD, which is what makes FAQ rich results eligible in Google search — the About page (`site/templates/about.ts`) already wires it in as the reference example. **Whatever replaces the placeholder FAQ items must go through this same function**, not a hand-written `<script type="application/ld+json">` block, so the markup stays correct and CSP-hash-pinned automatically the same way every other structured-data block on the site already is.

## Addendum 10 — Domain is live, analytics stance decided, and an honest timeline for when marketing can actually edit content

**`carapace-cms.com` is live** (2026-07-20), pointed directly at this repo's current Pages deployment. `SITE_URL` needs a one-time dashboard update (Cloudflare Pages → carapace project → Settings → Environment variables → Production) from the old `*.pages.dev` value to `https://carapace-cms.com` — until that lands, every canonical tag, sitemap entry, and RSS/JSON-LD URL still literally points at the old domain even though the site itself is correctly serving from the new one. Worth fixing promptly once noticed; not yet fixed as of this writing since it needs dashboard access engineering doesn't have.

**Analytics: a real decision, not a gap.** Cloudflare's own zone-level traffic dashboard (already visible, already useful) is sufficient for now. Web Analytics' opt-in beacon-script RUM tracking is deliberately staying off — the direction going forward is analytics as a bring-your-own capability for anyone deploying this, not a default integration baked into every install. Don't write copy implying built-in visitor analytics as a feature; if it's ever mentioned, frame it as "brings your own analytics" rather than "includes analytics."

## Addendum 11 — The remote MCP connector is live: the promised follow-up to Addendum 10

Addendum 10 promised an update "the moment the connector is real and installable" — that moment is now (2026-07-22). The three pieces of engineering it named as remaining are all done: the GitHub OAuth sign-in flow, the deployed Worker hosting content operations behind it, and a real GitHub App (`Carapace CMS`) installed scoped to *only* `carapace-content`. Connected as a real custom connector in Claude and used successfully for the first time today — this is the actual proof, not a "should work now" claim.

Copy-relevant framing:
- **Content editing now happens by talking to an LLM, not by editing files or writing code.** A conversation with Claude, connected to this one server, can list posts, read them, create drafts, edit content, and publish — the same operations a human would do through git, but conversational.
- **The connector can only ever touch content, never the site's code.** This isn't a policy or a promise someone has to remember to honor — it's enforced structurally by the GitHub App's own installation scope, which is physically incapable of writing to the app repo. Worth stating precisely if this ever comes up, since "an AI can edit our website" understandably raises a "wait, how is that safe" question, and the honest answer is a real architectural guarantee, not a request not to.
- **Restricted by default, even for a single trusted user.** The connector's tool access excludes permanent-deletion operations by default — a deliberate choice made even though today it's genuinely one person using it, because it's the right default for anyone else who ever sets this up too.

**Not copy material, but worth knowing:** getting a real first connection working surfaced several genuine bugs along the way — all now fixed and documented in `carapace-spec.md` §10 item 17's own entry, including two separate missing-`User-Agent`-header failures against GitHub's API (one of which would have broken every single tool call, not just one path) that only ever surfaced once a real connection was attempted, not during any earlier testing. If content editing through the connector ever mysteriously stops working after a future change to how it talks to GitHub, that item's history is the place to check first.

## Addendum 12 — The bigger install-friction goal, and why "one click" isn't just a slogan here

Setting up today's own connector — even with most of it automated (browser auto-opens, credentials captured automatically wherever GitHub's own platform allows it) — still took a real setup session: a GitHub App, a GitHub OAuth App, Cloudflare resources, a connector registration. That's the honest, first-person experience of what a *future adopter* would face today, and it's exactly the friction the next stretch of engineering work is aimed at closing — a fully designed plan now exists (`carapace-spec.md` §10 item 19), not built yet, but detailed enough to be real.

Copy-relevant framing, once this actually ships (not yet — this is roadmap, say so if it comes up):
- **The goal is genuinely one command, not "pretty simple setup."** Generate both repos, register the app, connect Cloudflare, deploy, and land in Claude's connector settings — as close to that as GitHub's and Cloudflare's own security models actually allow, which turns out to be closer than it sounds.
- **Every remaining manual step exists because a platform deliberately requires it, not because of a shortcut not yet taken.** Two examples worth having ready if asked "why isn't this fully automatic": GitHub's App-install screen has no way to pre-select a repository — confirmed directly against GitHub's own docs — almost certainly because a link that could grant broad access with one click would be a phishing vector; and there's no API at all for creating GitHub's plain sign-in-only OAuth Apps, a three-field form that stays manual for every installer, forever, not a gap in this project's own tooling.
- **The security model gets *better* under the hood, not compromised for convenience.** Even in the fully automated future version, every adopter still ends up owning their own private GitHub App scoped to only their own content — this project's own infrastructure never becomes a shared credential with access to anyone else's site, which is a real, deliberate architectural constraint, not an incidental side effect of how the automation happens to work.

**Not copy material, but worth knowing:** the plan leans on `wrangler login` (Cloudflare's own OAuth-based CLI login) rather than asking an adopter to hand-craft a scoped API token — a real lesson from this project's own experience, where an under-scoped token silently broke a later feature with a confusing error. Worth remembering if a future "why not just use an API key" question comes up: a hand-scoped token is the *higher*-friction, more error-prone path, not the simpler one it sounds like.

## Addendum 13 — Who this is for (and who it isn't), a real brainstorm to build the actual use-cases page from

Requested directly (2026-07-22): a fuller use-cases list than the original three floated earlier, plus the equally useful "who this isn't for" side. This is raw material for a real use-cases page, not finished copy — needs actual writing, not just this list.

**Who it's for:**
1. **Solo technical writers/indie hackers** who want AI-editable content without running a database or trusting their words to a SaaS CMS vendor — the project's own dogfooding case.
2. **Open-source project docs** — maintainers (or even trusted contributors) updating documentation conversationally, with the content-repo allowlist-scan CI as the safety net for anything arriving via a public PR.
3. **Small agencies/dev shops building for non-technical clients** — the client just talks to their site; the agency doesn't have to worry about them breaking anything, because the guardrails are structural, not "please don't."
4. **Internal engineering blogs/changelogs** — whoever shipped a feature updates the public changelog themselves, conversationally, without learning a CMS dashboard.
5. **Developer portfolio/professional sites** — exactly what this project's own dogfood site is.
6. **Small SaaS marketing sites run by the founder** — no dedicated marketing hire, wants AI-assisted content ops without vendor lock-in or a monthly CMS bill.
7. **Multi-author community publications/collectives** — small groups of writers, where the editorial-states + PR-gated publish workflow (item 9/10) is a real review process, not overkill.
8. **API/developer-tools documentation** — the docs collection + auto-generated reference pages are close to purpose-built for this.
9. **Course/educational content maintained by one creator** — conversational updates to lesson content over time.

**Who it's explicitly not for (equally useful for positioning):**
1. **Large content teams needing complex approval chains** — today's roles are Writer/Designer/Engineer, not granular per-user permissions or multi-stage sign-off.
2. **E-commerce or anything needing real transactional data** — inventory, accounts, payments. This is a content system, not a database-backed application.
3. **High-frequency/real-time content** — news wires, live scores. This is a static-site generator; publishing means a rebuild, not an instant push.
4. **Sites where the "content" is really an interactive app** — dashboards, calculators, embedded tools. The JS=Execution tier (§9) is deliberately human-only, permanently — an agent structurally cannot build these, only a developer can, via ordinary code.
5. **Teams that specifically want a visual drag-and-drop page builder** — this is conversational and git-native by design, not WYSIWYG.

## Addendum 14 — "Always fully recoverable": a real, differentiated claim, not a slogan

Design direction settled 2026-07-22, **shipped the same day** (`carapace-spec.md` §10 item 9's own note, alongside the tool-naming work): `restore_entry` undoes a delete the same way most familiar CMS editors let you undo one — except this claim is actually true here in a way it structurally can't be for a typical database-backed CMS.

Copy-relevant framing, once built:
- **Delete isn't actually permanent, because nothing in git ever is.** Most content tools' "delete" means gone — the row's removed from the database, the history goes with it. Here, every version of every piece of content that ever existed is still sitting in git's own history regardless of what's currently live; "restore" just means reading that history back out, not recovering from a backup or hoping one exists.
- **This isn't a feature bolted on for safety — it's what the architecture already gives you for free**, once it's actually surfaced as a real, callable action instead of a fact only true if you know to go digging through git log yourself.

**Not copy material, but worth knowing:** the direct prompt for this was a real frustration hitting a competing tool's hard-delete-only behavior the same day — worth remembering as a concrete, authentic story if a "why does this matter" question ever comes up, even if the competitor itself shouldn't be named directly in public copy.

## Addendum 15 — Change the site's look by asking, not by editing CSS

Shipped and verified live, 2026-07-22 (`carapace-spec.md` §10 item 12). Colors and a couple of layout values are now real, editable data — ask for a different accent color in a chat, and the change shows up in the actual generated stylesheet at the next build, no CSS file ever touched.

Copy-relevant framing:
- **"Change your palette by asking" is a real, working sentence, not aspirational.** Confirmed with an actual build: a real committed color override showed up correctly in the generated `globals.css`.
- **Still guardrailed, on purpose.** Only a fixed, known set of values can change (the real palette + a couple of lengths) — there's no way to ask for something that breaks the design, because the vocabulary of "things you can change" is deliberately narrow, the same philosophy as the HTML side.

**Not copy material, but worth knowing:** this is the first real piece of the "Designer" role/tier story (vs. "Writer") — as of the same day, this now actually gates on real GitHub permissions too (Addendum 18 below), so "who gets to touch the palette" is a real, enforced distinction, not just a planned one.

## Addendum 16 — Safe by construction, not by policy: the first real example, live

Shipped and verified live in an actual browser, 2026-07-22 (`carapace-spec.md` §10 item 14). The first purpose-built component: write a plain, safe tag for a YouTube video, and a real embedded player appears on the page — without ever being able to write a raw `<iframe>` yourself, which stays rejected no matter what.

Copy-relevant framing:
- **"Ask for a video, get a video — never a security hole" is a real, demonstrable claim now, not a hypothetical one.** This is the concrete first instance of a bigger idea worth its own explainer eventually: a small, growing set of real, safe building blocks (a video today; things like image comparisons, countdowns, and copy-to-clipboard buttons are real candidates already written down) — versus "eventually anything goes," which is explicitly not the direction here.

**Not copy material, but worth knowing:** verifying this one taught a real lesson about how *not* to just trust a green checkmark — the actual proof was a real headless browser confirming the video loads with zero security-policy errors, not just "the code looks right." Good instinct to carry into any future "is this actually safe" claim: check it in a real browser, not just in the code.

## Addendum 17 — Getting an image in, from wherever it actually lives

Shipped and verified live, 2026-07-22 (`carapace-spec.md` §10 item 15). Three real ways to get an image attached to a post through a chat, each suited to a different situation:
- **Already have a URL for it somewhere** (a screenshot host, anywhere on the web) — just give the URL, it's fetched and attached automatically.
- **A small image already in the conversation** (an icon, a small screenshot) — can go in directly, no extra steps, as long as it's genuinely small.
- **A real photo, from your own device** — a small dedicated page for pasting/dropping an image, which hands back a plain link to use.

Copy-relevant framing:
- **No image gets left unoptimized** — whichever of the three paths it comes in through, the site automatically generates the properly-sized, modern-format versions it actually serves to visitors. The "getting it in" step and the "making it fast" step are completely separate, and the second one is never something to think about.

**Not copy material, but a real, honest caveat worth remembering before overclaiming:** the URL-based and paste-page paths don't currently strip location/camera metadata from photos the way a traditional file upload does — worth being precise about this rather than implying every path is equally private, until that gap is closed.

## Addendum 18 — Access follows GitHub automatically, not a separate login system

Shipped and verified live, 2026-07-22 (`carapace-spec.md` §10 item 18). Who can do what through the connector is no longer "whoever has the link" — it's determined by the same GitHub permissions that already govern the content repo, checked fresh every time, automatically.

Copy-relevant framing:
- **"No separate user management, ever" is a real, structural claim, not a policy promise.** There's no invite system, no password, no separate role assignment to keep in sync — access is derived live from a system of record you already have and already trust, the same one the content itself lives in.
- **A real trust story for a team-use pitch eventually:** someone who shouldn't have access literally cannot get a working connection, not "is asked nicely not to."

**Not copy material, but worth knowing:** this closed a real gap that existed since the connector first went live — worth being aware of internally, not something to ever mention externally, since it was fixed before it mattered in practice (this remains a one-person deployment today).

## Addendum 19 — A real answer to "is this a toy or a real product," decided 2026-07-22

The single most consequential decision of the day, and genuinely useful copy material once it's built, not just internal architecture: Carapace is moving to the same upgrade model as Next.js and Strapi — a real, versioned core package (`@carapace/core`) an instance depends on, not a one-time copy frozen at whatever version existed the day you installed it.

Copy-relevant framing, once built:
- **"Update like any other dependency" is a real, standard-practice claim, not marketing spin.** `npm update`, same motion as updating any other library — new features and fixes arrive the same way they would for any real framework, because that's exactly what this is.
- **Fully yours where it should be, automatically current everywhere else.** Your templates, your styles, your palette — genuinely yours, never overwritten, never merged. Everything else — the parts nobody actually wants to hand-maintain themselves, like the content-safety engine or the publish pipeline — gets Carapace's own improvements automatically.
- **A real, honest answer to "what happens when you fix a bug or ship a feature after I've already installed this."** Most "starter template" tools (the `create-x` category broadly) don't have a good answer to this at all — you're on your own the moment you generate. Carapace choosing the dependency model instead is a genuine point of difference worth naming directly, once it's real and not just decided.

**Not copy material, but worth knowing precisely, since getting this wrong in public copy would be a real credibility problem:** this is decided and being built, not shipped yet — the actual package split (`packages/core/`) hasn't happened as of this addendum. Don't claim the update story as a live feature until Carapace's own dogfooded site is genuinely running on `@carapace/core` as a real dependency, not colocated source (see `carapace-spec.md` item 18a's own success metrics for exactly what "actually true" means here).

**A real, deliberate rejection worth remembering if the question ever comes up publicly:** the alternative of putting easily-customizable pieces (CSS, components) inside the *content* repo instead of a package boundary was considered and turned down — it would have meant the same automated system that writes blog posts could also write executable site code, which breaks the "the connector cannot touch site code" guarantee this project has built its actual trust story on. The right home for "easy to customize" turned out to be the adopter's own app-repo files (templates, styles, config) with real defaults, not the content repo.

## Addendum 20 — The caveat above is resolved: the dependency story is real now, same day

Addendum 19 said not to claim the update story as live until Carapace's own site genuinely runs on `@carapace/core` as a real dependency, not colocated source. That happened the same day, verified for real rather than assumed:

- Root's own `package.json` lists exactly one runtime dependency — `@carapace/core`, `workspace:*` — the same relationship every future adopter will have.
- A real build (`pnpm build`) produces carapace-cms.com's actual site — same posts, same styles, same security headers — sourced entirely from the package's own shipped defaults, since this instance carries zero overrides of its own today.
- The override half is proven too, not just assumed: a temporary template file swapped in completely, confirmed live, then reverted cleanly.

**Now safe to claim publicly, once the rest of the install story ships alongside it**: "update like any other dependency" is a real, working mechanism today, in this exact repo, not a plan. What's still not true yet, and shouldn't be implied: nobody outside this project has actually run an `npm update` against a real version bump — that's the next real milestone, not this one, and it needs the scaffold (item 19) to even exist first.

## Addendum 21 — The install story, and the "Triangle of Trust" as real copy, not just internal framing

The seamless-install flow (spec item 19) went from "designed, not built" to "the real CLI exists" in one day. Real, usable copy material once it ships:

- **"Three things to authorize, two things to paste, everything else is a click."** That's the honest count for a brand-new adopter with nothing set up yet — down from what the original design assumed. A separate GitHub OAuth App got eliminated outright (the GitHub App you already install does double duty as sign-in), and the same trick removed a second GitHub credential from two of the four Workers. Worth naming directly in copy: most `create-x` scaffolding tools don't even attempt this — Carapace's own count went *down* over the course of building it, not up.
- **The Triangle of Trust** — a real, adopter-facing explanation, not just internal design language: three nodes (Carapace, GitHub, Cloudflare), three edges, each authorized separately because each is a genuinely different relationship, explained *before* it happens rather than left to be discovered mid-flow. The one edge that looks like a repeat (Cloudflare's own connection to GitHub, separate from the account access step) gets its own plain-language explanation right before it fires, specifically so it doesn't read as a mistake. This is good, honest trust-building copy on its own — most competitors don't explain *why* they're asking, they just ask.
- **Two honest gaps, worth stating precisely rather than smoothing over if this ever comes up publicly**: a classic GitHub token and a scoped Cloudflare token still have to be pasted by hand, for reasons that are real platform boundaries (repo creation is account-level, not something any app-scoped credential can do; Cloudflare's own OAuth sessions can't mint further tokens, a real security boundary, not a missing feature). Both are explained with exact, copy-paste instructions in the flow itself, not left as an unexplained "paste your token here."

**Not copy material, but worth knowing precisely**: the orchestrator (`packages/create-carapace`) is built and every individual mechanism it uses has been proven separately against real GitHub/Cloudflare accounts — but it hasn't been run start to finish by a human yet. Don't claim "just run one command and you're live" as a *verified* fact until that real end-to-end run happens; the individual pieces are proven, the full sequence isn't yet.
