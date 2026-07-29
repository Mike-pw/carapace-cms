// A general animated-number ticker (spec item 14's ranked JS-primitives
// backlog) — not a narrow "impressive stat" component: `from`/`target` can
// count either direction, `loop` repeats indefinitely, `autoplay` starts on
// load instead of waiting for scroll-into-view. E.g.
// `<counter target="1200" speed="normal">Happy Users</counter>` or
// `<counter from="10" target="0" loop autoplay speed="fast">Loading</counter>`.
// Reuses in-view.js's own general inView() primitive (real ES module
// import, not a copy) for the scroll-triggered case rather than
// hand-rolling a second observer — see that file's own module comment.
//
// from/target are real content (validated as data, lib/sanitize.ts),
// speed/format are style/timing choices (enumerated presets, never a raw
// value an author picks) — the roadmap's own settled split for every JS
// primitive here. loop/autoplay are plain boolean attributes (presence
// means true, same convention as <details open>).
//
// prefers-reduced-motion and no-IntersectionObserver-support both fail
// open: the number renders at its real final target immediately, no
// animation, never stuck at its starting value or looping indefinitely
// for someone who asked for less motion.

import { inView } from './in-view.js';

const SPEED_MS = { slow: 2500, normal: 1500, fast: 800 };

function formatNumber(n, format) {
  if (format === 'comma') return n.toLocaleString('en-US');
  if (format === 'abbreviated') return new Intl.NumberFormat('en-US', { notation: 'compact' }).format(n);
  return String(n);
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function setUpCounter(el) {
  const from = parseInt(el.getAttribute('from') ?? '0', 10);
  const target = parseInt(el.getAttribute('target') ?? '0', 10);
  const format = el.getAttribute('format') ?? 'plain';
  const durationMs = SPEED_MS[el.getAttribute('speed')] ?? SPEED_MS.normal;
  const loop = el.hasAttribute('loop');
  const label = el.textContent;

  el.textContent = '';
  const numberEl = document.createElement('span');
  numberEl.className = 'counter-number';
  const labelEl = document.createElement('span');
  labelEl.className = 'counter-label';
  labelEl.textContent = label;
  el.append(numberEl, labelEl);

  return { numberEl, from, target, format, durationMs, loop };
}

function runOnce({ numberEl, from, target, format, durationMs }) {
  return new Promise((resolve) => {
    const start = performance.now();
    function tick(now) {
      const progress = Math.min((now - start) / durationMs, 1);
      const value = from + (target - from) * easeOutCubic(progress);
      numberEl.textContent = formatNumber(Math.round(value), format);
      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        resolve();
      }
    }
    requestAnimationFrame(tick);
  });
}

async function animateCounter(state) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    state.numberEl.textContent = formatNumber(state.target, state.format);
    return;
  }

  await runOnce(state);
  while (state.loop) {
    await runOnce(state);
  }
}

document.querySelectorAll('counter').forEach((el) => {
  const state = setUpCounter(el);
  if (el.hasAttribute('autoplay')) {
    animateCounter(state);
  } else {
    inView(el, { threshold: 0.5, onEnter: () => animateCounter(state) });
  }
});
