# Releasing `@carapace-cms/astro`

Mike publishes. An agent gets everything ready and stops. A published version can't be taken back, and its number can't be used again.

There are two ways, and which one depends on whether the package is on npm yet.

- **The first release, `0.1.0`:** Mike's own `pnpm publish`, with his npm sign-in. Done on 2026-12-24, and what it printed is in the steps below. npm's trusted publishing can't do it, because the package has to exist before a publisher can be set on it.
- **Every release after it:** the `Release` workflow in GitHub Actions, started by hand. No npm token is stored anywhere.

## What npm's trusted publishing needs

Looked up on 2026-12-24 in npm's docs ([trusted publishers](https://docs.npmjs.com/trusted-publishers), [`npm trust`](https://docs.npmjs.com/cli/v11/commands/npm-trust)).

- **npm 11.5.1 or later and Node 22.14.0 or later** in the workflow. The workflow uses the Node in `.node-version` and stops if its npm is older.
- **`id-token: write`** in the workflow's permissions. `.github/workflows/release.yml` has it.
- **The package has to be on npm first.** The `npm trust` page says "The package you're configuring must already exist on the npm registry."
- **A GitHub-hosted runner.** Self-hosted runners are not supported.
- **`repository.url` in `package.json` has to match the repo.** Ours does.
- **A new trusted publisher has to publish once within 2 days**, or it expires and can't be used or edited. So set it just before the first release that uses it, and not earlier.
- **One trusted publisher per package.**
- npm writes the provenance record by itself, because the repo and the package are both public.

## The first release, by hand

Run these in order, from the top of the repo unless a line says otherwise. Stop at the first one that prints something else.

One thing first: your npm account needs two-factor sign-in on. No organisation is needed. The npm account is itself named `carapace-cms`, and an account owns the scope with its own name, so `@carapace-cms/astro` is its to publish (found 2026-12-24).

1. Be on `main`, up to date and clean.

   ```
   git switch main && git pull && git status --short
   ```

   The last command prints nothing.

2. Install and run the four checks.

   ```
   pnpm install --frozen-lockfile
   pnpm typecheck && pnpm build && pnpm test && pnpm test:install
   ```

   The last line starts `Install path OK`.

3. The name is still free.

   ```
   npm view @carapace-cms/astro
   ```

   It prints `npm error code E404`. If it prints a package, stop: someone has published it.

4. You are signed in to npm.

   ```
   npm whoami
   ```

   It prints your npm name. If it prints `E401`, run `npm login` and try again.

5. A dry run. Nothing is sent.

   ```
   cd packages/astro
   pnpm publish --dry-run
   ```

   It builds the package, then prints these two lines:

   ```
   📦 @carapace-cms/astro@0.1.0 → https://registry.npmjs.org/
   [WARN] Skip publishing @carapace-cms/astro@0.1.0 (dry run)
   ```

   If it says the branch is not clean or not `main`, go back to step 1.

6. Publish. **This is the one that can't be undone.**

   ```
   pnpm publish
   ```

   npm prints a link and opens the browser, where you touch your security key. The account has keys and no code app, so no code is typed. The last line is `✅ Published package @carapace-cms/astro@0.1.0` (2026-12-24).

   Use `pnpm publish` and not `npm publish`. pnpm puts the `LICENSE` from the top of the repo into the package. npm, run from `packages/astro`, leaves it out (70 files against 69, measured 2026-12-24).

7. npm has it.

   ```
   npm view @carapace-cms/astro version
   ```

   It prints `0.1.0`. A brand-new name printed `E404` for about 3 minutes after the publish (2026-12-24), while the profile page on npmjs.com showed it at once. So wait and run it again. The second release, `0.1.1`, took about 90 seconds to show.

   npm also lists a version named `0.0.0-stage` on the package, with the description "Temporary package placeholder for staged publishing". npm made it at the moment of the first publish. It is 2 files, nobody's range picks it, and it is not ours to remove.

8. The published package builds a fresh site.

   ```
   cd ../..
   pnpm test:registry
   ```

   The last line starts `Registry path OK: @carapace-cms/astro@0.1.0 installed from npm`.

9. The tag, on the commit you published from.

   ```
   git tag v0.1.0 && git push origin v0.1.0
   ```

   It prints `* [new tag]         v0.1.0 -> v0.1.0`. An agent runs this only with your yes.

## A small release by hand

`0.1.1` went out the same way as the first one (2026-12-24): the pull request that changes the version is merged, then steps 1, 2 and 5 to 8 above with the new number. It is fine for a release now and then. The workflow below is for when releases are regular, and it needs the trusted publisher set first.

