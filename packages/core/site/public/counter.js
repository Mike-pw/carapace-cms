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
//
// `until` (2026-07-29, ROADMAP.md Near-term — a confirmed reversal of the
// 2026-07-27 decision to drop a dedicated countdown-to-a-real-date
// primitive) is a second, distinct mode on this same tag rather than a
// new one: a real ISO-8601 date/datetime (lib/sanitize.ts's own
// COUNTER_UNTIL_PATTERN) that switches this element from "animate between
// two numbers once" to "tick down real wall-clock time every second,
// indefinitely" — target/from/loop/format are simply inert in this mode
// (same "unused, not an error" posture select-group's own interval/
// autoplay pair already established), same trigger rules (scroll-into-view
// by default, autoplay starts immediately) apply unchanged either way.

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

// d/h/m/s, trimming the days segment when it's zero rather than always
// showing "0d" — reads cleaner for a countdown that's already down to its
// final hours. Clamped at zero (never negative) once the target date has
// passed.
function formatCountdown(msRemaining) {
  const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return days > 0 ? `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s` : `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}

function setUpCounter(el) {
  const until = el.getAttribute('until');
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

  return { numberEl, untilMs: until ? Date.parse(until) : null, from, target, format, durationMs, loop };
}

// Real elapsed wall-clock time, not an eased visual transition — there's
// no animation curve to skip, so this deliberately does NOT fail open on
// prefers-reduced-motion the way animateCounter's own count-up does; a
// once-a-second digit update reads as a plain digital clock, not motion
// that reduced-motion preferences are meant to suppress. Runs
// indefinitely (not just once) until the target date passes, then stops
// at zero rather than continuing into negative time.
function runCountdown({ numberEl, untilMs }) {
  let timer;
  function tick() {
    const remaining = untilMs - Date.now();
    numberEl.textContent = formatCountdown(remaining);
    if (remaining <= 0) clearInterval(timer);
  }
  tick();
  timer = setInterval(tick, 1000);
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
  const run = state.untilMs !== null ? () => runCountdown(state) : () => animateCounter(state);
  if (el.hasAttribute('autoplay')) {
    run();
  } else {
    inView(el, { threshold: 0.5, onEnter: run });
  }
});
