# Carapace — a git-native, MCP-driven CMS with no CMS server

## 1. Vision

A content platform where:

- **Content lives in its own git repo, separate from the app.** Git is the database — versioning, history, branching, and rollback come for free. The content repo can stay purely local for drafting; it needs a reachable remote only for the deployed site to see it.
- **The CMS is an MCP server, and it is the only writer.** No admin UI, and critically, **no runtime API layer either.** All content operations — create, edit, publish, preview, rollback — are MCP tools, driven from whatever LLM/agent the author uses. MCP sits only in the *write* path; write access to the content repo is enforced at the repo level so nothing else can push to it.
- **Content is stored as allowlisted HTML**, not Markdown. A small, explicit set of tags/attributes/class-vocabularies is permitted; everything else is rejected. Enforced twice — at MCP write time (mistakes caught immediately) and again at render time (nothing that reaches the repo through any other path can slip through).
- **The site is a small hand-rolled TypeScript static-site generator** (`site/build.ts` + `site/templates/`) — no framework. The app repo pulls the content repo as a build step and reads it straight from disk.
- **Delivery is static output on Cloudflare Pages, and the platform is Cloudflare — deliberately.** The visitor path is static HTML/CSS on a CDN, full stop. Around that static core, the Cloudflare platform supplies the operational features a CMS vendor would otherwise charge for: Access-protected draft previews, scheduled publishing via Cron Triggers, R2 storage, Durable Objects for coordination, built-in OAuth for the hosted MCP server, analytics, instant deploy rollback. `dist/` itself stays portable to any static host; the *workflow* features are Cloudflare-coupled on purpose.

The pitch: *a headless-CMS alternative with no CMS server. Strapi-style tools give you a DB + API + admin UI — three pieces of infrastructure you run and maintain. Here, git replaces the DB, MCP tool calls replace the admin UI, and there is no API layer at all. A visitor's request never touches the "CMS" in any form. The only "app" is a conversation with an LLM in the write path; everything downstream is a static build and a CDN doing what they already do well.*

| Piece | Headless CMS (e.g. Strapi) | Carapace |
|---|---|---|
| Database | Postgres/Mongo, hosted & maintained | Git repo |
| Admin UI | Web panel | MCP tool calls from an LLM |
| API layer | REST/GraphQL server | **None** — the build reads content files directly |

**"No API layer" cuts one way, not both.** There is no query *service* to run — but the content is never locked away. The content repo itself is the read API: every entry is structured data (`index.json` carries what a traditional CMS calls fields; `index.html` is the WYSIWYG output in different clothes) in a stable, documented layout — one self-contained directory per entry, `content/<collection>/<slug>/` — readable by any consumer with git or repo-API access, plus read-only MCP resources (§5.2, §10) for agents. A second consumer reads the repo, not the rendered site. What Carapace deliberately does not provide is a hosted query engine — see §13's structural limits for where that line actually bites.

### Why two repos, not a monorepo

**Git access control is repo- or branch-grained, not directory-grained.** Branch protection, deploy keys, and "only this bot may push" rules all apply to a whole repo — there is no native way to say "only MCP writes `content/`, but any developer writes `app/`" inside one shared repo. Two repos get that isolation for free with standard permissions and zero custom enforcement code. It also means the content repo can stay purely local, independent of the app repo's hosting requirements. The build pulls the content repo in as an explicit pre-build step (`scripts/pull-content.mjs`); `publish` triggers a rebuild via a Cloudflare Pages deploy hook.

## 2. Design rules

These apply to every decision in this spec and everything added later.

**Every feature must ride an existing primitive.** New capability comes from composing git, the static build, the MCP tool surface, or a Cloudflare platform feature — never from a new subsystem. Scheduled publishing is a date filter plus a cron trigger, not a job queue. Preview is a Worker reading a git branch, not a preview server with its own state. A feature that can't be expressed this way goes back to the drawing board. This rule is what keeps "fully capable" from becoming "Strapi with extra steps."

**Zero-config default, swappable behind a clean seam.** Everywhere Carapace touches a vendor/backend choice: works out of the box, replaceable for anyone who wants their own.
- *Already free:* LLM/agent choice. MCP is a standard protocol — building a real MCP server *is* the multi-LLM support.
- *Runtime adapter seams (default in-process, swap later):* auth (`verifyAuth`, §7), assets (`uploadAsset → url`, §6), concurrency (the `Lock` interface, §7).
- *Scaffold-time choices (decided once at project creation, not runtime seams):* CSS framework, test runner, linter/formatter — `create-carapace` prompts, with plain-CSS/`node:test`/sensible defaults shipped.
- Build the seam now only if it's cheap and already in flight; defer the seam's *depth* until a second implementation actually exists to design against.

**Fixed tool count.** The MCP tool surface must not grow per content type. Strapi's official MCP server generates a CRUD tool set per type and reaches ~180 tools on a ~10-type CMS — every added type taxes every future tool call. Carapace's ceiling: a schema-introspection tool plus generic entry CRUD parameterized by collection, staying flat regardless of how many collections exist. Today's `create_post` naming survives only until a second real collection exists to derive the generic schema from (§10, Phase 3) — deliberately not renamed speculatively.

**Dependency policy.** Every external dependency (package, platform, or service) must show: proven adoption at scale, credible maintenance backing (company incentive, dedicated org, or deep contributor base), an active release/security cadence, and a multi-year track record. Where two options are close, the higher score here wins even at the cost of a less convenient API. Applied: **DOMPurify** over sanitize-html (tens of millions of weekly downloads, maintained by cure53 — a security research firm — public disclosure process, continuous since 2014, runs server-side via jsdom as a first-class tested path); **no framework** (nothing to evaluate beyond the runtime); **Cloudflare** (its own business depends on the primitives Carapace uses). Anything added later gets checked against this list first.

## 3. Goals and non-goals

