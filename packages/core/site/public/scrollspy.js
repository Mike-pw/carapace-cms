// Highlights the docs TOC (site/templates/docs.default.ts's `.docs-toc`)
// entry matching whichever heading is currently near the top of the
// viewport. A no-op on any page without a `.docs-toc` (every page except
// a docs page with headings) — same "load unconditionally, do nothing if
// nothing to do" posture as code-copy.js.
//
// Built on in-view.js's own inView() primitive, one observer per heading,
// with a narrow rootMargin band near the top of the viewport rather than
// the default "roughly centered" one — the usual scrollspy trigger zone.
// Not gated on prefers-reduced-motion (visibility-tracking, not
// animation) — same reasoning in-view.js's own module comment gives for
// why it stopped short-circuiting there itself.

import { inView } from './in-view.js';

const links = [...document.querySelectorAll('.docs-toc a[href^="#"]')];

function setActive(link) {
  for (const l of links) {
    l.classList.toggle('is-active', l === link);
    if (l === link) l.setAttribute('aria-current', 'location');
    else l.removeAttribute('aria-current');
  }
}

for (const link of links) {
  const heading = document.getElementById(link.getAttribute('href').slice(1));
  if (!heading) continue;
  inView(heading, { threshold: 0, rootMargin: '-10% 0px -80% 0px', once: false, onEnter: () => setActive(link) });
}
