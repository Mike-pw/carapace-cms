# Change the site

The person is probably not a developer. Keep every message short and plain.

## 1. Check you can save your work

Run `git push --dry-run origin HEAD:refs/heads/access-check`. Nothing is pushed.

If it is refused because you aren't allowed (a 403, or "permission denied"), or you have no way to push at all, stop and say only one of these two messages.

If you are Claude:

> Before I change anything, GitHub needs to let me save changes to your site. Open https://github.com/apps/claude/installations/new, choose "Only select repositories", pick this site's repository, and tell me when it's done.

If you are any other tool, don't send them to that page: it gives access to Claude alone. Say this, with your own product's name, and add where in your product that setting is if you know:

> Before I change anything, I need permission to save changes to your site. Give my GitHub connection write access to this site's repository, and tell me when it's done.

## 2. Understand the change

Read the pages involved first. If the request is clear, do it. If not, ask one question, with an answer they can accept by saying "yes".

## 3. Make the change

Follow "What is where, and whose it is" and "Writing pages" in `AGENTS.md`. Keep the change as small as the request. If it needs anything outside `content/`, say so in one sentence before you do it.

**A notice on every page**, such as holiday hours, is one line in `content/site.json`: `"notice": "Closed 24 December to 2 January."`. Take it out when it is over.

**Moving, renaming or removing a page.** People and search engines hold the old address, so add one line to `content/redirects.json`:

- The page moved: `{ "from": "/old-name/", "to": "/new-name/" }`. The host then sends every visitor on, and search engines follow.
- The page is gone for good and nothing took its place: `{ "from": "/old-name/", "gone": true }`. That address then answers "not found". Say so to the person first unless they asked for it, and in your hand-over.

`npm run check` fails until one of the two is there. When a page moved and another went in one change, it can't tell which is which, so choose the line yourself. It also names every link that still leads to the old address, by file and line. Fix those too, the menu in `content/site.json` included, and take out a sentence that was only there to carry the link. The check adds new addresses to `content/addresses.txt` on the first run that passes: commit that file with your change, and never take a line out of it.

Renaming a page is four things: its file, its `title`, its `# ` heading and its label in the menu.

## 4. Check

Run `npm run check`. Fix anything it names and run it again.

## 5. Look at it

First commit, push and open the pull request: steps 1 to 4 of "Before you say you're done" in `AGENTS.md`. Then open the preview and look: the check can't judge how a page looks. If you can't reach it, `ship.md` says what to look at.

1. At phone width (390 px) and at desktop width (1280 px).
2. In light and in dark.
3. Every page you made or changed, to the bottom. Nothing runs past the screen's edge, and no text is hard to read.
4. Read the browser console. It should be empty.

If you can't open a browser, say so in the hand-over, and which of these nobody looked at.

## 6. Hand over

Finish "Before you say you're done" in `AGENTS.md`. Then tell them:

- What changed, in one or two sentences.
- The preview address, and: "This is a pull request, a proposed change. Nothing goes live until you click **Merge** on GitHub."
- What in Carapace itself was wrong or unclear (`ship.md`, at the end).

## Done when

`npm run check` passes, the pull request is open, you have looked at the preview or said that you couldn't, and the person has the preview address and knows their next click.
