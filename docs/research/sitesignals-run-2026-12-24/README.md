# The SiteSignals run: the first real site on the package (2026-12-24)

Mike built the website for SiteSignals, his MCP server for Google Search Console data, from the Deploy button on carapace-cms.com. It is step 13c of the plan. The site started on `@carapace-cms/astro` 0.1.2, from `starter/` on `main`.

Everything here comes from the agent that built the site, in answers Mike pasted into the planning session the same day. Its times for Mike's messages are to the minute. Its times for commits, pull requests and builds are to the second. Nothing here was measured by the agent writing this file, except where a row says so.

Not known to this file: the site's address and its repository. Mike has them.

## The times

| Span | From and to | Time |
| --- | --- | --- |
| Setup: first message to a live site | 12:54 to 13:00:04 | about 6 min |
| Build: Mike's "yes" to a preview the agent had looked at | 13:19:18 to 13:27:44 | 8 min 26 s |
| Table bug: Mike's screenshot to a fix on a preview | 13:31 to 13:33:14 | about 2 min |
| A content update: Mike's note to an open pull request | 13:36 to 13:41:15 | about 5 min |

- **The 19 minutes between setup and build** (13:00 to 13:19) held the push check, reading the plan and the copy, one question to Mike and the agent's summary. The agent can't split its time from Mike's reading time.
- **Inside the build**, the first commit landed at 4 min 55 s. The rest was two preview builds and one styling fix.
- **The plan asked for four other times** (the Deploy click to live, the first message to the first preview, the Merge click to live, adding the domain to live). The spans above are what the agent could measure. The time to go live on the domain is not recorded.

## How often Mike stepped in

| When | What |
| --- | --- |
| Before the build | 5 answers on 3 question cards (Cloudflare account, site name, public or private, GitHub account, what the site is for), and 1 "yes" to deploy |
| During the build | 0. One go-ahead, then nothing until the preview |
| To correct the agent | 1 bug, reported twice, with two screenshots of a table |
| To add scope | 3 times: contents lists, the content update, the logo |
| Merges | 3, all his, at 13:29:10, 13:41:32 and 13:43:13 |

## The numbers

| | |
| --- | --- |
| Pages | 7, about 8,000 words of page source. Most is one page, Capabilities: 21 tools in 23 tables |
| Commits | 6, across 3 pull requests, 1,597 lines added |
| Preview builds | 5, each 24 to 34 seconds, all passed |
| `npm run check` | 10 runs, 1 with errors: two pages "not in canonical form" |
| `npm run build` | 3 runs during the first build, none failed |
| Links | 84 links and anchors inside the site checked by the agent, none broken. 15 links to Google opened first |
| Files changed outside `content/`, `custom.css` and `SITE.md` | 0 in the first build. Later 2, `sitemap.xml` and `llms.txt` in `public/`, both because Mike asked |
| Failures of install, build, push or preview | 0 |

## What the checks caught

One thing. A hand-written table was not in canonical form on two pages. The fix line said "Run carapace format". The starter had no `format` script and never named the formatter, so the agent guessed `npx carapace format`, which worked first time.

Every other run of the check was clean. No unknown block, no missing field, no bad link.

## What went wrong

1. **A table ran past the page, and it went live.** The agent saw a wide table overflow and patched it in `custom.css`. That patch misbehaved, and it was merged at 13:29:10. Mike sent two screenshots. The fix was on a preview 2 minutes later, and was merged at 13:41:32. So a broken table was live for about 12 minutes. The first fault was Carapace's stylesheet. The second was the agent's patch for it.
2. **Nobody looked at a phone.** The agent opened the first preview at one width, 1076 px, in dark only, and never read the console. It saw all of Home and part of two other pages. At the end, the phone layout and the light colours were still unchecked.
3. **The check hook never ran.** The starter has a hook that runs the check after an Edit or Write in `content/`. The agent wrote every page with shell commands, so the hook had nothing to fire on. It ran the check itself.
4. **A band's first heading had a large gap above it**, which the agent also patched in `custom.css`.
5. **Mike's note to the agent didn't match the starter.** It named `HANDOFF.md` and `src/styles/site.css`, which are not there, and said fonts and icons go in `public/`, which `AGENTS.md` said to leave alone.
6. **The first step of one of its tools failed, not Carapace's.** Reading a GitHub issue by fetch was rate limited, and `gh` was refused in its session. It read the issue in Chrome.

