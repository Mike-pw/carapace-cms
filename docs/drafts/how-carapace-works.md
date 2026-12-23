# How Carapace works, and how it got built

*Draft for Mike to rewrite. Every [TODO Mike] is a fact I couldn't find in the repo.*

AI can build a website in an afternoon. Left unchecked, it builds a bad one.

That isn't a hunch. AudioEye gave five AI coding tools the same brief, which was to build sites that meet the WCAG 2.2 AA accessibility standard. They built 15 sites and all 15 failed, with the same faults each time. Links had no description. Buttons and form fields had no labels. ([The study](https://krdo.com/stacker-ai/2026/10/14/study-ai-coding-tools-do-not-write-accessible-code/).) WebAIM's yearly survey found homepage accessibility got worse in 2026 for the first time in six years, and it puts part of the blame on AI-assisted coding ([VentureBeat](https://venturebeat.com/ai/we-asked-five-ai-tools-to-build-accessible-websites-all-15-sites-failed)).

I spent years as a marketing web developer. [TODO Mike: how many years, and how you want to describe the job.] Most of that job was checking things nobody else thought about. Does the page have one main heading? Does every image say what it shows? Does a shared link show a real preview? An agent doesn't forget those things out of malice. Nobody told it, and nothing stopped it.

Carapace is my attempt to make the stopping automatic.

## What Carapace is

The short version is on the first line of the spec. No server. No database. No admin. Just git, your agents, and guardrails.

Each part replaces something a normal CMS makes you run.

- **Git is the database.** Your pages are text files in a repository you own. History, drafts and undo come from git itself.
- **Agents are the editor.** There is no dashboard to log into. You ask an AI agent for a change in plain words.
- **Guardrails are the admin.** A set of checks runs on every change, and a change that fails doesn't go live.

What visitors get is plain HTML files on a CDN, which is a network of servers that hands out files. Nothing runs when someone loads a page, so there is no CMS process to patch or break into.

Carapace is built on Astro, an open-source tool that turns content files into a website and sends no JavaScript to the browser unless you ask for it. Carapace is one Astro integration plus a starter site. The whole setup is designed to be three lines.

```js
// astro.config.mjs
import { defineConfig } from 'astro/config';
import carapace from '@carapace-cms/astro';

export default defineConfig({ integrations: [carapace()] });
```

One honest note before going further. Version 2 is a skeleton today. The design is written down and parts of it have been tested by hand, but most of what follows is what Carapace is designed to do, not what you can install this week.

## How it works, following one change

Say you run a small clinic and you ask an agent to add a page with your opening hours.

**The agent reads the rules first.** The repository will carry a short reference of every block the site allows, and a set of skills, which are step-by-step instructions for common jobs. Both are generated from the same source the checks use, so the instructions can't drift from what is enforced.

**It writes content, not code.** Pages are written in Markdoc, a format from Stripe that adds a small set of tags to Markdown and can't run code. A page looks like this.

```
---
title: Opening hours
description: When the clinic is open, and how to book outside those times.
---

# Opening hours

{% callout type="info" %}
We close at noon on public holidays.
{% /callout %}
```

The design has 8 blocks (section, grid, stack, card, media, callout, icon, form) and 3 plain tags (figure, details, aside). An agent can use those and nothing else. It can't write raw HTML, a script or an inline style, because the format has no way to say them.

**A check runs every rule.** The command is called `check`. It is designed to report every problem at once, with the exact line and a line saying how to fix it. The agent fixes them and runs it again until it passes.

**You see it before it's live.** The agent pushes its work as a proposal, which GitHub calls a pull request. Your host builds a preview at its own address. A second, separate check is planned to run there too, so the agent that made the change isn't the only one grading it.

**You click Merge.** The site rebuilds as plain HTML with a strict Content Security Policy. That is a rule the browser enforces about what a page may load, and by default it allows no outside scripts at all.

## What makes it different

Content in git with agents as the interface is an idea a lot of people have reached at once. The closest project to mine is [AstroDeck](https://www.astrodeck.dev/), a kit for building an Astro site with an agent. I studied it before writing any v2 code. It is good, and its build-a-site workflow is further along than mine today.

Three things are different in Carapace.

1. **Content can't contain code.** In a template, every page is code, so every text edit is a code edit. In Carapace an agent working on content can only produce allowed blocks.
2. **Upgrades fix your content.** Carapace is a package you update, not a template you copy once. When a new version changes the content format, it is designed to ship a migration that rewrites your pages for you.
3. **The rules live where a change can't rewrite them.** The checks run from the main branch's copy of the rules. A change that switches off a check is still judged by the old rules.

It isn't for everyone. If you want to own every line and you like React and Tailwind, choose AstroDeck. If you want to click on the page and type, choose a visual editor such as TinaCMS or CloudCannon. Carapace has no visual editor. It also needs a GitHub account, a host account, and a paid AI plan for the agent.

## How it was built, version 1

Version 1 was a different animal. It was a static site generator I wrote by hand in TypeScript, with a server that let agents edit content through a protocol called MCP, a handful of Cloudflare Workers, and the content in its own repository. It reached version 1.25.0 on npm, and it still runs carapace-cms.com as I write this. [TODO Mike: when v1 started and how long it ran. The first commit in the repo is dated 2026-07-15.]

It taught me three things I kept.

**Leftover packages lie to your tools.** v1 started, briefly, as a Next.js app. Much later, deploys kept failing because Cloudflare detected the project as Next.js. The cause was 285 MB of orphaned Next.js packages still sitting in the install folder, referenced by nothing. A clean reinstall fixed it.

**A fixed vocabulary beats a loose filter.** v1's safety came from an allow-list of HTML. Every time someone needed something new, the answer that worked was a specific, named addition, never a wider filter. A callout was a quote with a class from a short list, not a free-form box. That idea became v2's blocks.

**Some bugs only show up in a real browser.** When I added search, it did nothing on the first deployed preview. The security policy was blocking it in two separate places, and the failure looked exactly like "no results". No test that fetched the page from a script could have caught it, because a script doesn't enforce the policy. Only a real browser does.

## How it was built, version 2

By the end of v1 I was maintaining a site generator. Every hour spent on asset hashing or image sizing was an hour not spent on the part nobody else had built. Astro had already fixed those edge cases, so v2 starts over on top of it and keeps only the ideas.

The design happened in an unusual order. It began as a long conversation with an AI that slowly turned into a spec. Then I built a tiny proof of concept by hand. Then I handed the spec to an agent in my editor, which set up the repository skeleton.

The honest part is what that process got wrong.

- **The spec said Astro 6.** Astro 7 had already shipped, and the Markdoc integration needed it. Reading a competitor's code is what caught it.
- **The first plan for the allow-list couldn't have worked.** It was going to be a plugin at a stage of the build that never sees Markdoc's output. It is now a check over the finished HTML.
- **Markdoc wraps every page in an `<article>` tag** that the layout didn't ask for.
- **Its errors pointed one line off and arrived one at a time.** That is why `check` is designed to report everything at once with the right line.
- **Two folders both named `pages` confused people**, so content now lives in one top-level `content/` folder.

None of these were found by thinking harder. Each was found by building something small and looking at it.

## Getting started, as planned

This part is planned and being tested, not shipped.

The idea is that nothing gets installed. You click a Deploy to Cloudflare button, which copies a starter site into your own GitHub account (private if you like) and puts it online. Your new site then shows one button, Build it with Claude, which opens Claude with your repository already selected.

I have run this once with a rough test starter, with Claude guiding each step in the browser. It worked, and it also showed me three problems the same evening. Claude couldn't save its work until I approved its GitHub app for the new repository. The first preview build failed over one missing line of config. And the agent merged a change before I had seen a preview, which is the exact thing the guardrails are meant to prevent. All three are written into the spec as things to fix.

## What's next

The first real milestone is the blocks and `check`. After that comes the proof I care about most. I want to run the AudioEye brief through Carapace and publish the result, whatever it is. The goal is zero automated accessibility errors. I don't have a result yet, so I'm not claiming one.

If you maintain a site with AI, I'd like to know what you would want checked on every change. [TODO Mike: where readers should reply, and whether to link the repo.]

---

**Notes for Mike, not for publication**

- [TODO Mike: whether to tell the story of the two former colleagues, content editors who push and merge on GitHub with no developer. It is the best proof the audience is real. I left it out, and I would not name them.]
- [TODO Mike: where this runs (your own site, dev.to, or both).]
- The handoff said the front door is `npm create carapace`. The spec changed on 2026-12-22 to have no installer, so the draft doesn't mention it.
- The "Getting started" section includes the test run from 2026-12-22, which is newer than the handoff.
