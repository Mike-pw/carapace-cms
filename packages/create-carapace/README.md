# create-carapace

Scaffolds a new [Carapace](https://github.com/Mike-pw/carapace) site — a
git-native, MCP-driven blog with no headless CMS, no API layer, and no
admin UI.

```
npx create-carapace
```

Walks you through: generating your two repos (content + app) from
Carapace's own templates, creating and installing a GitHub App scoped to
just your content repo, cloning your app repo locally, and provisioning
everything it needs on Cloudflare (a KV namespace, an R2 bucket, secrets
for all four Workers, and your site's Pages project).

You'll need to authorize three things along the way — GitHub, Cloudflare,
and Cloudflare's own connection to GitHub — explained as they happen, not
all up front. You'll also need to paste in two things by hand: a classic
GitHub personal access token (`repo` scope — repo creation is an
account-level action no App or fine-grained token can do) and a scoped
Cloudflare API token (Pages:Read — for the scheduler's ongoing
deployment checks, a different credential than the account access you
authorize in your browser). Both are explained with exact instructions
when the CLI asks for them.

**Status**: every individual mechanism this CLI uses (repo generation,
the GitHub App manifest flow, `wrangler login`-based Cloudflare
provisioning, Pages project creation) has been live-verified separately
against a real GitHub/Cloudflare account. The orchestrator itself — this
package, running all of it in one sequence — hasn't been run start to
finish yet; that needs a human clicking through three real browser
authorizations, which is the next real step, not something scriptable
end to end.

## What each piece is

- `src/generate-repos.ts` — generates and wires together your two repos.
- `src/create-github-app.ts` — the App-manifest flow: create, install,
  capture credentials.
- `src/provision-cloudflare.ts` — `wrangler login`, then KV/R2/secrets/
  deploy/Pages, all scoped to exactly what your site needs.
- `bin.ts` — sequences all three with real prompts in between.

Each was ported from a standalone script in
[carapace](https://github.com/Mike-pw/carapace)'s own `scripts/`
directory, where it was built and proven first — nothing here is
speculative.
