/**
 * The levels of change: one table, from a file's path to its level and to the
 * kind of file it is. The guard, `carapace check` and the hook after an edit
 * all read this one, so they can never disagree.
 *
 * It reads a path and nothing else. This file imports nothing, because the
 * guard is a Worker and has none of Node's modules.
 *
 * 1. Content. Passes.
 * 2. Can't run code. Passes: the check reads these files and refuses what is wrong in one (since 2026-12-29).
 *    A stylesheet is not one of them, though it can't run: a rule can hide or cover a page. Only the theme
 *    file is, which the check holds to named values (since 2026-12-30).
 * 3. The site's own code, and its CSS rules. "Needs your OK", one button.
 * 4. Carapace's core. "Not allowed", no button.
 */
export type Level = 1 | 2 | 3 | 4;

export interface Kind {
  level: Level;
  /** The kind of file, in the owner's words. */
  name: string;
  /** What it decides. */
  decides: string;
  /** What to look at in the preview before approving. Level 4 has none: there is nothing to approve. */
  look?: string;
  /** What an agent usually wanted, and where that goes instead. */
  instead: string;
  /** False when no rule names the path and the level comes from the file's type alone. */
  named: boolean;
}

const kind = (level: Level, name: string, decides: string, look: string | undefined, instead: string, named = true): Kind => ({
  level,
  name,
  decides,
  ...(look ? { look } : {}),
  instead,
  named,
});