## What it could not build

| Wanted | Did instead |
| --- | --- |
| Sitemap, canonical link, share image tag, structured data, `llms.txt` | Not built at first. Then a sitemap and `llms.txt` by hand in `public/` |
| A logo beside the name, and a footer with a link | The link went at the bottom of the home page |
| Two tabs on one page (hosted, own computer) | A section with its own heading |
| A small diagram | One bold line of text with arrows |
| The old home page's picture of a question, an answer and a chart | Left out |
| A page made from the tool list at build time | A one-off script outside the repository, and its output committed. It will drift from the code |

The layout file could have held the head tags, the logo and the footer. The agent found it and its slots, and left them alone, because the table in `AGENTS.md` put the file under "Everything else, Carapace's".

## What it liked

- `npm run check` gives the file, the line and the fix, in about two seconds.
- Thirteen blocks, each documented with its attributes, "so I never guessed one".
- The "whose file is it" table settled every question about what it could touch.
- Every colour is a named variable with a comment saying what it paints.
- The Deploy button gave a live site in about a minute, and the branch's preview address stayed the same across pushes.

## What it assumed

The agent listed every word on the site that did not come from Mike's copy: about 15 places, most of them a reworded line, a heading or a linking sentence, plus one whole page (a list of Google's own docs) and four colours. It opened none of the outside links except the 15 on that page. Its full list is in Mike's session with it.

## Where each finding went

| Finding | Where it went |
| --- | --- |
| Wide table past the page | Fixed in the package, 0.1.3 (#56). Measured before: 1021 px in a 704 px column |
| Gap above a band's first heading | Fixed in the package, 0.1.3 (#56). 85 px became 32 |
| The formatter was a surprise | `npm run format` in the starter, named in `AGENTS.md` and the build skill (#56) |
| A font file had no home | The site owns `src/assets/` (#56) |
| "The check builds the site" read as if `dist/` was refreshed | `AGENTS.md` says it builds in a temporary folder (#56) |
| No sitemap, canonical link or share tags | The build writes them, 0.1.4 (#58). The address is `"url"` in `content/site.json` |
| The layout file treated as off limits | The starter says it is the site's, with a guide (#59) |
| Nobody looked at a phone | Both skills have a "Look at it" step (#59) |
| Structured data, `llms.txt`, the share image | Step 13d, parts 2 and 3 |
| The check hook didn't run for shell edits | Open |
| Tabs, a diagram | Step 19 (behaviours) for tabs. No plan for a diagram |
| A page made from data at build time | Step 18 |
| An icon or a share image in `public/` | Open. The layout guide says a share image goes there, and the table still calls `public/` Carapace's |

## Beside the first test

The front door test of 2026-12-23 is in `docs/research/front-door-test-2026-12-23/`. The two runs differ in the site, the starter and the person, so the numbers sit side by side and are not a before and after.

| | First test (2026-12-23) | SiteSignals (2026-12-24) |
| --- | --- | --- |
| The site | A holiday party site with a quiz, filters and a planner | A marketing site, 7 pages, no script |
| Starter | The test starter, before the package | `starter/` on the package, 0.1.2 |
| Setup, to a live placeholder | About 5 minutes | About 6 minutes |
| Build, to a preview | About 17 minutes | 8 min 26 s |
| Question cards | 9 | 3 |
| Lines added | 2,325, about 1,490 of them outside `content/` | 1,597, across 3 pull requests |
| Starter-owned files changed | 3, plus `AGENTS.md` | 0 in the first build |

The first site needed widgets, which is where its time and its starter changes went. This one needed none. So the fairest reading is not that the build got twice as fast. It is that a content site now builds without touching anything of Carapace's, and what it lacks is what a search engine and a shared link read.
