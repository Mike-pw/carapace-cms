# Moving a site in from another platform

Use this when the person already has a site, on WordPress, Wix, Squarespace or anywhere else, and this one replaces it. `build-site.md`, beside this file, has the build itself.

Do these as well, or people and search engines lose the old site.

- **Every address that changes gets a redirect.** List the old site's addresses first. For each one that is different here, add a line to `content/redirects.json`: `{ "from": "/old-address", "to": "/new-address/" }`. The host then sends visitors and search engines on. The check fails a redirect that leads nowhere.
- **Keep each page's title and description** unless the person wants new ones. Search engines know the old ones.
- **Photos go beside the page that shows them**, at the size they came in. Don't shrink them by hand: the build makes each size a screen needs.
- **`"credit": false`** in `content/site.json` takes "Built with Carapace" out of the footer, if the person asks.
