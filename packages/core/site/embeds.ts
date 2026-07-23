import { JSDOM } from 'jsdom';
import { ALLOWED_VIDEO_PROVIDERS, VIDEO_ID_PATTERN } from '../lib/sanitize.ts';

/**
 * Spec §10 item 14 — the first purpose-built component. `<video-embed
 * provider="youtube" id="..." title="...">` is the safe, inert element
 * the sanitizer allows (lib/sanitize.ts); this is the other half, run at
 * build time, same "safe input authored, real output generated
 * downstream" shape as site/images.ts's `<img>` -> `<picture>` — an
 * author never writes a real `<iframe>` themselves.
 *
 * youtube-nocookie.com (not youtube.com) deliberately — YouTube's own
 * privacy-enhanced embed domain, which doesn't set any cookies until
 * the visitor actually presses play. Matches this project's existing
 * privacy-conscious defaults elsewhere (Cloudflare Web Analytics'
 * cookie-free posture, site/config.ts's own note on that).
 *
 * Attributes are re-validated here, not just trusted from the sanitizer
 * — this function's own contract has to hold regardless of caller, and
 * the cost of checking again is trivial. Anything that fails validation
 * (shouldn't happen if content passed assertValidHtml already, but this
 * function doesn't assume that) is left as its original element rather
 * than guessed at.
 */
export function processVideoEmbeds(html: string): string {
  if (!html.includes('<video-embed')) return html;

  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const document = dom.window.document;

  for (const el of Array.from(document.querySelectorAll('video-embed'))) {
    const provider = el.getAttribute('provider') ?? '';
    const id = el.getAttribute('id') ?? '';
    const title = el.getAttribute('title') ?? '';
    if (!(ALLOWED_VIDEO_PROVIDERS as readonly string[]).includes(provider) || !VIDEO_ID_PATTERN.test(id) || !title.trim()) {
      continue;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('src', `https://www.youtube-nocookie.com/embed/${id}`);
    iframe.setAttribute('title', title);
    iframe.setAttribute('loading', 'lazy');
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute(
      'allow',
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
    );
    iframe.className = 'video-embed';
    el.replaceWith(iframe);
  }

  return document.body.innerHTML;
}