**Goals:**
- MCP server is the only writer to the content repo — enforced at the git/permissions level, not by convention (soft today, hard enforcement is a committed phase — §8, §10).
- Content as allowlisted HTML, validated at write time and render time.
- No API layer between content and site; visitor requests never touch a CMS process.
- The modern-workflow bar, on this architecture's terms: shareable protected draft previews, deploy status visible from the authoring session, scheduled publishing, full-text search, media beyond post images, editorial review — each built per the "rides an existing primitive" rule (§10).
- Always-on: the site survives the author's machine being off.
- Free to start, pay-as-you-grow, no re-architecture from hobby blog to real traffic.
- Legitimately runnable by someone else — ultimately `npx create-carapace`, not a personal script.
- **Team onboarding measured in minutes, not setup docs:** joining a team is "the Carapace server appears in your workspace; sign in" — workspace-level MCP connectors + OAuth mean no local install, no repo clone, no env vars for authors (Phase 4). The server, not the author's machine, owns concurrency and multi-editor coordination.
- **A discoverable component library:** agents learn the available building blocks — tags, vocabularies, components, tokens — from live resources (§5.2's style guide, §9's registry), never from prior knowledge or guesswork. Richer elements grow the library, not the raw allowlist.

**Non-goals (v1):**
- No concurrent multi-author merge resolution beyond "branch per author, git conflict semantics, prevention first" (§7).
- No editor UI, ever — that's the point.
- No arbitrary/raw HTML. New expressiveness comes from purpose-built components and enumerated vocabularies (§5), never from widening what raw tags can do.
- No per-request compute in the production visitor path. Preview and coordination may use Workers; the published site stays static files.

## 4. Architecture

```
                     ┌────────────────────────────────┐
      Author         │        MCP Server              │
  (any MCP client) ──▶  solo: local Node process      │
                     │  team: Cloudflare Worker + DO  │
                     │        + CF OAuth   (planned)  │
                     │  tools · allowlist · locks     │
                     └───────────────┬────────────────┘
                                     │ sole writer — repo perms
                                     │ (soft today; GitHub App later)
                                     ▼
                     ┌────────────────────────────────┐
                     │         CONTENT REPO           │
                     │   main ── draft/<coll>/<slug>  │
                     │   <slug>/index.html + .json    │
                     │   + originals, all one dir     │
                     └────────┬──────────────┬────────┘
                pulled at     │              │ read per-request
                build time    │              │ via GitHub API (planned)
                              ▼              ▼
                 ┌─────────────────┐  ┌─────────────────────┐
                 │ APP REPO        │  │ Preview Worker      │
                 │ site/build.ts + │  │ per-route drafts,   │
                 │ templates       │  │ seconds-fresh,      │
                 └────────┬────────┘  │ Access-protected    │
     deploy hook (publish │           │ (planned)           │
     + cron trigger,      ▼           └─────────────────────┘
     planned)    ┌─────────────────┐
                 │ Cloudflare Pages│──▶ static dist/ on the CDN
                 │ build (pnpm     │    (_headers, analytics —
                 │ build → dist/)  │     planned)
                 └─────────────────┘
                        Visitor ◀── static HTML/CSS, no live server
```

**MCP only ever sits in the write path**, and only writes to the content repo — never the app repo directly. A visitor's request is served entirely as static files and never touches the MCP server, a database, or any API layer. The Preview Worker (planned, §10 Phase 2) is the one place content is rendered per-request — deliberately scoped to *drafts only*, gated behind Cloudflare Access, using the same pure template functions as the build.

## 5. Content and safety

### 5.1 Content model

