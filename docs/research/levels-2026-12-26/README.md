# How the levels would have treated the pull requests we made (2026-12-26)

Measured before any design was written down, for the plan in `HANDOFF.md`, "After v0.2: levels of change".

## What was asked

The guard knows two kinds of change today: content passes, and anything else is held with one message and one button. The plan sorts changes into four levels by file path. How often would each level have come up in real work?

## How

`fetch.sh` lists the files of every pull request in `Mike-pw/carapace-website` and in one site made by the installer, with `gh api repos/…/pulls/N/files`. `classify.py` gives each file a level by its path and each pull request the highest level among its files. Both read only. The list of files is not kept here.

## What was found

36 pull requests, 218 files. 35 are the website's, 1 is the test site's.

| Highest level in the pull request | Pull requests | What the guard does today | With the levels |
|---|---|---|---|
| 1. Content (pages and images in `content/`) | 14 | Passes | Passes |
| 2. Files that can't run code (CSS, data, fonts, images, text) | 9 | Held | Passes, once the check reads them |
| 3. The site's own code, and file types the table doesn't know | 7 | Held | One click, with what to look at |
| 4. Packages only (`package.json`, the lockfile) | 1 | Held | One click for an update or an established package, once the check can vouch for it |
| 4. Protection and the build | 5 | Held | Refused in strict mode, approved with care in developer mode |

So today 22 of 36 are held, each with the same words. With the levels 23 of 36 pass by themselves, 7 take one click and 6 are at the top level.

The 5 protection changes were: the first import of the site, the CI workflow, getting the site ready for the guard, the Markdoc config for code colours, and a version file. Each was a developer's change, made on purpose.

## What it leaves open

- One site, and its developer's own work. A site run by someone who is not a developer will ask for other things. The numbers say the levels are not heavy-handed for this site, and nothing about anyone else's.
- The table in `classify.py` is a first draft. Step L2 writes the real one, with a test for every file in the starter.
- `public/_redirects` fell under "file types the table doesn't know". It needs a rule of its own (step L4).
