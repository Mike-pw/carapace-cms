# Change the site

The person is probably not a developer. Keep every message short and plain.

## 1. Check you can save your work

Run `git push --dry-run origin HEAD:refs/heads/access-check`. Nothing is pushed.

If it is refused because you aren't allowed (a 403, or "permission denied"), or you have no way to push at all, stop and say only one of these two messages.

If you are Claude:

> Before I change anything, GitHub needs to let me save changes to your site. Open https://github.com/apps/claude/installations/new, choose "Only select repositories", pick this site's repository, and tell me when it's done.

If you are any other tool, don't send them to that page. It gives access to Claude and to nothing else. Say this, with your own product's name, and add where in your product that setting is if you know:

> Before I change anything, I need permission to save changes to your site. Give my GitHub connection write access to this site's repository, and tell me when it's done.

## 2. Understand the change

Read the pages involved first. If the request is clear, do it. If it is not, ask one question, with a suggested answer they can accept by saying "yes".

## 3. Make the change

Follow "What is where, and whose it is" and "Writing pages" in `AGENTS.md`. `blocks.md`, beside this file, lists the blocks a page can use, and names the file to read for each one you use. Keep the change as small as the request. If it needs anything outside `content/`, say so in one sentence before you do it.

**A notice on every page**, such as holiday hours, is one line in `content/site.json`: `"notice": "Closed 24 December to 2 January."`. Take it out when it is over.

**Moving, renaming or removing a page.** People have the old address saved, and search engines have it listed. So after the change, add one line to `content/redirects.json`:

- The page moved: `{ "from": "/old-name/", "to": "/new-name/" }`. The host then sends every visitor on, and search engines follow.
- The page is gone for good and nothing took its place: `{ "from": "/old-name/", "gone": true }`. Say so to the person first, because that address will answer "not found" from now on.

If they asked for the page to come down, they have been told. Say in your hand-over that its address answers "not found" from now on.

`npm run check` fails until one of the two is there. When a page moved and another went in one change, it can't tell which is which, so choose the line yourself. It also names every link that still leads to the old address, by file and line. Fix those too, the menu in `content/site.json` included, and take out a sentence that was only there to carry the link. The check adds new addresses to `content/addresses.txt` on the first run that passes: commit that file with your change, and never take a line out of it.

Renaming a page is four things: its file, its `title`, its `# ` heading and its label in the menu.

## 4. Check

Run `npm run check`. It checks the pages, builds the site and checks what was built. Fix anything it names and run it again.

## 5. Look at it

Once the preview is up, open it and look before you hand over. The check can't judge how a page looks.

1. At phone width (390 px) and at desktop width (1280 px).
2. In light and in dark. Your browser's developer tools can switch between them.
3. Every page you made or changed, to the bottom. Nothing runs past the edge of the screen, and no text is hard to read.
4. Read the browser console. It should be empty.

If you can't open a browser, say so in the hand-over, and say which of these nobody has looked at.

## 6. Hand over

Follow "Before you say you're done" in `AGENTS.md`. Then tell them:

- What changed, in one or two sentences.
- The preview address, and: "This is a pull request, a proposed change. Nothing goes live until you click **Merge** on GitHub."

## Done when

`npm run check` passes, the pull request is open, you have looked at the preview or said that you couldn't, and the person has the preview address and knows their next click.
