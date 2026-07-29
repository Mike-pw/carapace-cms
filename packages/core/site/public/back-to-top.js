// Reveals the #back-to-top button (real site chrome, layout.default.ts —
// a <toggle scroll>, not a bespoke element; toggle.js already gives it
// its click-to-scroll behavior, this script only owns *when it's
// visible*) once the site header scrolls out of view. Built on
// in-view.js's own inView() primitive observing the header itself,
// rather than a scroll-position listener — no extra sentinel markup
// needed, same visibility-detection mechanism every other scroll-driven
// primitive here already uses.

import { inView } from './in-view.js';

const button = document.getElementById('back-to-top');
const header = document.querySelector('.site-header');

if (button && header) {
  inView(header, {
    threshold: 0,
    once: false,
    onEnter: () => {
      button.hidden = true;
    },
    onLeave: () => {
      button.hidden = false;
    },
  });
}