export const kinds = {
  content: kind(1, 'Pages and images', 'The words and pictures on the site.', 'The pages that changed.', 'Nothing. This is where a page belongs.'),

  siteData: kind(
    2,
    'The site’s name, address and menu',
    'The name, the address, the menu and the footer line, on every page.',
    'The menu and the footer, on a phone and on a computer.',
    'Nothing. A menu link or the site’s name goes in content/site.json.',
  ),
  theme: kind(
    2,
    'The theme',
    'The site’s named colours, fonts and sizes. The check holds the file to names and fonts, and holds its colours to what can be read.',
    'The home page and one long page, in light and dark, on a phone and on a computer.',
    'Nothing. A colour, a font or a size goes in src/styles/theme.css.',
  ),
  assets: kind(
    2,
    'Fonts and pictures the design uses',
    'The fonts and pictures the stylesheet and the layout use.',
    'A page that shows the font or the picture.',
    'Nothing. A font or a picture for the design goes in src/assets/. A picture for a page goes beside the page in content/.',
  ),
  data: kind(
    2,
    'Data files',
    'Lists and values that pages or blocks read.',
    'A page that shows what the file holds.',
    'Nothing. Data a page shows sits beside the page in content/.',
  ),
  served: kind(
    2,
    'Files served exactly as they are',
    'Files a visitor gets unchanged, such as robots.txt or the site’s icon.',
    'The file’s own address on the preview.',
    'A picture for a page goes beside the page in content/, where the build makes it small enough for a phone.',
  ),
  notes: kind(
    2,
    'Notes and other text',
    'Nothing a visitor sees. Notes for the next person or agent who works on the site.',
    'Nothing in the preview. Read the note itself.',
    'Nothing. Notes about this one site go in SITE.md.',
  ),

  settings: kind(
    3,
    'The site’s settings',
    'Which layout the site uses, where its forms send answers, which other sites it may embed, whether visits are counted, and its collections with the fields each entry has.',
    'What the check’s comment says was added or taken away, by name. Then the page with the form or the embed.',
    'Nothing. A form’s address, an embed’s host and analytics go in carapace.settings.json.',
  ),
  styles: kind(
    3,
    'CSS rules',
    'How any part of a page is drawn. A rule can move, cover or hide anything on a page.',
    'The home page and one long page, in light and dark, on a phone and on a computer.',
    'A colour, a font or a size is a named value in src/styles/theme.css, which passes by itself. A rule of the site’s own goes in src/styles/custom.css.',
  ),
  blocks: kind(
    3,
    'The site’s own blocks',
    'Blocks this site added to Carapace’s own, and the code that draws them.',
    'A page that uses the block, on a phone and on a computer. Try it if it does something.',
    'A new block goes in src/blocks.mjs. Carapace’s own blocks can’t be replaced, and one of them can be built on.',
  ),
  layout: kind(
    3,
    'The layout',
    'The frame around every page: the header, the footer and what is in the page’s head.',
    'The home page and one other page, on a phone and on a computer. The menu, the footer and the tab’s title.',
    'A logo, a footer with links or a tag in the head go in the site’s layout. A menu link goes in content/site.json.',
  ),
  pages: kind(
    3,
    'Pages made in code',
    'Pages that are written as code and not as content, such as the page for an address that doesn’t exist.',
    'The page itself on the preview.',
    'A page of words and blocks goes in content/ as a .mdoc file, where the checks read it.',
  ),
  code: kind(
    3,
    'The site’s own code',
    'Code that runs when the site is built, or in a visitor’s browser.',
    'The pages the check’s comment names, on a phone and on a computer.',
    'Something interactive goes in a block of the site’s own, in src/blocks.mjs.',
  ),
  redirects: kind(
    3,
    'Redirects',
    'Where an old address sends a visitor.',
    'Each old address on the preview, to see where it lands.',
    'A redirect for one old address goes in content/redirects.json, where the check reads it. Only a rule with a * needs public/_redirects.',
  ),
  servedCode: kind(
    3,
    'Code served exactly as it is',
    'A script or a whole page that a visitor gets with no check in between.',
    'The file’s own address on the preview.',
    'A script belongs in a block’s own component, where the build checks it. A page belongs in content/.',
  ),
  packages: kind(
    3,
    'What the site installs',
    'The packages the site is built from. Code from a package runs every time the site is built.',
    'Which packages the check’s comment names as new or changed.',
    'An update to Carapace is one change to package.json and the lockfile, and nothing else.',
  ),
  git: kind(
    3,
    'How git treats the site’s files',
    'Which files git leaves out, and how it stores the rest.',
    'Nothing in the preview. The site should look the same.',
    'Nothing, most of the time. A site seldom needs to change these.',
  ),

  checks: kind(
    4,
    'How changes are checked',
    'The checks that run on every change, and the rules on the main branch.',
    undefined,
    'The check workflow runs one command from Carapace’s package and has no reason to change. A new check comes with an update to the package.',
  ),
  build: kind(
    4,
    'How the site is built',
    'The build’s own config. The build runs these files as code, before any check reads them.',
    undefined,
    'A setting goes in carapace.settings.json. A block goes in src/blocks.mjs. A colour or a font goes in src/styles/theme.css.',
  ),
  secrets: kind(
    4,
    'A file of secrets',
    'Keys and passwords. Anything in the repository is readable by everyone who can see it.',
    undefined,
    'A key is a build secret at the host, set in its dashboard, and never a file in the repository.',
  ),
  registry: kind(
    4,
    'Where packages come from',
    'Which server the site’s packages are downloaded from, and what runs when they install.',
    undefined,
    'Packages come from npm. A new package is a change to package.json and the lockfile.',
  ),
  host: kind(
    4,
    'How the site is hosted',
    'The host’s own settings, the security headers, and code that would run at the host.',
    undefined,
    'The build writes the security headers. A host an embed needs goes in carapace.settings.json. A redirect goes in content/redirects.json.',
  ),
  scripts: kind(
    4,
    'Carapace’s helper scripts',
    'Scripts that run on the owner’s computer or an agent’s, such as the check after an edit.',
    undefined,
    'The site’s own code goes in src/. These scripts come with Carapace and are replaced by an update.',
  ),
  instructions: kind(
    4,
    'The instructions agents read',
    'What every agent is told before it changes the site.',
    undefined,
    'A note about this one site goes in SITE.md. Carapace’s own guides come with its package.',
  ),
  odd: kind(
    4,
    'A path that isn’t what it seems',
    'Nothing: git never stores a path like this, so the list of changed files can’t be trusted.',
    undefined,
    'Make the change again from a fresh copy of the site.',
  ),

  rootCode: kind(
    4,
    'A new file at the top of the repository',
    'Unknown. Files at the top are read by the tools that build, host and check the site, and this one is code or a hidden file.',
    undefined,
    'The site’s own code goes in src/. A page goes in content/. A file to serve as it is goes in public/.',
    false,
  ),
  rootOther: kind(
    3,
    'A new file at the top of the repository',
    'Unknown. It isn’t code, and no tool Carapace knows reads it.',
    'Nothing in the preview, most likely. Ask what the file is for.',
    'A page goes in content/. A file to serve as it is goes in public/.',
    false,
  ),
  otherSafe: kind(
    2,
    'A file that can’t run code',
    'Unknown. It is a kind of file that can’t run, in a folder Carapace doesn’t use.',
    'Nothing in the preview, most likely.',
    'A page goes in content/. A file to serve as it is goes in public/.',
    false,
  ),
  otherCode: kind(
    3,
    'Code, or a kind of file Carapace doesn’t know',
    'Unknown. It is code, or a type of file the table doesn’t know, in a folder Carapace doesn’t use.',
    'The pages the check’s comment names. Ask what the file is for.',
    'The site’s own code goes in src/. A page goes in content/.',
    false,
  ),
} as const satisfies Record<string, Kind>;

