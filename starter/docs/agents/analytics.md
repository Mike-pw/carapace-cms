# Visitor counts

This site counts no visitors until its owner asks. Don't offer it during the first build. When they ask how many people visit, this is the whole job.

## Why it needs a setting

Cloudflare can add its analytics script to a site by itself. On this site the browser refuses that script, on purpose: the site's security policy runs only the scripts its own build wrote. So the count is turned on in the site's config, and the build writes a script the policy allows.

## Steps

1. **Get the token.** In Cloudflare: **Web Analytics**, add this site, and choose the **JS snippet**, not the automatic setup. The snippet holds a 32-character token made of 0 to 9 and a to f. It is public.
   - If you are working in the person's browser, ask first, then do those clicks yourself and read the token off the page.
   - If you aren't, tell them the clicks and have them paste the token to you.
   - Never ask for a Cloudflare password or API key.
2. **Set it.** In `astro.config.mjs`, add it to the options:

   ```js
   carapace({ layout: './src/layouts/Site.astro', analytics: { cloudflare: '<token>' } })
   ```

   This is the one change to that file that needs no warning. Change nothing else in it.
3. **Check and ship** the usual way: `npm run check`, a branch, a pull request, the preview.
4. **Tell the person** that numbers show in Cloudflare under Web Analytics after the change is merged, and that the page for a missing address isn't counted.

## Don't

- Add an analytics script any other way, such as a tag in a layout. The build or the browser will refuse it.
- Add a different analytics service. Cloudflare's is the only one the setting knows. If the person wants another, say so and stop.
