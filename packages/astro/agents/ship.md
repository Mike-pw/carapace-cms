# Ship a change

Read this when a step in "Before you say you're done" (`AGENTS.md`) doesn't go as it says, and the first time you tell the person where their site is.

## The pull request won't open

If `gh pr create` fails because GraphQL is blocked where you run, GitHub's REST API still works:

```
gh api repos/OWNER/REPO/pulls -f title="..." -f head=BRANCH -f base=main -f body="..."
```

If neither works, tell the person to click **Create PR** on the branch's page.

## The preview and the live site

The address in Cloudflare's comment is new with every push. The branch also has one that stays the same: swap the letters before the first `-` for the branch's name.

```
https://<branch>-<site>.<account>.workers.dev
```

If you can open it and it shows your newest change, give the person that one. If not, or if the branch's name holds a `/`, give the newest address from the comment.

The live site is the same address with nothing before the site's name, unless the person has put a domain of their own on it:

```
https://<site>.<account>.workers.dev
```

Tell them that address too, the first time. They may never have seen it.

If you can't reach `workers.dev`, say so. The person can allow that domain in your network settings, or open the preview themselves. Until then look at your own build: `npm run build`, then `npm run preview`, on a phone's width and a computer's. For a page with a script use `npx wrangler dev`, which sends the security policy the live site sends.

## Harmless on day one

- **A failed "Uploading template" row** in Cloudflare's list of deployments. Cloudflare builds once before the site's files arrive. The build after it is the real one.
- **"vulnerabilities" in the build log.** They are in tools that build and deploy the site, most often under `wrangler`, not in anything visitors get. Tell the person the count if they ask, and leave the packages alone. Fixes arrive through normal updates.
