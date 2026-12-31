import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import opentype, { type Font } from 'opentype.js';
import { address, builtPages } from './check/html.js';
import { siteStylesFile, siteThemeFile } from './folders.js';

/**
 * The share image: the picture a link to a page shows when it is shared. The
 * build draws one for every page from one template (the site's name, the
 * page's title and its description) so nobody makes them by hand.
 *
 * No browser is needed. The words are turned into shapes with the font this
 * package ships, so the picture is the same on every machine, and `sharp`,
 * which Astro installs for its own images, turns the drawing into a PNG.
 */

export const shareWidth = 1200;
export const shareHeight = 630;
/** The folder of the built site the pictures go in. */
export const shareFolder = '_share';

const fontFile = fileURLToPath(new URL('../fonts/Manrope.ttf', import.meta.url));
const pad = 80;
const defaultAccent = '#2f5bd3';
const ink = '#0d1b2a';
const quiet = '#445566';

/** How bright a `#rgb` or `#rrggbb` colour is, from 0 (black) to 1 (white), as WCAG counts it. */
function brightness(colour: string): number {
  const hex = colour.length === 4 ? [...colour.slice(1)].map((digit) => digit + digit).join('') : colour.slice(1);
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** True when words in this colour read well on the picture's white: 3 to 1, the mark for large letters. */
export const readsOnWhite = (colour: string): boolean => 1.05 / (brightness(colour) + 0.05) >= 3;

let loaded: Font | undefined;
function font(): Font {
  if (!loaded) {
    const bytes = readFileSync(fontFile);
    loaded = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }
  return loaded;
}

/** True when the font can draw every character. A title in a script it doesn't hold gets no picture. */
function drawable(text: string): boolean {
  return [...text].every((character) => /\s/.test(character) || font().charToGlyphIndex(character) !== 0);
}

/** Words into lines no wider than `max`. Past `most` lines the last one ends with "…". */
function wrap(text: string, size: number, max: number, most: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && font().getAdvanceWidth(next, size) > max) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= most) return lines;
  let last = lines[most - 1] ?? '';
  while (last && font().getAdvanceWidth(`${last}…`, size) > max) last = last.replace(/\s*\S+$/, '');
  return [...lines.slice(0, most - 1), `${last}…`];
}

export interface ShareWords {
  /** The site's name, or an empty string. */
  name: string;
  title: string;
  description: string;
  /** The colour of the panel on the right, of the button, and of the name when it reads on white. `#rgb` or `#rrggbb`. */
  accent?: string;
  /** The words on the button at the foot: what a person who follows the link does next. With none, no button. */
  action?: string;
  /** True when the site's logo is laid over the top left afterwards, so the name is left out. */
  logo?: boolean;
}

/** Where the words stop and the graphic starts, and the box a logo is fitted into. */
const graphicFrom = 820;
export const logoBox = { left: pad, top: 64, width: 360, height: 64 };

/** The graphic on the right: a panel in the site's colour, with rings and discs cut from its own tints. No picture is read. */
function graphic(accent: string): string {
  const light = readsOnWhite(accent) ? '#ffffff' : ink;
  const [w, h] = [shareWidth - graphicFrom, shareHeight];
  return (
    `<clipPath id="panel"><rect x="${graphicFrom}" width="${w}" height="${h}"/></clipPath>` +
    `<g clip-path="url(#panel)"><g transform="translate(${graphicFrom} 0)">` +
    `<rect width="${w}" height="${h}" fill="${accent}"/>` +
    `<circle cx="${w}" cy="0" r="250" fill="${light}" fill-opacity="0.12"/>` +
    `<circle cx="${w}" cy="0" r="150" fill="${light}" fill-opacity="0.14"/>` +
    `<circle cx="70" cy="${h - 60}" r="190" fill="none" stroke="${light}" stroke-opacity="0.22" stroke-width="28"/>` +
    `<circle cx="${w - 110}" cy="${h / 2 + 20}" r="62" fill="${light}" fill-opacity="0.9"/>` +
    `</g></g>`
  );
}

/**
 * The picture as SVG, or undefined when the font can't draw the words. The
 * words are on the left: the name, the title, the description and a button.
 * A long title gets smaller letters, down to three sizes, and then an ellipsis.
 */
