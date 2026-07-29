// Drag/keyboard behavior for the before/after slider (spec item 14's
// ranked backlog, last item, 2026-07-28). The markup this operates on is
// already built at build time (site/image-compare.ts, run before
// site/images.ts's own responsive-image pass) — this file never touches
// image loading, only the divider position: it clips .image-compare-before
// via a CSS custom property so the "before" image reveals from the left
// as the visitor drags right, same convention as every real before/after
// slider.
//
// The whole element is the drag surface (not just the thin handle) —
// real-world before/after sliders are commonly operated by
// clicking/dragging anywhere in the image, not hunting for the exact
// handle pixel. The handle itself stays independently keyboard-operable
// (role="slider", arrow keys) for visitors who never touch a pointer at
// all — set up once, in site/image-compare.ts's build-time markup, real
// accessible-custom-element semantics same as toggle.js's own posture.

const STEP = 5;

function setUpImageCompare(el) {
  const beforeWrap = el.querySelector('.image-compare-before');
  const handle = el.querySelector('.image-compare-handle');
  if (!beforeWrap || !handle) return;

  let pos = 50;

  function setPos(next) {
    pos = Math.min(100, Math.max(0, next));
    el.style.setProperty('--image-compare-pos', `${pos}%`);
    handle.setAttribute('aria-valuenow', String(Math.round(pos)));
  }
  setPos(pos);

  function posFromClientX(clientX) {
    const rect = el.getBoundingClientRect();
    return ((clientX - rect.left) / rect.width) * 100;
  }

  let dragging = false;

  el.addEventListener('pointerdown', (e) => {
    dragging = true;
    el.setPointerCapture(e.pointerId);
    setPos(posFromClientX(e.clientX));
  });
  el.addEventListener('pointermove', (e) => {
    if (dragging) setPos(posFromClientX(e.clientX));
  });
  el.addEventListener('pointerup', () => {
    dragging = false;
  });
  el.addEventListener('pointercancel', () => {
    dragging = false;
  });

  handle.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      setPos(pos - STEP);
      e.preventDefault();
    } else if (e.key === 'ArrowRight') {
      setPos(pos + STEP);
      e.preventDefault();
    } else if (e.key === 'Home') {
      setPos(0);
      e.preventDefault();
    } else if (e.key === 'End') {
      setPos(100);
      e.preventDefault();
    }
  });
}

document.querySelectorAll('[data-image-compare]').forEach(setUpImageCompare);
