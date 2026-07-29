// A general boolean-state primitive (spec item 14's ranked backlog,
// generalized 2026-07-27) — `<toggle>Liked</toggle>` toggles its own
// `.is-active` class/aria-pressed state on click; `<toggle target="#x">`
// also shows/hides whichever card/stack/wrap/column/section carries a
// matching `id`. That target-linking is the whole point: a "read more"
// expand, a mobile nav drawer, a lightbox-style overlay, a dismissible
// banner are all this same mechanism, not separate components.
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

function setToggleState(el, target, active) {
  el.classList.toggle('is-active', active);
  el.setAttribute('aria-pressed', String(active));
  if (target) target.hidden = !active;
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