export function shareSvg({ name, title, description, accent = defaultAccent, action = '', logo = false }: ShareWords): string | undefined {
  if (!drawable(`${name}${title}${description}${action}…`)) return undefined;
  const width = graphicFrom - pad * 2;
  const shapes: string[] = [];
  let y = logoBox.top;
  const draw = (lines: readonly string[], size: number, colour: string, weight: number, gap: number): void => {
    font().variation.set({ wght: weight });
    for (const line of lines) {
      y += size * 1.15;
      shapes.push(`<path fill="${colour}" d="${font().getPath(line, pad, y, size).toPathData(1)}"/>`);
    }
    y += gap;
  };
  // The name is in the site's colour when that reads on white, and in the heading's colour when it doesn't.
  if (logo) y += logoBox.height + 44;
  else if (name && name !== title) draw(wrap(name, 30, width, 1), 30, readsOnWhite(accent) ? accent : ink, 700, 40);
  else y += 20;
  font().variation.set({ wght: 700 });
  const size = [64, 54, 46].find((letters) => wrap(title, letters, width, 99).length <= 3) ?? 46;
  draw(wrap(title, size, width, 3), size, ink, 700, 26);

  // The button sits at the foot, and the description takes the room that is left above it.
  const button = action ? { height: 64, size: 28 } : undefined;
  const foot = shareHeight - pad - (button ? button.height + 44 : 0);
  font().variation.set({ wght: 400 });
  const room = Math.max(0, Math.min(3, Math.floor((foot - y) / (30 * 1.15))));
  if (description && room > 0) draw(wrap(description, 30, width, room), 30, quiet, 400, 0);
  if (button) {
    font().variation.set({ wght: 700 });
    const [words] = wrap(action, button.size, width - 72, 1);
    const wide = font().getAdvanceWidth(words ?? '', button.size) + 72;
    const top = shareHeight - pad - button.height;
    shapes.push(`<rect x="${pad}" y="${top}" width="${Math.round(wide)}" height="${button.height}" rx="${button.height / 2}" fill="${accent}"/>`);
    shapes.push(`<path fill="${readsOnWhite(accent) ? '#ffffff' : ink}" d="${font().getPath(words ?? '', pad + 36, top + button.height / 2 + button.size * 0.35, button.size).toPathData(1)}"/>`);
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${shareWidth}" height="${shareHeight}">` +
    `<rect width="${shareWidth}" height="${shareHeight}" fill="#ffffff"/>${graphic(accent)}${shapes.join('')}</svg>`
  );
}

/** The site's accent colour: the first `--accent` in its own stylesheet that is a plain hex colour. */
export function siteAccent(root: string): string | undefined {
  // The site's own stylesheet loads last, so a value there wins over the theme's.
  for (const name of [siteStylesFile, siteThemeFile]) {
    const file = path.resolve(root, name);
    if (!existsSync(file)) continue;
    const found = /--accent\s*:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\s*[;}]/i.exec(readFileSync(file, 'utf8'));
    if (found?.[1]) return found[1];
  }
  return undefined;
}

interface Drawing {
  png(): Drawing;
  resize(options: { width: number; height: number; fit: 'inside'; withoutEnlargement?: boolean }): Drawing;
  composite(over: { input: Buffer; left: number; top: number }[]): Drawing;
  toBuffer(): Promise<Buffer>;
}
type Sharp = (input: Buffer, options?: { density?: number }) => Drawing;

/** Where a site keeps its logo, by the layout guide: `src/assets/logo.svg`, or a `.png`, `.webp` or `.jpg` of the same name. */
export function logoFile(root: string): string | undefined {
  return ['svg', 'png', 'webp', 'jpg'].map((kind) => path.resolve(root, 'src/assets', `logo.${kind}`)).find((file) => existsSync(file));
}

/** The logo as a picture that fits its box, or undefined when the file can't be read as one. */
async function logoPicture(sharp: Sharp, file: string): Promise<Buffer | undefined> {
  try {
    // A drawing is read at four times its size, so its edges are sharp once it is fitted.
    const read = sharp(readFileSync(file), file.endsWith('.svg') ? { density: 288 } : undefined);
    return await read.resize({ width: logoBox.width, height: logoBox.height, fit: 'inside' }).png().toBuffer();
  } catch {
    return undefined;
  }
}

