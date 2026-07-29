// The one-of-many counterpart to toggle.js's boolean state (spec item
// 14's ranked backlog, generalized 2026-07-27) — a `<select-group>` of
// `<select-option>` children, exactly one active at a time. Each option
// can carry the same `target` id-reference toggle does, so selecting one
// shows its linked panel and hides every sibling's — this is Tabs, a
// segmented control, or filter pills, depending only on how the author
// styles/arranges the targets, not a different component per use case.
//
// role="radiogroup"/"radio" (not "button", unlike toggle.js) — this really
// is a mutually-exclusive one-of-many choice, and radiogroup is the ARIA
// pattern built for exactly that. Full roving-tabindex arrow-key
// navigation (the complete native-radio keyboard pattern) is a known,
// deliberate simplification not built here — Tab-to-focus plus
// Enter/Space-to-activate on each option works today, arrow-key
// navigation between options in a group is real follow-up work, not
// silently assumed done.
//
// Initial selection, same priority order as toggle.js: a `remember`d
// choice (if one exists in localStorage) wins; otherwise, whichever
// option's target isn't `hidden` (if any option has a target); otherwise
// whichever option carries `open`; otherwise the first option.
//
// filter-value (2026-07-29, filter/search) branches this per-option: when
// an option's target is itself a filter-marked stack/wrap (site/
// public/filter.js), selecting it sets that container's category filter
// instead of hiding/showing the target element wholesale — a select-group
// of category pills over one always-visible list, not N separate panels.
// filter-value absent (target still a filter container) is the "show
// all"/reset pill. Falls through to the plain hide/show-target behavior
// for every non-filter target, so Tabs/segmented-control usage elsewhere
// is unaffected.
import { applyFilters } from './filter.js';

function selectOption(group, options, chosen, rememberKey) {
  for (const option of options) {
    const active = option === chosen;
    option.classList.toggle('is-active', active);
    option.setAttribute('aria-checked', String(active));
    const targetRef = option.getAttribute('target');
    if (targetRef) {
      const target = document.querySelector(targetRef);
      if (target && target.hasAttribute('filter')) {
        if (active) {
          target.dataset.filterCategory = option.getAttribute('filter-value') || '';
          applyFilters(target);
        }
      } else if (target) {
        target.hidden = !active;
      }
    }
  }
  if (rememberKey) {
    const key = chosen.getAttribute('target') ?? String(options.indexOf(chosen));
    localStorage.setItem(`carapace:select-group:${rememberKey}`, key);
  }
}

function findInitialOption(options, rememberKey) {
  const remembered = rememberKey ? localStorage.getItem(`carapace:select-group:${rememberKey}`) : null;
  if (remembered !== null) {
    const byTarget = options.find((o) => o.getAttribute('target') === remembered);
    if (byTarget) return byTarget;
    const byIndex = options[Number(remembered)];
    if (byIndex) return byIndex;
  }

  const hasTargets = options.some((o) => o.getAttribute('target'));
  if (hasTargets) {
    const visible = options.find((o) => {
      const targetRef = o.getAttribute('target');
      const target = targetRef ? document.querySelector(targetRef) : null;
      return target && !target.hidden;
    });
    if (visible) return visible;
  }

  return options.find((o) => o.hasAttribute('open')) ?? options[0];
}

// Optional autoplay (2026-07-29, carousel next/prev advance batch) — a
// self-advancing slideshow, opt-in via the autoplay attribute (interval
// picks the timing preset). WCAG 2.2.2-conscious without a dedicated
// pause button (unlike marquee-strip's *continuous* motion, this is
// discrete, infrequent state change): pauses on hover/focus like any
// carousel visitors already expect, respects prefers-reduced-motion by
// never starting at all, and stops permanently — not just pausing — the
// moment a visitor genuinely interacts with an option (real pointer/
// keyboard input, not a synthetic .click() from toggle.js's own
// next/previous or from this same timer), so autoplay never fights a
// visitor who has taken control.
const AUTOPLAY_INTERVAL_MS = { slow: 6000, normal: 4000, fast: 2000 };

function setUpAutoplay(group, options) {
  if (!group.hasAttribute('autoplay') || options.length < 2) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const intervalMs = AUTOPLAY_INTERVAL_MS[group.getAttribute('interval')] ?? AUTOPLAY_INTERVAL_MS.normal;
  let timer = null;

  function tick() {
    const activeIndex = options.findIndex((o) => o.classList.contains('is-active'));
    const nextIndex = ((activeIndex === -1 ? 0 : activeIndex) + 1) % options.length;
    options[nextIndex].click();
  }
  function start() {
    if (!timer) timer = setInterval(tick, intervalMs);
  }
  function stop() {
    clearInterval(timer);
    timer = null;
  }

  start();
  group.addEventListener('mouseenter', stop);
  group.addEventListener('mouseleave', start);
  group.addEventListener('focusin', stop);
  group.addEventListener('focusout', start);
  // pointerdown/keydown (not click) — real physical input, unlike the
  // synthetic .click() this same tick() (and toggle.js's next/previous)
  // dispatch, so autoplay's own advance never immediately stops itself.
  group.addEventListener('pointerdown', stop, { once: true });
  group.addEventListener('keydown', stop, { once: true });
}

function setUpSelectGroup(group) {
  const options = [...group.children].filter((el) => el.tagName === 'SELECT-OPTION');
  if (options.length === 0) return;

  const rememberKey = group.getAttribute('remember');
  group.setAttribute('role', 'radiogroup');

  for (const option of options) {
    option.setAttribute('role', 'radio');
    option.tabIndex = 0;
    const activate = () => selectOption(group, options, option, rememberKey);
    option.addEventListener('click', activate);
    option.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });
  }

  selectOption(group, options, findInitialOption(options, rememberKey), null);
  setUpAutoplay(group, options);
}

document.querySelectorAll('select-group').forEach(setUpSelectGroup);
