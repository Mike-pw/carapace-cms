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

Then make a new branch for your work, named in lowercase letters and dashes, such as `build-site`. No `/` in the name.

## 2. Find out what the site is for

If they haven't said, ask this first, on its own, and offer the kinds of site in `src/setup/ideas.json` as examples to pick from. Their own words beat any example.

## 3. Ask the rest together

Read what they already told you and skip every question it answers. Ask what is left in one message, each with a suggested answer, so they can reply "yes" to all of it. Stop asking if they say "you choose".

1. The name of the business or project.
2. Which pages they want. Suggest pages that fit what the site is for.
3. How people should contact them, if a site like theirs needs it. Only what they give you goes on the site.
4. How it should look and feel. Invite anything at all: sites they like, screenshots, a logo, colours, fonts, a few words ("warm", "bold", "quiet"), or a brain dump. Nothing is too rough to be useful. If they give nothing, suggest a direction in a sentence and ask "yes?".

Do not ask about tone when their words already show it. Do not ask about anything technical.

## 4. Build

1. Set `name`, `nav` and, if they want one, `footer` in `content/site.json`. For a site in another language than English, set `"lang"` there too, such as `"lang": "fr"`, and under `"words"` the few words Carapace writes by itself (`"skip"`, `"send"`, the days). A wrong name there stops the build and lists them all. For a business, add the two below, with only the details the person gave you. Never invent a phone number, an address or opening hours.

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

   A menu item can hold links under it, one level deep, when the site has more pages than fit in a row: `{ "label": "Sessions", "children": [{ "label": "Family", "href": "/sessions/family/" }] }`. Give the item an `href` too if it has a page of its own. Keep the top row to five items or fewer, with short labels.

   `action` is the one thing the site most wants a visitor to do, as a button in the header. Its `href` is a page (`/book/`), a phone number (`tel:`) or an email address (`mailto:`). Every part of `business` is optional. The footer draws them on every page, with a phone link that dials, and the build tells search engines the same details. `type` is the kind of business in schema.org's word (`Restaurant`, `Dentist`, `BikeStore`). Leave it out if you aren't sure. A day in no `hours` entry is closed. The `business` block draws the same details in a page, with a link to a map: a search for the address, or `"map"`, an https link the person gives you. A button or a card in a page takes `tel:` and `mailto:` too.

   Nothing for search engines is written by hand. The build writes it from what the page already says: `details` blocks whose `summary` ends with a question mark (two or more) are the page's questions and answers, each `plan` is an offer, a page with `shape: article` and a `date` is an article, and `updated` is the day the sitemap says the page changed. So write a question as a question, and set `updated` when a page's facts change. A price such as `$60` goes into that data only when the site says which dollars: `"currency": "CAD"` in `content/site.json`, a three-letter code. Ask the person. Never guess it.
2. Read `blocks.md`, beside this file, and the file it names for each block you use. Then rewrite `content/index.mdoc` as the real home page.
3. Add one `.mdoc` file per extra page in `content/`, each with `title` and `description`. A page can pick a shape (`shape: landing`, `article` or `docs`), and the site can show a notice on every page: `layout.md`, beside this file, has both.
4. Design the site, don't only colour it. Take what they gave you about the look and decide the type, the spacing, the shapes and how each kind of section is drawn, then follow `theme.md`, beside this file: named values first, in `theme.css`, then rules of the site's own in `custom.css`, which are welcome and which the person approves. Two sites built with Carapace should not look alike. For colours and fonts, the same guide. They are named values in `src/styles/custom.css`, each set for light and for dark, and the check fails text that can't be read. To see every block in the site's colours and fonts, run `npm run dev` and open `/_carapace/blocks/`. Only dev serves that page.
5. If they asked for a form, follow `forms.md`, beside this file. It asks where the form should send what visitors type, suggests Web3Forms when they have no form service, and puts a phone link and an email link on the page when they want none. If they asked for something interactive, follow `interactive.md`, beside this file. For a logo, a footer with links or an extra tag in the head, follow `layout.md`, beside this file.
6. Set `"setup": false` in `content/site.json`. That removes the "Next: build your site" box.
   In the same file set `"url"` to the address people will type, such as `"url": "https://example.com"`: their own domain when it already points at this site, and the live site's address until then (`ship.md`, beside this file, says how to work that out). Without it the site has no sitemap and no page names its one address, and the check warns.
7. Run `npm run check` as you go, after each page or two. It names what is wrong with the file, the line and the fix. If it says a page is "not in canonical form", run `npm run format` and check again.
8. Write what the next agent needs to know about this site in `SITE.md`, in a few lines.

Follow every rule in `AGENTS.md`. Facts come only from the person. Anything missing becomes an open question, not placeholder text.

### When the person has no photos

Ask once whether they have photos of their own: the place, the work, the people. If they have none, build without. A hero with no picture, an `icon` on each card and a `stat` or a `quote` they gave you carry a page well. Never use a stock photo or a generated one as if it were theirs, and never a picture of a person who isn't them. Say in the hand-over which pages would be better with a photo, so they know what to take.

### Before it goes live

- **The address.** `"url"` in `content/site.json`, as in step 6. When the person connects their own domain later, at their host, it changes to that.
- **The small picture in the browser's tab.** `public/favicon.svg` is Carapace's until the site has its own. Replace it with the person's logo if they gave you one, as an SVG with the same name. Say so in the hand-over if they didn't.
- **The picture a shared link shows.** The build draws one for every page from its title, in the site's colours. A page that should show a photo names one beside it in its metadata: `image: ./share.jpg`.

### When the site is moving from another platform

Do these as well, or people and search engines lose the old site.

- **Every address that changes gets a redirect.** List the old site's addresses first. For each one that is different here, add a line to `content/redirects.json`: `{ "from": "/old-address", "to": "/new-address/" }`. The host then sends visitors and search engines on. The check fails a redirect that leads nowhere.
- **Keep each page's title and description** unless the person wants new ones. Search engines know the old ones.
- **Photos go beside the page that shows them**, at the size they came in. Don't shrink them by hand: the build makes each size a screen needs.
- **`"credit": false`** in `content/site.json` takes "Built with Carapace" out of the footer, if the person asks.

## 5. Check

Run `npm run check`. It checks the pages, builds the site and checks what was built. Fix anything it names and run it again.

## 6. Look at it

Once the preview is up, open it and look before you hand over. The check can't judge how a page looks.

1. At phone width (390 px) and at desktop width (1280 px).
2. In light and in dark. Your browser's developer tools can switch between them.
3. Every page you made or changed, to the bottom. Nothing runs past the edge of the screen, and no text is hard to read.
4. Read the browser console. It should be empty.

If you can't open a browser, say so in the hand-over, and say which of these nobody has looked at.

## 7. Hand over

Follow "Before you say you're done" in `AGENTS.md`. Then tell them:

- What pages you built.
- Any defaults you chose and any open questions.
- The live site's address, worked out from the preview's (`ship.md`, beside this file). They may never have seen it.
- The preview address, and: "This is a pull request, a proposed change. Nothing goes live until you click **Merge** on GitHub."

## Done when

`npm run check` passes, `setup` is `false`, `url` is set, the pull request is open, you have looked at the preview or said that you couldn't, and the person has the preview address and knows their next click.
