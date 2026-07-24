import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { JSDOM } from 'jsdom';
import sharp from 'sharp';
import { IMAGE_FILENAME_PATTERN } from '../lib/content-ops.ts';
import { collectionDir } from '../lib/content-paths.ts';

const CACHE_DIR = path.join(process.cwd(), '.image-cache');

const WIDTHS = [480, 800, 1200, 1600];

// lib/tokens.ts DEFAULT_TOKENS: content-width: 42.5rem (680px) — the one
// real breakpoint this layout has; there's no per-image layout metadata to
// do better than this default.
const SIZES = '(min-width: 680px) 680px, 100vw';

type Format = 'avif' | 'webp' | 'jpeg' | 'png';

interface Variant {
  width: number;
  filename: string;
}

function cacheKey(sourceBytes: Buffer, width: number, format: Format): string {
  const hash = crypto.createHash('sha256').update(sourceBytes).digest('hex').slice(0, 16);
  return `${hash}-w${width}.${format}`;
}

/**
 * Encodes one (width, format) variant, or returns it from `.image-cache/`
 * (gitignored, keyed on source-byte hash + width + format) if unchanged
 * since the last local build. Only speeds up local iteration — Cloudflare
 * Pages starts from a fresh checkout every build, so CI always re-encodes
 * everything; persisting this cache across CI builds is a real, easy future
 * addition, not needed for v1 correctness.
 */
async function getOrRender(sourceBytes: Buffer, width: number, format: Format): Promise<Buffer> {
  const cachePath = path.join(CACHE_DIR, cacheKey(sourceBytes, width, format));
  if (fs.existsSync(cachePath)) return fs.readFileSync(cachePath);

  let pipeline = sharp(sourceBytes).resize({ width, withoutEnlargement: true });
  // Encode effort is a build-time-only cost, never paid by a visitor, so
  // it's pushed to the max in every format that supports tuning it.
  if (format === 'avif') pipeline = pipeline.avif({ quality: 55, effort: 9 });
  else if (format === 'webp') pipeline = pipeline.webp({ quality: 80, effort: 6 });
  else if (format === 'jpeg') pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
  else pipeline = pipeline.png({ compressionLevel: 9 });

  const rendered = await pipeline.toBuffer();
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(cachePath, rendered);
  return rendered;
}

/**
 * Rewrites every locally-hosted <img> in already-sanitized post HTML into a
 * <picture> with AVIF + WebP + original-format-fallback srcsets, generating
 * the actual variant files into distDir along the way. An <img> whose src
 * doesn't match IMAGE_FILENAME_PATTERN (an external/hotlinked URL — the
 * sanitizer already permits https:// image sources independently of this
 * feature) is left completely untouched, not treated as an error.
 */
export interface ProcessedImages {
  html: string;
  /** Every cache key this call needed — the "still in use" signal a prune step diffs against. */
  usedCacheKeys: string[];
}

export async function processPostImages(
  html: string,
  opts: { collection: string; slug: string; distDir: string; distUrlPrefix: string },
): Promise<ProcessedImages> {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const document = dom.window.document;
  const usedCacheKeys: string[] = [];

  // The first image on the page is commonly the LCP (largest contentful
  // paint) element — lazy-loading it delays LCP instead of helping it, a
  // known anti-pattern. Tracked across every <img>, not just processed
  // ones, so an untouched (external) first image correctly means the next
  // one isn't "first" either.
  const allImages = Array.from(document.querySelectorAll('img'));

  for (const [index, img] of allImages.entries()) {
    const isFirstImage = index === 0;
    const src = img.getAttribute('src') ?? '';
    if (!IMAGE_FILENAME_PATTERN.test(src)) continue;

    const sourcePath = path.join(collectionDir(opts.collection), opts.slug, src);
    if (!fs.existsSync(sourcePath)) {
      console.warn(
        `processPostImages: "${src}" referenced in ${opts.collection}/${opts.slug} not found on disk — leaving <img> untouched`,
      );
      continue;
    }

    const sourceBytes = fs.readFileSync(sourcePath);
    const meta = await sharp(sourceBytes).metadata();
    const originalWidth = meta.width!;
    const originalHeight = meta.height!;
    const ext = src.slice(src.lastIndexOf('.') + 1).toLowerCase();
    const fallbackFormat: Format = ext === 'png' ? 'png' : 'jpeg';
    const stem = src.slice(0, src.lastIndexOf('.'));

    // Ascending, never upscaled: everything smaller than the original, plus
    // the true original width as the largest rung.
    const widths = [...WIDTHS.filter((w) => w < originalWidth), originalWidth];

    fs.mkdirSync(opts.distDir, { recursive: true });

    async function writeVariants(format: Format): Promise<Variant[]> {
      const variants: Variant[] = [];
      for (const width of widths) {
        const buf = await getOrRender(sourceBytes, width, format);
        const filename = `${stem}-${width}w.${format === 'jpeg' ? 'jpg' : format}`;
        fs.writeFileSync(path.join(opts.distDir, filename), buf);
        variants.push({ width, filename });
        usedCacheKeys.push(cacheKey(sourceBytes, width, format));
      }
      return variants;
    }

    const [avifVariants, webpVariants, fallbackVariants] = await Promise.all([
      writeVariants('avif'),
      writeVariants('webp'),
      writeVariants(fallbackFormat),
    ]);

    const srcset = (variants: Variant[]) =>
      variants.map((v) => `${opts.distUrlPrefix}/${v.filename} ${v.width}w`).join(', ');

    const picture = document.createElement('picture');

    const avifSource = document.createElement('source');
    avifSource.setAttribute('type', 'image/avif');
    avifSource.setAttribute('srcset', srcset(avifVariants));
    avifSource.setAttribute('sizes', SIZES);
    picture.appendChild(avifSource);

    const webpSource = document.createElement('source');
    webpSource.setAttribute('type', 'image/webp');
    webpSource.setAttribute('srcset', srcset(webpVariants));
    webpSource.setAttribute('sizes', SIZES);
    picture.appendChild(webpSource);

    const largestFallback = fallbackVariants[fallbackVariants.length - 1];
    const fallbackImg = document.createElement('img');
    fallbackImg.setAttribute('src', `${opts.distUrlPrefix}/${largestFallback.filename}`);
    fallbackImg.setAttribute('srcset', srcset(fallbackVariants));
    fallbackImg.setAttribute('sizes', SIZES);
    fallbackImg.setAttribute('alt', img.getAttribute('alt') ?? '');
    fallbackImg.setAttribute('width', String(originalWidth));
    fallbackImg.setAttribute('height', String(originalHeight));
    if (isFirstImage) {
      fallbackImg.setAttribute('loading', 'eager');
      fallbackImg.setAttribute('fetchpriority', 'high');
    } else {
      fallbackImg.setAttribute('loading', 'lazy');
    }
    fallbackImg.setAttribute('decoding', 'async');
    picture.appendChild(fallbackImg);

    img.replaceWith(picture);
  }

  return { html: document.body.innerHTML, usedCacheKeys };
}
