---
name: change-site
description: Change a Carapace site that is already built. Use when the person asks to edit text, add or remove a page, change the navigation, swap an image or adjust colours, and content/site.json has "setup": false.
---

# Change the site

The person is probably not a developer. Keep every message short and plain.

## 1. Check you can save your work

Run `git push --dry-run origin HEAD:refs/heads/access-check`. Nothing is pushed.

If it is refused because you aren't allowed (a 403, or "permission denied"), stop and say only this:

> Before I change anything, GitHub needs to let me save changes to your site. Open https://github.com/apps/claude/installations/new, choose "Only select repositories", pick this site's repository, and tell me when it's done.

## 2. Understand the change

Read the pages involved first. If the request is clear, do it. If it is not, ask one question, with a suggested answer they can accept by saying "yes".

## 3. Make the change

Follow "What is where, and whose it is" and "Writing pages" in `AGENTS.md`. `docs/blocks.md` lists the blocks a page can use. Keep the change as small as the request. If it needs anything outside `content/`, say so in one sentence before you do it.

## 4. Check

Run `npm run check`. It checks the pages, builds the site and checks what was built. Fix anything it names and run it again.

## 5. Hand over

Follow "Before you say you're done" in `AGENTS.md`. Then tell them:

- What changed, in one or two sentences.
- The preview address, and: "This is a pull request, a proposed change. Nothing goes live until you click **Merge** on GitHub."

## Done when

`npm run check` passes, the pull request is open, and the person has the preview address and knows their next click.
