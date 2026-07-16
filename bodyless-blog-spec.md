# Project: NoBody — a git-native, MCP-driven blog, no headless-CMS layer

## 1. Vision

A developer blog where:

- **Content lives in its own git repo, separate from the app.** Git is the database — versioning, history, and branching come for free. This repo can be purely local, with no remote at all, independent of how the site itself is hosted.
- **The CMS is an MCP server, and it is the only writer.** There is no admin UI, and critically, **no runtime API layer either.** All content operations (create post, edit, publish, revalidate, list drafts) are MCP tools, driven from whatever LLM/agent the author is using. MCP only ever sits in the *write* path, and write access to the content repo is enforced at the repo level so nothing else can push to it.
- **Content is stored as allowlisted HTML**, not Markdown. A small, explicit set of tags/attributes is permitted; everything else is rejected. The allowlist is enforced twice — once at MCP write time (so a mistake is caught immediately) and again at render time (so nothing that reaches the repo through any other path can slip through unsanitized).
- **The site is Next.js** — file-based routing, ISR, RSC, `next/image`, all the stuff you already know and like. The app repo pulls the content repo in as a build step and reads it directly at build/ISR time — there is no API call between the site and the "CMS," because there's no CMS server running at all.
- **Hosting starts on Vercel** (or any Next.js-compatible host) — free to start at small-blog scale, pay-as-you-grow with no re-architecture, and not locked to Vercel specifically since it's just Next.js underneath.

The pitch: *a headless-CMS alternative with no CMS server. Strapi-style tools give you a DB + API + Admin UI, all infra you run and maintain. Here, git replaces the DB, MCP tool calls replace the Admin UI, and there's no API layer at all — Next.js reads content straight from the repo at build time. A visitor's request never touches the "CMS" in any form, not even as a cached API call at build time. The only "app" is a conversation with an LLM in the write path; everything downstream is just Next.js doing what it already does well.*

### Why not the headless-CMS pattern (e.g. Strapi)?

A typical headless CMS is three pieces of infrastructure you run and maintain: a database, an API server, and an admin UI. This design keeps the idea (content managed separately from presentation) but removes two of the three pieces:

| Piece | Headless CMS (e.g. Strapi) | This project |
|---|---|---|
| Database | Postgres/Mongo, hosted & maintained | Git repo |
| Admin UI | Web panel | MCP tool calls from an LLM |
| API layer | REST/GraphQL server, called at build or request time | **None** — Next.js reads content files directly |

