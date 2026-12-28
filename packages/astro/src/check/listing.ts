import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import Markdoc from '@markdoc/markdoc';
import { parse as parseYaml } from 'yaml';
import { siteFile } from '../site.js';
import { siteUrl } from '../found.js';
import { pageFiles } from './index.js';
import type { Problem } from './page.js';

/**
 * What a change does to how the site is listed by search engines, against
 * `main` (SPEC.md, "Found by search: the warnings"). A page that was listed
 * and stops being listed is a risk the owner should read before merging. A
 * new page that starts unlisted is not, and says nothing. Nothing here stops
 * a change: it only makes sure the change says so.
 */

/** True when the page's metadata says `noindex: true`. A page that can't be read counts as listed. */
function unlisted(file: string): boolean {
  try {
    const raw = Markdoc.parse(readFileSync(file, 'utf8')).attributes.frontmatter as string | undefined;
    const data: unknown = raw === undefined ? undefined : parseYaml(raw);
    return typeof data === 'object' && data !== null && (data as Record<string, unknown>).noindex === true;
  } catch {
    return false;
  }
}

/** `content/about.mdoc` is `/about/`. */
const addressOf = (page: string): string => `/${page.replace(/^[^/]+\//, '').replace(/\.mdoc$/, '').replace(/(^|\/)index$/, '$1')}`.replace(/([^/])$/, '$1/');

const address = (root: string): string | undefined => {
  try {
    return siteUrl(root);
  } catch {
    return undefined;
  }
};

const some = (addresses: readonly string[]): string => `${addresses.slice(0, 5).join(', ')}${addresses.length > 5 ? ` and ${addresses.length - 5} more` : ''}`;

export function listingChanges(root: string, main: string): { problems: Problem[]; said?: string } {
  const problems: Problem[] = [];
  let before: string[];
  try {
    before = pageFiles(main);
  } catch {
    // `main` has no content yet, so there is nothing to compare with.
    return { problems };
  }
  const both = before.filter((page) => existsSync(path.join(root, page)));
  const stopped = both.filter((page) => !unlisted(path.join(main, page)) && unlisted(path.join(root, page)));
  const started = both.filter((page) => unlisted(path.join(main, page)) && !unlisted(path.join(root, page)));

  if (stopped.length > 0) {
    const [first = ''] = stopped;
    problems.push({
      level: 'warn',
      file: first,
      line: 1,
      message: `${stopped.length === 1 ? 'This page' : `These ${stopped.length} pages`} will no longer be listed by search engines: ${some(stopped.map(addressOf))}. ${stopped.length === 1 ? 'It was' : 'They were'} listed on main, and this change adds noindex: true.`,
      fix: 'If that is meant, there is nothing to do. If it isn’t, take noindex: true out of the page’s metadata.',
    });
  }

  const was = address(main);
  const now = address(root);
  if (was && now && was !== now) {
    problems.push({
      level: 'warn',
      file: siteFile,
      line: 1,
      message: `The site’s address changes from ${was} to ${now}. Every page’s address in search engines changes with it.`,
      fix: 'If the site has moved, the old address must send visitors to the new one, which is set at the host and not here. If it hasn’t moved, put "url" back.',
    });
  }

  return {
    problems,
    ...(started.length > 0
      ? { said: `${started.length === 1 ? 'This page' : `These ${started.length} pages`} will now be listed by search engines: ${some(started.map(addressOf))}. This change takes noindex: true out.` }
      : {}),
  };
}
