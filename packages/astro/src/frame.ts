import type { Shape } from './frontmatter.js';

/**
 * What the default layout draws around a page beyond the header and the
 * footer: the list of a page's sections, and the menu of the pages in its
 * folder. Both are worked out here, so a test reads them with no build.
 */

export interface Heading {
  depth: number;
  slug: string;
  text: string;
}

/**
 * The sections of a page, for "On this page": its `##` headings, in order.
 * Fewer than two is no list, since one link is not a way round a page.
 */
export function sections(headings: readonly Heading[] = []): { href: string; text: string }[] {
  const list = headings.filter(({ depth, slug, text }) => depth === 2 && slug !== '' && text.trim() !== '');
  return list.length < 2 ? [] : list.map(({ slug, text }) => ({ href: `#${slug}`, text }));
}

export interface MenuPage {
  /** The page's id: `guides/index` or `guides/setup`. */
  id: string;
  title: string;
  order?: number | undefined;
}

export interface MenuItem {
  href: string;
  title: string;
  /** 1 for a page straight inside the folder, 2 for one in a folder inside it. */
  depth: number;
}

const slug = (id: string): string => (id === 'index' ? '' : id.replace(/\/index$/, ''));

/**
 * The menu beside a docs page: every page in the same top folder. The folder's
 * own page comes first. The rest go by `order`, low numbers first, and then by
 * title. A page in a folder inside comes after that folder's own page.
 * A page that is in no folder has no menu.
 */
export function folderMenu(id: string, pages: readonly MenuPage[]): MenuItem[] {
  const [top = '', ...rest] = slug(id).split('/');
  if (top === '' || (rest.length === 0 && !pages.some((page) => slug(page.id).startsWith(`${top}/`)))) return [];
  const inside = pages.filter((page) => slug(page.id) === top || slug(page.id).startsWith(`${top}/`));
  const key = (page: MenuPage): [number, string] => [page.order ?? Number.MAX_SAFE_INTEGER, page.title];
  const byOrder = (a: MenuPage, b: MenuPage): number => {
    const [first, name] = key(a);
    const [second, other] = key(b);
    return first - second || name.localeCompare(other);
  };
  // Walk the folder as a tree: a folder's own page, then what is inside it.
  const walk = (folder: string, depth: number): MenuItem[] => {
    const here = inside.filter((page) => {
      const path = slug(page.id);
      return path !== folder && path.startsWith(`${folder}/`) && !path.slice(folder.length + 1).includes('/');
    });
    // A folder with pages and no page of its own still shows its pages, one step in.
    const folders = [...new Set(inside.map((page) => slug(page.id)).filter((path) => path.startsWith(`${folder}/`) && path.slice(folder.length + 1).includes('/')).map((path) => `${folder}/${path.slice(folder.length + 1).split('/')[0]}`))].filter(
      (path) => !here.some((page) => slug(page.id) === path),
    );
    return [
      ...here.sort(byOrder).flatMap((page) => [{ href: `/${slug(page.id)}/`, title: page.title, depth }, ...walk(slug(page.id), depth + 1)]),
      ...folders.sort().flatMap((path) => walk(path, depth + 1)),
    ];
  };
  const own = inside.find((page) => slug(page.id) === top);
  return [...(own ? [{ href: `/${top}/`, title: own.title, depth: 1 }] : []), ...walk(top, 1)];
}

/** The class the layout puts on the page for its shape. A page with none is a column of text. */
export const shapeClass = (shape: Shape | undefined): string => (shape ? ` shape-${shape}` : '');
