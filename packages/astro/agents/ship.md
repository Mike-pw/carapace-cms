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

A `/` in the branch's name becomes a `-` in the address, so `claude/new-menu` is at `claude-new-menu-<site>`. If you can open it and it shows your newest change, give the person that one. If not, give the newest address from the comment.

The live site is the same address with nothing before the site's name, unless the person has put a domain of their own on it:

```
https://<site>.<account>.workers.dev
```

Tell them that address too, the first time. They may never have seen it.

If you can't reach `workers.dev`, say so. The person can allow that domain in your network settings, or open the preview themselves. Until then look at your own build: `npm run build`, then `npm run preview`, on a phone's width and a computer's. For a page with a script use `npx wrangler dev`, which sends the security policy the live site sends.

## Undoing a change that went live

The live site is whatever `main` holds, so undoing is one more pull request. Find the merged pull request and revert it:

```
git revert -m 1 <the merge's commit>
```

or ask the person to press **Revert** at the foot of the merged pull request on GitHub, which opens that pull request for them. Either way it is checked and merged like any other change, and the site is back a minute or two after the merge. Nothing is lost: the undone change is still in the history.

## A domain of their own

The person does this at their host, not you: it needs their account. On Cloudflare it is the site's Worker, then **Settings**, **Domains & Routes**, **Add**, **Custom domain**, and the domain has to be on their Cloudflare account already. When it works, change `"url"` in `content/site.json` to the new address in a pull request, so every page tells search engines where it lives now.

## A privacy page

A site with a form or with visits counted should say what it collects. Write `content/privacy.mdoc` from what the site really does: what each form asks for and where the answers go (`carapace.settings.json` names the service), whether visits are counted and by what, and who to write to. Don't paste a generic policy, and don't promise what you can't see is true. Say in the hand-over that it is a plain statement and not legal advice.

## Harmless on day one

- **A failed "Uploading template" row** in Cloudflare's list of deployments. Cloudflare builds once before the site's files arrive. The build after it is the real one.
- **"vulnerabilities" in the build log.** They are in tools that build and deploy the site, most often under `wrangler`, not in anything visitors get. Tell the person the count if they ask, and leave the packages alone. Fixes arrive through normal updates.

## When Carapace itself was wrong or unclear

A check that missed something, an error that pointed the wrong way, a guide that didn't say what you needed: tell the person, in a line or two of the hand-over. Work around it and carry on with their site.

Don't open an issue yourself. It would be posted from the person's account, in public, and could carry their site's name or content. If they want it reported, they can do it at https://github.com/Mike-pw/carapace-cms/issues, or ask you to, and then leave out the site's name, its address, keys and anything a visitor wrote.
