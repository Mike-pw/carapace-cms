import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { addressProblems, readRedirects } from '../addresses.js';
import { contentFolder } from '../folders.js';
import { formatPage } from '../format.js';
import { listOf, pagedBlock } from '../lists.js';
import { isTemplate, templatesIn, templateName, underscoreFilesIn } from '../template.js';
import { siteBusinessAt } from '../found.js';
import { builtFormProblems, formProblems, jsonLines } from '../forms.js';
import { themeProblems } from '../theme.js';
import { configFile, configLine, legacyFiles } from '../legacy.js';
import { settingsFile } from '../settings-file.js';
import { ownPrefix, type CarapacePlugin, type Site } from '../plugin.js';
import type { Settings } from '../settings.js';
import { isVersion, packageVersion, versionFile } from '../version.js';
import { a11yProblems } from './a11y.js';
import { budgetProblems } from './budget.js';
import { searchProblems } from './search.js';
import { fileReader, htmlProblems } from './html.js';
import { aboutRow, checkPage, type FindFile, type Problem } from './page.js';
import { codeProblems } from './code.js';
import { fileProblems } from './files.js';
import { builtKeyProblems, keyProblems } from './keys.js';
import { askProblems, placeProblems } from './places.js';
import { linkProblems, svgProblems } from './svg.js';
import { noAddressProblems, siteFileBroken, siteFileProblems, siteKeyProblems, siteAddressProblems } from './site-file.js';

/** What the check says of a page `carapace format` would change. The page still builds, so the built pages are checked all the same. */
export const needsTidying = 'The page needs tidying, from this line on.';

/**
 * A site built under a path (`base: '/docs/'` in the Astro config). A Carapace site lives at the root of its
 * address: the default layout's links to the home page, the breadcrumb and a folder's menu all start at `/`,
 * so under a path they lead outside the site. Said once, as a warning, since a layout of the site's own may get it right.
 */
export function basePathProblems(root: string, base: string): Problem[] {
  if (base === '/' || base === '') return [];
  const file = configFile(root);
  const lines = file && existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const index = lines.findIndex((line) => /\bbase\s*:/.test(line));
  return [
    {
      level: 'warn',
      file: file ? path.basename(file) : 'astro.config.mjs',
      line: index === -1 ? 1 : index + 1,
      message: `This site is built under ${base}, and a Carapace site lives at the root of its address. The site’s name in the header, the breadcrumb and a folder’s menu link to / and so lead outside the site.`,
      fix: 'Take `base` out of the Astro config and give the site an address of its own, such as docs.example.com. In a layout of your own, start those links with import.meta.env.BASE_URL.',
    },
  ];
}

