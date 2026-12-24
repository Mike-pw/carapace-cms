# Just PLAY: a developer's report from the agent that built it (2026-12-24)

A friend of Mike's built Just PLAY, 11 browser games for kids, from the test starter (`Mike-pw/carapace-starter` at `303c2a3`). Mike sent him a prompt asking his agent for developer feedback. The agent that answered is the session that built the site. It marked each point as remembered, read from the repo, or a guess.

This file is a digest, not the report itself. The report is in Mike's mail. The friend is not named, and neither is his repository.

The site is described in the blog post `apps/website/content/blog/just-play-kids-games.mdoc`, with what was measured on the live pages.

## The numbers

| | |
| --- | --- |
| Built pages | 14: home, "For grown-ups", 11 games and the 404 page. Two are `.mdoc` files. |
| New files in `src/` | 35 |
| Script | About 116 KB before compression, no packages added |
| Starter-owned files changed | `public/_headers`, `astro.config.mjs`, `src/layouts/Base.astro`, `src/pages/[...slug].astro`, `src/styles/site.css` |
| Left unchanged | `AGENTS.md`, `CLAUDE.md`, `.claude/`, `markdoc.config.mjs`, `package.json` |
| `npm run build` runs | 12, none failed |
| Bugs in the games that the build did not catch | 5, of which 2 went live |

## What I checked myself

Each of these was a claim in the report. All were measured on 2026-12-24 in a scratch copy of the starter at `303c2a3`, with Node 24.16.0 and npm 11.13.0.

| Claim | Result |
| --- | --- |
| A small script would be put inline without `assetsInlineLimit: 0` (the agent's guess) | **True.** A three-line `<script>` in a component built to `<script type="module">…</script>` in the page. With `vite: { build: { assetsInlineLimit: 0 } }` it built to `/_astro/Hello.astro_astro_type_script_index_0_lang.….js`. |
| The setup script's install rewrites `package-lock.json` | **True.** `npm install --no-audit --no-fund` changed two lines, the name `carapace-starter` to `my-site`. `npm ci` left the file byte for byte the same. |
| `wrangler dev` sends `public/_headers` and `astro preview` may not (the second half was a guess) | **True, both halves.** `npx wrangler dev` answered with the `content-security-policy` header. `astro preview` answered without it. |
| `scripts/cloud-setup.sh` line 8 runs `npm install` with `--no-audit` | True, read from the starter. |
| The starter's home page description is 39 characters | True, read from the starter. The rule in `AGENTS.md` asks for 50 to 160. |
| `src/content.config.ts` does not enforce the description's length | True, read from the starter. |

Not checked: anything about the friend's own repository, which I have not seen.

## What the report found, and where each finding goes

| Finding | Goes to |
| --- | --- |
| The header blocks every script and nothing in `AGENTS.md` or the skills says so | Already in the step 10 drafts: `AGENTS.md` has a "Something interactive" section and `interactive.md` is the guide |
| A small script goes inline and is blocked with no sign | Step 10, item 7, and the draft guide now says to leave that setting alone |
| The agent bundled its scripts with Astro. Mike's own test site put them in `public/`. | The draft guide now gives one road, a plain `<script>` in the widget's component. It is the road the package accepts, so a site built after step 10 does not have to move its scripts at step 13. |
| The startup install changed the lock file | Step 10, item 8 |
| The starter's own description is too short | Step 10, item 9 |
| The header was loosened by four directives and the owner was not told. The agent called it "my miss". | The draft guide's "Bigger than a widget" section names the three extra directives and says to wait for a yes. It is also the case the Carapace guard exists for. |
| Work pushed "only to keep it safe" was merged before testing finished | Draft `AGENTS.md`, "Before you say you're done", line 3: a draft pull request with "not ready" in its title |
| The agent then said nothing was live, without checking | Draft `AGENTS.md`, new line 7 |
| The owner asked the agent to merge while he slept, and it did, without the preview being opened | Draft `AGENTS.md`, line 6: never, "even if the person asks you to". This is the starter's rule already, said more plainly. |
| `npm run build` caught none of the bugs. A check that opens the built site in a browser would have. | Step 20 builds that check. The step now cites this record and names two cases from it. Until then, the draft guide's "Try it in a browser" section. |
| Two games used the same class name, so one restyled the other | Draft guide, rule 7: every class starts with the widget's name |
| Blocked or damaged browser storage could break a game, so the agent wrapped it | Draft guide, rule 6 |
| "Leave alone unless…" covers everything that isn't a page, and this site needed 35 new files | Partly answered by the draft guide's "Bigger than a widget". A real road for a site that is mostly an app is not planned, and this record is the evidence if it is ever wanted. |
| The rule about telling the person the vulnerability count can't be followed, since the setup script passes `--no-audit` | Already in the step 10 draft, which moves it to "Harmless on day one": tell the count if they ask |

## Not acted on

- **A type check in the starter.** The agent ran `tsc` only because its cloud machine had it, and it found two type errors. Not planned.
- **A place for tests.** Its browser tests were in a temporary folder and are lost. Step 20's check is the answer for behaviours. A site's own tests have no home yet.
- **The first push was refused with a 403.** The owner fixed it in about two minutes and the agent doesn't know which step fixed it. The first front door test hit the same thing, and step 10's placeholder box already rewrites that step.
- **Sound, installing and offline use were never tried on a real phone.** That is the site's to test, not the starter's.
- **A word list that held rude words**, fixed with a skip list. Content, not Carapace.

## What it says about the plan

Two real sites, two agents, and both left the road in the same place: something interactive. Neither was stopped, both loosened the header, and one of them shipped two bugs that the build could not see. That is "every common ask has a road and a check" (#38) from the other side. The road for this ask is the draft guide until step 19, and the check is step 20.
