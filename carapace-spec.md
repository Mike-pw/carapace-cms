# Project: Carapace — a git-native, MCP-driven blog, no headless-CMS layer

## 1. Vision

A developer blog where:

- **Content lives in its own git repo, separate from the app.** Git is the database — versioning, history, and branching come for free. This repo can be purely local, with no remote at all, independent of how the site itself is hosted.
- **The CMS is an MCP server, and it is the only writer.** There is no admin UI, and critically, **no runtime API layer either.** All content operations (create post, edit, publish, revalidate, list drafts) are MCP tools, driven from whatever LLM/agent the author is using. MCP only ever sits in the *write* path, and write access to the content repo is enforced at the repo level so nothing else can push to it.
- **Content is stored as allowlisted HTML**, not Markdown. A small, explicit set of tags/attributes is permitted; everything else is rejected. The allowlist is enforced twice — once at MCP write time (so a mistake is caught immediately) and again at render time (so nothing that reaches the repo through any other path can slip through unsanitized).
- ~~**The site is Next.js** — file-based routing, ISR, RSC, `next/image`, all the stuff you already know and like.~~ **Superseded (2026-07-16):** the site is a small hand-rolled TypeScript static-site generator (`site/build.ts` + `site/templates/`), no framework. Exploring the actual rendering layer before this pivot found it was already doing almost none of what Next.js is for — zero client-side JS anywhere in the repo, zero reusable components, post content injected as a raw pre-sanitized HTML string via `dangerouslySetInnerHTML` rather than re-parsed into JSX. Next.js was templating already-static HTML. The app repo still pulls the content repo in as a build step and reads it directly at build time — that part is unchanged.
- ~~**Hosting starts on Vercel** (or any Next.js-compatible host) — free to start at small-blog scale, pay-as-you-grow with no re-architecture, and not locked to Vercel specifically since it's just Next.js underneath.~~ **Superseded (2026-07-16):** hosting moved to **GitHub Pages**, deployed via a GitHub Actions workflow (§6). Static output means the site isn't locked to Pages either — any static host works — but Pages keeps everything (code, content pulls, CI, hosting) inside GitHub, no separate vendor account needed.

The pitch: *a headless-CMS alternative with no CMS server. Strapi-style tools give you a DB + API + Admin UI, all infra you run and maintain. Here, git replaces the DB, MCP tool calls replace the Admin UI, and there's no API layer at all — a small static-site build script reads content straight from the repo at build time. A visitor's request never touches the "CMS" in any form, not even as a cached API call at build time. The only "app" is a conversation with an LLM in the write path; everything downstream is a static build and a CDN doing what they already do well.*

### Why not the headless-CMS pattern (e.g. Strapi)?

A typical headless CMS is three pieces of infrastructure you run and maintain: a database, an API server, and an admin UI. This design keeps the idea (content managed separately from presentation) but removes two of the three pieces:

| Piece | Headless CMS (e.g. Strapi) | This project |
|---|---|---|
| Database | Postgres/Mongo, hosted & maintained | Git repo |
| Admin UI | Web panel | MCP tool calls from an LLM |
| API layer | REST/GraphQL server, called at build or request time | **None** — Next.js reads content files directly |

~~Only one genuinely new dependency is introduced versus the "bodyless" plain-HTML sketch: Next.js itself, plus a host that runs it (Vercel or equivalent). That's a deliberate trade — one well-understood framework and one deploy target, in exchange for ISR, RSC, `next/image`, file-based routing, and a real edge network, instead of hand-rolling all of that.~~ **Superseded (2026-07-16):** the "bodyless" plain-HTML sketch this paragraph argued against turned out to be closer to the right call than it looked at the time — see §5.3. The difference from that original sketch is TypeScript stays: the build tooling (`site/build.ts`, templates) is still typed, just not a framework.

### Why two repos, not a monorepo?

The app repo (Next.js code) and the content repo (posts) are kept **separate**, for a concrete reason beyond tidiness: **git access control is repo- or branch-grained, not directory-grained.** GitHub branch protection, deploy keys, and "only this bot may push" rules all apply to a whole repo (or branch) — there's no native way to say "only MCP can write to `content/` but any developer can write to `app/`" inside a single shared repo. Two repos gets that isolation for free, using standard permissions, with no custom enforcement code needed. It also means the content repo can stay **purely local, with no remote at all**, entirely independent of the app repo's hosting requirements — the app repo needs GitHub (Vercel deploys from it), but the content repo doesn't need to exist on GitHub unless you specifically want PR review on content changes.

The build pulls the content repo into the app repo as an explicit step (a simple clone/pull in a pre-build script — plain git submodules work too but add more ceremony than needed here), and `publish` triggers a rebuild via a Vercel Deploy Hook once content changes are pushed.

## 2. Goals

- **MCP server is the only interface for writes, and the only entity with write access to the content repo** — enforced at the git/permissions level, not just by convention.
- **Content stored as allowlisted HTML** — a small, explicit set of tags/attributes, validated both at MCP write time and again at build/render time.
- **No API layer between content and site.** Next.js reads content directly from the pulled-in content repo at build/ISR time — visitor requests never touch the MCP server or any CMS-like process.
- **File-based routing, ISR, RSC** — the Next.js features already familiar from prior projects, used as intended, not replaced.
- **Two repos, cleanly separated** — app repo (GitHub, Vercel-connected) and content repo (local-first, optional remote), so access control for content doesn't depend on custom tooling.
- Git gives us: version history, diffing, draft branches, rollback (revert a commit), and PR-based review once a remote (e.g. GitHub) is added to the content repo.
- **Always-on by default** — hosting choice (Vercel or equivalent) should mean the site survives the author's machine being off, asleep, or offline.
- **Free to start, pay-as-you-grow, no re-architecture** — same codebase from a personal hobby blog through to real traffic.
- Should be legitimately runnable by someone else (`git clone` + one command), not just a personal script.

### 2a. Extensibility philosophy

A consistent pattern applies everywhere Carapace touches a vendor/backend choice: **works out of the box with a zero-config default, swappable behind a clean seam for anyone who wants their own.** Concretely, by kind:

- **Already free, no work needed:** LLM/agent choice. MCP is a standard protocol — any MCP-compatible client (Claude, Cursor, others) can call the server the moment it exists. There is no "multi-LLM support" to build; building a real MCP server *is* the multi-LLM support.
- **Runtime adapter seams (default in-process/local, swappable for a real backend):**
  - Auth (§5.6): `verifyAuth(request)`, defaults to permissive pass-through, swap in Clerk/NextAuth/BetterAuth/etc. later. Deeper RBAC (roles/scopes per tool) is a real layer to design *on top of* this seam once an actual vendor is plugged in — not designed in the abstract ahead of that.
  - Assets (§5.7): `public/` + `next/image`, swap in an `uploadAsset(file) → url` adapter (S3/Cloudinary/Vercel Blob) later.
  - Concurrency (§5.5): in-process mutex/queue, swap in Redis/Vercel KV/Vercel Workflows or equivalent later, same interface either way.
