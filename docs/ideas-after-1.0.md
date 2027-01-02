# Ideas for after 1.0

Brain dumps from Mike, kept so they aren't lost. None is a plan or a decision. Nothing here is built, and nothing here changes the path to 1.0 in `HANDOFF.md`.

## Moving an old site in

Recorded 2026-12-30, from Mike's talk with a fresh agent that had just reviewed 0.2.0-beta.14.

**The idea.** A person gives the address of a site they already have, on WordPress, Wix or Squarespace, and gets the same content and addresses as a Carapace site, with proof that nothing was lost.

**The name.** In this repo "migration" already means a change to a site's content when Carapace's format changes (`carapace upgrade`). Call this one "moving a site in", so the two never get mixed up.

**Why it is a good start for a person.**

- They start from a site they have. Nobody has to imagine the result or write the words.
- The words and the pictures exist already, which is the hardest part of a new site.
- The fear is one they can name: "will I lose my Google traffic?"
- Agencies and freelancers hold many old sites they would like to stop looking after.

**What would set it apart is the proof.** Copying a page is easy and gets easier. The report is the product:

> 42 old addresses: 39 matched, 3 redirected, 0 lost. Titles and descriptions kept. 118 pictures moved. 2 forms need you.

With a picture of each page before and after, and how fast each loads.

**What Carapace has today that this stands on.**

- `content/redirects.json`, and a check that fails a redirect that leads nowhere.
- `content/addresses.txt`, the list of every address the site has had, and a check that fails when one goes missing.
- A title and a description on every page, held by the check.
- Pictures resized and re-encoded at build.
- The built pages opened in a real browser by the check.

**What it would need.**

- A reader for the old site: its sitemap, each page's address, title, description, headings, words, pictures and links.
- The report above, as a command. It could run before anything is moved ("what would move, what wouldn't, what is at risk") and again after ("what moved").
- A guide for the agent that does the move, since turning a page's words into blocks is the agent's work.

**Where it gets hard.**

- **Design.** An exact copy fights the blocks. The promise is "same content and addresses, cleaner design".
- **What doesn't copy.** Forms, bookings, shops, logins, and anything a plugin did. List them before the move, never after.
- **Search.** The signals can be kept (addresses, redirects, titles, descriptions, headings). A ranking can never be promised.
- **Permission.** The person has to own the site, or this is a tool for cloning other people's. One way is a file or a DNS record only the owner could add.
- **"One click"** is a headline. The honest words are "one link, then a review".

**How to find out whether anyone wants it, cheapest first.**

1. The free report alone. Paste an address, see what would move and what is at risk. Useful with no Carapace site at all.
2. Three real WordPress brochure sites of 5 to 20 pages, moved by hand with an agent. One of Mike's own could be the first, since he can watch its Search Console afterwards.
3. Offer it to five agencies as a paid service before automating anything. Two who pay is a reason to go on.

**A line to try.** "Move your old WordPress site to one an AI can safely look after, with proof that nothing got lost."

## From the third fresh agent's review

- **Fixing a typo without an agent.** The clearest thing a CMS with an editing screen has and Carapace doesn't. GitHub's own editor already does it for a content file, and the check and the guard run on the result. A short guide for the owner may be all it needs.
- **A scheduled look at the live site.** Fetch the home page, `robots.txt` and the sitemap, compare the canonical address with the real one, try the outside links, and tell the owner in plain words. Everything now guards the moment of merging and nothing watches afterwards: a form key that ran out, a lapsed domain, a dead outside link. It is the third use of the comparison below.
- **What a check before merging can't see.** The site listed at both its `workers.dev` address and its own, previews being listed, and the `.md` copies with no canonical header of their own.
- **More in an article's data**: image, author and publisher. **A business type that isn't a real one**, checked against schema.org's list. **Dates that can't be**, such as `updated` before `date`. **A title too long for a search result.** **An end date on a notice.**
- **RSS**, first if Carapace is pitched for blogs. Then tag pages, linked translations and site-wide search.
- **The browser pass on changed pages only.** On 302 pages it took 37 seconds of a 42-second check.
- **Only the scripts a page uses in its policy.** Every page lists every script's hash now. Harmless, and loose.