/** `sharp`, from where the site or Astro has it. Astro installs it for its own images, and may not. */
async function loadSharp(root: string): Promise<Sharp | undefined> {
  const from = [path.join(root, 'package.json')];
  try {
    from.push(createRequire(from[0] as string).resolve('astro/package.json'));
  } catch {
    // The site has no Astro of its own to look beside.
  }
  from.push(fileURLToPath(import.meta.url));
  for (const start of from) {
    try {
      const file = createRequire(start).resolve('sharp');
      const module = (await import(pathToFileURL(file).href)) as { default: Sharp };
      return module.default;
    } catch {
      // Not here. Try the next place.
    }
  }
  return undefined;
}

const escaped = (text: string): string => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const plain = (text: string): string =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(?:39|x27);/gi, "'").replace(/&amp;/g, '&').trim();

function meta(html: string, key: string): string | undefined {
  const tag = new RegExp(`<meta\\s[^>]*(?:name|property)=["']${key}["'][^>]*>`, 'i').exec(html)?.[0];
  const content = tag && /content=(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  return content ? plain(content[1] ?? content[2] ?? '') : undefined;
}

export interface Shared {
  /** How many pictures this build drew. */
  drawn: number;
  /** Why it drew none, when there is a reason to give. */
  why?: string;
}

/** What the picture's button says. A page with neither gets no button. */
export interface ShareActions {
  /** On an article: "Read more", in the site's words. */
  article?: string;
  /** On any other page: the words of the site's own main button, from `action` in `content/site.json`. */
  site?: string;
}

/**
 * Draws a share image for every page of a built site that names none, and
 * writes its tags into the page's head. `site` is the site's address, which
 * the tag needs whole, and `base` its base path, ending in a slash.
 *
 * Left alone: a page that already has `og:image`, the page for a missing
 * address, a page that says `noindex`, and a page whose words the font can't
 * draw.
 */
export async function writeShareImages(dir: string, root: string, site: string | undefined, base: string, name: string, actions: ShareActions = {}): Promise<Shared> {
  if (!site) return { drawn: 0 };
  const pages = builtPages(dir)
    .filter((file) => file !== '404.html')
    .map((file) => ({ file, html: readFileSync(path.join(dir, file), 'utf8') }))
    .filter(({ html }) => !/property=["']og:image["']/i.test(html) && !/<meta\s[^>]*name=["']?robots["']?[^>]*noindex/i.test(html) && /<\/head>/i.test(html));
  if (pages.length === 0) return { drawn: 0 };
  const sharp = await loadSharp(root);
  if (!sharp) return { drawn: 0, why: 'No share images: sharp is not installed. Astro adds it with a normal install.' };

  const accent = siteAccent(root);
  const logoAt = logoFile(root);
  const logo = logoAt ? await logoPicture(sharp, logoAt) : undefined;
  let drawn = 0;
  for (const { file, html } of pages) {
    const title = meta(html, 'og:title') ?? plain(/<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? '');
    if (!title) continue;
    // An article is a page the build marked as one for search engines: it has a date.
    const action = /"@type":\s*"Article"/.test(html) ? actions.article : actions.site;
    const svg = shareSvg({ name, title, description: meta(html, 'description') ?? '', accent, action, logo: logo !== undefined });
    if (!svg) continue;
    const slug = address(file).replace(/^\/|\/$/g, '') || 'index';
    const picture = `${shareFolder}/${slug}.png`;
    mkdirSync(path.dirname(path.join(dir, picture)), { recursive: true });
    const page = sharp(Buffer.from(svg));
    writeFileSync(path.join(dir, picture), await (logo ? page.composite([{ input: logo, left: logoBox.left, top: logoBox.top }]) : page).png().toBuffer());
    const url = new URL(`${base.replace(/\/$/, '')}/${picture}`, site).href;
    const tags =
      `<meta property="og:image" content="${escaped(url)}">` +
      `<meta property="og:image:width" content="${shareWidth}">` +
      `<meta property="og:image:height" content="${shareHeight}">` +
      `<meta property="og:image:alt" content="${escaped(title)}">`;
    writeFileSync(
      path.join(dir, file),
      html
        // A big picture needs the big card. Only the tag this package wrote is changed.
        .replace('<meta name="twitter:card" content="summary">', '<meta name="twitter:card" content="summary_large_image">')
        .replace(/<\/head>/i, `${tags}</head>`),
    );
    drawn += 1;
  }
  return { drawn };
}
