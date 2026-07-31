import { JSDOM } from 'jsdom';

/**
 * The one confirmed real gap left after "organisms as data" was re-scoped
 * (ROADMAP.md, ended 2026-07-30): text-over-image hero sections. section
 * had no way to layer content over a background image — `<section
 * background="...">` is the safe, inert attribute the sanitizer allows
 * (lib/sanitize.ts), this is the other half, run at build time, same
 * "safe input authored, real output generated downstream" shape as
 * avatar.ts.
 *
 * Build-time (not a runtime custom element) specifically so the real
 * <img> it expands into flows through site/images.ts's existing
 * responsive-<picture> pipeline exactly like avatar's own <img> does —
 * must run *before* processPostImages() (see build.ts's ordering, same
 * requirement avatar.ts documents).
 *
 * A photo background always needs light text to stay legible, regardless
 * of which color scheme the rest of the page is currently in — so the
 * scrim/text treatment here is fixed, not sourced from --color-text/
 * --color-bg the way everything else on the site is (see
 * .section-has-background in globals.css).
 */
export function processSectionBackground(html: string): string {
  if (!html.includes('background=')) return html;

  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const document = dom.window.document;

  for (const el of Array.from(document.querySelectorAll('section[background]'))) {
    const background = el.getAttribute('background');
    if (!background) continue;

    el.removeAttribute('background');
    el.classList.add('section-has-background');

    // processPostImages *replaces* an <img> with a whole new <picture>
    // element rather than editing it in place (same requirement
    // avatar.ts documents), so the class lives on this stable wrapper
    // div, not on the <img> itself, which won't exist under that name
    // after processing.
    const imgWrapper = document.createElement('div');
    imgWrapper.className = 'section-background-image';
    const bgImg = document.createElement('img');
    bgImg.setAttribute('src', background);
    bgImg.setAttribute('alt', '');
    imgWrapper.appendChild(bgImg);

    const scrim = document.createElement('div');
    scrim.className = 'section-background-scrim';

    const content = document.createElement('div');
    content.className = 'section-background-content';
    while (el.firstChild) content.appendChild(el.firstChild);

    el.appendChild(imgWrapper);
    el.appendChild(scrim);
    el.appendChild(content);
  }

  return document.body.innerHTML;
}
