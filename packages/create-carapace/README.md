# create-carapace

Start a [Carapace](https://carapace-cms.com) website with one command.

```sh
npm create carapace
```

Carapace: Talk to an agent. Get a website. Your content is files in git, Astro builds plain HTML, and every change an agent makes is checked before it goes live.

## Required

- [Node](https://nodejs.org) 22.23.4 or later, which brings `npm`
- A [GitHub](https://github.com/signup) account
- A [Cloudflare](https://dash.cloudflare.com/sign-up) account

It also uses [git](https://git-scm.com/downloads) and GitHub's own command-line tool, [gh](https://cli.github.com). If either is missing, it says what it is and offers to install it.

## What it does

1. Asks for the installation type and a name. The recommended install is everything below: a public repository, with Carapace Guard. Manual install makes the folder and stops, with no GitHub, no rules and no hosting. The name is checked against your GitHub account before anything is made.
2. Makes the site in a folder of that name and installs what it is built with.
3. Makes the repository on GitHub, with your own `gh` sign-in.
4. Turns protection on with the site's own `npx carapace harden`. If Carapace Guard isn't on the repository yet, it says what to click, opens the app's install page when you press Enter, and carries on when you have clicked Install.
5. Opens Cloudflare at the page where you connect the repository, after it has said what to click there and you have pressed Enter. No page opens by itself. Then it asks for the address Cloudflare gives the site, checks that it answers, and puts it on the repository's page on GitHub.

It ends with what to say to your coding agent. You don't have to work in the folder it made.

## Options

```sh
npm create carapace my-site -- --local
npm create carapace my-site -- --private --no-guard
npm create carapace my-site -- --yes
```

- `--public`, `--private`: the repository. GitHub's rules are free on a public one and need a paid plan on a private one.
- `--no-guard`: don't install Carapace Guard.
- `--local`: local only. The site's folder and nothing else.
- `--yes`: ask nothing and take every default. For an agent or a script. It installs nothing and signs in to nothing, and says what is missing.

## What it holds and sends

Nothing. It runs git, `gh`, `npm` and `npx carapace` on your computer as you. It has no sign-in of its own and makes no request to Carapace.
