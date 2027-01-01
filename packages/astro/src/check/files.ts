import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { contentFolder } from '../folders.js';
import { kindOf, kinds } from '../levels.js';
import { aboutRow, type Problem } from './page.js';
import { checkSvg } from './svg.js';

/**
 * What the files that can't run code hold (step L5, points 1 and 2). A stylesheet, a data file and a
 * picture can't run, which is why a change to one may one day pass with nobody asked. Before that, the
 * check has to read them: a stylesheet can still load from another site, a data file can be broken, an
 * SVG can hold a script, and a link file or a submodule is not the file it looks like.
 *
 * Each of these is refused (Mike, 2026-12-29). The harm an owner wouldn't notice, further down, stays a warning.
 * It reads files and nothing else, before any code from the change runs.
 */

/** Folders nobody wrote: what was installed, what was built, and git's own. */
const skipped = new Set(['node_modules', '.git', 'dist', '.astro', '.wrangler', '.carapace']);

export interface RepoFile {
  /** From the site's root, with forward slashes. */
  file: string;
  /** A link to another file or folder, and not a file of its own. */
  link: boolean;
}

/** Every file in the site's folder, and every link, in order. A link is never followed. */
export function repoFiles(root: string): RepoFile[] {
  const found: RepoFile[] = [];
  const walk = (folder: string): void => {
    for (const entry of readdirSync(path.join(root, folder), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = folder ? `${folder}/${entry.name}` : entry.name;
      // A link named as a folder nobody wrote is one of those: a node_modules shared between working copies.
      if (entry.isSymbolicLink()) {
        if (!skipped.has(entry.name)) found.push({ file, link: true });
      }
      else if (entry.isDirectory()) {
        if (!skipped.has(entry.name)) walk(file);
      } else if (entry.isFile()) found.push({ file, link: false });
    }
  };
  walk('');
  return found;
}

const warn = (file: string, line: number, message: string, fix: string): Problem => ({ level: 'warn', file, line, message, fix });
/** A finding that is wrong nearly every time it matches, so the change is refused (agreed by Mike on 2026-12-29). */
const refuse = (file: string, line: number, message: string, fix: string): Problem => ({ level: 'error', file, line, message, fix });
const typeOf = (file: string): string => file.slice(file.lastIndexOf('.') + 1).toLowerCase();
const lineAt = (text: string, at: number): number => text.slice(0, at).split('\n').length;
/**
 * A file that can't run code, by the one table every part of Carapace reads. A stylesheet of the site's own is
 * read here too: it waits for the owner because a rule can hide a page, and it still may not load from another site.
 */
const cantRun = (file: string): boolean => kinds[kindOf(file)].level === 2 || kindOf(file) === 'styles';

/** A link file or a submodule outside `content/`. The ones in `content/` are refused already, by `linkProblems`. */
export function linksOutsideContent(root: string, files: readonly RepoFile[]): Problem[] {
  const links = files
    .filter(({ file, link }) => link && !file.startsWith(`${contentFolder}/`))
    .map(({ file }) => refuse(file, 1, 'This is a link to another file or folder (a symlink), not a file of its own.', 'Delete the link, and put a real copy of the file in its place if the site needs it.'));
  const modules = existsSync(path.join(root, '.gitmodules'))
    ? [refuse('.gitmodules', 1, 'This site holds another repository inside it (a git submodule).', 'Take the submodule out, and copy in the files the site needs. A change inside a submodule is not shown in a pull request, so no check reads it.')]
    : [];
  return [...links, ...modules];
}

/** Another site's address at the start of what a stylesheet loads: `https://`, `http://` or `//`. */
const elsewhere = /^(?:https?:)?\/\/([^/'")\s]+)/i;

/** A stylesheet that loads from another site, by `@import` or by `url()`. */
export function stylesheetProblems(file: string, source: string): Problem[] {
  // Comments are blanked and not cut, so every line keeps its number.
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
  const found: Problem[] = [];
  for (const match of text.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)|url\(\s*["']?([^"')\s]+)/gi)) {
    const host = elsewhere.exec(match[1] ?? match[2] ?? '')?.[1];
    if (!host) continue;
    found.push(
      refuse(
        file,
        lineAt(text, match.index),
        `This stylesheet loads from another site, ${host}.`,
        'Save the font, the picture or the stylesheet in src/assets/ and load it from there. A visitor’s browser then asks only this site, and the page’s own policy lets it through.',
      ),
    );
  }
  return found;
}

/** A data file that doesn't parse. `.json` and `.webmanifest` are JSON, and `.yaml` and `.yml` are YAML. */
export function dataProblems(file: string, source: string): Problem[] {
  const type = typeOf(file);
  try {
    if (type === 'json' || type === 'webmanifest') JSON.parse(source);
    else if (type === 'yaml' || type === 'yml') parseYaml(source);
    return [];
  } catch (error) {
    const said = error instanceof Error ? error.message : String(error);
    const line = Number(/line (\d+)/.exec(said)?.[1] ?? 1);
    return [refuse(file, Number.isInteger(line) && line >= 1 ? line : 1, 'This data file can’t be read.', `Fix it so it parses: ${said.split('\n')[0]?.slice(0, 160)}`)];
  }
}

/** A picture served exactly as it is, and how large one may be before a visitor on a phone feels it. */
const servedPicture = /\.(png|jpe?g|webp|avif|gif)$/i;
export const largestServed = 500_000;

/**
 * True when a JPEG still says where it was taken: its Exif block has a GPS entry (tag 0x8825 in the first
 * folder of tags). The build strips this from every picture it makes, and never touches one in `public/`.
 */
export function saysWhere(picture: Buffer): boolean {
  const at = picture.indexOf(Buffer.from('Exif\0\0'));
  if (at < 0) return false;
  const tiff = picture.subarray(at + 6, at + 6 + 65_536);
  const little = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (offset: number): number => (little ? tiff.readUInt16LE(offset) : tiff.readUInt16BE(offset));
  const u32 = (offset: number): number => (little ? tiff.readUInt32LE(offset) : tiff.readUInt32BE(offset));
  try {
    const folder = u32(4);
    const entries = u16(folder);
    for (let entry = 0; entry < entries; entry++) if (u16(folder + 2 + entry * 12) === 0x8825) return true;
  } catch {
    // A block cut short or written wrongly says nothing.
  }
  return false;
}

/** `robots.txt` that tells every search engine to stay out of the whole site: `Disallow: /` under `User-agent: *`. */
export function robotsProblems(file: string, source: string): Problem[] {
  let everyone = false;
  let rules = false;
  const lines = source.split('\n');
  for (const [at, written] of lines.entries()) {
    const [name = '', ...rest] = written.replace(/#.*$/, '').split(':');
    const value = rest.join(':').trim();
    const field = name.trim().toLowerCase();
    if (field === 'user-agent') {
      // A new group starts at the first User-agent after a rule.
      if (rules) everyone = false;
      rules = false;
      everyone ||= value === '*';
    } else if (field === 'disallow' || field === 'allow') {
      rules = true;
      if (everyone && field === 'disallow' && value === '/') {
        return [warn(file, at + 1, 'This tells every search engine to stay out of the whole site.', 'If that is meant, there is nothing to do. If it isn’t, take the line out. To keep one page out of search, write noindex: true in that page’s metadata.')];
      }
    }
  }
  return [];
}

/** A line of the host's own redirects file that sends a visitor to another site. */
export function redirectProblems(file: string, source: string): Problem[] {
  return source.split('\n').flatMap((written, at) => {
    const [from, to] = written.replace(/#.*$/, '').trim().split(/\s+/);
    const host = from && to ? elsewhere.exec(to)?.[1] : undefined;
    return host ? [warn(file, at + 1, `This sends a visitor from ${from} to another site, ${host}.`, 'If that is meant, there is nothing to do. Whoever approves this change should know the address leaves the site.')] : [];
  });
}

/**
 * Harm an owner wouldn't notice (step L5, point 3), each a warning: nothing here is wrong in itself, and
 * each can be exactly what was meant. So each says what it does, and what to do if it wasn't.
 */
export function harmProblems(root: string, files: readonly RepoFile[]): Problem[] {
  const read = (file: string): string => readFileSync(path.join(root, file), 'utf8');
  const has = (file: string): boolean => files.some((each) => each.file === file && !each.link);
  const home = `${contentFolder}/index.mdoc`;
  // Read as the build reads it, so `noindex: true # for now` counts too.
  let hidden = false;
  if (has(home)) {
    try {
      const data: unknown = parseYaml(/^---\r?\n([\s\S]*?)\r?\n---/.exec(read(home))?.[1] ?? '');
      hidden = typeof data === 'object' && data !== null && (data as Record<string, unknown>).noindex === true;
    } catch {
      // Metadata that can't be read is the page check's to report.
    }
  }
  const redirects = has('public/_redirects') ? aboutRow('outside', redirectProblems('public/_redirects', read('public/_redirects'))) : [];
  const harm = [
    ...(has('public/robots.txt') ? robotsProblems('public/robots.txt', read('public/robots.txt')) : []),
    ...(hidden
      ? [warn(home, 1 + read(home).split('\n').findIndex((line) => /^noindex\s*:/.test(line)), 'The home page is hidden from search engines.', 'If that is meant, there is nothing to do. If it isn’t, take noindex: true out of its metadata.')]
      : []),
    ...files
      .filter(({ file, link }) => !link && file.startsWith('public/') && servedPicture.test(file))
      .flatMap(({ file }) => {
        const { size } = statSync(path.join(root, file));
        const heavy =
          size > largestServed
            ? [warn(file, 1, `This picture is ${Math.round(size / 1000).toLocaleString('en-US')} KB, and a file in public/ is sent to every visitor exactly as it is.`, 'A picture for a page goes beside the page in content/, where the build makes it small enough for a phone. For one that has to stay here, save it smaller.')]
            : [];
        // Only a JPEG is read, and only one small enough to be a photo for a page.
        const located =
          /\.jpe?g$/i.test(file) && size <= 50_000_000 && saysWhere(readFileSync(path.join(root, file)))
            ? [warn(file, 1, 'This photo still says where it was taken, and a file in public/ is sent to every visitor exactly as it is.', 'Put the photo beside the page that shows it, in content/, where the build takes the location out. For one that has to stay here, save it again with the location off.')]
            : [];
        return [...heavy, ...located];
      }),
  ];
  // A redirect that leaves the site is the table's row for outside sites. The rest are harm an owner wouldn't notice.
  return [...aboutRow('harm', harm), ...redirects];
}

/** Everything the files that can't run code say about themselves, outside `content/`, which has its own checks. */
export function fileProblems(root: string): Problem[] {
  const files = repoFiles(root);
  const read = (file: string): string => readFileSync(path.join(root, file), 'utf8');
  const outside = files.filter(({ file, link }) => !link && !file.startsWith(`${contentFolder}/`) && cantRun(file));
  return [
    ...aboutRow('place', linksOutsideContent(root, files)),
    ...harmProblems(root, files),
    ...outside.flatMap(({ file }) => {
      const type = typeOf(file);
      if (type === 'css') return aboutRow('outside', stylesheetProblems(file, read(file)));
      if (['json', 'webmanifest', 'yaml', 'yml'].includes(type)) return dataProblems(file, read(file));
      // An SVG is refused once it is built. Here it is said earlier, while it is still one file to fix.
      if (type === 'svg') return checkSvg(readFileSync(path.join(root, file))).map((problem): Problem => ({ ...problem, file, about: 'place' }));
      return [];
    }),
  ];
}
