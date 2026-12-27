/**
 * How Carapace draws a picture. One place, so `media`, a Markdown image and
 * every block that shows a picture do the same.
 *
 * Measured 2026-12-27 with fifty 2400 px photos, on a cold build: one WebP at
 * full size (0.1) took 5 s and sent each visitor about 390 KB a photo. AVIF
 * with a WebP fallback in four sizes takes 31 s and sends 29 KB to a laptop
 * and 79 KB to a sharp screen. WebP alone in four sizes takes 5 s and sends
 * twice the bytes of AVIF. A JPEG fallback and seven sizes took 59 s and
 * 93 MB of files for no visitor who gains from them. A second build reads
 * the cache and takes a second.
 */

/** The widest a picture is drawn in a column of text, in CSS pixels: `--measure`, 44rem. */
export const columnWidth = 704;

/** The widths a picture as wide as the screen is written in. */
export const wideWidths = [640, 960, 1280, 1920, 2560] as const;

/** True for a photo-like file, which is written in several sizes and formats. A drawing (SVG) and an animation (GIF) are one file each: a drawing is sharp at any size, and each size of an animation would be the whole film again. */
export const takesFormats = (format: string): boolean => !['svg', 'gif'].includes(format);

export interface Sizes {
  /** The width the picture is drawn at, in CSS pixels. Never more than the file has. */
  width: number;
  /** The widths it is written in, smallest first: for a phone, the block's own width, and a screen with one and a half and twice the dots. */
  widths: number[];
  /** What the browser is told about how wide the picture is on the page, so it picks one file. */
  sizes: string;
}

/**
 * The sizes of a picture a block draws up to `shown` CSS pixels wide, from a
 * file `fileWidth` pixels wide. A file is never made bigger than it is: its
 * own width is the largest size when it has less than twice `shown`.
 * `from` is the screen width, in CSS pixels, from which the block draws it at
 * `shown`: below that the picture is as wide as the screen. Left out, it is
 * `shown` itself, which is right for a picture in the column of text.
 */
export function sizesFor(fileWidth: number, shown: number = columnWidth, from?: number): Sizes {
  const width = Math.min(fileWidth, shown);
  if (from === undefined && shown <= smallWidth) {
    // A small picture is the same size on every screen, so it is written for one, two and three dots to the pixel.
    const widths = [...new Set([width, width * 2, width * 3].map((each) => Math.min(each, fileWidth)))];
    return { width, widths, sizes: `${width}px` };
  }
  if (from === undefined) {
    const wanted = [480, width, Math.round(width * 1.5), width * 2].filter((each) => each <= fileWidth);
    const widths = [...new Set(fileWidth < width * 2 ? [...wanted, fileWidth] : wanted)].sort((a, b) => a - b);
    return { width, widths, sizes: `(min-width: ${width}px) ${width}px, 100vw` };
  }
  // Below `from` the picture is as wide as the screen, so it is written in even steps up to twice the widest it gets.
  const most = Math.min(fileWidth, Math.max(width, from) * 2);
  const wanted = stepWidths.filter((each) => each <= most);
  // The file's own width is the last size when the steps stop well short of it.
  const widths = most === fileWidth && fileWidth > (wanted.at(-1) ?? 0) * 1.1 ? [...wanted, fileWidth] : wanted.length > 0 ? wanted : [fileWidth];
  return { width, widths, sizes: `(min-width: ${from}px) ${width}px, 100vw` };
}

/** At or under this width a picture is drawn the same size on every screen: a portrait beside a name, a thumbnail in a grid. */
export const smallWidth = 360;

/** The widths of a picture that is as wide as the screen on a phone and narrower on a wide screen. */
const stepWidths = [480, 800, 1200, 1600, 2000, 2400] as const;

/** The shapes a block may crop a picture to, as width over height. A block names one, and an author never does. */
export const ratios = { '4:3': 4 / 3, '16:9': 16 / 9, '1:1': 1 } as const;
export type Ratio = keyof typeof ratios;

/** The part of a picture to keep in view when a block crops it. */
export const focuses = ['center', 'top', 'bottom', 'left', 'right'] as const;
export type Focus = (typeof focuses)[number];

/**
 * The height a picture `width` wide is cropped to for a shape. A file too
 * short for the shape at that width keeps the width it has, and the shape
 * holds: the build cuts the sides in place of making it taller.
 */
export const croppedHeight = (width: number, ratio: Ratio): number => Math.round(width / ratios[ratio]);

/** The sizes of a picture as wide as the screen. */
export function wideSizes(fileWidth: number): Sizes {
  const wanted = wideWidths.filter((each) => each <= fileWidth);
  const widths = [...new Set(fileWidth < 2560 ? [...wanted, fileWidth] : wanted)].sort((a, b) => a - b);
  return { width: fileWidth, widths, sizes: '100vw' };
}
