// A general, standalone "is this element in the viewport" primitive —
// not owned by, or specific to, Reveal or any other single primitive.
// Reveal is one consumer (toggles a `.in-view` class, CSS does the fade/
// slide); Counter is another (an onEnter callback starts its count-up).
// Anything that needs "did this element scroll into view" — lazy-loading
// a video only once it's actually approaching the viewport, pausing a
// Marquee off-screen, firing any other visibility-driven behavior — is
// meant to import this directly (`import { inView } from './in-view.js'`)
// rather than reaching into whichever primitive happened to need it
// first. Real ES module import, resolved and cached once by the
// browser's own native loader — no bundler, no build step, same "one
// file per concern" delivery shape as every other script in this
// directory, just factored at the right seam.
//
// No-IntersectionObserver-support fails open: the `.in-view` class gets
// added and onEnter fires immediately, synchronously, rather than a
// consumer being left waiting on an observer that will never fire.
//
// Deliberately does NOT also fail open on prefers-reduced-motion, even
// though every current consumer happens to be motion-related — visibility
// detection itself isn't animation, and a consumer using onEnter/onLeave
// for genuine ongoing state (a back-to-top button's own show/hide as you
// scroll, not a one-time reveal) would break if this fired once and never
// set up the real observer. Each animation-driven consumer (reveal.js's
// own CSS, counter.js's own explicit check before it animates) handles
// prefers-reduced-motion itself, at the point where motion actually
// happens — the right layer for that decision, not this shared primitive.
/**
 * @param {Element} el
 * @param {{ threshold?: number, rootMargin?: string, once?: boolean, onEnter?: (el: Element) => void, onLeave?: (el: Element) => void }} [opts]
 */
export function inView(el, opts = {}) {
  const { threshold = 0.15, rootMargin = '0px 0px -10% 0px', once = true, onEnter, onLeave } = opts;

  if (!('IntersectionObserver' in window)) {
    el.classList.add('in-view');
    onEnter?.(el);
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          onEnter?.(entry.target);
          if (once) observer.unobserve(entry.target);
        } else if (!once) {
          entry.target.classList.remove('in-view');
          onLeave?.(entry.target);
        }
      }
    },
    { threshold, rootMargin },
  );
  observer.observe(el);
}
