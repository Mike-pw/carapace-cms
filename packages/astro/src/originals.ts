import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * A picture's original, left in the built site with nothing linking to it (step L5, point 9).
 *
 * Astro 7 keeps the original of every picture a content file names, beside the small copies it makes,
 * because it can't tell whether a page will link to the original itself (`astro/dist/assets/
 * vite-plugin-assets.js` adds every content image to `referencedImages`, and `deleteUnreferencedImages`
 * leaves those alone). The copies the build makes carry no trace of where a photo was taken. The
 * original does, and anyone who guesses its address can fetch it. So after the build, a picture in the
 * assets folder that no built file names is removed. One a page does link to stays.
 */

const PICTURE = /\.(jpe?g|png|webp|avif|gif|tiff?|heic|heif)$/i;
/** Built files that can hold an address. */
const TEXT = /\.(html?|css|m?js|json|xml|txt|md|svg|webmanifest)$/i;

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(at) : entry.isFile() ? [at] : [];
  });
}

/**
 * Removes each picture in the built assets folder that no built file names, and returns their names.
 * A name is looked for as it is and as an address writes it, in every built file that holds text.
 */
export function removeUnlinkedOriginals(out: string, assetsFolder = '_astro'): string[] {
  const folder = path.join(out, assetsFolder);
  if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) return [];
  const pictures = filesUnder(folder).filter((file) => PICTURE.test(file));
  if (pictures.length === 0) return [];
  const texts = filesUnder(out)
    .filter((file) => TEXT.test(file))
    .map((file) => readFileSync(file, 'utf8'));
  const removed: string[] = [];
  for (const picture of pictures) {
    const name = path.basename(picture);
    const written = [...new Set([name, encodeURI(name), encodeURIComponent(name)])];
    if (texts.some((text) => written.some((each) => text.includes(each)))) continue;
    rmSync(picture, { force: true });
    removed.push(path.relative(out, picture).split(path.sep).join('/'));
  }
  return removed.sort();
}
