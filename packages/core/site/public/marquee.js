// A horizontally auto-scrolling strip (spec item 14's ranked backlog,
// last-but-one item, 2026-07-28) — `<marquee-strip>`'s children scroll
// continuously and loop seamlessly, e.g. a logo wall or testimonial
// ticker. Unlike every other JS-behavior primitive in this project, this
// one's content is real, continuous motion, so it's the one place a
// pause control isn't left to an author's discretion (WCAG 2.2.2 — Pause,
// Stop, Hide): every marquee-strip gets a real, focusable pause button
// unconditionally, regardless of what attributes were written.
//
// speed/direction are style/timing choices (enumerated presets, same
// split as counter's speed/format) — SPEED_PX_PER_SEC is marquee's own
// scale, not shared with counter's SPEED_MS, since continuous motion and
// a fixed-duration count-up read on entirely different time scales.
// pause-on-hover is an optional *additional* pause trigger on top of the
// button, not a replacement for it — hover/focus don't exist for
// touchscreen or keyboard-only visitors the same way a real button does.
//
// prefers-reduced-motion starts the strip paused (the button can still
// start it) rather than hiding the pause control or skipping the loop
// entirely — same "fail toward less motion, never toward no control"
// posture as reveal.js/counter.js's own reduced-motion handling.

const SPEED_PX_PER_SEC = { slow: 30, normal: 60, fast: 120 };
const FALLBACK_DURATION_SEC = 20;

function buildPauseButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'marquee-pause';
  return btn;
}

function setUpMarquee(el) {
  const speed = SPEED_PX_PER_SEC[el.getAttribute('speed')] ?? SPEED_PX_PER_SEC.normal;
  const direction = el.getAttribute('direction') === 'right' ? 'right' : 'left';
  const pauseOnHover = el.hasAttribute('pause-on-hover');

  const group = document.createElement('div');
  group.className = 'marquee-group';
  group.append(...el.childNodes);

  const groupClone = group.cloneNode(true);
  groupClone.setAttribute('aria-hidden', 'true');

  const track = document.createElement('div');
  track.className = 'marquee-track';
  track.append(group, groupClone);

  el.textContent = '';
  el.dataset.direction = direction;
  el.append(track);

  const pauseBtn = buildPauseButton();
  el.prepend(pauseBtn);

  let userPaused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function applyState() {
    el.classList.toggle('is-paused', userPaused);
    pauseBtn.setAttribute('aria-label', userPaused ? 'Resume scrolling' : 'Pause scrolling');
    pauseBtn.setAttribute('aria-pressed', String(userPaused));
  }

  pauseBtn.addEventListener('click', () => {
    userPaused = !userPaused;
    applyState();
  });
  applyState();

  if (pauseOnHover) {
    const hoverPause = () => el.classList.add('is-paused');
    const hoverResume = () => el.classList.toggle('is-paused', userPaused);
    el.addEventListener('mouseenter', hoverPause);
    el.addEventListener('mouseleave', hoverResume);
    el.addEventListener('focusin', hoverPause);
    el.addEventListener('focusout', hoverResume);
  }

  // Duration scales with the real content width so "fast"/"slow" feel
  // consistent regardless of how much content a given strip holds, rather
  // than a fixed-duration loop that visibly speeds up or slows down with
  // content length.
  const width = group.getBoundingClientRect().width;
  const durationSec = width > 0 ? width / speed : FALLBACK_DURATION_SEC;
  el.style.setProperty('--marquee-duration', `${durationSec}s`);
}

document.querySelectorAll('marquee-strip').forEach(setUpMarquee);