export type KindId = keyof typeof kinds;

/**
 * File types that can't run: styles, fonts, pictures, sound, data and text. An `.xml` file is not one: opened at
 * its own address it is a document, and a `script` in it written as XHTML runs as part of the site (the guard's
 * review, 2026-12-29). The check reads an `.svg` for that, and nothing reads an `.xml`.
 */
const CANT_RUN = new Set(
  'css woff woff2 ttf otf eot png jpg jpeg webp avif gif svg ico json txt md csv tsv pdf webmanifest yaml yml mp4 webm mp3 ogg wav vtt'.split(' '),
);
/** File types that run, in the build or in a browser. */
const RUNS = new Set('astro ts mts cts js mjs cjs jsx tsx vue svelte sh py html htm php rb'.split(' '));
/** A page or a picture the build makes: what level 1 is. An .svg can hold a script, so it isn't one. */
const PAGE_OR_PICTURE = /\.(mdoc|png|jpe?g|webp|avif|gif)$/;
const STYLE_TYPES = new Set(['css']);
const DESIGN_TYPES = new Set('woff woff2 ttf otf eot png jpg jpeg webp avif gif svg ico txt'.split(' '));

/** Config a build tool runs as code, wherever it sits: PostCSS looks in every folder above a stylesheet. */
const BUILD_CONFIG = /^(astro|markdoc|carapace|postcss|tailwind|vite|vitest|svelte|babel)\.config\.[a-z]+$|^\.postcssrc|^\.babelrc|^tsconfig(\..+)?\.json$|^jsconfig\.json$/;
const LOCKFILES = new Set(['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']);
const REGISTRY = /^\.npmrc$|^\.yarnrc|^\.pnpmfile\.[a-z]+$|^pnpm-workspace\.yaml$|^bunfig\.toml$/;
const HOST_AT_ROOT = /^wrangler\.(jsonc?|toml)$|^netlify\.toml$|^vercel\.json$|^\.node-version$|^\.nvmrc$|^\.tool-versions$/;
/** The host reads these out of `public/`. `_worker.js` can be a folder as well as a file. */
const hostInPublic = (p: string): boolean => p === 'public/_headers' || p === 'public/_routes.json' || p === 'public/_worker.js' || p.startsWith('public/_worker.js/');
// By name, in any folder: an agent reads the one nearest the file it is working on.
const INSTRUCTION_FILES = new Set(['agents.md', 'claude.md', 'gemini.md', '.cursorrules', '.windsurfrules']);
/** `AGENTS.override.md`, `CLAUDE.local.md` and the like, which the same tools read. */
const INSTRUCTION_VARIANT = /^(agents|claude|gemini)\.[^/]+\.md$/;
// docs/blocks.md is the block list a site made before 0.2 holds. It is written from the registry and never edited.
const INSTRUCTION_FOLDERS = ['.claude/', '.cursor/', '.agents/', '.codex/', '.windsurf/', 'docs/agents/', 'docs/blocks.md'];
const TEXT_AT_ROOT = /^(readme|license|licence|changelog|notice)(\.(md|txt))?$/;

/**
 * The kind of file a path is. A path is compared in lower case, so
 * `.GitHub/` and `Package.json` can't slip past a rule. Level 1 alone needs
 * the exact folder `content/`, because that is the only one the build reads.
 */
