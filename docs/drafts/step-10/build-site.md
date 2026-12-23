---
name: build-site
description: Build a Carapace site for the first time from a short description. Use when the person says "build my website", describes what their site is for, or the site still shows the placeholder page (content/site.json has "setup": true).
---

# Build the site

The person is probably not a developer. Keep every message short and plain.

## 1. Check you can save your work

Before anything else, run `git push --dry-run origin HEAD:refs/heads/access-check`. Nothing is pushed.

If it is refused, stop and say only this:

> Before I build, GitHub needs to let me save changes to your site. Open https://github.com/apps/claude/installations/new, choose "Only select repositories", pick this site's repository, and tell me when it's done.

Then run the check again. Do not build until it passes.

## 2. Find out what the site is for

If they haven't said, ask this first, on its own, and offer the kinds of site in `src/setup/ideas.json` as examples to pick from. Their own words beat any example.

## 3. Ask the rest together

Read what they already told you and skip every question it answers. Ask what is left in one message, each with a suggested answer, so they can reply "yes" to all of it. Stop asking if they say "you choose".

1. The name of the business or project.
2. Which pages they want. Suggest pages that fit what the site is for.
3. How people should contact them, if a site like theirs needs it. Only what they give you goes on the site.
4. A brand colour, if what they said doesn't already suggest one.

Do not ask about tone when their words already show it. Do not ask about anything technical.

## 4. Build

1. Set `name`, `nav` and, if they want one, `footer` in `content/site.json`.
2. Rewrite `content/index.mdoc` as the real home page.
3. Add one `.mdoc` file per extra page in `content/`, each with `title` and `description`.
4. For colours, change the values in `src/styles/site.css`, in light and dark mode, keeping 4.5:1 contrast for body text. Any other styling goes in `src/styles/custom.css`.
5. If they asked for something interactive, follow `docs/agents/interactive.md`.
6. Set `"setup": false` in `content/site.json`. That removes the "Next: build your site" box.
7. Write what the next agent needs to know about this site in `SITE.md`, in a few lines.

Follow every rule in `AGENTS.md`. Facts come only from the person. Anything missing becomes an open question, not placeholder text.

## 5. Check the build

Run `npm run build`. Fix anything that fails and run it again.

## 6. Hand over

Follow "Before you say you're done" in `AGENTS.md`. Then tell them:

- What pages you built.
- Any defaults you chose and any open questions.
- The preview address, and: "This is a pull request, a proposed change. Nothing goes live until you click **Merge** on GitHub."

## Done when

`npm run build` passes, `setup` is `false`, the pull request is open, and the person has the preview address and knows their next click.