- Each entry is one self-contained directory, `content/<collection>/<slug>/`: `index.html` (sanitized on every read) and `index.json` (frontmatter), with any uploaded images alongside them in the same directory — one shape for every entry, with or without images, rather than two.
- `blog` is the first collection; `content-ops.ts`/`posts.ts` take an optional trailing `collection` parameter throughout (via `lib/content-paths.ts::collectionDir`), so further collections follow the same pattern with no rework. Draft branches are `draft/<collection>/<slug>` because slugs are unique per collection, not repo-wide. **`docs` is the committed second collection** (§10 Phase 3, consumed by the product's own site), and brings **per-collection frontmatter schemas** — extra fields with server-side defaults (`pillar` on blog posts; `source` defaulting to `ai-drafted`; `docs_version` defaulting from the installed version) — rather than growing one fixed shape.
- Reading is plain functions (`getAllPosts`, `getRelatedPosts` in `lib/posts.ts`) against the filesystem. `draft: true` entries are excluded from production builds (`NODE_ENV=production`) and 404 in production.
- Relationships are a read-time query concern over frontmatter fields (`tags` powers related-posts today; an `author` field works the same way) — no new infrastructure.
- **Naming: "frontmatter," not "metadata"** (`PostFrontmatter`/`EntryFrontmatter`, the `frontmatter` key across tools). Two practical reasons: "metadata" collides with what readers mean by the word — SEO meta tags — and "frontmatter" is the established static-site-generator term. When real SEO fields arrive (description, OG image, canonical URL), they nest under `frontmatter.seo` rather than sitting flat beside `title`/`date`, and render straight into `<head>` via `site/templates/layout.ts`.

### 5.2 The HTML allowlist (the core safety mechanism)

Enforced with DOMPurify (server-side via jsdom — §2 dependency policy) at **two points that can't both be bypassed by one failure**: at MCP write time (`lib/content-ops.ts` rejects, with a diff of what sanitization would change) and at build/render time (`lib/posts.ts` re-sanitizes every read — the layer that holds regardless of how a file entered the repo).

| Category | Permitted |
|---|---|
| Tags | `p`, `h1`–`h4`, `strong`, `em`, `a`, `ul`, `ol`, `li`, `blockquote`, `code`, `pre`, `img` |
| Attributes | `href` (http(s)/relative only), `src`/`alt` (same URL rule), `class` (value-restricted per tag, below) |
| Rejected | `<script>`, `<iframe>`, inline `style`, `on*` handlers, `<form>`, `data-*`, `javascript:`/`data:` URIs |

**Growth happens by adding enumerated vocabularies and purpose-built components, never by widening raw tags.** Two vocabularies shipped, both in `lib/sanitize.ts`:
- Syntax highlighting: `class` on `code`/`pre` only, only from `ALLOWED_CODE_LANGUAGE_CLASSES`.
- Callouts: `class` on `blockquote` only, only from `ALLOWED_CALLOUT_CLASSES` (`callout-info`/`-warning`/`-danger`/`-success`), styled in `site/styles/post.css` with light/dark variants via the `:root` custom properties.
- Cross-tag contamination is rejected — a code-language class on a blockquote is stripped, not accepted. Implementation note for future vocabularies: DOMPurify's `ALLOWED_ATTR` gates attribute *names*; the `uponSanitizeAttribute` hook restricts *values* per tag — both are required, the hook alone never fires on a name that isn't allowed.

**The LLM as a design-system-aware author.** Markdown's design point is minimizing symbols for a human typing by hand — a constraint that doesn't bind an LLM. What the model actually needs is a discoverable grammar: the `carapace://style-guide` MCP resource (`mcp-server/resources.ts`) serves the allowed tags, attributes, and both class vocabularies as JSON, so the model reads the rules before writing instead of being rejected after. This generalizes into the **component registry** (§9): embeds like a video component will be expressed as a reserved element the sanitizer specifically recognizes and swaps for a template function at render time, with the registry telling the model what components exist and what parameters they take. The implementation of a component is app-repo code, reviewed like any code change; only the *reference* to it lives in sanitized content. Exact wire syntax is decided when embeds are built, not before (§12).

**Portability constraint, stated so nothing trips on it:** DOMPurify-via-jsdom is Node-only — it does not run in Cloudflare Workers. Any edge rendering (the Preview Worker) either trusts write-time sanitization (defensible for Access-gated, draft-only rendering — production's render-time re-sanitize is untouched) or adopts a Workers-compatible sanitizer. Decided at Phase 2, not silently discovered mid-build (§12).

### 5.3 Images and assets

**Shipped:** post images are committed to the content repo via the `upload_image` tool / `pnpm content upload-image`, backed by `content-ops.ts::addImage`. Every upload is decoded and validated through `sharp` (extension must match decoded bytes; non-images rejected outright), EXIF/GPS-stripped (a permanent-in-git-history privacy leak otherwise), and orientation-normalized before touching disk. `addImage` requires the target post to exist (no orphaned image directories), respects the draft lock, and overwrites re-uploads in place — repo growth is bounded by distinct images used, not edit count. `deletePost` removes the whole entry directory in one `git rm -r`.

At build time, `site/images.ts::processPostImages()` rewrites every locally-hosted `<img>` into a `<picture>` with AVIF → WebP → original-format fallback srcsets at widths derived from the real CSS content width, intrinsic `width`/`height` (no layout shift), and lazy-loading — **except the first image on the page**, which gets `loading="eager"` + `fetchpriority="high"` instead, since it's commonly the LCP element and blanket lazy-loading it was a real, now-fixed anti-pattern (tracked across every `<img>`, not just processed ones, so an untouched first image correctly means the next one isn't "first" either). External/hotlinked `<img>` URLs pass through untouched. A content-hash-keyed local cache (`.image-cache/`, gitignored) makes dev rebuilds fast; **persisting that cache to R2 across CI builds is Phase 1 work** (§10) — today every CI build re-encodes everything, the largest single build cost.

**Deliberately rejected:** an external asset host as v1 default (Cloudinary is genuinely better at request-time adaptivity, but it's a new vendor + credential against the zero-config rule) and Git LFS (its bandwidth quota is hostile to fresh-clone-per-build CI, and it needs a local CLI install). The `uploadAsset(file) → url` adapter seam remains — **R2 is its committed first alternate implementation** (Phase 3), covering shared/non-post media and files, with video via Stream if ever needed.

## 6. Rendering and delivery

`site/build.ts` + `site/templates/` is the whole rendering layer: pull content (`scripts/pull-content.mjs`), read + re-sanitize via `lib/posts.ts`, render through pure template functions, write static HTML to `dist/`. Today there is no client-side JavaScript, so there is nothing to bundle; everything runs directly on Node's native TypeScript support — the "build step" is one script, not a toolchain.

- **Templates are pure functions** — data in, HTML string out, no filesystem access inside them. This is load-bearing beyond tidiness: it's what lets the Preview Worker (§10 Phase 2) import the *same* template code and render drafts at the edge with zero duplication.
- `escapeHtml()` (`site/html.ts`) covers every interpolated string that isn't already-sanitized content — titles, dates, tags. Post HTML is injected raw *because* `lib/sanitize.ts` already ran; that is the one trust boundary in `site/templates/post.ts` worth knowing before touching it.
- Styling is plain CSS: `site/styles/globals.css` holds `:root` custom properties (colors, `--content-width`) with a `prefers-color-scheme: dark` override block; every stylesheet references the variables, never hardcoded colors. **Light/dark is therefore already a data problem, not a theming-system problem** — exactly the shape the tokens tier (§9) formalizes.
- **JS stance, precisely stated — this is about *who* writes it, not a zero-JS pledge.** The allowlist (§5.2) permanently forbids `<script>` in *content* — that's the Writer/Content tier being inert by construction, and it never changes regardless of what the site itself ships. `site/templates/` is Engineer/Execution-tier code (§9): reviewed, human-written, and free to use JS wherever it genuinely improves the experience (a copy-code button, the Speculation Rules hint in §10) — that's normal template work, not an exception to anything. The one real rule: every script is self-hosted and reviewed, hash-pinned in CSP; no third-party or tracking script is ever added, on principle, not just for CSP's sake.
- **Planned hardening (Phase 1):** a `_headers` file in the build output — CSP scoped to same-origin plus explicitly hash-pinned self-hosted scripts (not a blanket `default-src 'none'`, per the JS stance above), HSTS, `X-Content-Type-Options`, referrer policy, and immutable long-lived caching on fingerprinted assets (post images are already content-hash-keyed; extend the same treatment to CSS/fonts/OG images). For a project whose core safety story is sanitization, shipping without CSP is the belt without the suspenders. Cloudflare Web Analytics (free, cookieless) rides along.

**Full rebuild per publish is a deliberate choice, not a limitation to apologize for.** At content scale measured in hundreds of entries, the build is minutes and the operational simplicity is the product. The named escape hatch, documented so it's a decision rather than a rescue: a Worker serving pages from KV/cache with per-path purge on publish — true per-route invalidation. Not built until full-rebuild latency is a measured problem, and the R2 image cache (Phase 1) removes the dominant cost long before that point.

## 7. The MCP server

**Transport: Streamable HTTP, not stdio.** stdio ties the server to one local parent/child pair with no network boundary — and no meaningful place to put auth. Streamable HTTP makes "local dev server" (`pnpm mcp`, port 3939) and "deployed somewhere real" the same server, no rewrite between them. DNS-rebinding protection defaults to localhost-only hostnames (`MCP_ALLOWED_HOSTNAMES` to widen).

| Tool | Purpose |
|---|---|
| `list_posts` / `read_post` | Read entries + frontmatter |
| `create_post` / `edit_post` / `delete_post` | Allowlist-validated writes; each commits, and auto-pushes when on `main` |
| `upload_image` | Validated, EXIF-stripped image upload into the entry's directory |
| `create_branch` / `abandon_draft` | Start / release a per-entry draft lock (below) |
| `diff` / `rollback` | Working-tree or branch-vs-main diff; `git revert` by commit or file |
| `preview` | Push the draft branch; feeds the hosted preview (Phase 2) |
| `publish` | Merge draft → main, push, trigger rebuild — respects `PUBLISH_MODE` |
| `revalidate` | POST the Cloudflare Pages deploy hook (also called by `publish`) |
| `deploy_status` *(planned, Phase 1)* | Read the latest deployment's real state from the CF API — closes the loop `publish` opens; "the hook accepted the POST" is not "the site is live" |

Every write tool commits as it goes — one MCP action, one git commit — so history stays meaningful and rollback stays granular. The same operations are exposed as a CLI (`pnpm content …`) for scripting and manual use. At Phase 3 (second real collection), these names generalize to `create_entry`/etc. plus a `describe_collections` introspection tool, per the fixed-tool-count rule (§2).

**Per-entry draft locking, enforced by branch naming.** The lock *is* the `draft/<collection>/<slug>` branch — live git state that can't drift from reality and survives server restarts for free, no lock table. `create_branch` fails clearly (who holds it, since when — from the branch's own last commit) rather than allowing a competing draft; direct edits to a locked slug's `main` copy are blocked the same way. `publish` merges and deletes the branch (releasing the lock); `abandon_draft` releases without publishing. **Prevention-first, deliberately not auto-merge:** content is prose, and auto-merging simultaneous paragraph edits produces garbage more reliably than code merging does. A genuine conflict fails cleanly with git's conflict state intact for a human or agent to resolve via `diff`/`rollback`.

**Author attribution.** Content ops accept an optional author identity, sourced from whatever the auth layer resolves, used as the git commit author — what makes "who holds this draft" answerable from history alone in multi-user setups. Falls back to a generic identity solo.

**Concurrency: the MCP server is a single-writer queue.** Two overlapping `git commit`s — even from one agent firing tool calls quickly — throw index-lock errors. Since MCP is already the sole writer, it owns this too: the `Lock` interface (`lib/lock.ts`) with `InProcessLock` serializing git-mutating calls per key. Correct as long as the server is one persistent process. **The committed second implementation is a Durable Object** (Phase 4) — same interface, per-repo coordination that survives multi-instance deployment — designed against a real need per §2, not speculatively.

In team mode the lock gets *finer*, not merely distributed. The GitHub-API backend has no working tree at all, and GitHub's ref-update call is **compare-and-swap** — a racing update fails cleanly for retry, it can never corrupt — so the Durable Object becomes an efficiency device (avoid wasted retries), keyed **per branch** rather than one global queue. Draft-per-entry branching already routes different authors to different branches, so real contention collapses to one case: two publishes racing to `main`, a milliseconds-wide window with CAS as the backstop. The honest team-mode ceiling is therefore GitHub App API rate limits (a few calls per save out of ~5,000/hour — comfortably past a dozen-author team), not locking. Deliberately rejected: buffering writes in KV/D1/Queues ahead of git — a write buffer outside git is a second source of truth, and "git is the database" is the one rule everything else depends on.

**Auth.** One pluggable function — `verifyAuth(request) → { userId, name, email } | null` — as HTTP middleware ahead of every tool call. Solo default: permissive pass-through, which is why the hard rule stands: **never expose the server beyond localhost while the pass-through is active**; anyone who can reach the endpoint can call every write tool. The committed team-mode answer (Phase 4): the Worker runs Cloudflare's OAuth-provider library as the authorization server with **GitHub as the upstream identity provider** — an author signs in with the same GitHub account that already governs the content repo. Clients are **pre-registered — fixed client ID + secret, set once at the team-workspace level; no Dynamic Client Registration required or wanted.** Roles (§9) derive from GitHub reality rather than a user database: collaborator permission on the content repo (or org team membership) maps to Writer/Designer/Engineer, so authorization has the same source of truth as the content itself. Third-party auth vendors stay possible behind the `verifyAuth` seam, but the default path needs nothing beyond the two ecosystems everything else already runs on. Site-visitor auth stays a non-problem: if private content is ever needed, Cloudflare Access gates routes at the hosting layer, fully decoupled from the write path.

## 8. Git as the versioning and collaboration layer

- **Solo mode (today):** commits to `main` (or short-lived draft branches), rollback is `git revert`, `publish` pushes and triggers the rebuild.
- **Team mode:** `PUBLISH_MODE=pr` — `publish` opens a PR on the content repo instead of merging; CI runs the allowlist scan on the diff before merge. **One config switch, not two code paths** — it defaults to `direct` because `pr` isn't functional until the content-repo CI scan exists (Phase 1 builds the scan, Phase 2 flips the mode live).
- **Sole-writer enforcement, soft → hard.** Today: the server pushes with its own scoped token (`MCP_PUSH_TOKEN`) and commits carry author attribution, so history shows what went through MCP — sufficient with one human operator, and honestly labeled *soft*. GitHub restricts push by *identity*, not credential: a personal fine-grained PAT is still the owner's identity and can't exclude the owner. **Hard enforcement (Phase 4): a generic GitHub App integration** — JWT signing + installation-token refresh — paired with GitHub's app-manifest flow so each adopter registers *their own* App for *their own* content repo in one click. Explicitly not one shared App (that means either distributing a private key to every adopter or running a multi-tenant token service on everyone's behalf). Build the flow once; every deployment mints its own App. Branch protection then genuinely excludes even the repo owner's personal account. **The same App consolidates every GitHub-side credential — one install, four jobs:** push access (sole writer), user sign-in (its OAuth user flow feeds §7's identity), role lookup (collaborator/team state), and the CI content pull (§12) — no second token anywhere.
- **Two independent rollback layers, worth stating as a feature:** content-level (`git revert`, per file or repo) and deploy-level (Cloudflare Pages' instant rollback to any previous deployment). A bad publish is reversible in seconds at either layer without touching the other.

## 9. The three tiers: Content / Style / Execution — committed architecture

The split the web itself already draws, chosen by **risk profile** (can it execute?) rather than design-system granularity. This was previously exploratory; it is now the roadmap's organizing principle.

- **HTML = Content — shipped.** Sanitized, inert data; safe for MCP to write directly because it can never execute (§5).
- **CSS = Style — Phase 3.** Design tokens (colors, spacing, type scale) as *data*: a `tokens` collection generating the `:root` custom properties that `site/styles/globals.css` already defines and every stylesheet already consumes. Same content-type pattern as blog — a collection with its own allowlist — because **CSS is not fully inert** (`url()`, `@import`, selector tricks): the tokens allowlist validates color/length syntax only, no arbitrary values. Light/dark falls out directly — a token's value varies per color scheme — rather than needing a theming system bolted on. Tokens follows `docs` (§10 Phase 3) as the *data-shaped* collection — the one that stresses the generic entry schema beyond html+json pairs and feeds the generic-tools rename (§2, §7).
- **JS = Execution — human territory, permanently.** Components, templates, pages: real code, real blast radius. Never direct-write. The agent's path into this tier is the same PR-gate the content repo gets — propose a branch, Cloudflare Pages' automatic per-branch preview shows it live, a human reviews and merges. No new infrastructure; the existing dial applied to a second repo.

**Roles: Writer, Designer, Engineer.** Writer ↔ Content tier and Designer ↔ Style tier both get MCP tool sets, filtered by the `role` that `verifyAuth` resolves — a session only ever *sees* its tier's tools. Engineer is not a third symmetric MCP role: it's the human review gate the other two operate under, and its concrete artifact is the **theming contract** — per component, the safe customization surface (custom properties/tokens it responds to, className hooks, named content slots), approved once in code review. That single review is what makes everything downstream safe to automate: Designer modifies values *within* the contract, never component code; no per-change review needed after the contract exists. Enforcement is structural, not procedural — Designer's tools simply have no write path to `site/templates/`, same as the content/app repo split today; a CI check rejecting Designer-authored PRs that touch component source is a mechanical backstop, not the actual mechanism.

**The component/template registry: one artifact, three consumers.** The style-guide resource generalized: per component, its theming contract — parameters, slots, tokens. Engineer *produces* it via code review; Designer *edits within* it via the tokens tier; Writer *reads* it while authoring ("a video component exists; pass a YouTube id") without write access to either. This is also how embeds become discoverable instead of memorized (§5.2).

**Every branch gets a preview, across all tiers.** The Preview Worker mechanism (Phase 2) is naturally general: a content draft previews a post, a tokens draft previews a palette change, an app-repo branch already previews a component change via Pages. "How do I see a Style edit before it's live?" has the same answer as Content: a real, isolated, Access-protected URL.

**Shape explicitly rejected:** one repo + one MCP server per atomic-design layer. Every extra repo/server is another App install, deploy hook, and env-var set — directly against the one-command-install mandate — and the five design layers don't actually differ in *risk*, which is the axis that matters.

## 10. Roadmap — the recipe

Phases are sequential but items within a phase are independent. Each item lists what "done" means.

**Done already (recorded, not restated):** Phases equivalent to core site → split repos → git ops + locking → MCP server with Streamable HTTP, per-entry draft locks, author attribution, image pipeline (including eager-loading + `fetchpriority="high"` on the first/LCP image rather than blanket lazy-loading), callout + syntax vocabularies, style-guide resource, related posts, collection-parameterized content ops, `node:test` coverage of `lib/` (git-backed CRUD, locking, publish, sanitizer, lock queue — real temp git repos as fixtures, not mocks), Cloudflare Pages hosting with deploy-hook revalidation, CI running lint + tests on every push/PR (`.github/workflows/ci.yml`), the content-repo allowlist scan (`scripts/scan-content-allowlist.ts` + `carapace-content/.github/workflows/scan.yml`), one-directory-per-entry content storage (`content/<collection>/<slug>/index.html` + `index.json` + images, replacing the old flat-pair layout — a prerequisite `docs` now inherits cleanly rather than being built on top of), the `_headers` security baseline (`public/_headers` — CSP/HSTS/X-Content-Type-Options/X-Frame-Options/Referrer-Policy/Permissions-Policy), and the `create-carapace` npm name reserved with a placeholder package (`packages/create-carapace/`).

### Phase 1 — Solid ground (ops, feedback, cost)
1. **CI runs the tests — shipped.** `.github/workflows/ci.yml` runs `pnpm lint` + `pnpm test` on every push to `main` and every PR, no secrets needed (fixtures are self-contained temp repos). Deploy stays on Pages' git integration — this Action tests, it doesn't deploy.
2. **Content-repo CI allowlist scan — shipped.** `carapace-content/.github/workflows/scan.yml` checks out that repo's PR alongside a fresh checkout of this one, then runs `scripts/scan-content-allowlist.ts` (new, this repo) — the *same* `sanitizeHtml()` every changed `.html` file already passes through at MCP write time and at build/render time, run a third time here so a bypass of MCP (a direct push, a manually-opened PR) can't skip the allowlist either. Verified directly both ways (disallowed content fails with a diff, clean content passes). Since `Mike-pw/carapace` is private, the cross-repo checkout needs a fine-grained PAT (read-only, Contents scope, scoped to just that repo) stored as `CARAPACE_APP_READ_TOKEN` in the content repo's secrets — a manual one-time setup step, not something a workflow file can do for itself. *Still needed to actually gate anything: enabling this as a required status check in the content repo's branch protection settings, and flipping `PUBLISH_MODE=pr` live (item 9).*
3. **`deploy_status` MCP tool.** CF API (`Pages:Read` token), latest-deployment state + build errors. *Done when "did my publish actually go live?" is answerable from the authoring session.*
4. **R2-backed image cache.** Pull `.image-cache/` from an R2 bucket pre-build, push post-build (S3-compatible API). *Done when a one-post edit re-encodes one post's images, not the site's.*
5. **`_headers`: CSP, HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy — shipped.** `public/_headers` (copied verbatim into every build): `default-src 'none'` with narrow allowances for `style-src 'self'` and `img-src 'self' https:` (the latter matching the sanitizer's own allowance for hotlinked external images — CSP shouldn't be stricter than the content model already promises). `script-src` is deliberately left at the `'none'` default, not enumerated — the first thing to loosen, to specific hashes, whenever real Engineer-authored JS lands (§6). Verified against the real built site: zero inline styles/scripts, zero non-relative resource references anywhere in current output. **Still open:** enabling Web Analytics — its beacon script loads from `static.cloudflareinsights.com`, which needs either a scoped CSP carve-out or a custom domain for automatic zone-based tracking; deliberately not bundled into this same change since it's a different tradeoff, not just a checkbox. *Done when securityheaders.com grades the site A (verify once live) and traffic is visible (analytics, separately).*
5a. **SEO/AIO/feed baseline.** Sitemap, `robots.txt` with explicit AI-crawler directives, `llms.txt`, Schema.org markup (Article/FAQPage/BreadcrumbList/Organization), canonicals, OG/Twitter Card tags, build-time-generated OG share images (`sharp` — already a dependency, no new one), an RSS/Atom feed, and **markdown siblings**: a plain static `.md` file per page at a predictable URL (not `Accept`-header content negotiation — that needs per-request compute on every ordinary page view, against §3's non-goal), linked via `<link rel="alternate" type="text/markdown">` and indexed in `llms.txt`. Zero runtime cost either way — agents fetch a known URL instead of negotiating. Configurable, not hardcoded, per §2's seam pattern (a site config toggling which pieces are on, the AI-crawler allowlist, feed format). *Done when a page has a share image, a markdown sibling, and shows up correctly in a sitemap/feed validator.*
5b. **Accessibility + link integrity.** Skip-to-content link, visible focus states, non-empty `alt` text enforced (not just permitted) by the allowlist, brand-token contrast checked against WCAG AA, and a build-time internal-link checker that fails the build on a broken internal `href` — same mechanism-over-memory instinct as the pillar linking and the allowlist itself. *Done when an axe/Lighthouse a11y pass is clean and a broken internal link cannot ship.*
5c. **Performance finishing touches.** Font subsetting (Latin + only the weights the brand tokens actually use), and a declarative Speculation Rules hint (`<script type="speculationrules">` — a data island, not executable JS, so it doesn't touch the JS stance above) for likely-next-page prerendering. *Done when Lighthouse performance is verified, not assumed.*
5d. **Comments, on-brand.** GitHub Discussions-backed comments (the giscus/utterances pattern) — no new vendor, no database, moderation rides GitHub's own tools, fits the two-ecosystem ceiling (§11) exactly. *Done when a post has a working comment thread with zero new infrastructure.*

### Phase 2 — The modern publishing workflow
6. **Hosted draft previews (the Preview Worker).** A Worker rendering `draft/<collection>/<slug>` on-demand: content fetched from the content repo via GitHub API (read token as a Worker secret), rendered with the *same* pure template functions the build uses, post images proxied from the branch, `noindex`, **gated by Cloudflare Access** — shareable with teammates, invisible publicly, seconds-fresh on every draft commit. Prerequisite honestly stated: the sanitizer question from §5.2 (trust write-time for Access-gated previews vs. adopt a Workers-compatible sanitizer) gets decided here. Fallback if the Worker path stalls: Access-protected static preview builds via a second branch-targeted deploy hook — slower, pixel-identical, zero new runtime. *Done when `preview` returns a URL a reviewer can open.*
7. **Scheduled publishing.** Future-dated entries excluded from production builds (one filter beside the existing draft filter) + a Workers Cron Trigger that checks the content repo for entries newly due and fires the deploy hook **only when one is** (respects Pages' build quota — no blind hourly rebuilds). *Done when a post dated tomorrow 9am is live tomorrow 9am with no human action.*
8. **Full-text search (Pagefind).** Static index generated at build, search UI on the site. New dependency, vetted against §2. The one feature platform lock-in doesn't help with; a Worker + D1 FTS is the dynamic upgrade if static search ever falls short. *Done when site search works with zero runtime infrastructure.*
9. **`PUBLISH_MODE=pr` goes live** on the Phase-1 scan. *Done when team-mode publish opens a gated PR end-to-end.*
10. **Editorial states, derived not stored.** Status read from git/PR reality — draft branch exists = *drafting*, open PR = *in review*, requested changes = *changes requested*, merged = *published*, frontmatter flag = *archived* — surfaced in `list_posts`. No state machine, no database: the state *is* the git state, so it can't drift. Review notifications are parked with a documented shape (§12). *Done when "what's waiting for review?" is answerable in one tool call.*

### Phase 3 — Collections, tiers, and the component library
11. **The `docs` collection + per-collection frontmatter schemas.** Docs as the first real second collection — its consumer is the product's own site (item 21): a small per-collection schema registry (extra allowed frontmatter fields with server-side defaults — `pillar` on blog; `source` defaulting to `ai-drafted`; `docs_version` on docs defaulting from the installed version), pillar queries in both directions in `lib/posts.ts` (posts-by-pillar, pillar-of-post — cluster linking as a query, never human memory), a read-only `carapace://docs/*` resource so any connected agent reads current documentation, and a **warn-only writing-style lint** on create/edit (banned-phrase wordlist returned in the tool response, never blocking — quality is a linter, safety is a compiler; the allowlist stays the only hard gate). The schema registry is deliberately the seed of item 13's introspection. Docs-specific additions this item also covers, since they only make sense once docs exists: an explicit `order`/`section` frontmatter field driving sidebar nav and next/previous-in-guide navigation (distinct from tag-based related-posts — docs are sequential, blog posts aren't); an in-page table of contents generated from a page's own headings at build time; and a version-switcher UI reading `docs_version` (the field alone isn't the feature — a reader needs to see and change it). A `table`/`thead`/`tbody`/`tr`/`th`/`td` vocabulary addition (§12) lands alongside, since reference docs need tables and they're inert. *Done when a pillar page lists its cluster via query, a docs page has a TOC and correct next/previous links, a version switcher works, and an agent can read docs over MCP — with `docs_version` present from day one.*
12. **The `tokens` collection (Style tier).** Tokens-as-data with its own narrow allowlist (validated color/length syntax), generating `globals.css`'s custom properties at build; light/dark as per-scheme token values. *Done when a Designer-role session can change the palette without touching a CSS file.*
13. **Generic entry tools + introspection.** The rename `create_post` → `create_entry` etc. + `describe_collections`, now derivable from multiple real collections (blog, docs, tokens). Tool count stays flat permanently. *Done when adding a fourth collection requires zero new tools.*
14. **Embeds + the component registry.** First purpose-built component (video embed) via a reserved element the sanitizer recognizes; the registry resource serves each component's theming contract to all three roles. *Done when a Writer's model can discover and correctly use the video component without prior knowledge.*
15. **R2 media library.** `uploadAsset` seam's second implementation: shared/non-post assets in R2. *Done when a file that belongs to no single post has a home.*

### Phase 4 — Team mode and hard enforcement
16. **GitHub App sole-writer enforcement** (app-manifest flow, per-adopter App instances — §8). *Done when the repo owner's own PAT cannot push to the content repo's main.*
17. **Remote MCP on Cloudflare.** The server hosted as a Worker: Cloudflare's OAuth-provider library with GitHub as upstream identity (pre-registered workspace client credentials, no DCR — §7), roles from collaborator state, per-branch Durable Object locks implementing the `Lock` interface, and — the honestly-stated big lift — **content-ops behind an interface with a GitHub-API backend**, because Workers can't shell out to a git CLI. Local Node + git CLI remains the solo default forever; this is the *team* deployment target. *Done when two authors on two machines share one MCP server with real logins and per-author attribution — and a new teammate's onboarding is: the server appears in their workspace, they sign in, first edit inside five minutes, nothing installed.*
18. **Role-gated tool exposure.** `verifyAuth` returns `role`; the server advertises only that tier's tools (§9). *Done when a Writer session cannot see, let alone call, tokens tools.*

### Phase 5 — Ship it
19. **Templatize `create-carapace` for real** — interactive scaffold (site name, content repo URL, CSS choice per §2's scaffold-time prompts), replacing the placeholder on npm.
20. **Dogfood: the product's own site.** carapace-cms.com — marketing, docs, and blog — built *as* a Carapace deployment, giving the docs collection, pillar queries, and registry their first real consumer. Its requirements live in the marketing plan + `carapace-marketing-handoff.md`. May precede item 19 as a direct clone rather than a template instance — that's informative, not cheating: it exercises multi-deployment before templatization does. A personal blog remains the optional second dogfood.
21. **`carapace-cms.com` live + v1.0** when §13's not-yet-true items are all true.

## 11. Platform: what Cloudflare supplies

Used today: Pages (git-integration builds, per-branch previews of the *app* repo, deploy hooks, instant rollback, encrypted env vars), `.node-version` pinning — with CDN caching, brotli compression, and bot mitigation riding along free on the same proxy. Committed by phase: R2 (image cache, then media library), Workers Cron Triggers (scheduling), Cloudflare Access (preview protection), the CF API (deploy status), Workers + Durable Objects + the OAuth-provider library (Preview Worker, then the remote MCP server), Web Analytics. Cloudflare Images stays the documented escape hatch if build-time optimization ever isn't enough.

**The two-ecosystem ceiling, explicit:** everything in this spec runs on Cloudflare (delivery, workflow, coordination, the authorization server) and GitHub (content hosting, code hosting, identity, enforcement, CI) — and nothing else. No third vendor is load-bearing anywhere on the default path; the seams (§2) exist for adopters who want different choices, not because Carapace needs them.

**The portability line, drawn precisely:** `dist/` is plain static output — nothing Cloudflare-specific baked into the published site, which therefore stays portable to any static host. The *workflow* around it (previews, scheduling, coordination, team auth) is Cloudflare-coupled deliberately: those features are exactly the ones a CMS vendor would otherwise charge for, and the platform's free tiers cover all of them at this scale. Lock-in is accepted where it buys leverage, and confined to where it can't hold the published site hostage.

## 12. Open questions

- **Workers-side sanitization** (Phase 2 decision): trust write-time sanitization for Access-gated draft previews, or adopt a Workers-compatible sanitizer? Production's render-time re-sanitize is unaffected either way.
- **Component wire syntax** (Phase 3 decision): the reserved-element shape the sanitizer recognizes for embeds — decided when embeds are built, against the registry design.
- **Idea floated, not decided — a sandbox for trusting new Engineer-authored scripts.** §6's JS stance (enforced, not permanently closed) raises a real follow-on: some lightweight way to test a script addition in isolation — a scratch Worker, a component playground — before it earns a spot in the CSP hash-pin allowlist, rather than "edit CSP and hope." Not designed; the existing PR + Cloudflare Pages branch preview flow (§9) already covers most of this need today, so build a dedicated sandbox only if that turns out to be insufficient in practice.
- **Tokens schema shape** (Phase 3 decision): flat custom-property map vs. structured scale objects; per-scheme values inline vs. parallel maps.
- **Content-repo pull auth for CI**: the fine-grained read-only PAT is a considered stopgap; fold into the Phase 4 GitHub App (one App, both permissions) so adopters configure credentials once, not twice.
- **Docs vocabulary** (Phase 3 decision): reference-style docs content wants tables — `table`/`thead`/`tbody`/`tr`/`th`/`td` are inert and fit the growth rule — decided as a deliberate vocabulary addition when the docs collection ships, not a reflex.
- **i18n — reserved shape, not built:** the sidecar convention reserves `slug.<locale>.html` and a locale-aware URL scheme on paper, and new features must not hard-assume a single locale in ways that are expensive to unwind. Full localization stays out of scope until a real need names it — recorded here because i18n retrofits get more invasive the later they land, and a reserved shape is nearly free.
- **Outbound integrations — parked with a shape:** publish webhooks as an env-listed set of URLs POSTed after `publish`; review notifications as a tiny Worker on the content repo's webhook events (Slack or similar). Both ride existing primitives; both are built when a real consumer exists, not before.

## 13. Trade-offs, gotchas, success criteria

**Accepted trade-offs:** git-as-DB doesn't handle concurrent writes natively (mitigated by the single-writer queue, not eliminated) · two repos add a pull-step dependency to every build · the live site requires the content repo to have *some* reachable remote — purely-local stays true for drafting, not for deployment (the build container can only pull from somewhere it can reach) · full-rebuild publishing trades latency for operational simplicity, with the per-route escape hatch documented (§6) · the allowlist deliberately limits expressiveness; components are the growth path, and that constraint is the design.

**Gotchas, in the order they bite:** (1) the content-repo-remote requirement above, hit the first time a real deploy needs a content change; (2) git index-lock errors from overlapping tool calls — solo, from one fast agent, not just teams — which is why the queue exists from the start; (3) a deploy hook accepting a POST proves nothing about the build succeeding — which is why `deploy_status` is Phase 1, not polish.

**Structural limits — recorded so nothing is blind to them.** Even fully executed, this architecture chooses its ceilings, and none of these is secretly scheduled to be "fixed" — they are the cost of the trades everything else profits from: write throughput is git's single-writer reality (comfortable at a dozen authors, wrong at a hundred — alleviated at every level where cheap, never eliminated) · permissions are repo- and tier-grained, never row-level at the enforcement layer — "this freelancer edits only their own drafts" is app-layer convention, not substrate guarantee · there is one primary consumer (the build) and deliberately no hosted query engine — the repo-as-API (§1) and read-only resources genuinely cover second consumers at this scale, but a true multi-channel content hub this is not · the ecosystem is one person deep — every gap is bespoke work, not a plugin marketplace.

**Positioning.** Carapace is for developer-led teams and solo builders whose content is shaped like a site — blog, docs, marketing pages — who want agent-native authoring, content as reviewable git history, zero CMS infrastructure to run, and a static attack surface with nothing to breach on the read path. Its quality-over-quantity stance is deliberate: most sites don't need a thousand pages, they need fewer, better ones. It is *not* for enterprise marketing orgs, newsroom-scale concurrent publishing, heavy localization, or multi-channel content hubs — and it doesn't pretend otherwise. What it does, it does like nothing else; what it doesn't do is a decision, not a gap.

**Success criteria — met and verified:** a working blog runnable from clone (`pnpm install && pnpm dev`), deployed on Pages via git integration; create/edit/publish fully through MCP with no manual file editing; all content allowlist-checked at write and render time; no API layer or CMS process between content and visitor; site live at its domain independent of the author's machine; free-tier hosting with a re-architecture-free growth path; `lib/`'s core logic under real tests.

**Not yet true — explicit deliverables, not background assumptions:** "MCP is *verifiably* the only writer, enforced by permissions" (soft until Phase 4's GitHub App — a personal PAT is the owner's identity and can't exclude the owner, so don't mark this done until the App ships) · "a draft has a shareable protected preview URL" (Phase 2) · "a publish reports whether it actually went live" (Phase 1) · "someone who isn't the author can stand this up in one command" (Phase 5).
