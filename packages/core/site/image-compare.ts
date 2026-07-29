import { JSDOM } from 'jsdom';

/**
 * Spec item 14's ranked JS-primitives backlog, last two items
 * (2026-07-28) — `<image-compare before-src="..." before-alt="..."
 * after-src="..." after-alt="...">` is the safe, inert element the
 * sanitizer allows (lib/sanitize.ts); this is the other half, run at
 * build time, same "safe input authored, real output generated
 * downstream" shape as site/embeds.ts's video-embed -> iframe transform.
 *
 * Unlike video-embed, this isn't build-time because the output is
 * dangerous to author directly — it's build-time because the output
 * needs to be *real* content images, run through site/images.ts's own
 * responsive-<picture> pipeline (AVIF/WebP srcsets, intrinsic
 * width/height, lazy-loading) exactly like an ordinary hand-written
 * `<img>` in a post. Expanding into `<img>` tags here, *before*
 * processPostImages() runs (see build.ts's ordering — this always runs
 * first), means those two images flow through that existing pipeline
 * unmodified rather than needing a second, parallel image-processing
 * path. image-compare.js (site/public/) only ever has to add the
 * drag/keyboard divider on top of already-optimized markup — it never
 * touches image loading itself.
 *
 * Each image is wrapped in its own identifying div (.image-compare-after,
 * .image-compare-before) rather than trying to keep a class on the <img>
 * itself: processPostImages() replaces a local <img> with a whole new
 * <picture> element (not a class-preserving in-place edit), so anything
 * this function wants to find again after that pass has run needs to live
 * on a stable wrapper, not the original <img>.
 */
export function processImageCompare(html: string): string {
  if (!html.includes('<image-compare')) return html;

  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const document = dom.window.document;

  for (const el of Array.from(document.querySelectorAll('image-compare'))) {
    const beforeSrc = el.getAttribute('before-src') ?? '';
    const beforeAlt = el.getAttribute('before-alt') ?? '';
    const afterSrc = el.getAttribute('after-src') ?? '';
    const afterAlt = el.getAttribute('after-alt') ?? '';
    if (!beforeSrc || !beforeAlt.trim() || !afterSrc || !afterAlt.trim()) continue;

    const wrapper = document.createElement('div');
    wrapper.className = 'image-compare';
    wrapper.setAttribute('data-image-compare', '');

    const afterWrap = document.createElement('div');
    afterWrap.className = 'image-compare-media image-compare-after';
    const afterImg = document.createElement('img');
    afterImg.setAttribute('src', afterSrc);
    afterImg.setAttribute('alt', afterAlt);
    afterWrap.appendChild(afterImg);

    const beforeWrap = document.createElement('div');
    beforeWrap.className = 'image-compare-media image-compare-before';
    const beforeImg = document.createElement('img');
    beforeImg.setAttribute('src', beforeSrc);
    beforeImg.setAttribute('alt', beforeAlt);
    beforeWrap.appendChild(beforeImg);

    const handle = document.createElement('div');
    handle.className = 'image-compare-handle';
    handle.setAttribute('role', 'slider');
    handle.setAttribute('tabindex', '0');
    handle.setAttribute('aria-valuemin', '0');
    handle.setAttribute('aria-valuemax', '100');
    handle.setAttribute('aria-valuenow', '50');
    handle.setAttribute('aria-label', 'Comparison position');

    wrapper.append(afterWrap, beforeWrap, handle);
    el.replaceWith(wrapper);
  }

  return document.body.innerHTML;
}