export function kindOf(path: string): KindId {
  const parts = path.split('/');
  // Git never stores these, so one in a path means the list isn't what it seems.
  if (path === '' || parts.some((part) => part === '' || part === '.' || part === '..')) return 'odd';

  const p = path.toLowerCase();
  const base = p.slice(p.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  const type = dot > 0 ? base.slice(dot + 1) : '';
  const atRoot = parts.length === 1;
  const hidden = p.split('/').some((part) => part.startsWith('.'));
  const cantRun = CANT_RUN.has(type);
  const under = (...folders: string[]): boolean => folders.some((folder) => p.startsWith(folder));

  // Carapace's core, and the files a tool runs or trusts by their name alone.
  if (under('.github/')) return 'checks';
  if (base.startsWith('.env') || base === '.dev.vars') return 'secrets';
  if (BUILD_CONFIG.test(base) || /^src\/content\.config\.[a-z]+$/.test(p) || /^src\/content\/config\.[a-z]+$/.test(p)) return 'build';
  if (REGISTRY.test(base)) return 'registry';
  if (LOCKFILES.has(base) || p === '.carapace-version') return 'packages';
  if ((atRoot && HOST_AT_ROOT.test(base)) || hostInPublic(p) || under('functions/')) return 'host';
  if (under('scripts/')) return 'scripts';
  if (INSTRUCTION_FILES.has(base) || INSTRUCTION_VARIANT.test(base) || under(...INSTRUCTION_FOLDERS)) return 'instructions';

  // The site's own files that a rule names.
  if (p === 'site.md' || (atRoot && TEXT_AT_ROOT.test(base))) return 'notes';
  if (p === '.gitignore' || p === '.gitattributes') return 'git';
  if (p === 'carapace.settings.json') return 'settings';

  if (under('content/')) {
    if (path.startsWith('content/') && !hidden && PAGE_OR_PICTURE.test(p)) return 'content';
    // The two lists the check keeps whole: a redirect can only lead to a page of this site, and a line never leaves the address list.
    if (path === 'content/redirects.json' || path === 'content/addresses.txt') return 'content';
    if (p === 'content/site.json') return 'siteData';
    return cantRun && !hidden ? 'data' : 'otherCode';
  }
  if (under('public/')) {
    if (p === 'public/_redirects') return 'redirects';
    return cantRun ? 'served' : 'servedCode';
  }
  if (under('src/')) {
    if (p === 'src/blocks.mjs' || under('src/blocks/')) return 'blocks';
    if (under('src/layouts/')) return 'layout';
    if (under('src/pages/')) return 'pages';
    // The one stylesheet the check holds to named values. Any other can hold a rule.
    // By its exact name, as the check reads it: on a system that tells Theme.css from theme.css, the other is another file.
    if (path === 'src/styles/theme.css') return 'theme';
    if (STYLE_TYPES.has(type)) return 'styles';
    if (DESIGN_TYPES.has(type)) return 'assets';
    return cantRun ? 'data' : 'code';
  }
  if (under('plugins/', 'behaviours/')) return 'code';

  // No rule names it. The level comes from where it is and what type it is.
  // At the top, a file is refused when it is code or hidden, so a CNAME or a humans.txt isn't.
  if (atRoot) return hidden || RUNS.has(type) ? 'rootCode' : 'rootOther';
  return cantRun && !hidden ? 'otherSafe' : 'otherCode';
}

/** The level of one path. */
export const levelOf = (path: string): Level => kinds[kindOf(path)].level;

export interface Sorted {
  /** The highest level among the paths. 1 when there are none. */
  level: Level;
  /** The kinds at that highest level, in the table's order, each with its paths. */
  top: { id: KindId; kind: Kind; paths: string[] }[];
  /** Every path above level 1, by kind, in the table's order. */
  all: { id: KindId; kind: Kind; paths: string[] }[];
}

/** A change takes the highest level among its files. */
export function sort(paths: readonly string[]): Sorted {
  const by = new Map<KindId, string[]>();
  for (const path of new Set(paths)) {
    const id = kindOf(path);
    by.set(id, [...(by.get(id) ?? []), path]);
  }
  const order = Object.keys(kinds) as KindId[];
  const all = order
    .filter((id) => by.has(id) && kinds[id].level > 1)
    .map((id) => ({ id, kind: kinds[id] as Kind, paths: by.get(id) ?? [] }));
  const level = all.reduce<Level>((most, { kind: { level } }) => (level > most ? level : most), 1);
  return { level, top: all.filter(({ kind }) => kind.level === level), all };
}