- **Project-scaffold-time choice, not a runtime seam:** CSS framework (plain CSS by default per the locked-in Phase 1 decision). This is a different *kind* of choice than the above — decided once at project creation (the same moment `create-next-app` itself asks `--tailwind`/`--no-tailwind`), not something a running server swaps between. Belongs to Phase 5's `create-carapace` templatization design, not the live app.
- **Idea floated, not decided — same scaffold-time-choice shape, two more candidates for it:** testing and linting/formatting. Neither exists yet (as of 2026-07-17, `content-ops.ts`/`posts.ts` have zero test coverage — verified live-tool-call by hand instead, see §7 item 24). The same "plug and play, bring your own" principle applies: don't mandate a specific test runner or linter, but ship *sensible, simple defaults* so a fresh `create-carapace` project isn't starting from nothing. Two different flavors worth keeping separate: (1) a conventional unit/integration test default for `content-ops.ts`-style logic (candidate: Node's built-in `node:test`, since it needs no new dependency — see §3a); (2) something more novel raised in discussion — MCP-driven headless-browser testing (e.g. Playwright, agent-controlled) as a way to verify a change actually renders correctly, not just that logic functions returned the right value. Whether that second piece is a Carapace-owned feature or a separate tool Carapace just plays nicely with isn't resolved. Linting/formatting has a narrower, more concrete goal specific to this project: since content is HTML committed to git (not a database row), **human-readable git diffs are the priority** — a default formatter that keeps sanitized HTML consistently indented/wrapped in the content repo, not just standard JS/TS linting for the app repo. Nothing scheduled; revisit alongside the CSS-framework scaffold-time prompt in Phase 5.

The throughline: build the working default now; build the seam now if it's cheap and already in flight (auth, concurrency); defer the seam's *depth* (RBAC, alternate backends) until an actual second implementation is needed to design against.

## 3. Non-goals (for v1)

- No concurrent multi-author conflict resolution beyond "branch per author, resolve conflicts like any git conflict."
- No search or relational content in v1 (tags/related-posts, search indexing via Pagefind, etc. are v2 additions).
- No image optimization pipeline to build — `next/image` already provides this, so no Cloudinary/S3 dependency required in v1.
- No editor UI. Editing happens through MCP tool calls, not a web form or CMS admin panel.
- No arbitrary/raw HTML support. Only the allowlisted subset is ever accepted — new capability comes from adding purpose-built components, not from widening what raw tags can do (see §5.2).

## 3a. Dependency policy

Every external dependency (npm package, hosting platform, or service) must clear this bar before adoption — this applies to everything in this spec and to anything added later:

- **Proven adoption** — meaningfully high, sustained usage (weekly downloads, GitHub stars, or equivalent), not a niche/experimental project.
- **Credible maintenance backing** — either a company with a direct product incentive to keep it alive (e.g. a CMS vendor depending on its own sanitizer), a dedicated organization (e.g. a security research firm), or a large enough contributor base that no single person leaving stalls it.
- **Active release/security cadence** — recent releases, a real security-disclosure process, and evidence that vulnerabilities get fixed quickly once found, not left open.
- **Longevity signal** — multi-year track record preferred over a new/trendy alternative, all else equal.

Where two options are close on features, pick the one that scores higher here, even at the cost of a slightly less convenient API. Applied below:

- **HTML sanitizer → DOMPurify** (not sanitize-html). Both are legitimate, but DOMPurify has substantially larger adoption (tens of millions of weekly downloads vs. single-digit millions), is maintained by cure53, a dedicated security research firm, runs a public security mailing list with rapid bypass-fix turnaround, and has run continuously since 2014 — strong enough that it directly inspired the browser-native HTML Sanitizer API now being standardized in the WHATWG spec. DOMPurify is DOM-based (browser-native) but runs isomorphically on the server via `jsdom` and is explicitly tested against current Node.js versions, so server-side use (at MCP write time and at Next.js build/render time, per §5.2) is a first-class, actively-tested path.
- ~~**Framework/hosting → Next.js + Vercel.** Both are established, widely deployed, and have direct commercial incentive (Vercel's own business) to keep working well together — clears the bar easily.~~ **Superseded (2026-07-16):** no framework dependency at all now (§5.3) — a strictly *smaller* dependency footprint clears this bar trivially. Hosting is GitHub Pages (§6), which the project already depends on for both repos themselves, so it's a new use of an existing vendor relationship, not a new one.
- **Anything added later** (Pagefind for search, an asset adapter, etc.) should be checked against this same list before adoption, not assumed safe just because a blog post recommends it.

## 4. Architecture overview

```
                 ┌─────────────────────┐
   Author  ───▶  │   MCP Server (Node) │
 (via LLM/agent)  │                     │
                 │  - git tools        │
                 │  - content tools    │
                 │  - allowlist        │
                 │    sanitizer        │
                 │  - revalidate tool  │
                 │  - publish tool     │
                 └─────────┬───────────┘
                           │  sole writer — enforced by
                           │  repo perms / branch protection
                           ▼
                 ┌─────────────────────┐
                 │  CONTENT REPO       │
                 │  (separate repo,    │
                 │  local-first,       │
                 │  optional remote)   │
                 │  content/*.html     │
                 └─────────┬───────────┘
                           │  pulled in as a build step
                           ▼
                 ┌─────────────────────┐
                 │  APP REPO (GitHub)  │
                 │  site/ (vanilla TS  │
                 │  static-site build) │
                 │  + pulled content   │
                 └─────────┬───────────┘
                           │  revalidate() dispatches a
                           │  GitHub Actions workflow
                           ▼
                 ┌─────────────────────┐
                 │  GitHub Actions     │
                 │  builds dist/ —     │
                 │  allowlist re-      │
                 │  validated here too │
                 └─────────┬───────────┘
                           │  deploy-pages
                           ▼
                    Visitor ← GitHub Pages
                  (static HTML/CSS, no
                    live server at all)
```

**MCP only ever sits in the write path**, and only ever writes to the content repo — never directly to the app repo. A visitor's request is served entirely as static files by GitHub Pages and never touches the MCP server, a database, or any API layer — the thing normally called "the CMS" simply isn't running at request time. *(Diagram and hosting details superseded 2026-07-16 — see §1, §5.3, §6.)*

## 5. Core components

### 5.1 Content model

- `content/blog/*.html` (in the **content repo**) holds posts; ~~`app/blog/[slug]/page.tsx` (in the **app repo**) reads from the pulled-in copy — standard Next.js App Router file-based routing~~ **superseded (2026-07-16):** `site/templates/post.ts` + `site/build.ts` (in the **app repo**) read from the pulled-in copy and write static `dist/blog/<slug>/index.html` — no framework routing, just a function call per post.
- **Frontmatter** (renamed from "metadata" on 2026-07-17 — see below) is stored as a small JSON/YAML sidecar or a leading `<meta>`-style block per file (finalize exact shape in Phase 1 — see §8):
  ```
  title, date, draft, tags
  ```
- Content reading is a plain function (`getPostBySlug`, `getAllPosts`) that reads from the filesystem — no runtime DB or API, same pattern used by Contentlayer/Tina-style tools, just applied to allowlisted HTML instead of Markdown. ~~`generateStaticParams` drives which slugs get built~~ **superseded (2026-07-16):** `site/build.ts` calls `getAllPosts()` directly and writes one `dist/blog/<slug>/index.html` per result — no framework-level static-params mechanism needed. `draft: true` posts are filtered out of production builds (`NODE_ENV=production`) and only visible via local preview builds (§5.4).
- Drafts live either as `draft: true` in the frontmatter, on a non-main branch of the content repo, or both — same filtering logic handles either.
- **Naming: "frontmatter," not "metadata."** Renamed throughout the codebase (`PostMetadata`/`EntryMetadata` → `PostFrontmatter`/`EntryFrontmatter`, the `metadata` key in `list_posts`/`read_post`/`edit_post` → `frontmatter`) on 2026-07-17. Two reasons, both practical rather than stylistic: (1) "metadata" collides with what most readers actually mean by the word — SEO meta tags — which gets worse once real SEO fields exist (`title` is *already* ambiguous, since it's simultaneously frontmatter and a literal SEO field); (2) Next.js itself already owns the term `Metadata` (`import type { Metadata } from 'next'`, `generateMetadata()`, both already in use in `app/layout.tsx` and `app/blog/[slug]/page.tsx`) — reusing that name for something unrelated works against Carapace's own goal of feeling native to the Next.js/Vercel ecosystem, not bolted-on. "Frontmatter" is the established term for exactly this concept in the wider static-site-generator world (Jekyll/Hugo/Astro/Contentlayer), so it costs newcomers nothing to learn. **Forward-looking implication for real SEO metadata, when it gets built:** it should flow through Next's own `generateMetadata()` export (the stub already in `app/blog/[slug]/page.tsx` today just returns `{ title: post.title }`) rather than being invented as a Carapace-specific mechanism — and any SEO-specific frontmatter fields (description, OG image, canonical URL) should nest under something like `frontmatter.seo` rather than sitting flat alongside `title`/`date`/`tags`, so the two concerns stay visually distinct even though both are technically "frontmatter."

### 5.2 The HTML allowlist (the core safety mechanism)

Content is stored as HTML, but only a small, explicit, permitted subset — everything else is rejected, not just discouraged. Enforced with **DOMPurify** (run server-side via `jsdom` — see §3a for why), at **two points** that can't both be bypassed by the same failure:

1. **At MCP write time** — the tool that creates/edits a post runs the content through the allowlist before committing. Catches problems immediately, at the point of authorship.
2. **At build/render time** — the same allowlist runs again when Next.js reads the file to render it. This is the layer that can't be skipped, regardless of how a file entered the repo (MCP, a manual edit, a bug, anything) — it's what makes "every vector is prevented" actually true rather than assumed.

**v1 allowlist (starter set):**

| Category | Permitted |
|---|---|
| Tags | `p`, `h1`–`h4`, `strong`, `em`, `a`, `ul`, `ol`, `li`, `blockquote`, `code`, `pre`, `img` |
| Attributes | `href` (on `a`; `http(s)://` or relative paths only — no `javascript:`), `src`/`alt` (on `img`; same URL restriction) |
| Explicitly rejected | `<script>`, `<iframe>`, inline `style`, any `on*` event handler, `<form>`, custom `data-*` attributes |

That's already sufficient for a normal blog post. **Growth happens by adding purpose-built components, not by widening the raw-tag allowlist:**
- Syntax-highlighted code → a `class` attribute allowlisted only on `code`/`pre`, scoped to a fixed set of language names.
- Embeds (video, tweets, etc.) → a specific component you write (`<YouTubeEmbed id="...">`), not a general-purpose `<iframe>`.
- Callouts/warning boxes → another specific component, not a generic styled `<div>`.

Each addition is small, deliberate, and independently reviewable — the base allowlist itself should rarely need to grow past the v1 set.

**The LLM as a design-system-aware author, not just a prose generator — shipped for the first vocabulary (syntax-highlighting), extensible from here.** Markdown's whole design point is minimizing symbols for a *human* typing by hand — that constraint doesn't bind an LLM at all, so choosing HTML here isn't the "unsafe, harder path" version of Markdown, it's what makes this actually possible. Two pieces, both done:
1. `class` is allowed, but only on `code`/`pre`, and only from an enumerated set of known values (`ALLOWED_CODE_LANGUAGE_CLASSES`, `lib/sanitize.ts`) — never a free-form `class` attribute, which would let the model emit classes that don't exist or do nothing. DOMPurify's `ALLOWED_ATTR` only gates attribute *names*; a `uponSanitizeAttribute` hook is what actually restricts the *value* per-tag (worth noting for future extensions: the hook alone isn't enough — the attribute name still needs to be in `ALLOWED_ATTR` too, or DOMPurify strips it before the hook gets a say).
2. That vocabulary is surfaced to the calling LLM via a real MCP resource (`carapace://style-guide`, `mcp-server/resources.ts`) — tags, attributes, allowed classes, and what's rejected, as JSON — so the model can read the grammar before writing, not after being rejected by it.

**Second example shipped the same evening: callouts.** `class` on `blockquote`, from its own enumerated list (`ALLOWED_CALLOUT_CLASSES`: `callout-info`/`callout-warning`/`callout-danger`/`callout-success`), styled distinctly in `app/blog/[slug]/post.css` (colored left border + tinted background per type, light/dark variants via the same `:root` custom-property pattern as the rest of the theme). Cross-tag contamination is rejected — a code-language class on a blockquote (or vice versa) is stripped, not silently accepted — verified directly. The style-guide resource lists both vocabularies.

Next growth step when there's an actual need: embeds (`<YouTubeEmbed id="...">`-style, a real component rather than a raw `<iframe>`) — no enumerated-class trick covers this one, since it needs an actual React component and a way to express "which video" safely, not just a class name. Nothing started on it yet.

**Idea floated, not decided — keeping on the table for when embeds get built:** rather than the model just having to already know `<YouTubeEmbed id="...">`-shaped syntax exists, extend the discoverability `carapace://style-guide` already gives for classes into a real **component registry** — the model asks "what components are available" and gets back something like `{ video: { param: "youtubeId" } }`, the same way it currently reads allowed classes before writing. Exact wire syntax is unresolved (a reserved custom element the sanitizer specifically recognizes and swaps for the real React component at render time is one option, since arbitrary tags/attributes are exactly what the allowlist forbids) — not worth deciding until embeds are actually being built. Importantly, this keeps the human/code-repo vs. sanitized-content-data split from §5.2 intact either way: the component's *implementation* (the actual `<YouTubeEmbed>` React code) stays app-repo code, written and reviewed like any other code change, deployed through the normal app-repo path — only the *reference* to it ("use the video component with this id") lives in sanitized post content. Template/layout components that affect many posts at once (not just a single embed) are a related but separate, harder question — probably stays human/code-repo territory rather than something MCP writes directly, given the blast radius of one bad edit hitting every post, but worth a fresh look whenever this gets picked up rather than assuming the answer now.

### 5.3 Rendering & revalidation (a small vanilla static-site generator)

~~No custom static-site generator is needed — this is exactly what Next.js's ISR is for~~ **superseded (2026-07-16):** building one turned out simpler than keeping a framework around for what had become almost no framework work (§1). `site/build.ts` + `site/templates/` is the whole rendering layer now:

1. A pre-build step (`scripts/pull-content.mjs`, unchanged) pulls/updates the content repo into the app repo's `content/` directory.
2. `site/build.ts` reads content via `lib/posts.ts`, runs it through `site/templates/{home,post,notfound}.ts`, and writes static HTML directly to `dist/`, with the allowlist re-validated as content is read (§5.2) — no client JS to bundle, because there isn't any (§9 gotcha).
3. On `publish`, the MCP server's `revalidate` tool dispatches `.github/workflows/deploy.yml` via GitHub's Actions REST API, which rebuilds `dist/` and redeploys to GitHub Pages.
4. No image-optimization pipeline — `next/image` is gone along with Next.js; revisit if/when it's actually needed (§5.7).
5. `escapeHtml()` (`site/html.ts`) is the one safety net a hand-rolled template has to provide explicitly that JSX used to give for free — every interpolated string that isn't already-sanitized post content (titles, dates, tag text) goes through it; post HTML itself stays raw/unescaped, since `lib/sanitize.ts` already guarantees it's safe.

### 5.4 MCP server tools (proposed set)

**Transport: Streamable HTTP, not stdio.** stdio ties the server to a single local parent/child process pair with no network boundary — which also means no meaningful place to put auth. Streamable HTTP (MCP's current standard transport for networked servers) is what makes both "runs as a normal local dev server" (`node mcp-server/index.ts`, no different in spirit from `next dev`) and "deployable somewhere real later" (a small persistent Node process — the same "self-hosted Node server" pattern §6 already lists as a hosting option) true at once, without a rewrite to get from one to the other.

| Tool | Purpose |
|---|---|
| `list_posts` | List posts (with draft/published status) from the content repo, optionally filtered by branch |
| `read_post` | Read a post's content + frontmatter |
| `create_post` | Create a new content file (allowlist-validated), commit it to the content repo |
| `edit_post` | Update content/frontmatter of an existing post (allowlist-validated), commit the change |
| `delete_post` | Remove a post, commit the deletion |
| `create_branch` | Start (or resume) the draft branch for a post — see "Per-post draft locking" below |
| `abandon_draft` | Discard a post's draft branch without publishing, releasing the lock on it |
| `diff` | Show uncommitted or branch-vs-main changes in the content repo |
| `publish` | Merge a draft branch into main / open a PR on the content repo, then push |
| `revalidate` | Dispatch the GitHub Actions workflow that rebuilds `dist/` and redeploys to GitHub Pages |
| `preview` | Push a draft branch to the content repo — **local-only in v1**, no hosted preview URL yet, see below |
| `rollback` | Revert to a previous commit for a given file or the whole content repo |

Every write tool should **commit as it goes** — one MCP action = one git commit, so history stays meaningful and rollback stays granular. `publish` is the only tool that touches a remote/deploy — everything else can happen fully offline against the local content repo.

**Per-post draft locking, enforced by branch naming convention.** A post's draft branch is always named `draft/<slug>` — the same `<slug>` that names its `slug.html`/`slug.json` pair, so the lock is keyed off the post's existing identity rather than a separate ID scheme. `create_branch(slug)` checks whether `draft/<slug>` already exists (a live git branch, not a separate lock file or database row — state that can't drift out of sync with reality and survives an MCP server restart for free) and fails clearly (naming who holds it and since when, from the branch's last commit author/timestamp) rather than letting a second person start a competing draft on the same post. `publish` merges the branch into main and deletes it, releasing the lock; `abandon_draft` deletes it without merging, so a stale/abandoned draft doesn't permanently lock a post. Direct edits to a slug's `main` copy are blocked the same way while `draft/<slug>` exists, so the two paths (editing main directly vs. editing a draft branch) can't race each other either.

This is a **prevention-first** design, deliberately not an automatic-merge-resolution one: content is prose, and auto-merging two people's simultaneous edits to the same paragraph is far more likely to produce garbage than code is. If a genuine conflict ever does arise anyway (e.g. a branch and main both changed after the branch was cut), the affected tool call fails cleanly with git's own conflict state intact for a human (or the calling agent) to resolve manually using `diff`/`rollback` — no automatic resolution is attempted.

**Author attribution.** Content-op functions accept an optional author identity (name/email), sourced from whatever the auth layer (§5.6) resolves for the caller, and use it as the git commit author. This is what makes "who holds this draft" answerable from git history alone in a multi-user setup, rather than every commit being attributed to one generic bot identity. Falls back to a generic identity when no auth layer is configured (solo/local mode).

~~**`preview` is currently half-built — scoped, not yet wired.**~~ **Superseded (2026-07-16):** the three-piece Vercel-preview plan below is moot now that hosting is GitHub Pages, not Vercel (§6). `preview(slug)` still just pushes `draft/<collection>/<slug>` to the content repo; viewing it means checking out that branch locally and running `pnpm build`/`pnpm dev` against it — **local-only, deliberately, for v1.** This isn't a regression versus what was actually shipped (the Vercel plan below was never wired up either), just a formal decision to stop planning against it.

**A real future item, not abandoned — hosted preview URLs.** A GitHub Actions workflow that builds a draft branch into a `preview/<slug>/` subpath alongside the production build on GitHub Pages, giving a real shareable URL, with `noindex` on the path and cleanup tied to `abandon_draft`/`publish`. Scoped out of the initial pivot deliberately — it's a second build path with real design questions (cleanup timing, multiple concurrent drafts, indexing) that deserve their own planning pass, not designed here yet.

~~Three pieces, none started yet:~~ *(Superseded Vercel-specific plan, kept for history — not the current design.)*
1. ~~**`pull-content.mjs` branch-matching**: read `VERCEL_GIT_COMMIT_REF` (Vercel sets this during every build); if a branch of that same name exists in the content repo too, pull that instead of main. Falls back to the default branch otherwise — this is the only piece with zero new credentials needed.~~
2. ~~**App-repo preview-branch push**: pushing a branch to the *content* repo alone doesn't trigger anything, since Vercel builds are triggered by pushes to the *app* repo's branches. `preview()` needs to also push a matching-named branch on the app repo itself (new territory for content-ops.ts, which is currently scoped only to the content repo — likely belongs in a new module, not bolted onto content-ops.ts). Pushing a branch pointing at the same commit as main, under a brand-new name, should still trigger Vercel's git integration to build it (a new ref-push is still a push event) — worth confirming empirically rather than assuming.~~
3. ~~**Getting the real URL back**: needs the Vercel API rather than guessing Vercel's alias pattern (not confident enough in that pattern to hand back a link that might be wrong) — `GET /v6/deployments?projectId=...&gitBranch=...`, needs a Vercel API token (new credential) plus the project ID (already known: `prj_PsL7e881vxyOeuRJsTIrgI0HN94e`, visible in the Deploy Hook URL). If the project has Deployment Protection enabled, also generate a **Shareable Link** (`?_vercel_share=<token>`, via Vercel's share-link API, distinct from the separate `VERCEL_AUTOMATION_BYPASS_SECRET`/`x-vercel-protection-bypass` mechanism which is meant for machine/CI access rather than handing a human a clickable link) so the returned URL actually opens for whoever gets it, not just an auth wall. Whether protection is even on for this project isn't confirmed yet — check before assuming this sub-piece is needed.~~

**Idea floated, not decided (2026-07-17) — the same per-branch-preview mechanism should extend across all of §5.8's tiers, not just content.** Once a hosted-preview mechanism exists (now: the GitHub Pages `preview/<slug>/` item above, not the superseded Vercel plan), "every branch gets its own preview" is naturally general: a content draft branch previews a post change, a future Style/tokens draft branch would preview a color/spacing change, and an Execution/component branch (§5.8's `PUBLISH_MODE=pr` app-repo flow) would preview a component change — all through whatever the eventual mechanism is, just triggered from different repos/tiers. This is the concrete answer to "how do I test a Content edit vs. a Style edit before it's live": both get a real, isolated preview, not a shared/ambiguous one. No new infrastructure implied beyond building the GitHub Pages preview item and, later, pointing the Style tier's draft branches at the same flow.

### 5.5 Git as the versioning/collaboration layer, and enforcing MCP as sole writer

- **Solo mode:** commits go straight to main of the content repo, or to short-lived branches if a review step is wanted even solo. Rollback = `git revert`. ~~Preview a draft = push the branch (if a remote exists), let Vercel's git integration on the *app* repo pick up the pulled-in change and build a preview.~~ **Superseded (2026-07-16):** preview a draft = push the branch (if a remote exists); v1 has no automatic hosted preview — check it out locally and build against it (§5.4).
- **Team mode:** `publish` opens a PR on the content repo instead of merging directly; GitHub Actions (or equivalent) runs the allowlist check plus any other scan on the diff before merge; a webhook triggers the app repo's Vercel Deploy Hook once merged.
- **`publish` mode is a config switch (`PUBLISH_MODE=direct` | `pr`), not two separate code paths built later** — solo and team mode are the same tool, different behavior, decided at deploy time. Defaults to `direct` since `pr` mode isn't functional until the Phase 5 CI/allowlist-scan piece exists to gate the PR, but the switch means turning on team mode later is config, not a rewrite.
- **Enforcing MCP as the only writer** is done at the repo-permissions level, not just by convention — this is what makes it a real guarantee rather than a house rule:
  - *Local content repo:* run the MCP server under a dedicated service account that owns the repo, with file permissions denying write access to any other local user/account.
  - *Remote content repo (GitHub):* branch protection on `main` requiring PRs and passing status checks, with push access restricted to a single scoped bot token/deploy key that only the MCP server holds — no human token has push access at all.
- This access control handles "who is allowed to write here." It's a **separate concern** from the allowlist in §5.2, which handles "is this specific content safe to render regardless of who wrote it" — both are needed; neither substitutes for the other.
- **Soft enforcement now, hard enforcement is on the roadmap (Phase 5), not abandoned.** GitHub branch protection restricts push access by *identity* (a user account or a GitHub App installation), not by which credential authenticated — so a personal fine-grained PAT, however scoped, is still Mike's own identity and can't actually exclude Mike's own account from pushing. Real enforcement needs a separate bot identity. v1 ships **soft enforcement**: the MCP server pushes using its own scoped token (mirroring the read-only Vercel-build token pattern) and every commit carries author attribution (§5.4), so git history alone shows what went through MCP vs. direct — sufficient while there's a single human operator and nothing real to enforce against yet. **Phase 5 roadmap item:** a generic (reusable across any Carapace deployment) GitHub App integration — JWT signing + installation-token refresh — paired with GitHub's **app-manifest flow** so each adopter registers *their own* App for *their own* content repo in essentially one click, with GitHub generating their credentials directly. Explicitly *not* a single shared App owned by one person: that would either require distributing that person's private key to every adopter (a real security hole) or that person running a permanent multi-tenant token-vending service on everyone else's behalf — neither fits "one-click install." Build the generic auth-flow code once; every deployment (including this one) mints its own App instance.

**Concurrency: the MCP server as a single-writer queue.** Git's working directory isn't safe for simultaneous writes — two overlapping `git commit`s (even from the same author firing tool calls in quick succession) throw index-lock errors. Since MCP is already the sole writer (above), it's the natural place to solve this too, rather than treating it as a separate problem:

- **In-process queue (v1, sufficient for solo/local use):** if the MCP server runs as a single long-lived process, a simple in-memory mutex/queue around git operations is enough — every write tool call waits its turn, so nothing overlaps. Genuinely a few lines, no extra infrastructure.
- **Branch-per-operation as a natural extension of the same idea:** since `create_branch` is already a tool, a write can spin up its own short-lived branch, do its work in isolation, and only contend for the merge-to-main step (a much smaller window than the whole edit) — reducing how often anything actually has to wait.
- **External coordinator (only if needed later):** the in-memory queue only works because it assumes one process. If the MCP server is ever deployed as multiple serverless instances (e.g. running on Vercel Functions rather than a single persistent process), in-memory state doesn't survive between invocations or get shared across instances — that's when an external lock (Redis, Vercel KV, or even a simple "lock" row in a lightweight store) becomes necessary, since something outside any single instance needs to hold the queue. Worth deferring until it's actually needed — a solo/local setup is very unlikely to ever hit this.

### 5.6 Auth

- **Content-write auth**: gates who can invoke the MCP server's write tools. If a GitHub remote is used for the content repo, this can be sourced directly from GitHub collaborator roles — no separate RBAC system to build.
- **Site-visitor auth**: not needed for a public blog. If a future need arises (private posts, members-only content), Clerk (or similar) can sit in front of specific routes without affecting the write path at all — it's a Next.js middleware concern, fully decoupled from the MCP/content layer.
- No auth vendor is required to get a working v1 — both of the above are additive.
- **MCP server auth is a single pluggable extension point, not a vendor choice made now**: one `verifyAuth(request) → { userId, name, email } | null` function, wired in as HTTP middleware ahead of every tool call. v1 defaults it to a permissive pass-through (solo/local use, no vendor needed). Dropping in Clerk, NextAuth, BetterAuth, or anything else later means replacing that one function's implementation — deliberately not decided now, since the right choice depends on who's actually deploying it, not on anything this spec can know in advance. The resolved identity is what feeds the author-attribution behavior in §5.4. (Future idea, not decided — see §5.8: this same return shape could grow a `role` field, e.g. Writer vs. Designer, used to filter which tools a session sees.)
- **Hard rule while `verifyAuth` is still the permissive pass-through default: don't expose the MCP server beyond localhost/a private network.** The pass-through means anyone who can reach the server's HTTP endpoint can call every write tool, unauthenticated — a reasonable v1 default specifically *because* it's assumed to be localhost-only (host-header validation, §5.4, guards DNS rebinding, not this). Streamable HTTP being a real network transport rather than stdio makes this a live risk the moment the server is reachable from anywhere else, not a theoretical one — wire in a real `verifyAuth` implementation first if that ever changes.

### 5.7 Assets

~~`next/image` + a `public/` folder covers v1 — no separate asset service needed to get real image optimization.~~ **Shipped (2026-07-16), superseding the above:** post images are committed to the content repo (`content/<collection>/<slug>/<filename>`, co-located per-post) via a new `upload_image` MCP tool / `pnpm content upload-image` CLI command, both backed by `lib/content-ops.ts::addImage`. Images are decoded, validated (extension must match the actual decoded format — rejects non-image or mismatched bytes outright), EXIF/GPS-stripped, and orientation-normalized through `sharp` before ever touching disk. `addImage` requires the target post to already exist (guarantees no orphaned image-only slug directories) and respects the same per-post draft-branch lock (`assertSlugEditable`) as `edit_post`; `deletePost` now removes a post's entire directory — files and images — in one `git rm -r`. Bounded growth by construction, not just convention: re-uploading a filename overwrites in place rather than accumulating historical iterations.

At build time, `site/images.ts::processPostImages()` (called from `site/build.ts` before `renderPost()`) finds every locally-hosted `<img>` in a post's sanitized HTML and rewrites it into a `<picture>` with AVIF → WebP → original-format (mozjpeg-encoded JPEG, or PNG) fallback tiers, at widths derived from the real CSS content width (`--content-width: 42rem` = 672px), with intrinsic `width`/`height` (prevents layout shift) and `loading="lazy"`/`decoding="async"`. An `<img>` referencing an external/hotlinked URL is left completely untouched — the sanitizer already permits `https://` image sources independently of this feature, and this pipeline only ever touches images that live in the content repo. A local, content-hash-keyed cache (`.image-cache/`, gitignored) speeds up the dev rebuild loop; it does **not** persist across GitHub Actions runs (fresh checkout every time) — every CI build re-encodes every image from scratch, an accepted v1 cost, not a bug.

**Explored and deliberately rejected for this pass:** an external asset host (Cloudinary named specifically — genuinely better at both storage-growth and true request-time-adaptive serving than a build-time pipeline can be, since GitHub Pages itself has zero request-time compute of any kind) and Git LFS (GitHub's free LFS bandwidth quota, 1GB/*month*, doesn't fit this repo's fresh-clone-every-CI-build pattern; also requires a local `git-lfs` install, cutting against the project's "no CLI installs" adopter-friction stance — note plain git storage, used here, has no such bandwidth quota, only a slower-growing repo size over time). Mike's call: no new vendor/credential for this, push build-time optimization as hard as it goes instead. The `uploadAsset(file) → url` pluggable-adapter framing below is **not abandoned** — it remains a valid future swap (Cloudinary, S3, or splitting images into a dedicated repo are all still available later) if git-storage's growth or the lack of true request-time adaptivity ever becomes a real problem; nothing in this design forecloses it.

### 5.8 A possible future tier, not decided: split by Content / Style / Execution, not by atomic-design layer

Prompted by exploring whether templates/components could ever be MCP-editable too (see the embeds/component-registry idea in §5.2). The tempting shape was one repo + one MCP server per atomic-design level (pages, templates, components, atoms, molecules — each its own tier with its own rules). The better axis that fell out of talking it through is the same three-way split the web itself already draws:

- **HTML = Content.** Already built (§5.2) — sanitized, inert data, safe to let MCP write directly because it can never execute. No change from today's design.
- **CSS = Style.** Not built, but plausible as a second **direct-write, data-shaped** MCP layer — design tokens (colors, spacing, type scale) expressed as data (a `tokens.json`-style file generating the existing `:root` CSS custom properties, see `app/globals.css`) rather than as code, following the same content-type pattern as §7 item 24 (a new collection, its own allowlist). Caveat surfaced in discussion: CSS isn't fully inert the way plain content is — `url()`, `@import`, selector-based tricks — so a tokens layer would still need its own scoped allowlist (validated color/length syntax only, no arbitrary values), the same philosophy as the HTML allowlist, just a narrower one. Not a free pass merely because it's "only styling."
  - **Light/dark mode is a first-class concern for this tier, not an afterthought — and the foundation already exists.** `app/globals.css` already defines color as `:root` custom properties (`--color-bg`, `--color-text`, `--color-accent`, `--callout-*`) with a `@media (prefers-color-scheme: dark)` override block, and every stylesheet since (`home.css`, `post.css`, `header.css`) references the variables rather than hardcoding colors — zero extra dependency, zero JS, it's just CSS doing what CSS already does. The ask (2026-07-17) is to keep planning *with* this in mind going forward rather than bolting it on later, without adding bloat to get there — e.g. if/when the tokens-as-data tier above gets built, light/dark should fall out of it directly (a token's value naturally varies per color-scheme) rather than needing a separate theming system layered on top.
- **JS = Execution.** Components, templates, pages — real code, real blast radius, the genuinely dangerous tier. Stays **human/code-repo territory**, not direct-write, matching the existing conclusion in §5.2's embeds note. The plausible way for an agent to still participate here isn't a separate repo+MCP-server-per-layer — it's the *same* mechanism §5.5 already designs for content (`PUBLISH_MODE=pr` + a Vercel preview link) turned on for the app repo too: an agent proposes a branch with a live preview, a human reviews and merges. No new infrastructure, just the existing PR-gate dial applied to a second repo.

**Naming the three tiers as roles: Writer/Content Editor, Designer, Engineer.** Writer maps to the Content tier, Designer to the Style tier — both are data, both plausibly get their own MCP tool sets. Engineer is *not* a third symmetrical MCP role, though — it's the human review gate the other two operate underneath (§5.5's `PUBLISH_MODE=pr` + preview, just given a name), since its tier is real code. Concretely: Engineer doesn't get MCP tools so much as get to define, once per component, a **theming contract** — the safe customization surface (CSS custom properties/tokens, className hooks, named content slots) a component exposes. That single review is what makes everything downstream safe to automate: Designer is scoped to modify values *within* that contract via the tokens-as-data tier, never the component's code itself, so no per-change review is needed after the contract exists — the same "small, deliberate, independently reviewable" move §5.2 already uses for growing the HTML allowlist. (`'use client'` is a useful mechanical backstop here, not the actual enforcement — a CI check could reject any Designer-authored PR touching a file that contains it — but the real safety comes from Designer's MCP tools never having write access to `.tsx` at all, same as the content/app repo split today.)

**Role-gated tool exposure — extends the existing `verifyAuth` seam (§5.6), doesn't replace it.** `verifyAuth(request)` already resolves an identity (`{ userId, name, email }`) that feeds author attribution; it could plausibly also resolve a `role` (Writer/Designer/whatever it ends up named), and the MCP server would filter which tools and resources it *advertises* to a session based on that role — a Writer's connector only ever sees content tools, a Designer's only ever sees the tokens/style tools. Not decided, no new subsystem — this is the same pluggable extension point §5.6 already designed for swapping in Clerk/NextAuth/etc., just with a richer return shape.

**A shared component/template registry, readable by every role, writable by none of them directly.** Extends the component-discovery idea already noted in §5.2 (the `carapace://style-guide`-style resource, generalized beyond just classes) with one addition: it's not just Designer's discovery mechanism, it's **read-only context surfaced to Writer too**. A Writer/Content Editor session can't touch a component's code or styling, but it can introspect the registry to know a video-embed component exists ("pass a YouTube id") or a form component exists, and write content that references/composes them — without ever needing write access to either. What the registry actually encodes, per component, is exactly the theming contract Engineer approved above: its safe parameters, its allowed slots, which tokens it responds to. One artifact, three consumers — Engineer produces it (via code review), Designer edits within it (via the style-data tier), Writer reads it (to know what's composable while authoring content).

**Shape explicitly rejected:** one repo + one MCP server per atomic-design level. Every additional repo/server is another GitHub App install, another deploy hook, another set of env vars — directly in tension with the "close to one-click install" mandate (§1, §2a). Three tiers driven by actual risk profile (data that can't execute vs. constrained style data vs. real code) beats five tiers driven by design-system granularity, which don't actually differ in risk from each other. Worth prototyping when this gets picked up, starting with the tokens-as-data tier since it's the most self-contained — nothing here is scheduled yet.

## 6. Hosting & domains

~~Next.js runs on several hosts; the content/MCP layer is identical regardless of which is chosen.~~ **Superseded (2026-07-16):** the site is now static HTML/CSS with no framework (§5.3), so it runs on *any* static host — the content/MCP layer is still identical regardless of which is chosen, just a wider set of options now that nothing here is Next.js-specific.

| Option | Cost | Setup | Notes |
|---|---|---|---|
| **GitHub Pages** | Free | `.github/workflows/deploy.yml` (already in this repo), enable Pages in repo settings | **Recommended default.** Keeps code, CI, and hosting all inside GitHub — no separate vendor account. Custom domain via `CNAME` + DNS, automatic HTTPS. No native per-branch preview deployments (§5.4). Without a custom domain, Pages serves a project repo at `/<repo>/`, not root — `site/build.ts` reads a `BASE_PATH` env var for this, computed automatically by the workflow (empty when `CUSTOM_DOMAIN` is set, `/<repo-name>` otherwise). |
| Cloudflare Pages / Netlify | Free, generous limits | Connect repo, point build command at `pnpm build`, publish dir `dist/` | Both work with zero code changes — the build only ever produces a `dist/` folder now, no host-specific integration needed. |
| Self-hosted (any static file server) | ~$5/mo (VPS) or free (object storage) | `pnpm build`, serve `dist/` behind Caddy/nginx or S3+CloudFront | Full control, no vendor limits, more to maintain yourself. |

**Domains** work the same regardless of host: buy from any registrar, point DNS —
- GitHub Pages → a `CNAME` file in `dist/`, written automatically by `site/build.ts` if `CUSTOM_DOMAIN` is set, plus DNS (`A`/`AAAA` records to GitHub's IPs for an apex domain, or a `CNAME` record to `<user>.github.io` for a subdomain)
- Cloudflare Pages/Netlify → CNAME to the platform's provided hostname (both walk you through this in-dashboard)
- Self-hosted → A record to the server IP, Caddy handles TLS automatically

**On "always-on":** this is the deciding factor versus the earlier local-machine + tunnel idea — GitHub Pages (or any of the alternatives above) means the site stays up regardless of whether the author's own machine is on, since the built output is served from the platform's infrastructure, not a device you personally keep powered.

## 7. Suggested build order (phased)

**Current near-term priority (set 2026-07-17), ahead of the phased list below:** get a templatized `create-carapace` scaffold to a state that can be `npm publish`ed — goal 1 is specifically to **lock down the `carapace` package name on npm**, not to ship a finished templatization story. Once published, dogfood it by standing up Mike's own personal blog from that template, which is what actually exercises whether the template holds up outside this one repo. Explicitly **not** the same milestone as a production-ready v1.0.0 — hardening (Phase 5's hard sole-writer enforcement, real auth vendor, etc.) stays deferred until after the dogfooding round, not bundled into this push. This reprioritizes ahead of continuing further down Phase 5's feature list (tokens tier, role-gating, component registry, §5.8) — those stay exactly as documented, just not next.

**Update (2026-07-16): a larger pivot happened first, `create-carapace` resumes after it.** Before any `create-carapace` code was written, the rendering/hosting architecture itself changed — React/Next.js dropped for a vanilla TypeScript static-site generator (§5.3), hosting moved from Vercel to GitHub Pages (§6). Rationale: `create-carapace` hadn't produced any template-specific code yet at that point, so doing the pivot first means the CLI's template gets designed once against the final `site/` structure, instead of being built against the old `app/` structure and redone later. `create-carapace` remains the next priority now that this pivot has landed (`app/` removed, `site/` added, `.github/workflows/deploy.yml` added, `lib/content-ops.ts::revalidate()` rewritten for GitHub Actions dispatch, `lib/posts.ts`'s draft-visibility check simplified).

**Phase 1 — Core Next.js site, no MCP or content repo yet**
1. Define content storage shape (`content/blog/*.html` + metadata sidecar) and the v1 HTML allowlist (§5.2).
2. Set up content-reading functions (`getAllPosts`, `getPostBySlug`) — including running the allowlist check on read — and `app/blog/[slug]/page.tsx` using standard Next.js file-based routing + ISR.
3. Manually create a couple of posts directly in the app repo's `content/` folder, confirm the site builds and reads/sanitizes content correctly.
4. Deploy to Vercel, confirm the live site works end-to-end before adding any MCP or second repo.

**Phase 2 — Split out the content repo**
5. Create the separate, local-first content repo; move `content/` into it.
6. Write the pre-build pull step in the app repo (clone/pull the content repo into `content/` before `next build`).
7. Confirm the app repo still builds correctly reading from the pulled-in copy.

**Phase 3 — Git integration & sole-writer enforcement**
8. Wrap content operations (create/edit/delete) as functions that also run the allowlist check and commit to the content repo.
9. Set up MCP-as-sole-writer enforcement (§5.5): dedicated service account/file permissions locally; branch protection + scoped bot token if/when a remote is added.
10. Add branch-based drafting and rollback (`git revert`) support.

**Phase 4 — MCP server**
11. Stand up an MCP server (Streamable HTTP transport, §5.4) exposing the tools in §5.4 plus `abandon_draft`, backed by the functions from Phase 3, extended with per-slug draft locking (`draft/<slug>` branches) and author-attributed commits via the pluggable `verifyAuth` extension point (§5.6).
12. **Soft** sole-writer enforcement (§5.5): the MCP server pushes with its own scoped token (same pattern as the read-only Vercel-build token) and every commit is author-attributed, so git history shows what went through MCP vs. direct. Hard enforcement (branch protection actually excluding a human account) is deliberately deferred to Phase 5 — a personal token can't achieve that regardless, since GitHub restricts push by identity, not by credential.
13. Wire `revalidate` to Next.js on-demand revalidation / a Vercel Deploy Hook, triggered after `publish` pushes to the content repo. `publish` itself respects `PUBLISH_MODE` (§5.5): `direct` (push straight to main, the v1 default) or `pr` (open a PR — not functional until Phase 5's CI/allowlist-scan exists to gate it).
14. Test the full loop from an LLM/agent: "write a post about X" → allowlist check → commit → push (if remote configured) → rebuild triggered → live within moments.

**Phase 5 — Team & polish (pick based on interest)**
15. Add a GitHub remote to the content repo; PR-based publish + CI allowlist/security scan on the diff.
16. **Hard sole-writer enforcement**: a generic (reusable across any Carapace deployment) GitHub App integration — JWT signing + installation-token refresh — paired with GitHub's app-manifest flow so each adopter registers *their own* App for *their own* content repo in essentially one click. Not a single App shared across deployments (§5.5) — build the auth-flow code once, every deployment mints its own App instance. Branch protection on the content repo's main then genuinely excludes even the repo owner's personal account, since push access is scoped to the App installation.
17. Source write permissions from GitHub collaborator roles.
18. ~~Add Pagefind for static search; add a tags/related-posts index.~~ **Related-posts half shipped**: `getRelatedPosts(slug)` (`lib/posts.ts`) ranks by shared-tag count then recency, using the `tags` metadata that's existed since Phase 1 — no new dependency, rendered on the post page when any exist. Pagefind (actual full-text search) is still open — a genuinely separate piece (a new dependency, a search UI), not started.
19. Add purpose-built components for richer content (embeds, callouts — see §5.2) as the need arises, rather than widening the raw allowlist.
20. Add pluggable asset adapters (S3/Cloudinary/Vercel Blob) if `public/` + `next/image` stops being enough.
21. ~~The LLM-as-design-system-aware-author extension (§5.2): allowlisted `class` values + surfacing the component vocabulary to the calling model via a style-guide resource.~~ **Shipped** (§5.2) — syntax-highlighting classes + `carapace://style-guide` resource. Next step (open): purpose-built components (embeds, callouts) when there's an actual need.
22. CSS framework choice as a `create-carapace` scaffolding-time prompt (§2a) — Tailwind/other options alongside the plain-CSS default, decided once at project creation, not a runtime seam.
23. Targeted revalidation, additive alongside the existing full-rebuild `revalidate` tool (§8): `app/api/revalidate/route.ts` for per-path `revalidatePath`/`revalidateTag`, including Preview/staging support via Vercel-API preview-URL discovery. Both stay available side by side, chosen per call.
24. **Multiple content types** (authors, categories, etc.), not just `blog`. **Foundation shipped (2026-07-17):** `content-ops.ts`/`posts.ts` now take a trailing, optional `collection = 'blog'` parameter throughout (backed by a shared `lib/content-paths.ts::collectionDir(collection)`), so `content/authors/`, `content/categories/`, etc. can follow the same `slug.html`+`slug.json` pattern without reworking these files again. Draft-lock branch naming is now `draft/<collection>/<slug>` (was `draft/<slug>`), verified live. `mcp-server/tools.ts` and `scripts/content-cli.ts` both got a matching optional `collection` param/flag, defaulted to `'blog'` so every existing call site is unaffected. Relationships (e.g. "posts by this author") remain a read-time query concern already supported by the metadata fields (`tags` since Phase 1, an `author` field the same way) — no new infrastructure there. **Still open:** actually building a second collection (tokens, per §5.8, is the leading candidate) — deliberately not done yet, see the fixed-tool-count note below for why.
    - **Fixed tool-count constraint (design principle) — deliberately not applied yet, waiting for a second real collection.** The MCP tool *surface* (§5.4) must not grow per content type — a schema-introspection tool plus generic `create_entry`/`edit_entry`/`list_entries`/`delete_entry` tools parameterized by collection name, not a duplicated `create_author`/`create_category`/etc. per type. Rationale: Strapi's official MCP server generates a CRUD tool set per content type, which reaches ~180 tools on a production CMS with ~10 types — every added type taxes every future tool call (more context spent on definitions, more room to pick the wrong one). A custom Strapi MCP plugin built instead (introspect + one generic update tool) stays flat at ~18 tools regardless of type count. The 2026-07-17 refactor deliberately kept today's tool *names* unchanged (`create_post` etc., just with an added optional `collection` param) rather than renaming to generic `create_entry` now — with only "blog" as a real example, a generic schema would be guessed, not derived. Rename + add the introspection tool once a second real collection (e.g. tokens) exists and its schema is known.

## 8. Open questions to resolve while building

- ~~Exact metadata sidecar format (small JSON/YAML file per post vs. a leading structured comment/meta block) — finalize before wiring up content-reading functions so page components don't need reworking later.~~ **Resolved (Phase 1, shipped):** JSON sidecar, `slug.json` alongside `slug.html` — see the tool table in §5.4 and `lib/posts.ts`.
- ~~Content repo pull mechanism — plain clone/pull script (simpler) vs. git submodule (more "correct" git-native modeling, more ceremony). Recommend starting with the plain script.~~ **Resolved (Phase 2, shipped):** plain script, `scripts/pull-content.mjs`.
- ~~Revalidation granularity — `revalidatePath` per-post is likely sufficient; decide whether a "rebuild everything" fallback tool is worth keeping for peace of mind.~~ **Resolved (roadmap item, not this phase):** both capabilities available at once, chosen **per call**, not a deploy-time mode switch like `PUBLISH_MODE` — this is a different shape, since you genuinely want to pick "just this page" vs. "everything" call-by-call (e.g. a single edited post vs. a nav/layout change), not fix one behavior for the whole deployment. `revalidate` (full rebuild via Deploy Hook, v1, shipped) stays; a future `revalidate_path`-style tool (or a `path?` argument on `revalidate` — targeted `revalidatePath`/`revalidateTag` via a new `app/api/revalidate/route.ts`, gated by a shared-secret header) is additive alongside it, for either a draft/preview deployment or production. The genuinely hard part isn't the revalidation call — it's that Production has one fixed, known domain, but a Preview deployment gets a new URL every time, so targeting a *specific* Preview (staging) means first discovering its current URL for a given branch via the Vercel API (a Vercel API token, another credential) before calling that deployment's own revalidate route. Scope that discovery step as its own explicit task when this gets picked up, not an afterthought bundled into the API route itself.
- ~~Should `publish` require a confirmation step for a solo author, or is a straight push to main fine?~~ **Resolved (Phase 4 design):** no tool-level confirmation handshake — that's the calling agent's job (an LLM should already confirm before invoking something labeled `publish`), not server-side protocol complexity. `PUBLISH_MODE` (direct/pr, §5.5) is the actual solo-vs-team lever.
- Content repo auth for GitHub Actions builds (was: "for Vercel builds," superseded 2026-07-16 — the mechanism is unchanged, just the build environment) — a fine-grained GitHub PAT (read-only, single-repo scope) is the v1 mechanism, chosen for low setup friction on a private content repo. Deliberately revisit as a GitHub App + OAuth install flow once this gets templatized (Phase 5) — the PAT is a considered stopgap, not the final answer, since manual token creation doesn't fit the "single-click deploy" goal for other adopters.

## 9. Known trade-offs and likely gotchas

No architecture here is free — this section consolidates the trade-offs already made throughout the doc, plus the specific gotchas most likely to surface while building, so they're expected rather than surprising.

**Architectural trade-offs (accepted deliberately):**
- Git-as-DB buys versioning/rollback for free, but doesn't handle concurrent writes natively — mitigated by the MCP single-writer queue (§5.5), not eliminated.
- MCP-as-sole-writer gives a clean security boundary, but adds the queue/serialization problem above as a direct consequence.
- Two repos give clean, permission-level access control, but add a pull-step dependency the app repo must run on every build (§1, "Why two repos").
- ~~Vercel gives always-on hosting for free at hobby scale, but means the content repo can't stay *purely* local if you want the *live* site to reflect changes — it needs to be reachable from Vercel's build environment (see gotcha below).~~ **Superseded (2026-07-16):** GitHub Pages (via GitHub Actions, §6) gives always-on hosting for free, but the same constraint holds under a new name — the content repo can't stay *purely* local if you want the *live* site to reflect changes, since it needs to be reachable from the Actions build container (see gotcha below, now generalized past "Vercel" specifically). Local-only is still fully valid for drafting/previewing; it just isn't sufficient on its own for the deployed site.
- The HTML allowlist deliberately limits what content can express — richer needs are met by adding purpose-built components (§5.2), not by loosening the allowlist, which is a constraint by design, not an oversight.

**Concrete gotchas to expect while building, roughly in the order you'll hit them:**

1. **The content-repo pull step needs a reachable remote, which is in tension with "stays purely local."** The GitHub Actions build container is fresh and ephemeral each time — it can't see your laptop's filesystem, only what it can `git pull` from somewhere. The first time you want a real (not just local-preview) deploy to reflect a content change, the content repo will need *some* remote it can reach — even a private, zero-collaborator GitHub repo is enough. Local-only stays true for drafting; it doesn't stay true for the live site.
2. ~~**DOMPurify+jsdom needs the Node runtime, not Edge.** jsdom (which DOMPurify relies on server-side) needs Node APIs (like `fs`) that Next.js's Edge runtime deliberately strips out. If a content-reading/sanitizing route ever ends up on `export const runtime = 'edge'`, it'll fail in a way that doesn't obviously point back to "wrong runtime" — worth pinning content routes to the Node runtime explicitly rather than discovering this from a cryptic error.~~ **Moot (2026-07-16):** no longer applicable — there's no Next.js Edge runtime anymore. `site/build.ts` and the MCP server both just run as plain Node.
3. **Git index-lock errors from overlapping tool calls.** Two `git commit`s racing — even from the same MCP server handling two tool calls in quick succession — throw `Unable to create '.git/index.lock'` errors. This isn't a multi-user problem; it'll happen solo, just from an LLM agent firing calls fast. Solved by the single-writer queue in §5.5, but worth building that in from the start rather than retrofitting it after hitting the error.
4. ~~Open bug: `create_post`/`edit_post`/`delete_post` commit but never push, so direct writes silently never reach the deployed site.~~ **Fixed (2026-07-17):** each of the three now calls a `pushIfOnMain()` helper (`content-ops.ts`, next to `withPushAuth`) right after committing — pushes `main` to `origin` via the existing `withPushAuth` mechanism when the current branch is `main` and a remote exists, no-ops for draft-branch commits (which must stay local until `publish`) and for purely-local/no-remote setups. Push failures now propagate as real tool errors instead of a silent false-success, verified by temporarily pointing `origin` at a bogus URL and confirming `create_post` returns `isError: true`.

## 10. Success criteria for v1

**Met, verified live (Phase 1–4):**
- A working blog runnable via `git clone` (both repos) + `pnpm install && pnpm dev`, deployed to GitHub Pages via GitHub Actions. (Not yet a single fully-automated setup command for a *new* adopter — that's the Phase 5 templatization goal specifically, not this deployment's state.)
- Creating, editing, and publishing a post is fully achievable through MCP tool calls with no manual file editing or admin UI.
- All stored content passes the HTML allowlist, checked at both write time and render time.
- No API layer or CMS process exists between content and the live site — Next.js reads content directly.
- Site stays live and reachable at a custom domain regardless of whether the author's own machine is running.
- Free-tier hosting sufficient at hobby-blog scale, with a documented, re-architecture-free path to paid tiers if traffic grows.

**Not yet true — explicit Phase 5 deliverable, not a background assumption:**
- "MCP is verifiably the only writer to the content repo, enforced by repo/file permissions, not just convention." As of Phase 4 this is **soft enforcement only** (§5.5): the repo owner's own personal git credentials can still push directly to the content repo's main today, bypassing MCP entirely, and GitHub branch protection can't stop that yet — it restricts by identity, not by which credential authenticated, and a personal account's own PAT is still that same personal identity no matter how it's scoped. Real enforcement needs the Phase 5 GitHub App work (item 16). Don't treat this bullet as satisfied until that ships.
