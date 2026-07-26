import { JSDOM } from 'jsdom';
import { isValidVideoId } from '../lib/sanitize.ts';

/**
 * Spec §10 item 14 — the first purpose-built component. `<video-embed
 * provider="youtube" id="..." title="...">` is the safe, inert element
 * the sanitizer allows (lib/sanitize.ts); this is the other half, run at
 * build time, same "safe input authored, real output generated
 * downstream" shape as site/images.ts's `<img>` -> `<picture>` — an
 * author never writes a real `<iframe>` themselves.
 *
 * Per-provider embed URL + iframe attributes (`allow`, in particular —
 * YouTube's autoplay/clipboard-write/etc. permissions list means nothing
 * to Loom's own player) — a real, deliberate branch per provider, not one
 * generic template, since two providers already need two different
 * origins and two different `allow` lists. youtube-nocookie.com (not
 * youtube.com) deliberately — YouTube's own privacy-enhanced embed
 * domain, which doesn't set any cookies until the visitor actually
 * presses play, matching this project's existing privacy-conscious
 * defaults elsewhere (Cloudflare Web Analytics' cookie-free posture,
 * site/config.ts's own note on that). Loom's own embed domain has no
 * privacy-enhanced equivalent to opt into.
 *
 * Attributes are re-validated here, not just trusted from the sanitizer
 * — this function's own contract has to hold regardless of caller, and
 * the cost of checking again is trivial. Anything that fails validation
 * (shouldn't happen if content passed assertValidHtml already, but this
 * function doesn't assume that) is left as its original element rather
 * than guessed at.
 */
const EMBED_CONFIG: Record<string, { src: (id: string) => string; allow: string }> = {
  youtube: {
    src: (id) => `https://www.youtube-nocookie.com/embed/${id}`,
    allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
  },
  loom: {
    src: (id) => `https://www.loom.com/embed/${id}`,
    allow: 'autoplay; fullscreen',
  },
};

export function processVideoEmbeds(html: string): string {
  if (!html.includes('<video-embed')) return html;

  const dom = new JSDOM(`<!doctype html><body>${html}</body>`);
  const document = dom.window.document;

  for (const el of Array.from(document.querySelectorAll('video-embed'))) {
    const provider = el.getAttribute('provider') ?? '';
    const id = el.getAttribute('id') ?? '';
    const title = el.getAttribute('title') ?? '';
    const config = EMBED_CONFIG[provider];
    if (!config || !isValidVideoId(provider, id) || !title.trim()) continue;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('src', config.src(id));
    iframe.setAttribute('title', title);
    iframe.setAttribute('loading', 'lazy');
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('allow', config.allow);
    iframe.className = 'video-embed';
    el.replaceWith(iframe);
  }

  return document.body.innerHTML;
}
