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
 */
export function sizesFor(fileWidth: number, shown: number = columnWidth): Sizes {
  const width = Math.min(fileWidth, shown);
  const wanted = [480, width, Math.round(width * 1.5), width * 2].filter((each) => each <= fileWidth);
  const widths = [...new Set(fileWidth < width * 2 ? [...wanted, fileWidth] : wanted)].sort((a, b) => a - b);
  return { width, widths, sizes: `(min-width: ${width}px) ${width}px, 100vw` };
}

/** The sizes of a picture as wide as the screen. */
export function wideSizes(fileWidth: number): Sizes {
  const wanted = wideWidths.filter((each) => each <= fileWidth);
  const widths = [...new Set(fileWidth < 2560 ? [...wanted, fileWidth] : wanted)].sort((a, b) => a - b);
  return { width: fileWidth, widths, sizes: '100vw' };
}