/** A file a page names, looked for from the page's own folder. */
const findFrom =
  (root: string, page: string): FindFile =>
  (src) => {
    const file = path.resolve(root, path.dirname(page), src.replace(/[?#].*$/, ''));
    return {
      file,
      path: path.relative(root, file).split(path.sep).join('/'),
      exists: statSync(file, { throwIfNoEntry: false })?.isFile() ?? false,
    };
  };

/**
 * The legacy list, said out loud on every run: a warning for each page on it,
 * and for each entry that names no file. The list is meant to shrink to nothing.
 */
function legacyProblems(root: string, patterns: readonly string[]): Problem[] {
  const { files, unmatched } = legacyFiles(root, patterns);
  return [
    ...files.map(
      (file): Problem => ({
        level: 'warn',
        file,
        line: 1,
        message: 'This page is on the legacy list, so the allow-list and the Content Security Policy skip it.',
        fix: 'Bring the page inside the rules, then take it off the list: carapace({ legacy: [...] }) in astro.config.mjs.',
      }),
    ),
    ...unmatched.map((pattern): Problem => {
      const { file, line } = configLine(root, pattern);
      return {
        level: 'warn',
        file,
        line,
        message: `The legacy list names '${pattern}', and no file matches it.`,
        fix: `Remove '${pattern}' from carapace({ legacy: [...] }).`,
      };
    }),
  ];
}

/**
 * Each page in canonical form, so a migration's diff is only what it changed.
 * A page the formatter would change the meaning of gets its own message, since
 * running `carapace format` wouldn't fix it.
 */
function formatProblems(pages: Site['pages']): Problem[] {
  return pages.flatMap(({ file, source }): Problem[] => {
    const result = formatPage(source);
    if (result.status === 'changed') {
      return [
        {
          level: 'error',
          file,
          line: result.line,
          message: needsTidying,
          fix: 'Run carapace format. It changes no words.',
        },
      ];
    }
    // A refusal the content check makes on its own is said once, by the content check.
    if (result.status === 'refused' && !result.checked) {
      return [{ level: 'error', file, line: result.line, message: result.message, fix: result.fix }];
    }
    return [];
  });
}

/** The version file, which says which Carapace version the content was last migrated to. */
function versionProblems(root: string): Problem[] {
  const write = `Write ${packageVersion}, the installed version of @carapace-cms/astro, in a file named ${versionFile} at the site's root, and commit it.`;
  let text: string;
  try {
    text = readFileSync(path.join(root, versionFile), 'utf8').trim();
  } catch {
    return [{ level: 'error', file: versionFile, line: 1, message: `The site has no ${versionFile} file.`, fix: write }];
  }
  if (!isVersion(text)) {
    return [
      {
        level: 'error',
        file: versionFile,
        line: 1,
        message: `${versionFile} should hold a version such as ${packageVersion}, and it holds '${text}'.`,
        fix: write,
      },
    ];
  }
  return [];
}

/** The settings a site still writes under an old name, each a warning until 1.0. */
function oldSettings(root: string, settings: Settings): Problem[] {
  if (!settings.oldListsName) return [];
  let at: number | undefined;
  try {
    at = jsonLines(readFileSync(path.join(root, settingsFile), 'utf8').replace(/^\uFEFF/, '')).get('lists');
  } catch {
    // No settings file, so the name is in the Astro config.
  }
  const { file, line } = at === undefined ? configLine(root, 'lists') : { file: settingsFile, line: at };
  return [{ level: 'warn', file, line, message: "The setting 'lists' is now 'collections'. The old name stops working in 1.0.", fix: 'Rename "lists" to "collections". What it holds stays as it is.' }];
}

/** `content/drinks/index.mdoc` and `content/drinks.mdoc` are both the folder `drinks`, and the home page is the empty one. */
const folderOf = (file: string): string => file.replace(new RegExp(`^${contentFolder}/`), '').replace(/\.mdoc$/, '').replace(/(^|\/)index$/, '');

function partClashes(pages: Site['pages']): Problem[] {
  const paged = new Map(pages.flatMap(({ source, file }) => (pagedBlock(source) ? [[folderOf(file), file] as const] : [])));
  if (paged.size === 0) return [];
  return pages.flatMap(({ file }) => {
    const [, folder = '', number] = /^(?:(.*)\/)?(\d+)$/.exec(folderOf(file)) ?? [];
    const list = number === undefined ? undefined : paged.get(folder);
    return list === undefined
      ? []
      : [{ level: 'error' as const, file, line: 1, message: `This page's address is one that ${list} uses for a later page of its collection.`, fix: 'Give the file a name that is not only a number.' }];
  });
}

/**
 * Carapace's own checks, as plugins. They run first, through the same `check`
 * hook a site's plugin uses, so nothing about them is special.
 */
export function ownChecks(settings: Settings): CarapacePlugin[] {
  return [
    {
      // Each page against the schema, the registry and the site's settings.
      name: `${ownPrefix}content`,
      check: (site) =>
        site.built
          ? []
          : ((facts, templates) => [
              // An entry of a collection with a template is held to it: the template may draw the title.
              ...site.pages.flatMap(({ source, file }) => {
                const template = templates[listOf(file, settings.lists) ?? ''];
                return checkPage(source, file, settings, findFrom(site.root, file), template ? { ...facts, template: { title: template.title, shows: template.shows } } : facts);
              }),
              // A collection's template is read like a page. Any other file whose name starts with _ is no page, and says so.
              ...underscoreFilesIn(site.root).flatMap((file): Problem[] =>
                isTemplate(file)
                  ? [...checkPage(readFileSync(path.join(site.root, file), 'utf8'), file, settings, findFrom(site.root, file), facts), ...formatProblems([{ file, source: readFileSync(path.join(site.root, file), 'utf8'), data: {} }])]
                  : [
                      {
                        level: 'warn',
                        file,
                        line: 1,
                        message: `A file whose name starts with _ is never a page, so this one is not built.`,
                        fix: `Rename it without the _ to make it a page. Only ${templateName}.mdoc, a collection's template, has a meaning.`,
                      },
                    ],
              ),
            ])({ business: siteBusinessAt(site.root) !== undefined || siteFileBroken(site.root) !== undefined }, templatesIn(site.root, settings.lists)),
    },
    {
      // A page that splits a collection over pages takes the addresses /drinks/2/, /drinks/3/. No other page may have one.
      name: `${ownPrefix}parts`,
      check: (site) => (site.built ? [] : partClashes(site.pages)),
    },
    {
      // Each page in the form carapace format writes.
      name: `${ownPrefix}format`,
      check: (site) => (site.built ? [] : formatProblems(site.pages)),
    },
    {
      // content/site.json: a file that doesn't parse, an address that isn't one, a key that is a slip of a setting,
      // and a finished site that doesn't say its address.
      name: `${ownPrefix}site-file`,
      check: (site) => (site.built ? noAddressProblems(site.root, site.built.pages) : [...siteFileProblems(site.root), ...siteKeyProblems(site.root), ...siteAddressProblems(site.root)]),
    },
    {
      name: `${ownPrefix}settings`,
      check: (site) => (site.built ? [] : oldSettings(site.root, settings)),
    },
    {
      // The site says which version its content is at. Migrations start from it.
      name: `${ownPrefix}version`,
      check: (site) => (site.built ? [] : versionProblems(site.root)),
    },
    {
      // A site built under a path. Known only once the build has read the Astro config.
      name: `${ownPrefix}base-path`,
      check: (site) => (site.built ? basePathProblems(site.root, site.built.base) : []),
    },
    {
      // The second look, at the pages a browser will get. Before the build, it names the pages that will skip it.
      name: `${ownPrefix}allow-list`,
      check: (site) => {
        if (!site.built) return legacyProblems(site.root, settings.legacy);
        const read = fileReader(site.built.dir, site.built.base);
        return site.built.pages.flatMap(({ html, file }) => htmlProblems(html, file, { embeds: settings.embeds, read }));
      },
    },
    {
      // What a built page needs for a person who can't see it, or who uses a keyboard.
      name: `${ownPrefix}a11y`,
      check: (site) => (site.built ? site.built.pages.flatMap(({ html, file }) => a11yProblems(html, file)) : []),
    },
    {
      // Across the built pages: a title and a description of each page's own, and a link to each from another.
      name: `${ownPrefix}search`,
      check: (site) => (site.built ? searchProblems(site.built.pages, site.built.base) : []),
    },
    {
      // What makes a built page slow on a phone: its weight, a large picture, many fonts, a script that holds the page.
      name: `${ownPrefix}budgets`,
      check: (site) => (site.built ? budgetProblems(site.built.pages, fileReader(site.built.dir, site.built.base)) : []),
    },
    {
      // Old addresses keep answering. Before the build, the redirect list as written. After it, against the pages the site has.
      name: `${ownPrefix}addresses`,
      check: (site) => (site.built ? addressProblems(site) : readRedirects(site.root).problems),
    },
    {
      // The forms as the settings define them. After the build, each one's thank-you page against the pages the site has.
      name: `${ownPrefix}forms`,
      check: (site) => (site.built ? builtFormProblems(site, settings.forms) : formProblems(site.root, settings.forms)),
    },
    {
      // The theme in the site's own stylesheet: a name Carapace doesn't have, and text that can't be read.
      name: `${ownPrefix}theme`,
      check: (site) => (site.built ? [] : themeProblems(site.root)),
    },
    {
      // A link file in content/, which looks like content and can point at code.
      name: `${ownPrefix}links`,
      check: (site) => (site.built ? [] : linkProblems(site.root)),
    },
    {
      // What the files that can't run code hold, outside content/: a link, a submodule, a stylesheet that loads
      // from another site, a data file that doesn't parse, an SVG with a script. Each is refused. The harm an owner wouldn't notice is a warning.
      name: `${ownPrefix}files`,
      check: (site) => (site.built ? [] : fileProblems(site.root)),
    },
    {
      // A key in a known format, in any file of the site and in any built file, and a file that is a secret by its name.
      name: `${ownPrefix}keys`,
      check: (site) => aboutRow('secrets', site.built ? builtKeyProblems(site.built.dir) : keyProblems(site.root)),
    },
    {
      // Out of place: a program or an archive, a direction mark, a line nobody could read. After the build, a page that asks for a password or a card.
      name: `${ownPrefix}places`,
      check: (site) => aboutRow('place', site.built ? askProblems(site.built.pages) : placeProblems(site.root)),
    },
    {
      // What the site's own code can reach while the site is built: the environment, the network, files, a program (step L6).
      name: `${ownPrefix}code`,
      check: (site) => (site.built ? [] : aboutRow('code', codeProblems(site.root))),
    },
    {
      // An SVG image is a document that can hold a script. Before the build, the ones in content/. After it, every one a browser can ask for.
      name: `${ownPrefix}images`,
      check: (site) =>
        site.built
          ? svgProblems(site.built.dir, (file) => file)
          : svgProblems(path.join(site.root, contentFolder), (file) => `${contentFolder}/${file}`),
    },
  ];
}
