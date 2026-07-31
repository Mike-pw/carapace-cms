// A general boolean-state primitive (spec item 14's ranked backlog,
// generalized 2026-07-27) — `<toggle>Liked</toggle>` toggles its own
// `.is-active` class/aria-pressed state on click; `<toggle target="#x">`
// also shows/hides whichever card/stack/wrap/column/section carries a
// matching `id`. That target-linking is the whole point: a "read more"
// expand, a mobile nav drawer, a dismissible banner are all this same
// mechanism, not separate components. `overlay` (2026-07-30, see below)
// is the real lightbox/modal rendering mode for that same mechanism.
//
// copy/share/print/scroll (mutually exclusive with each other and with
// normal state-toggling — at most one applies) reuse the same
// click-trigger for common site utilities instead of becoming their own
// tags: copy copies target's (or the toggle's own) text to the clipboard,
// share uses the real Web Share API where available (falling back to a
// clipboard copy of the page URL), print calls window.print(), scroll
// smooth-scrolls target into view — or the page top when no target is
// set, making `<toggle scroll>Back to top</toggle>` a real, composable
// scroll-to-top control without any dedicated tag/site-chrome for it.
//
// <toggle> has no native interactive semantics (it's not a real <button>
// — see lib/components.ts's own module comment for why content never
// gets one directly), so this script gives it real ones: role="button",
// a real tabindex, and both click and Enter/Space keyboard activation —
// the standard accessible-custom-element pattern, not a corner cut.
//
// Initial state (state-toggling mode only): if there's a target, the
// target's own `hidden` attribute (author-declared, real HTML, zero
// flash-of-wrong-state since the browser hides `[hidden]` elements before
// any script runs) is the single source of truth — toggle's own `open`
// attribute is unused in that case, not something that has to be kept in
// sync with it. Without a target, `open` alone decides the starting
// `.is-active` state. `remember` (a localStorage key) overrides either
// default with the visitor's last real choice, when one exists.

// overlay (2026-07-30) — <toggle target="#x" overlay> renders target as
// a centered modal with a backdrop instead of an inline show/hide, e.g.
// a demo-video modal or a signup lightbox. Deliberately not a new
// component: same proven click-to-show target mechanism, one new
// rendering mode. One shared backdrop element (not one per toggle) —
// the realistic case is at most one overlay open at a time; opening a
// second one while one is already open closes the first rather than
// stacking. Escape and a backdrop click both close it, and closing
// returns focus to the toggle that opened it — real, if not a full
// focus-trap (tabbing can still reach page content behind the backdrop,
// same "proven mechanism, not a from-scratch dialog primitive" scope
// the wishlist itself asked for).
let openOverlay = null; // { target, trigger } | null
let overlayBackdropEl = null;

function overlayBackdrop() {
  if (overlayBackdropEl) return overlayBackdropEl;
  overlayBackdropEl = document.createElement('div');
  overlayBackdropEl.className = 'toggle-overlay-backdrop';
  overlayBackdropEl.addEventListener('click', closeOpenOverlay);
  document.body.appendChild(overlayBackdropEl);
  return overlayBackdropEl;
}

function closeOpenOverlay() {
  if (!openOverlay) return;
  const { target, trigger } = openOverlay;
  setToggleState(trigger, target, false);
  if (trigger.hasAttribute('remember')) {
    localStorage.setItem(`carapace:toggle:${trigger.getAttribute('remember')}`, '0');
  }
  trigger.focus();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openOverlay) closeOpenOverlay();
});

function setToggleState(el, target, active) {
  el.classList.toggle('is-active', active);
  el.setAttribute('aria-pressed', String(active));
  if (target) target.hidden = !active;

  if (target && el.hasAttribute('overlay')) {
    target.classList.add('toggle-overlay-target');
    // Programmatically focusable even though it's not naturally an
    // interactive element (same "give it a real accessible identity"
    // instinct as <toggle> itself getting role="button"/tabIndex above)
    // — without this, moving focus into the opened modal on open (below)
    // would silently no-op.
    if (target.tabIndex < 0) target.tabIndex = -1;
    if (active) {
      if (openOverlay && openOverlay.target !== target) closeOpenOverlay();
      overlayBackdrop().classList.add('is-active');
      openOverlay = { target, trigger: el };
      target.focus();
    } else {
      overlayBackdrop().classList.remove('is-active');
      if (openOverlay && openOverlay.target === target) openOverlay = null;
    }
  }
}

