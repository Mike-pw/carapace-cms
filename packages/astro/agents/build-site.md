# Build the site

The person is probably not a developer. Keep every message short and plain.

## 1. Check you can save your work

Before anything else, run `git push --dry-run origin HEAD:refs/heads/access-check`. Nothing is pushed.

If it is refused because you aren't allowed (a 403, or "permission denied"), or you have no way to push at all, stop and say only one of these two messages.

If you are Claude:

> Before I build, GitHub needs to let me save changes to your site. Open https://github.com/apps/claude/installations/new, choose "Only select repositories", pick this site's repository, and tell me when it's done.

If you are any other tool, don't send them to that page. It gives access to Claude and to nothing else. Say this, with your own product's name, and add where in your product that setting is if you know:

> Before I build, I need permission to save changes to your site. Give my GitHub connection write access to this site's repository, and tell me when it's done.

Then run the check again. Do not build until it passes. If it fails another way, such as no `origin` to push to, tell the person what it printed and ask before you go on.

Then make a new branch for your work, named in lowercase letters and dashes, such as `build-site`. If your tool already put you on a branch, stay on it, whatever its name.

## 2. Find out what the site is for

If they haven't said, or their message ends in an empty "My site is for:", ask this first, on its own, and offer the kinds of site in `src/setup/ideas.json` as examples to pick from. Their own words beat any example.

## 3. Ask the rest together

Read what they already told you and skip every question it answers. Ask what is left in one message, each with a suggested answer, so they can reply "yes" to all of it. Stop asking if they say "you choose".

1. The name of the business or project.
2. Which pages they want. Suggest pages that fit what the site is for.
3. How people should contact them, if a site like theirs needs it. Only what they give you goes on the site.
4. How it should look and feel. Invite anything at all: sites they like, screenshots, a logo, colours, fonts, a few words ("warm", "bold", "quiet"), or a brain dump. Nothing is too rough to be useful. If they give nothing, suggest a direction in a sentence and ask "yes?".

Do not ask about tone when their words already show it. Do not ask about anything technical.

## 4. Build

You can build anything a marketing site needs. What differs is where a thing goes, and whether the person sees it before it is live:

| What | Where | Goes live |
| --- | --- | --- |
| Pages written with the blocks | `content/` | By itself |
| Colours, fonts and sizes | `src/styles/theme.css` | By itself |
| A look of the site's own: CSS rules on names you give the blocks | `src/styles/custom.css` | After the person's OK |
| A block, a layout or a script of your own, a form, an embed | `src/blocks.mjs`, `src/layouts/`, `carapace.settings.json` | After the person's OK |

Nothing in the last two rows is discouraged, and in the first build neither costs anything more: the first pull request waits for the person's OK whatever it holds.

Make a block of the site's own (`own-blocks.md`, beside this file) when you catch yourself doing one of these:

- Hiding or undoing part of a built-in block with CSS, such as a cover with its dark layer switched off.
- Wanting a size, a shape or an order that a block has no option for.
- Writing the same five lines of blocks on many pages.

A block of your own is a component and a few lines that describe it. Pages that use it afterwards pass by themselves. Say what you added, and tell the person which pages to look at.

1. Set `name`, `nav` and, if they want one, `footer` in `content/site.json`. For a site not in English, set `"lang"` there too (`"lang": "fr"`), and under `"words"` the few words Carapace writes by itself. A wrong name there stops the build and lists them all. For a business, add the two below, with only the details the person gave you. Never invent a phone number, an address or opening hours.

   ```json
   {
     "name": "Harbour Kitchen",
     "nav": [{ "label": "Home", "href": "/" }],
     "action": { "label": "Call us", "href": "tel:+15550100" },
     "business": {
       "type": "Restaurant",
       "phone": "+1 555 0100",
       "email": "hello@example.com",
       "address": { "street": "12 Harbour Road", "city": "Halifax", "region": "NS", "postcode": "B3H 1A1", "country": "CA" },
       "hours": [{ "days": ["Mon", "Tue", "Wed", "Thu", "Fri"], "opens": "09:00", "closes": "17:00" }],
       "profiles": ["https://www.instagram.com/example"]
     }
   }
   ```

   Hours for a season take a first and a last day: `{ "days": ["Sat", "Sun"], "opens": "10:00", "closes": "16:00", "from": "2027-06-01", "until": "2027-08-31" }`. The page says the dates before the line, search engines are told them, and the entry is left out once it is over. A notice takes a last day the same way: `"notice": { "text": "Closed 24 December to 2 January.", "until": "2027-01-02" }`.

   A menu item can hold links under it, one level deep, when the site has more pages than fit in a row: `{ "label": "Sessions", "children": [{ "label": "Family", "href": "/sessions/family/" }] }`. Give the item an `href` too if it has a page of its own. Keep the top row to five items or fewer, with short labels.

   `action` is the one thing the site most wants a visitor to do, as a button in the header: a page (`/book/`), `tel:` or `mailto:`. Every part of `business` is optional. The footer draws it on every page and the build tells search engines the same. `type` is schema.org's word for the kind of business (`Restaurant`, `Dentist`). Leave it out if you aren't sure. A day in no `hours` entry is closed. Write times as 24-hour. The page shows them the way the site's language does: `9:00 AM` in English, `09:00` in German. Where people write them the other way, set `"clock": 24` or `"clock": 12` next to `"lang"`. The `business` block draws the same details in a page, with a link to a map. The link searches for the address. To send people to the business's own listing, add `"map"` to `business` with the https link a map gives when you share the place.

   Nothing for search engines is written by hand. The build writes it from the page: two or more `details` whose `summary` ends with a question mark are questions and answers, each `plan` is an offer, and a page with `shape: article` and a `date` is an article. So write a question as a question, and set `updated` in a page's metadata when its facts change. A price such as `$60` goes into that data only once the site says which dollars: `"currency": "CAD"` in `content/site.json`. Ask the person. Never guess it.