## One comparison, three uses

`src/compare.ts` takes two built folders and says what visitors and search engines get differently: pages, titles, descriptions, `noindex`, `robots.txt`, the sitemap, redirects and style rules. It imports nothing from the rest of Carapace, only `node:fs` and `node:path`.

That one piece could serve three jobs.

- **The guard**, as now: main against a change.
- **Moving an old site in** (above): the old site saved as files against the new build.
- **Watching a live site**: last week's copy against today's.

**Until 1.0 it stays inside Carapace.** On a repository that isn't a Carapace site it can only report, not refuse, because nothing there says which files are content. A hosted service that fetches and compares live sites is a different product with its own costs.

**If it is ever pulled out,** the work is a way to save a live site as a folder of files. The comparison itself needs no change.

## From the fourth fresh agent's review

It built a made-up roller disco on beta.18 with photos, a quiz and a price calculator (2026-12-31). What it found wrong is fixed. These are the ideas left.

- **The day and the time in a formula.** "Open now" and "tonight" suit almost every local business, and the agent had to write a script for them. It needs a time zone in `content/site.json`, and a decision on what a visitor sees with scripts off, since the build can't know when the page is read.
- **Sites in more than one language.**

## Publishing without GitHub's screens

Recorded 2026-12-31, from the fourth fresh agent's report card ("hide GitHub from owners") and a talk with Mike. A suggestion, not a plan, and not part of 1.0.

**Where things stand.** Whoever uses Carapace has a coding agent, and a real site needs git and a real host, so those two are the least anyone can start with. Preview, publish and undo all exist already: a pull request's preview, a merge, a revert. Git is the store, so nothing like v1's server with its own database comes back. What is left is that Merge sits on a page built for developers.

**Three ways to close that.**

- **Content goes live with no click.** GitHub's auto-merge once the check and the guard pass. Nothing to build. Not recommended: nobody looked at the preview, and the checks can't tell whether new opening hours or a price are true. It gives up "an AI proposes, a person publishes".
- **A Publish button on a page of ours, with Undo beside it.** The owner opens one link, sees the preview and what changed, and presses Publish. This needs an app that can write to the repository, so it is a second app and not a bigger guard. The free guard stays read-only and stores nothing, and a break-in there still can't change a site. A likely paid feature.
- **Polish the hand-over.** The agent gives one link straight to the Merge button and a sentence on what it does. This is what 1.0 ships.

**A bigger version.** A hosted, hands-off product where the owner only talks to an agent and never sees a repository or a host. That is a new product, not a feature of this one.

**What an app with write access could take over** (Mike, 2027-01-01: "a lot more hands off"). Most of it is what the owner does by hand today, once: making the repository from the starter, switching on the rules that `carapace harden` switches on, connecting the host. After that: Publish and Undo, merging a dependency update whose checks pass, and putting the site back when a publish breaks it. None of it needs the app to write content. A pull request still comes from the owner's agent, and the app only merges one that passed the check and that a person pressed Publish on.

**What it costs.** The guard today can be wrong about a check and nothing more. An app that can write to every site that installed it is worth breaking into, so it is built and reviewed as a separate thing, with its own keys, on its own account. It stays off by default, and a site works the same without it. Whoever runs it holds more than "no personal details" allows for today, since a Publish button needs to know who pressed it.

**If it is tried before 1.0,** the first cut is a design and a trial on a test repository, not a release: which permissions, what a break-in could do with them, and whether one person who isn't a developer gets a site live faster with it than with the Merge link.

**Before building any of it.** Watch two or three people who aren't developers take a site from nothing to live, and design from what stops them. Read v1's spec first for what was learned about sign-in and install friction.

## Who made a change

Recorded 2027-01-01, from Mike. An agent works with the owner's own access, so on GitHub every branch, commit and pull request is the owner's. With one person and one agent that is fine. With several people, or several agents, nothing says which of them made a change.

What would help without a new service: the agent names itself in each commit (a `Co-Authored-By` line) and at the top of the pull request, and the statement the check writes could repeat it. A GitHub App or a machine account per agent would give a real identity, and is more than a small site needs. Not built, and a line in `AGENTS.md` costs words from the 5,000-token budget.