/** Briefly swaps the toggle's own label to `message`, then restores it — the same user-feedback pattern code-copy.js already established. */
function flashLabel(el, message) {
  const original = el.dataset.toggleLabel ?? el.textContent;
  el.dataset.toggleLabel = original;
  el.textContent = message;
  clearTimeout(el._toggleFlashTimer);
  el._toggleFlashTimer = setTimeout(() => {
    el.textContent = original;
  }, 2000);
}

async function runCopy(el, target) {
  try {
    await navigator.clipboard.writeText((target ?? el).textContent ?? '');
    flashLabel(el, 'Copied!');
  } catch {
    flashLabel(el, 'Copy failed');
  }
}

function runScroll(target) {
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  if (target) target.scrollIntoView({ behavior, block: 'start' });
  else window.scrollTo({ top: 0, behavior });
}

async function runShare(el) {
  const shareData = { title: document.title, url: location.href, text: el.textContent ?? '' };
  if (navigator.share) {
    try {
      await navigator.share(shareData);
    } catch {
      // A user cancelling the native share sheet also rejects this promise — not a real failure, nothing to report.
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(location.href);
    flashLabel(el, 'Link copied!');
  } catch {
    flashLabel(el, 'Share failed');
  }
}

/**
 * next/previous (2026-07-29) — the "sequential advance" half of a
 * carousel: target must be a select-group (its own select-option
 * children are the slides). Finds the currently-active option, moves one
 * step in `direction` (wrapping at either end so "next" past the last
 * slide returns to the first), and dispatches a real click on it —
 * reusing select-group.js's own click handler entirely rather than
 * duplicating its selection logic here.
 */
function runAdvance(target, direction) {
  if (!target || target.tagName !== 'SELECT-GROUP') return;
  const options = [...target.children].filter((el) => el.tagName === 'SELECT-OPTION');
  if (options.length === 0) return;
  const activeIndex = options.findIndex((o) => o.classList.contains('is-active'));
  const nextIndex = (((activeIndex === -1 ? 0 : activeIndex) + direction) % options.length + options.length) % options.length;
  options[nextIndex].click();
}

function setUpToggle(el) {
  const targetRef = el.getAttribute('target');
  const target = targetRef ? document.querySelector(targetRef) : null;
  const rememberKey = el.getAttribute('remember');
  const action = el.hasAttribute('copy')
    ? 'copy'
    : el.hasAttribute('share')
      ? 'share'
      : el.hasAttribute('print')
        ? 'print'
        : el.hasAttribute('scroll')
          ? 'scroll'
          : el.hasAttribute('next')
            ? 'next'
            : el.hasAttribute('previous')
              ? 'previous'
              : null;

  el.setAttribute('role', 'button');
  el.tabIndex = 0;

  if (!action) {
    const remembered = rememberKey ? localStorage.getItem(`carapace:toggle:${rememberKey}`) : null;
    const initialActive = remembered !== null ? remembered === '1' : target ? !target.hidden : el.hasAttribute('open');
    setToggleState(el, target, initialActive);
  }

  function activate() {
    if (action === 'copy') return void runCopy(el, target);
    if (action === 'share') return void runShare(el);
    if (action === 'print') return void window.print();
    if (action === 'scroll') return void runScroll(target);
    if (action === 'next') return void runAdvance(target, 1);
    if (action === 'previous') return void runAdvance(target, -1);

    const next = !el.classList.contains('is-active');
    setToggleState(el, target, next);
    if (rememberKey) localStorage.setItem(`carapace:toggle:${rememberKey}`, next ? '1' : '0');
  }

  el.addEventListener('click', activate);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate();
    }
  });
}

document.querySelectorAll('toggle').forEach(setUpToggle);