2. Read `blocks.md`, beside this file, and the file it names for each block you use. Then rewrite `content/index.mdoc` as the real home page.
3. Add one `.mdoc` file per extra page in `content/`, each with `title` and `description`. The rest of a page's metadata is optional: `seoTitle` (the title search results show, when it should differ from the heading), `image`, `date`, `updated`, `draft: true` (built in dev only), `noindex: true` (kept out of search), `shape`, `order` and `sectionLinks`. A page can pick a shape (`shape: landing`, `article` or `docs`), and the site can show a notice on every page: `layout.md`, beside this file, has both.
4. Design the site, don't only colour it. Take what they gave you about the look and decide the type, the spacing, the shapes and how each kind of section is drawn, then follow `theme.md`, beside this file: named values first, in `theme.css`, then rules of the site's own in `custom.css`, which are welcome and which the person approves. Two sites built with Carapace should not look alike. To see every block in the site's colours and fonts, run `npm run dev` and open `/_carapace/blocks/`. Only dev serves that page.
5. If they asked for a form, follow `forms.md`, beside this file. If they asked for something interactive, follow `interactive.md`, beside this file. For a logo, a footer with links or an extra tag in the head, follow `layout.md`, beside this file.
6. Set `"setup": false` in `content/site.json`. That removes the "Next: build your site" box.
   In the same file set `"url"` to the address people will type, such as `"url": "https://example.com"`: their own domain when it already points at this site, and the live site's address until then. If you don't know that address yet, leave `url` out for now: the first push gives a preview, `ship.md`, beside this file, works the live address out from it, and you set `url` and push again. Without it the site has no sitemap and no page names its one address, and the check warns.
7. Run `npm run check` as you go, after each page or two. It names what is wrong with the file, the line and the fix. If it says a page "needs tidying", run `npm run format` and check again. Where your tool runs hooks, one also reads each edit as you make it. It speaks only when something is wrong, so silence means the edit was fine.
8. Write what the next agent needs to know about this site in `SITE.md`, in a few lines.

Follow every rule in `AGENTS.md`. Facts come only from the person. Anything missing becomes an open question, not placeholder text.

### Getting the person's photos

You can only use a photo that is in the repository. Ask the person for theirs in whatever way your tool takes files: attached to the chat, or added to the repository on GitHub with **Add file**, then **Upload files**, into any folder. Move each one beside the page that shows it in `content/`, at the size it came in. The build makes every size a screen needs.

A photo from a free library is fine when the person asks for one and its licence allows it. Check the licence of each, and give the credit it asks for: the photographer and the licence, on the page or on a credits page. Say in the hand-over which photos are not the person's own.

### When the person has no photos

Ask once whether they have photos of their own: the place, the work, the people. If they have none, build without. A hero with no picture, an `icon` on each card and a `stat` or a `quote` they gave you carry a page well. Never use a stock photo or a generated one as if it were theirs, and never a picture of a person who isn't them. Say in the hand-over which pages would be better with a photo, so they know what to take.

### Before it goes live

- **The address.** `"url"` in `content/site.json`, as in step 6. When the person connects their own domain later, at their host, it changes to that.
- **The small picture in the browser's tab.** `public/favicon.svg` is Carapace's until the site has its own. Replace it with the person's logo if they gave you one, as an SVG with the same name. Say so in the hand-over if they didn't.
- **The picture a shared link shows.** The build draws one for every page from its title, in the site's colours. A page that should show a photo names one beside it in its metadata: `image: ./share.jpg`.

### When the site is moving from another platform

Redirects for every address that changes, and what else to keep, or people and search engines lose the old site: `move-in.md`, beside this file.

## 5. Check

Run `npm run check`. It checks the pages, builds the site and checks what was built. Fix anything it names and run it again.

## 6. Look at it

First commit, push and open the pull request: steps 1 to 4 of "Before you say you're done" in `AGENTS.md`. The first build is one pull request, whatever it holds. Once the preview is up, open it and look before you hand over. The check can't judge how a page looks. If the preview can't be reached, `ship.md` says what to look at instead.

1. At phone width (390 px) and at desktop width (1280 px).
2. In light and in dark. Your browser's developer tools can switch between them.
3. Every page you made or changed, to the bottom. Nothing runs past the edge of the screen, and no text is hard to read.
4. Read the browser console. It should be empty.

If you can't open a browser, say so in the hand-over, and say which of these nobody has looked at.

## 7. Hand over

Finish "Before you say you're done" in `AGENTS.md`. Then tell them:

- What pages you built.
- Any defaults you chose and any open questions.
- The live site's address, worked out from the preview's (`ship.md`, beside this file). They may never have seen it.
- The preview address, and: "This is a pull request, a proposed change. Nothing goes live until you click **Merge** on GitHub."
- That the next change is best asked for after that merge. One made before it joins this pull request and waits for the same approval, even a one-line notice. After the merge, a change to content is a pull request of its own and passes by itself.
- Anything in Carapace itself that was wrong or unclear (`ship.md`, the last part).

## Done when

`npm run check` passes, `setup` is `false`, `url` is set, the pull request is open, you have looked at the preview or said that you couldn't, and the person has the preview address and knows their next click.
