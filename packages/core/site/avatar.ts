import { JSDOM } from 'jsdom';

/**
 * A consistent circular image treatment (testimonials, team pages,
 * author bios) — `<avatar src="..." alt="..." size="sm|md|lg">` is the
 * safe, inert element the sanitizer allows (lib/sanitize.ts); this is
 * the other half, run at build time, same "safe input authored, real
 * output generated downstream" shape as site/embeds.ts's video-embed ->
 * iframe transform.
 *
 * Build-time (not a runtime custom element) specifically so the real
 * <img> it expands into flows through site/images.ts's existing
 * responsive-<picture> pipeline (AVIF/WebP srcsets, lazy-loading)
 * exactly like an ordinary hand-written <img> in a post — riding that
 * pipeline is the actual ask, not a second image mechanism. Must run
 * *before* processPostImages() (see build.ts's ordering, same
 * requirement image-compare.ts documents) — that call replaces a local
 * <img> with a whole new <picture> element rather than editing it in
 * place, so the size class lives on a stable wrapper div, not on the
 * <img> itself, which won't exist under that name after processing.
 */
export function processAvatar(html: string): string {
  if (!html.includes('<avatar')) return html;

  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const document = dom.window.document;

  for (const el of Array.from(document.querySelectorAll('avatar'))) {
    const src = el.getAttribute('src') ?? '';
    const alt = el.getAttribute('alt') ?? '';
    const size = el.getAttribute('size') ?? 'md';
    if (!src || !alt.trim()) continue;

    const wrapper = document.createElement('div');
    wrapper.className = `avatar avatar-${size}`;

    const img = document.createElement('img');
    img.setAttribute('src', src);
    img.setAttribute('alt', alt);
    wrapper.appendChild(img);

    el.replaceWith(wrapper);
  }

  return document.body.innerHTML;
}