## A beta by hand

A version with a hyphen, such as `0.2.0-beta.1`, goes out under the npm tag `next`. Then `npm install @carapace-cms/astro` and every site's `^0.1.x` range still get the last full release, and only someone who asks for `@next` or the exact version gets the beta.

Steps 1 to 5 above, then:

```sh
cd packages/astro
pnpm publish --tag next
npm view @carapace-cms/astro dist-tags
```

The last command has to print `latest` at the last full release and `next` at the beta. If `latest` moved to the beta, put it back with `npm dist-tag add @carapace-cms/astro@<last full release> latest`.

Don't publish `create-carapace` with it. The installer carries the starter, and the starter moves to the beta in a pull request of its own first (`HANDOFF.md`, "The release is `0.2.0-beta.1`").

## The installer, `create-carapace`

`npm create carapace` runs the package `create-carapace`, from `packages/create-carapace`. It carries a copy of `starter/` inside it, made when it is built, so publish it whenever the starter or the installer changes. It goes out with the same version number as `@carapace-cms/astro` (`pnpm test:install` fails if the two differ), and after it, because the starter inside asks for that package. The starter's move is three files: `starter/package.json`, `starter/package-lock.json` (`npm install --package-lock-only` in `starter/`) and `starter/.carapace-version`, which a test holds to the version the starter asks for.

The name is Mike's own. v1's installer is on npm under it at `0.1.0`, deprecated. A new version is not deprecated, and becomes what `npm create carapace` runs.

```sh
cd packages/create-carapace
pnpm publish --dry-run   # nothing is sent
pnpm publish             # pnpm and not npm, for the same reason as above: it adds the LICENSE. A beta takes --tag next.
npm view create-carapace dist-tags
```

Then try it for real, in an empty folder, on a name you can delete afterwards: `npm create carapace@latest`, or `@next` for a beta.

## Every later release, from GitHub Actions

### Once, just before the first of them

Tell npm to trust the workflow. Do it within 2 days of the release, or it expires.

On npmjs.com, open the package, then Settings, then Trusted publishing, and choose GitHub Actions. Every field is case-sensitive, and npm does not check them when you save. A mistake shows only when the workflow fails.

| Field | Value |
|---|---|
| Organization or user | `Mike-pw` |
| Repository | `carapace-cms` |
| Workflow filename | `release.yml` |
| Environment name | leave empty |
| Allowed actions | `npm publish` |

The same from a terminal needs npm 11.15.0 or later:

```
npm trust github @carapace-cms/astro --file release.yml --repo Mike-pw/carapace-cms --allow-publish
```

`npm trust list @carapace-cms/astro` shows what is set.

Once a release from the workflow has worked, npm's docs advise turning tokens off for the package: Settings, Publishing access, "Require two-factor authentication and disallow tokens".

### Each release

1. A pull request changes `version` in `packages/astro/package.json`. A beta is `0.2.0-beta.1` and so on. Merge it.
2. On GitHub, open Actions, then Release, then "Run workflow". Choose `main` for a release, or `next` for a beta.
3. The workflow runs the four checks, stops if that version is already on npm, packs with pnpm, and publishes. A version with a hyphen goes out under the npm tag `next`. Any other goes out under `latest`.
4. Its last step runs `pnpm test:registry`. A green run means the published package built a fresh site.
5. Check, then tag as in steps 7 and 9 above, with the new version.

If the publish step fails with a sign-in error, the trusted publisher's fields don't match, or it has expired. Fix it on npmjs.com and run the workflow again. Nothing was published.

## What an agent may run

`pnpm publish --dry-run`, `npm view` and, after a release, `pnpm test:registry`. Never `pnpm publish` or `npm publish`, never the Release workflow, and a tag only with Mike's yes.

## Staying current

Three things watch what Carapace is built on, and none of them publishes.

- **Every morning**, `.github/workflows/newest.yml` installs the starter with no lockfile, so it gets the newest versions a new site gets today, then builds and checks it and asks npm for known holes. It also runs the package tests on the newest versions. When it fails it opens an issue named "Newest versions: the morning run failed".
- **Every Monday**, Dependabot (`.github/dependabot.yml`) opens one grouped pull request for the workspace, one for the starter and one for the Actions. A release has to be five days old before it is offered.
- **At once**, Dependabot opens a pull request for a known hole. It needs "Dependabot alerts" and "Dependabot security updates" turned on in the repo's settings, under Advanced Security.

When one of these shows a release of ours is needed, it goes out in the usual order: the package, then the starter's move, then the installer.