## Which pages matter most

The guard holds a change that can cost a live page its place in search results, and it treats every live page the same (step 8). It can't say "this is the page that brings the most visitors", because that number is in Search Console and not in the repository.

**The idea** (Mike, 2026-12-31): before a title or an address changes, look the page up and say what it earns, something like "this page gets the most clicks on the site".

- **Where it fits.** In the agent's hands, not in the guard. An agent with the owner's Search Console connected can look a page up before it proposes the change, and a guide can tell it to. The free guard stores nothing and reads nothing about a person, and a Search Console sign-in would break both.
- **What it could be later.** A Pro feature that keeps a short list of the site's top pages, and adds one line to "Needs your OK" for a change to one of them.
- **Until then.** The held change already says which pages lose a title or an address. The owner knows which of those matter.

## What to write about

Recorded 2026-12-30, from the same talk. Guesses about what people search for, not measured. To see what sticks.

**Who to write for.** People who built a site with an AI and are now stuck changing it, hosting it or trusting it. Agencies and freelancers who look after many small sites.

**Searches that may be worth a page.**

- how to let clients edit a website built with Claude Code
- CMS for a Claude Code website, CMS for a vibe coded site
- how to update a website I built with AI
- how to stop AI from breaking my website
- AGENTS.md for a website
- Astro CMS for AI agents
- manage multiple client websites with AI
- comparisons with the nearest tools

Skip "best AI website builder" and "free website builder". Big sites hold those.

**Kinds of page.**

- **Fix a problem.** You built a site with AI, now what. Why an AI changes things you didn't ask for. Contact forms that send. One page for each real error message people meet.
- **Experiments.** The same ten changes given to an AI on four tools, and what broke. Fifty changes later, does the site hold up. What an AI makes up when nothing stops it.
- **How-to.** Moving from WordPress, Wix or Squarespace without losing search traffic. Restyling a site from one file. Handing a site to a client. GitHub for people who don't code.
- **Opinion.** Does a small business still need a CMS. An AI proposes, a person publishes. When not to use Carapace.
- **Free tools.** The move report above. A check of any address before launch.
- **Showcase.** Example sites by trade, each with its prompt. One site restyled five ways.

**The first post, and the name** (from a fresh agent's review, 2026-12-31). "CMS" sets the wrong expectation when it is left unexplained, and works as a hook when the contradiction is said out loud: "The CMS with no dashboard, no database and no login", with how that works right beside it, so nobody goes looking for the admin screen. The origin story as the first post, something like "Why are we teaching AI to use a dashboard?": a real argument, people will disagree with it, and it is ours, so it is harder to copy than a list of builders. The one honest hole to answer in it: fixing a typo without an agent.

**Before writing any of it.** Add carapace-cms.com to Search Console, and look for the same questions where people ask them. A new search often shows no volume in a keyword tool.

## Shops and bookings through hosted checkout

Recorded 2027-01-02. Mike asked whether a "Carapace App" belongs on the roadmap, for products, a shop, sign-in and pages that change for each visitor. He agreed to this instead, as the thing to look at after 1.0.

**The idea.** A Carapace site stays static and sends the visitor to a service that holds the money and the calendar: a payment link, a hosted checkout, a booking page. The site shows the products, the prices and the times. The service takes the order.

**Why this and not an app.** The checks, the block registry and the levels all rest on a page being built once and read by anyone. A site with sign-in and a basket has none of that, so a Carapace App would be mostly a rebuild. The guard, the installer and the pull request workflow would carry over. The registry and the checks would not.

**What it would need.**

- A block for a product or a bookable thing, with its price and its link out, and the structured data for it.
- The services a link may go to, on the allow-list, the way embeds are today.
- A check that a price on the page is a number and a currency, and that the link out is one of the allowed services.
- A guide for the agent on what the owner has to set up with the service, since an agent never signs up for one.

**A Carapace App** stays an idea and not a plan. It would be looked at only if sites keep asking for what hosted checkout can't do.