Only one genuinely new dependency is introduced versus the "bodyless" plain-HTML sketch: Next.js itself, plus a host that runs it (Vercel or equivalent). That's a deliberate trade — one well-understood framework and one deploy target, in exchange for ISR, RSC, `next/image`, file-based routing, and a real edge network, instead of hand-rolling all of that.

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
- **Framework/hosting → Next.js + Vercel.** Both are established, widely deployed, and have direct commercial incentive (Vercel's own business) to keep working well together — clears the bar easily.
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
                 │  Next.js code       │
                 │  + pulled content   │
                 └─────────┬───────────┘
                           │  git push → Vercel build
                           ▼
                 ┌─────────────────────┐
                 │  Vercel build       │
                 │  Next.js reads      │
                 │  content directly — │
                 │  allowlist re-      │
                 │  validated here too │
                 └─────────┬───────────┘
                           │
                           ▼
                    Visitor ← Next.js
              (edge network, ISR, RSC,
               ISR + revalidate on publish)
```

**MCP only ever sits in the write path**, and only ever writes to the content repo — never directly to the app repo. A visitor's request is served entirely by Next.js/Vercel and never touches the MCP server, a database, or any API layer — the thing normally called "the CMS" simply isn't running at request time.

## 5. Core components

### 5.1 Content model

- `content/blog/*.html` (in the **content repo**) holds posts; `app/blog/[slug]/page.tsx` (in the **app repo**) reads from the pulled-in copy — standard Next.js App Router file-based routing, unchanged from prior experience with the framework.
- Frontmatter-equivalent metadata is stored as a small JSON/YAML sidecar or a leading `<meta>`-style block per file (finalize exact shape in Phase 1 — see §8):
  ```
  title, date, draft, tags
  ```
- Content reading is a plain function (`getPostBySlug`, `getAllPosts`) that reads from the filesystem — no runtime DB or API, same pattern used by Contentlayer/Tina-style tools, just applied to allowlisted HTML instead of Markdown. `generateStaticParams` drives which slugs get built; `draft: true` posts are filtered out of production builds and only visible via preview.
- Drafts live either as `draft: true` metadata, on a non-main branch of the content repo, or both — same filtering logic handles either.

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

### 5.3 Rendering & revalidation (Next.js does the SSG work)

No custom static-site generator is needed — this is exactly what Next.js's ISR is for:

1. A pre-build step pulls/updates the content repo into the app repo's `content/` directory.
2. Pages are statically generated at build time from the pulled-in content, with the allowlist re-validated as content is read (§5.2).
3. On `publish`, the MCP server's `revalidate` tool calls Next.js's on-demand revalidation (either the `revalidatePath`/`revalidateTag` API if self-hosting, or a Vercel Deploy Hook) so the change goes live without a full manual rebuild.
4. `next/image` handles image optimization automatically — no separate asset pipeline needed for v1.
5. RSC keeps the client JS bundle minimal since content pages are server-rendered by default.

### 5.4 MCP server tools (proposed set)

| Tool | Purpose |
|---|---|
| `list_posts` | List posts (with draft/published status) from the content repo, optionally filtered by branch |
| `read_post` | Read a post's content + metadata |
| `create_post` | Create a new content file (allowlist-validated), commit it to the content repo |
| `edit_post` | Update content/metadata of an existing post (allowlist-validated), commit the change |
| `delete_post` | Remove a post, commit the deletion |
| `create_branch` | Start a draft branch for a new post or edit, in the content repo |
| `diff` | Show uncommitted or branch-vs-main changes in the content repo |
| `publish` | Merge a draft branch into main / open a PR on the content repo, then push |
| `revalidate` | Trigger Next.js on-demand revalidation (or a Vercel deploy hook) for the affected path(s) |
| `preview` | Push a draft branch and surface its Vercel preview URL (once the app repo's pre-build pulls it) |
| `rollback` | Revert to a previous commit for a given file or the whole content repo |

Every write tool should **commit as it goes** — one MCP action = one git commit, so history stays meaningful and rollback stays granular. `publish` is the only tool that touches a remote/deploy — everything else can happen fully offline against the local content repo.

### 5.5 Git as the versioning/collaboration layer, and enforcing MCP as sole writer

- **Solo mode:** commits go straight to main of the content repo, or to short-lived branches if a review step is wanted even solo. Rollback = `git revert`. Preview a draft = push the branch (if a remote exists), let Vercel's git integration on the *app* repo pick up the pulled-in change and build a preview.
- **Team mode:** `publish` opens a PR on the content repo instead of merging directly; GitHub Actions (or equivalent) runs the allowlist check plus any other scan on the diff before merge; a webhook triggers the app repo's Vercel Deploy Hook once merged.
- **Enforcing MCP as the only writer** is done at the repo-permissions level, not just by convention — this is what makes it a real guarantee rather than a house rule:
  - *Local content repo:* run the MCP server under a dedicated service account that owns the repo, with file permissions denying write access to any other local user/account.
  - *Remote content repo (GitHub):* branch protection on `main` requiring PRs and passing status checks, with push access restricted to a single scoped bot token/deploy key that only the MCP server holds — no human token has push access at all.
- This access control handles "who is allowed to write here." It's a **separate concern** from the allowlist in §5.2, which handles "is this specific content safe to render regardless of who wrote it" — both are needed; neither substitutes for the other.

**Concurrency: the MCP server as a single-writer queue.** Git's working directory isn't safe for simultaneous writes — two overlapping `git commit`s (even from the same author firing tool calls in quick succession) throw index-lock errors. Since MCP is already the sole writer (above), it's the natural place to solve this too, rather than treating it as a separate problem:

- **In-process queue (v1, sufficient for solo/local use):** if the MCP server runs as a single long-lived process, a simple in-memory mutex/queue around git operations is enough — every write tool call waits its turn, so nothing overlaps. Genuinely a few lines, no extra infrastructure.
- **Branch-per-operation as a natural extension of the same idea:** since `create_branch` is already a tool, a write can spin up its own short-lived branch, do its work in isolation, and only contend for the merge-to-main step (a much smaller window than the whole edit) — reducing how often anything actually has to wait.
- **External coordinator (only if needed later):** the in-memory queue only works because it assumes one process. If the MCP server is ever deployed as multiple serverless instances (e.g. running on Vercel Functions rather than a single persistent process), in-memory state doesn't survive between invocations or get shared across instances — that's when an external lock (Redis, Vercel KV, or even a simple "lock" row in a lightweight store) becomes necessary, since something outside any single instance needs to hold the queue. Worth deferring until it's actually needed — a solo/local setup is very unlikely to ever hit this.

### 5.6 Auth

- **Content-write auth**: gates who can invoke the MCP server's write tools. If a GitHub remote is used for the content repo, this can be sourced directly from GitHub collaborator roles — no separate RBAC system to build.
- **Site-visitor auth**: not needed for a public blog. If a future need arises (private posts, members-only content), Clerk (or similar) can sit in front of specific routes without affecting the write path at all — it's a Next.js middleware concern, fully decoupled from the MCP/content layer.
- No auth vendor is required to get a working v1 — both of the above are additive.

### 5.7 Assets

- `next/image` + a `public/` folder covers v1 — no separate asset service needed to get real image optimization.
- Pluggable adapter interface for later if wanted: `uploadAsset(file) → url`, with implementations for `public/`, S3, Cloudinary, or Vercel Blob — swappable via config, none required for v1.

## 6. Hosting & domains

Next.js runs on several hosts; the content/MCP layer is identical regardless of which is chosen.

| Option | Cost | Setup | Notes |
|---|---|---|---|
| **Vercel** | Free (Hobby) → paid (Pro) as traffic/usage grows | Connect the GitHub repo, zero config | **Recommended default.** Always-on, real edge network, automatic preview deployments per branch/PR, automatic TLS. Hobby tier is intended for personal/non-commercial use; Pro is a billing upgrade, not a re-architecture. |
| Cloudflare Pages | Free, generous limits | Connect repo, supports Next.js | Good fallback if ever moving off Vercel; same "just works" story. |
| Self-hosted Node server (VPS) | ~$5/mo | `next build && next start` behind Caddy for auto-TLS | Full control, no vendor limits, more to maintain yourself. |

**Domains** work the same regardless of host: buy from any registrar, point DNS —
- Vercel/Cloudflare Pages → CNAME to the platform's provided hostname (both walk you through this in-dashboard)
- Self-hosted VPS → A record to the VPS IP, Caddy handles TLS automatically

**On "always-on":** this is the deciding factor versus the earlier local-machine + tunnel idea — Vercel (or Cloudflare Pages) means the site stays up regardless of whether the author's own machine is on, since the built output is served from the platform's infrastructure, not a device you personally keep powered.

## 7. Suggested build order (phased)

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
11. Stand up an MCP server exposing the tools in §5.4, backed by the functions from Phase 3.
12. Wire `revalidate` to Next.js on-demand revalidation / a Vercel Deploy Hook, triggered after `publish` pushes to the content repo.
13. Test the full loop from an LLM/agent: "write a post about X" → allowlist check → commit → push (if remote configured) → rebuild triggered → live within moments.

**Phase 5 — Team & polish (pick based on interest)**
14. Add a GitHub remote to the content repo; PR-based publish + CI allowlist/security scan on the diff.
15. Source write permissions from GitHub collaborator roles.
16. Add Pagefind for static search; add a tags/related-posts index.
17. Add purpose-built components for richer content (embeds, callouts — see §5.2) as the need arises, rather than widening the raw allowlist.
18. Add pluggable asset adapters (S3/Cloudinary/Vercel Blob) if `public/` + `next/image` stops being enough.

## 8. Open questions to resolve while building

- Exact metadata sidecar format (small JSON/YAML file per post vs. a leading structured comment/meta block) — finalize before wiring up content-reading functions so page components don't need reworking later.
- Content repo pull mechanism — plain clone/pull script (simpler) vs. git submodule (more "correct" git-native modeling, more ceremony). Recommend starting with the plain script.
- Revalidation granularity — `revalidatePath` per-post is likely sufficient; decide whether a "rebuild everything" fallback tool is worth keeping for peace of mind.
- Should `publish` require a confirmation step for a solo author, or is a straight push to main fine? (Branch history is the safety net either way, so likely fine either way — pick based on preference.)
- Content repo auth for Vercel builds — a fine-grained GitHub PAT (read-only, single-repo scope) is the v1 mechanism, chosen for low setup friction on a private content repo. Deliberately revisit as a GitHub App + OAuth install flow once this gets templatized (Phase 5) — the PAT is a considered stopgap, not the final answer, since manual token creation doesn't fit the "single-click deploy" goal for other adopters.

## 9. Known trade-offs and likely gotchas

No architecture here is free — this section consolidates the trade-offs already made throughout the doc, plus the specific gotchas most likely to surface while building, so they're expected rather than surprising.

**Architectural trade-offs (accepted deliberately):**
- Git-as-DB buys versioning/rollback for free, but doesn't handle concurrent writes natively — mitigated by the MCP single-writer queue (§5.5), not eliminated.
- MCP-as-sole-writer gives a clean security boundary, but adds the queue/serialization problem above as a direct consequence.
- Two repos give clean, permission-level access control, but add a pull-step dependency the app repo must run on every build (§1, "Why two repos").
- Vercel gives always-on hosting for free at hobby scale, but means the content repo can't stay *purely* local if you want the *live* site to reflect changes — it needs to be reachable from Vercel's build environment (see gotcha below). Local-only is still fully valid for drafting/previewing; it just isn't sufficient on its own for the deployed site.
- The HTML allowlist deliberately limits what content can express — richer needs are met by adding purpose-built components (§5.2), not by loosening the allowlist, which is a constraint by design, not an oversight.

**Concrete gotchas to expect while building, roughly in the order you'll hit them:**

1. **The content-repo pull step needs a reachable remote, which is in tension with "stays purely local."** Vercel's build container is fresh and ephemeral each time — it can't see your laptop's filesystem, only what it can `git pull` from somewhere. The first time you want a real (not just local-preview) deploy to reflect a content change, the content repo will need *some* remote it can reach — even a private, zero-collaborator GitHub repo is enough. Local-only stays true for drafting; it doesn't stay true for the live site.
2. **DOMPurify+jsdom needs the Node runtime, not Edge.** jsdom (which DOMPurify relies on server-side) needs Node APIs (like `fs`) that Next.js's Edge runtime deliberately strips out. If a content-reading/sanitizing route ever ends up on `export const runtime = 'edge'`, it'll fail in a way that doesn't obviously point back to "wrong runtime" — worth pinning content routes to the Node runtime explicitly rather than discovering this from a cryptic error.
3. **Git index-lock errors from overlapping tool calls.** Two `git commit`s racing — even from the same MCP server handling two tool calls in quick succession — throw `Unable to create '.git/index.lock'` errors. This isn't a multi-user problem; it'll happen solo, just from an LLM agent firing calls fast. Solved by the single-writer queue in §5.5, but worth building that in from the start rather than retrofitting it after hitting the error.

## 10. Success criteria for v1

- A working blog runnable via `git clone` (both repos) + a single setup command, deployed to Vercel.
- Creating, editing, and publishing a post is fully achievable through MCP tool calls with no manual file editing or admin UI.
- MCP is verifiably the only writer to the content repo — enforced by repo/file permissions, not just convention.
- All stored content passes the HTML allowlist, checked at both write time and render time.
- No API layer or CMS process exists between content and the live site — Next.js reads content directly.
- Site stays live and reachable at a custom domain regardless of whether the author's own machine is running.
- Free-tier hosting sufficient at hobby-blog scale, with a documented, re-architecture-free path to paid tiers if traffic grows.
